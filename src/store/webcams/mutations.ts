import Vue from 'vue'
import type { MutationTree } from 'vuex'
import { createState } from './state'
import type { WebcamsState } from './types'

// Moonraker may still return cameras saved before Fluidd renamed the service.
const normalizeWebcam = (webcam: Moonraker.Webcam.Entry): Moonraker.Webcam.Entry =>
  webcam.service === 'ipstream' ? { ...webcam, service: 'html-video' } : webcam

export const mutations = {
  setReset(state) {
    Object.assign(state, createState())
  },

  setInitWebcams(state, payload: { activeWebcam?: string }) {
    state.activeWebcam = payload.activeWebcam || 'all'
  },

  setWebcamsList(state, payload: Moonraker.Webcam.ListResponse) {
    state.webcams = (payload.webcams || []).map(normalizeWebcam)
  },

  setUpdateWebcam(state, payload: Moonraker.Webcam.Entry) {
    const index = state.webcams.findIndex(webcam => webcam.uid === payload.uid)

    if (index >= 0) {
      Vue.set(state.webcams, index, normalizeWebcam(payload))
    } else {
      state.webcams.push(normalizeWebcam(payload))
    }
  },

  setRemoveWebcam(state, payload: string) {
    const index = state.webcams.findIndex(webcam => webcam.uid === payload)

    if (index >= 0) {
      state.webcams.splice(index, 1)
    }

    if (state.activeWebcam === payload) state.activeWebcam = 'all'
  },

  setActiveWebcam(state, payload: string) {
    state.activeWebcam = payload
  }
} satisfies MutationTree<WebcamsState>
