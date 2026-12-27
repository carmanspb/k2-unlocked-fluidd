<template>
  <video
    ref="streamingElement"
    autoplay
    disablePictureInPicture
    playsinline
    muted
    :style="cameraStyle"
    :crossorigin="crossorigin"
    @play="updateStatus('connected')"
    @error="updateStatus('error')"
  />
</template>

<script lang="ts">
import { consola } from 'consola'
import { markRaw } from 'vue'
import { Component, Ref, Mixins } from 'vue-property-decorator'
import CameraMixin from '@/mixins/camera'
import sleep from '@/util/sleep'

type RTCConfigurationWithSdpSemantics = RTCConfiguration & {
  sdpSemantics: 'unified-plan'
}

type Go2RtcReceivedMessageType = 'webrtc/candidate' | 'webrtc/offer' | 'webrtc/answer' | 'error'

type Go2RtcMessage = {
  type: Go2RtcReceivedMessageType
  value?: string
}

@Component({})
export default class WebrtcGo2RtcCamera extends Mixins(CameraMixin) {
  @Ref('streamingElement')
  readonly cameraVideo!: HTMLVideoElement

  pc: RTCPeerConnection | null = null
  ws: WebSocket | null = null
  playbackAbortController: AbortController | null = null
  sleepAbortController: AbortController | null = null
  viewerLimitReached = false

  // adapted from https://github.com/AlexxIT/go2rtc/blob/d7cdc8b3b07f6fbff7daae2736377de98444b962/www/video-rtc.js

  loadStream() {
    if (this.viewerLimitReached) return

    try {
      this.closeConnections()

      const abortControllerSignal = this.playbackAbortController?.signal

      if (!abortControllerSignal || abortControllerSignal.aborted) {
        return
      }

      this.updateStatus('connecting')

      const url = this.buildAbsoluteUrl(this.camera.stream_url || '')

      const socketUrl = new URL('api/ws' + url.search, url)

      socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:'

      this.ws = markRaw(new WebSocket(socketUrl))
      this.ws.binaryType = 'arraybuffer'
      this.ws.onopen = this.onWebSocketOpen
      this.ws.onmessage = this.onWebSocketMessage
      this.ws.onclose = this.onWebSocketClose

      this.updateRawCameraUrl(url.toString())
    } catch (e) {
      consola.error(`[WebrtcGo2RtcCamera] failed to start playback "${this.camera.name}"`, e)
    }
  }

  async onWebSocketOpen() {
    consola.debug('[WebrtcGo2RtcCamera] socket opened')

    // The bundled K2 chamber stream uses the printer's local camera service.
    // Preserve STUN for manually configured and other go2rtc cameras.
    const isLocalChamber =
      this.camera.source === 'config' &&
      this.camera.stream_url === '/webcam/stream.html?src=chamber'
    const config: RTCConfigurationWithSdpSemantics = {
      bundlePolicy: 'max-bundle',
      iceServers: isLocalChamber ? [] : [{ urls: 'stun:stun.l.google.com:19302' }],
      sdpSemantics: 'unified-plan'
    }

    this.pc = markRaw(new RTCPeerConnection(config))
    const pc = this.pc
    const ws = this.ws

    this.pc.onicecandidate = ev => {
      if (!ev.candidate || ws?.readyState !== WebSocket.OPEN) return

      const msg: Go2RtcMessage = {
        type: 'webrtc/candidate',
        value: ev.candidate.toJSON().candidate
      }

      ws.send(JSON.stringify(msg))
    }

    this.pc.onconnectionstatechange = this.onPeerConnectionStateChange

    this.pc.addTransceiver('video', { direction: 'recvonly' })

    try {
      const offer = await pc.createOffer()
      if (pc !== this.pc || this.viewerLimitReached) return
      await pc.setLocalDescription(offer)
      if (pc !== this.pc || this.viewerLimitReached || ws?.readyState !== WebSocket.OPEN) return
      ws.send(JSON.stringify({ type: 'webrtc/offer', value: offer.sdp }))
    } catch (error) {
      if (!this.viewerLimitReached && pc === this.pc) {
        consola.warn('[WebrtcGo2RtcCamera] failed to create offer', error)
      }
    }
  }

  onPeerConnectionStateChange() {
    if (this.viewerLimitReached) return

    switch (this.pc?.connectionState) {
      case 'connected': {
        const tracks = this.pc
          .getTransceivers()
          .filter(tr => tr.direction === 'recvonly')
          .map(tr => tr.receiver.track)

        this.cameraVideo.srcObject = new MediaStream(tracks)
        break
      }
      case 'failed':
      case 'disconnected':
        this.loadStream()
    }
  }

  async onWebSocketMessage(ev: MessageEvent) {
    const msg = JSON.parse(ev.data) as Go2RtcMessage

    switch (msg.type) {
      case 'webrtc/candidate':
        try {
          await this.pc?.addIceCandidate({ candidate: msg.value, sdpMid: '0' })
        } catch (error) {
          consola.warn('[WebrtcGo2RtcCamera] RTCPeerConnection.addIceCandidate() error', error)
        }
        break

      case 'webrtc/answer':
        try {
          this.pc?.setRemoteDescription({ type: 'answer', sdp: msg.value })
        } catch (error) {
          consola.warn('[WebrtcGo2RtcCamera] RTCPeerConnection.setRemoteDescription() error', error)
        }
        break

      case 'error':
        this.handleViewerLimit(msg.value)
        consola.error(`[WebrtcGo2RtcCamera] ${msg.value}`)
        this.updateStatus('error')
        this.pc?.close()
    }
  }

  async onWebSocketClose(ev: CloseEvent) {
    if (this.viewerLimitReached) return

    if (!ev.wasClean) {
      this.updateStatus('error')

      consola.error('[WebrtcGo2RtcCamera] socket close was not clean', ev)

      const playbackAbortSignal = this.playbackAbortController?.signal

      if (!playbackAbortSignal || playbackAbortSignal.aborted) {
        return
      }

      this.sleepAbortController?.abort()

      const sleepAbortController = (this.sleepAbortController = new AbortController())

      try {
        const signals = [playbackAbortSignal, sleepAbortController.signal]

        await sleep(2000, AbortSignal.any(signals))

        this.loadStream()
      } catch {}
    }
  }

  startPlayback() {
    if (this.viewerLimitReached) return

    this.playbackAbortController?.abort()
    this.playbackAbortController = new AbortController()

    this.loadStream()
  }

  handleViewerLimit(message: unknown) {
    if (typeof message !== 'string') return
    const match = message.match(/^Camera viewer limit reached: (\d+) of (\d+) slots in use\./)
    if (!match) return

    this.viewerLimitReached = true
    this.sleepAbortController?.abort()
    this.updateError(
      this.$t('app.general.msg.camera_viewer_limit', { used: match[1], limit: match[2] }).toString()
    )
  }

  retryPlayback() {
    this.viewerLimitReached = false
    this.updateError('')
    this.stopPlayback()
    this.startPlayback()
  }

  onCamera() {
    this.viewerLimitReached = false
    this.updateError('')
    this.stopPlayback()
    this.checkPlayback()
  }

  closeConnections() {
    if (this.pc) {
      this.pc.onicecandidate = null
      this.pc.onconnectionstatechange = null
      this.pc.close()
      this.pc = null
    }
    if (this.ws) {
      this.ws.onopen = null
      this.ws.onmessage = null
      this.ws.onclose = null
      this.ws.close()
      this.ws = null
    }
  }

  stopPlayback() {
    this.sleepAbortController?.abort()
    this.playbackAbortController?.abort()
    this.playbackAbortController = null
    this.updateStatus('disconnected')
    if (this.pc) {
      this.pc.getSenders().forEach(sender => {
        sender.track?.stop()
      })
    }
    this.closeConnections()
    this.cameraVideo.src = ''
    this.cameraVideo.srcObject = null
  }
}
</script>
