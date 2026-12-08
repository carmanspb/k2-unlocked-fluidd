import { mutations } from '../mutations'
import { createState } from '../state'

const legacyCamera: Moonraker.Webcam.Entry = {
  uid: 'legacy',
  source: 'database',
  service: 'ipstream',
  stream_url: '/legacy/video.mp4'
}

const chamberCamera: Moonraker.Webcam.Entry = {
  uid: 'chamber',
  source: 'config',
  name: 'Chamber',
  service: 'webrtc-go2rtc',
  stream_url: '/webcam/stream.html?src=chamber',
  snapshot_url: '/webcam/api/frame.jpeg?src=chamber',
  target_fps: 15
}

describe('webcam service compatibility', () => {
  it('normalizes saved IP cameras without changing the K2 chamber camera', () => {
    const state = createState()

    mutations.setWebcamsList(state, { webcams: [legacyCamera, chamberCamera] })

    expect(state.webcams[0]).toEqual({ ...legacyCamera, service: 'html-video' })
    expect(legacyCamera.service).toBe('ipstream')
    expect(state.webcams[1]).toBe(chamberCamera)
  })

  it('normalizes both newly inserted and updated legacy camera entries', () => {
    const state = createState()

    mutations.setUpdateWebcam(state, legacyCamera)
    expect(state.webcams[0]?.service).toBe('html-video')

    const updated = { ...legacyCamera, stream_url: '/updated/video.mp4' }
    mutations.setUpdateWebcam(state, updated)
    expect(state.webcams).toEqual([{ ...updated, service: 'html-video' }])

    mutations.setUpdateWebcam(state, chamberCamera)
    expect(state.webcams[1]).toBe(chamberCamera)
  })
})
