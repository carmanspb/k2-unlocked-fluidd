<template>
  <div v-if="visibleSettings.length">
    <v-subheader>{{ $t('app.k2_print_controls.title') }}</v-subheader>
    <v-list-item
      v-for="setting in visibleSettings"
      :key="setting.id"
    >
      <v-list-item-content>
        <v-list-item-title class="text-wrap">{{ $t(setting.label) }}</v-list-item-title>
        <v-list-item-subtitle
          v-if="setting.failed"
          class="error--text"
          role="status"
        >
          {{ $t('app.k2_print_controls.save_failed') }}
        </v-list-item-subtitle>
        <v-list-item-subtitle v-else-if="!setting.available && !setting.loading">
          {{ $t('app.k2_print_controls.unavailable') }}
        </v-list-item-subtitle>
      </v-list-item-content>
      <v-list-item-action class="my-0">
        <app-btn
          icon
          role="switch"
          :aria-label="$t(setting.label)"
          :aria-checked="String(setting.enabled)"
          :disabled="!setting.available || setting.loading || saving"
          :loading="setting.loading"
          @click="updateSetting(setting, !setting.enabled)"
        >
          <v-icon>{{ setting.enabled ? '$powerOn' : '$powerOff' }}</v-icon>
        </app-btn>
      </v-list-item-action>
    </v-list-item>
  </div>
</template>

<script lang="ts">
import { Component, Mixins, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import StateMixin from '@/mixins/state'
import { isMoonrakerNotFoundError, isSocketError } from '@/util/is-socket-error'

type SettingId = 'bed_debris' | 'failed_print' | 'no_extrusion' | 'timelapse'

interface Setting {
  id: SettingId
  label: string
  available: boolean
  enabled: boolean
  loading: boolean
  failed: boolean
}

const labels: Record<SettingId, string> = {
  bed_debris: 'app.k2_print_controls.bed_debris',
  failed_print: 'app.k2_print_controls.failed_print',
  no_extrusion: 'app.k2_print_controls.no_extrusion',
  timelapse: 'app.k2_print_controls.timelapse'
}

@Component({})
export default class K2PrinterControls extends Mixins(StateMixin) {
  @Prop({ type: Boolean, required: true })
  readonly open!: boolean

  timelapseVisible = false
  saving = false
  settings: Setting[] = (Object.keys(labels) as SettingId[]).map(id => ({
    id,
    label: labels[id],
    available: false,
    enabled: false,
    loading: false,
    failed: false
  }))

  get printWatchInstalled(): boolean {
    return this.$typedGetters['server/getServices'].some(
      service => service.name === 'k2-print-watch'
    )
  }

  get usesOpenRC(): boolean {
    return this.$typedState.server.system_info?.provider === 'openrc'
  }

  get visibleSettings(): Setting[] {
    if (!this.usesOpenRC) return []

    return this.settings.filter(setting =>
      setting.id === 'timelapse' ? this.timelapseVisible : this.printWatchInstalled
    )
  }

  @Watch('open', { immediate: true })
  @Watch('printWatchInstalled')
  @Watch('usesOpenRC')
  async refreshSettings() {
    if (!this.open || !this.usesOpenRC) return

    const settings = this.settings.filter(
      setting => setting.id === 'timelapse' || this.printWatchInstalled
    )
    await Promise.all(settings.map(setting => this.updateSetting(setting)))
  }

  async updateSetting(setting: Setting, enabled?: boolean) {
    if (setting.loading || (enabled !== undefined && (!setting.available || this.saving))) return

    if (enabled !== undefined) this.saving = true
    setting.loading = true
    setting.failed = false
    try {
      if (setting.id === 'timelapse') {
        const state =
          enabled === undefined
            ? await SocketActions.machineTimelapseState({ suppressError: true })
            : await SocketActions.machineTimelapseSet(enabled, { suppressError: true })
        setting.available = true
        setting.enabled = state.enabled
        this.timelapseVisible = true
      } else {
        const state =
          enabled === undefined
            ? await SocketActions.machinePrintWatchState(setting.id, { suppressError: true })
            : await SocketActions.machinePrintWatchSet(setting.id, enabled, { suppressError: true })
        setting.available = state.available
        setting.enabled = state.enabled
      }
    } catch (error) {
      if (enabled !== undefined) {
        setting.failed = true
      } else {
        setting.available = false
        setting.enabled = false
        if (setting.id === 'timelapse') {
          this.timelapseVisible = !isSocketError(error) || !isMoonrakerNotFoundError(error)
        }
      }
    } finally {
      setting.loading = false
      if (enabled !== undefined) this.saving = false
    }
  }
}
</script>
