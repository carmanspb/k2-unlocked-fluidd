<template>
  <v-sheet
    :elevation="0"
    class="camera-container"
    v-on="$listeners"
  >
    <template v-if="cameraComponent">
      <component
        :is="cameraComponent"
        v-show="!errorMessage"
        ref="component-instance"
        :camera="camera"
        :crossorigin="crossorigin"
        class="camera-image"
        @update:status="status = $event"
        @update:error="errorMessage = $event"
        @update:camera-name="cameraName = $event"
        @update:camera-name-menu-items="cameraNameMenuItems = $event"
        @update:raw-camera-url="rawCameraUrl = $event"
        @update:frames-per-second="handleFramesPerSecond"
        @frame="$emit('frame', $event)"
      />
    </template>
    <div v-else> Camera service not supported! </div>

    <div
      v-if="errorMessage"
      class="camera-error pa-6 text-center white--text"
      role="status"
    >
      <p class="text-pre-wrap">{{ errorMessage }}</p>
      <app-btn
        color="primary"
        @click.stop="componentInstance.retryPlayback()"
      >
        {{ $t('app.general.btn.retry') }}
      </app-btn>
    </div>

    <template v-if="cameraName || camera.name">
      <v-menu
        v-if="cameraNameMenuItems.length > 0"
        top
        offset-y
        transition="slide-y-reverse-transition"
      >
        <template #activator="{ on, attrs, value }">
          <div
            v-bind="attrs"
            class="camera-name"
            v-on="on"
          >
            {{ cameraNameAndStatus }}
            <v-icon
              small
              class="ml-1"
              :class="{ 'rotate-180': value }"
            >
              $chevronDown
            </v-icon>
          </div>
        </template>
        <v-list dense>
          <v-list-item
            v-for="(item, index) in cameraNameMenuItems"
            :key="index"
            @click="cameraNameMenuItemClick(item)"
          >
            <v-list-item-icon>
              <v-icon>
                {{ item.icon }}
              </v-icon>
            </v-list-item-icon>
            <v-list-item-content>
              <v-list-item-title>
                {{ item.text }}
              </v-list-item-title>
            </v-list-item-content>
          </v-list-item>
        </v-list>
      </v-menu>

      <div
        v-else
        class="camera-name"
      >
        {{ cameraNameAndStatus }}
      </div>
    </template>

    <div
      v-if="framesPerSecond"
      class="camera-frames"
    >
      fps: {{ framesPerSecond }}
    </div>

    <div
      v-if="
        !fullscreen && (fullscreenMode === 'embed' || !rawCameraUrl) && camera.service !== 'device'
      "
      class="camera-fullscreen"
    >
      <router-link
        :to="{
          name: 'camera',
          params: {
            cameraId: camera.uid
          }
        }"
      >
        <v-icon>$fullScreen</v-icon>
      </router-link>
    </div>
    <div
      v-else-if="rawCameraUrl"
      class="camera-fullscreen"
    >
      <a
        :href="rawCameraUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        <v-icon>$openInNew</v-icon>
      </a>
    </div>
    <button
      v-if="klippyReady && camera.service !== 'device' && chamberLight !== undefined"
      type="button"
      class="camera-light"
      :aria-label="$t('app.general.label.chamber_light').toString()"
      :aria-pressed="chamberLight > 0"
      @click.stop="toggleChamberLight"
    >
      <v-icon color="white">{{ chamberLight > 0 ? mdiLightbulbOn : mdiLightbulbOutline }}</v-icon>
    </button>
  </v-sheet>
</template>

<script lang="ts">
import { mdiLightbulbOn, mdiLightbulbOutline } from '@mdi/js'
import { startCase } from 'lodash-es'
import { Component, Mixins, Prop, Watch, Ref } from 'vue-property-decorator'
import { CameraComponents } from '@/dynamicImports'
import type CameraMixin from '@/mixins/camera'
import StateMixin from '@/mixins/state'
import type { CameraFullscreenAction } from '@/store/config/types'
import type { CameraConnectionStatus, CameraNameMenuItem } from '@/types'

@Component({})
export default class CameraItem extends Mixins(StateMixin) {
  @Prop({ type: Object, required: true })
  readonly camera!: Moonraker.Webcam.Entry

  @Prop({ type: Boolean })
  readonly fullscreen?: boolean

  @Prop({ type: String })
  readonly crossorigin?: 'anonymous' | 'use-credentials' | ''

  @Ref('component-instance')
  readonly componentInstance!: CameraMixin

  readonly mdiLightbulbOn = mdiLightbulbOn
  readonly mdiLightbulbOutline = mdiLightbulbOutline

  get chamberLight() {
    return this.$typedState.printer.printer['output_pin chamber_led']?.value
  }

  toggleChamberLight() {
    const value = this.chamberLight
    if (this.klippyReady && value !== undefined) {
      const scale = this.$typedGetters['printer/getPinByName']('chamber_led')?.scale ?? 1
      this.sendGcode(`SET_PIN PIN=chamber_led VALUE=${value > 0 ? 0 : scale}`)
    }
  }

  status: CameraConnectionStatus = 'disconnected'
  errorMessage = ''
  rawCameraUrl = ''
  framesPerSecond = ''
  cameraName = ''
  cameraNameMenuItems: CameraNameMenuItem[] = []

  cameraNameMenuItemClick(item: CameraNameMenuItem) {
    this.componentInstance.menuItemClick(item)
  }

  @Watch('camera')
  onCamera() {
    this.status = 'disconnected'
    this.errorMessage = ''
    this.rawCameraUrl = ''
    this.framesPerSecond = ''
    this.cameraName = ''
    this.cameraNameMenuItems = []
  }

  get fullscreenMode(): CameraFullscreenAction {
    return this.$typedState.config.uiSettings.general.cameraFullscreenAction
  }

  get cameraComponent() {
    const cameraService = this.camera.service

    if (cameraService) {
      const componentName = `${startCase(cameraService).replace(/ /g, '')}Camera`

      if (componentName in CameraComponents) {
        return CameraComponents[componentName]
      }
    }
  }

  get cameraNameAndStatus() {
    const cameraName = this.cameraName || this.camera.name

    if (this.status !== 'connected' && !this.errorMessage) {
      return `${cameraName} (${this.status})`
    }

    return cameraName
  }

  handleFramesPerSecond(framesPerSecond: number) {
    this.framesPerSecond = framesPerSecond >= 0 ? framesPerSecond.toString().padStart(2, '0') : ''
  }
}
</script>

<style lang="scss" scoped>
.camera-image {
  display: block;
  max-width: 100%;
  max-height: calc(100vh - 130px);
  max-height: calc(100svh - 130px);
  white-space: nowrap;
  margin: auto;
  pointer-events: none;
  user-select: none;
}
iframe.camera-image {
  pointer-events: auto;
  user-select: auto;
}

.camera-container {
  position: relative;
  background: rgba(0, 0, 0, 1);
  min-height: 70px;
}

.camera-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  background: #121212;
  white-space: normal;
}

.camera-name,
.camera-frames {
  position: absolute;
  bottom: 0;
  padding: 2px 6px;
  background: rgba(0, 0, 0, 0.75);
  font-weight: 100;
}

.theme--light .camera-name,
.theme--light .camera-frames {
  background: rgba(255, 255, 255, 0.75);
}

.camera-fullscreen {
  position: absolute;
  text-align: right;
  top: 0;
  right: 0;
  padding: 2px 6px;
  background: rgba(0, 0, 0, 0.75);
  border-bottom-left-radius: 4px;
}

.theme--light .camera-fullscreen {
  background: rgba(255, 255, 255, 0.75);
}

.camera-name {
  left: 0;
  border-top-right-radius: 4px;
}

.camera-frames {
  text-align: right;
  right: 0;
  border-top-left-radius: 4px;
}

.camera-light {
  position: absolute;
  z-index: 4;
  inset-inline-end: 12px;
  bottom: 12px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(255, 255, 255, 0.45);
  border-radius: 50%;
  background: rgba(15, 18, 23, 0.48);
  cursor: pointer;
}

.camera-light:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}
</style>
