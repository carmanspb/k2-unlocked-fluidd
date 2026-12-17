<template>
  <v-dialog
    :value="open"
    max-width="680"
    persistent
    @keydown.esc="close"
  >
    <v-card>
      <v-card-title>{{ $t('app.cfs.PrintMapping') }}</v-card-title>
      <v-card-subtitle class="text-truncate">{{ filename }}</v-card-subtitle>
      <v-card-text>
        <v-alert
          v-if="error"
          dense
          text
          type="error"
        >
          {{ error }}
          <v-btn
            v-if="metadataUnavailable"
            small
            text
            @click="onFilenameChange(filename)"
            >{{ $t('app.cfs.RetryMetadata') }}</v-btn
          >
        </v-alert>
        <v-alert
          v-if="box?.print_mapping_version !== 1"
          dense
          text
          type="warning"
        >
          {{ $t('app.cfs.PrintMappingUnavailable') }}
        </v-alert>
        <v-progress-linear
          v-if="loading"
          indeterminate
          color="primary"
        />
        <div
          v-for="filament in filaments"
          :key="filament.tool"
          class="cfs-print-dialog__row mb-3"
        >
          <div class="cfs-print-dialog__source">
            <span
              class="cfs-print-dialog__swatch"
              :style="{ backgroundColor: colorFor(filament.color) }"
            />
            <div>
              {{ $t('app.cfs.FileFilament', { tool: filament.tool + 1 }) }}
              <div class="text--secondary text-caption">{{
                filament.material || $t('app.cfs.UnknownMaterial')
              }}</div>
            </div>
          </div>
          <span
            class="cfs-print-dialog__arrow"
            aria-hidden="true"
            >→</span
          >
          <v-select
            class="cfs-print-dialog__target"
            :value="mapping[filament.tool]"
            :items="choicesFor(filament)"
            :label="$t('app.cfs.PrinterFilament')"
            dense
            outlined
            hide-details
            @change="setMapping(filament.tool, $event)"
          >
            <template #selection="{ item }">
              <span
                class="cfs-print-dialog__swatch mr-2"
                :style="{ backgroundColor: colorFor(item.color) }"
              />
              <span>{{ item.text }}</span>
            </template>
            <template #item="{ item }">
              <span
                class="cfs-print-dialog__swatch mr-2"
                :style="{ backgroundColor: colorFor(item.color) }"
              />
              <span>{{ item.text }}</span>
            </template>
          </v-select>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          text
          :disabled="loading"
          @click="close"
          >{{ $t('app.cfs.Back') }}</v-btn
        >
        <v-btn
          color="primary"
          :loading="loading"
          :disabled="!canStart"
          @click="startPrint"
        >
          {{ $t('app.cfs.StartPrint') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
import { Component, Mixins, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import StateMixin from '@/mixins/state'
import { cfsPrintDialog } from '@/util/cfs-print-dialog'
import {
  cfsPrintCommand,
  eligibleSlots,
  fileFilaments,
  materialMatches,
  suggestPrintMap,
  validPrintMap,
  type PrintFilament
} from '@/util/cfs-print-map'
import type { CfsPrinterStatus } from './protocol'

@Component
export default class CfsPrintDialog extends Mixins(StateMixin) {
  filaments: PrintFilament[] = []
  mapping: Record<number, number> = {}
  loading = false
  loadRequest = 0
  error = ''
  metadataUnavailable = false

  get filename() {
    return cfsPrintDialog.filename
  }

  get open() {
    return !!this.filename
  }

  get box(): CfsPrinterStatus | undefined {
    return this.$typedState.printer.printer.box
  }

  get canStart() {
    const box = this.box
    return (
      !this.loading &&
      this.klippyReady &&
      !this.printerBusy &&
      !!box &&
      box.print_mapping_version === 1 &&
      box.operation?.state !== 'running' &&
      this.$typedState.printer.printer.box_api?.backend_ready === true &&
      !this.$typedState.printer.printer.box_api?.active_request_id &&
      validPrintMap(this.filaments, box, this.mapping)
    )
  }

  choicesFor(filament: PrintFilament) {
    const box = this.box
    if (!box) return []
    return eligibleSlots(box, this.filaments.length)
      .filter(slot => materialMatches(filament.material, slot.material))
      .map(slot => {
        const unit = box.boxes.find(box => box.slots.includes(slot.index))
        const position = unit?.slots.indexOf(slot.index) ?? -1
        const name = slot.external
          ? String(this.$t('app.cfs.ExternalSpool'))
          : `CFS ${unit?.address} · ${'ABCD'[position]}`
        return {
          text: `${name} · ${slot.material || this.$t('app.cfs.UnknownMaterial')}`,
          color: slot.color,
          value: slot.index
        }
      })
  }

  colorFor(color: string) {
    return /^#?[0-9a-f]{6}$/i.test(color) ? `#${color.replace('#', '')}` : '#8d9299'
  }

  setMapping(tool: number, slot: number) {
    this.$set(this.mapping, tool, slot)
  }

  @Watch('filename', { immediate: true })
  async onFilenameChange(filename: string) {
    const request = ++this.loadRequest
    this.filaments = []
    this.mapping = {}
    this.error = ''
    this.metadataUnavailable = false
    this.loading = false
    if (!filename) return
    this.loading = true
    try {
      const metadata = await SocketActions.serverFilesMetadata(filename)
      if (request !== this.loadRequest || this.filename !== filename) return
      this.filaments = fileFilaments(metadata ?? {})
      if (this.box && this.filaments.some(filament => filament.color || filament.material)) {
        this.mapping = suggestPrintMap(this.filaments, this.box)
      }
    } catch (error) {
      if (request === this.loadRequest && this.filename === filename) {
        this.error = error instanceof Error ? error.message : String(error)
        this.metadataUnavailable = true
        this.filaments = fileFilaments({})
        this.mapping = {}
      }
    } finally {
      if (request === this.loadRequest && this.filename === filename) this.loading = false
    }
  }

  close() {
    if (!this.loading) cfsPrintDialog.filename = ''
  }

  async startPrint() {
    if (!this.canStart) return
    this.loading = true
    this.error = ''
    try {
      await SocketActions.printerGcodeScript(
        cfsPrintCommand(this.filename, this.filaments, this.mapping)
      )
      cfsPrintDialog.filename = ''
      if (this.$route.name !== 'home') this.$router.push({ name: 'home' })
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
    } finally {
      this.loading = false
    }
  }
}
</script>

<style scoped>
.cfs-print-dialog__row {
  display: grid;
  grid-template-columns: minmax(145px, 1fr) 24px minmax(0, 2fr);
  align-items: center;
  column-gap: 12px;
}

.cfs-print-dialog__source {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cfs-print-dialog__arrow {
  display: flex;
  width: 24px;
  height: 40px;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  line-height: 1;
}

.cfs-print-dialog__target {
  min-width: 0;
}

.cfs-print-dialog__swatch {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  border: 1px solid #808080;
  border-radius: 50%;
}
</style>
