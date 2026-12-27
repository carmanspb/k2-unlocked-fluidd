// @vitest-environment jsdom
import Vue, { type VueConstructor } from 'vue'
import VueI18n from 'vue-i18n'
import messages from '@/locales/en.yaml'

Vue.use(VueI18n)

const componentModule = '../WebrtcGo2RtcCamera.vue'
const { default: Camera } = (await import(componentModule)) as {
  default: VueConstructor<CameraInstance>
}

interface CameraInstance extends Vue {
  viewerLimitReached: boolean
  status: string
  onWebSocketOpen(): Promise<void>
  onWebSocketMessage(event: { data: string }): Promise<void>
  onWebSocketClose(event: { wasClean: boolean }): Promise<void>
  retryPlayback(): void
  startPlayback(): void
  onCamera(): void
}

class Socket {
  static OPEN = 1
  static instances: Socket[] = []
  readyState = 1
  onopen = null
  onmessage = null
  onclose = null
  send = vi.fn()
  close = vi.fn(() => {
    this.readyState = 3
  })

  constructor() {
    Socket.instances.push(this)
  }
}

class Peer {
  static instances: Peer[] = []
  createOffer = vi.fn(() => Promise.resolve({ sdp: 'offer' }))
  setLocalDescription = vi.fn(() => Promise.resolve())
  setRemoteDescription = vi.fn(() => Promise.resolve())
  addIceCandidate = vi.fn(() => Promise.resolve())
  addTransceiver = vi.fn()
  getSenders = vi.fn(() => [])
  close = vi.fn()

  constructor(readonly config: RTCConfiguration) {
    Peer.instances.push(this)
  }
}

let camera: CameraInstance
let errors: string[]

beforeEach(() => {
  vi.useFakeTimers()
  Socket.instances = []
  Peer.instances = []
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('RTCPeerConnection', Peer)
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  errors = []
  mountCamera('/webcam/stream.html?src=chamber', 'config')
})

function mountCamera(streamUrl: string, source: Moonraker.Webcam.Source) {
  camera = new Camera({
    i18n: new VueI18n({ locale: 'en', messages: { en: messages } }),
    propsData: { camera: { name: 'Chamber', stream_url: streamUrl, source } }
  })
  camera.$on('update:error', (message: string) => errors.push(message))
  camera.$mount()
}

afterEach(() => {
  camera.$destroy()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const rejection = {
  data: JSON.stringify({
    type: 'error',
    value:
      'Camera viewer limit reached: 3 of 3 slots in use. Close another camera stream and retry.'
  })
}

describe('viewer capacity', () => {
  it.each([true, false])(
    'preserves the counts after socket closure (clean: %s)',
    async wasClean => {
      await camera.onWebSocketMessage(rejection)
      await camera.onWebSocketClose({ wasClean })
      camera.startPlayback()
      await vi.advanceTimersByTimeAsync(10000)

      expect(errors[errors.length - 1]).toContain('3/3 slots occupied')
      expect(camera.status).toBe('error')
      expect(Socket.instances).toHaveLength(1)
    }
  )

  it('clears the message and opens a fresh session only when retried', async () => {
    await camera.onWebSocketMessage(rejection)
    camera.retryPlayback()
    await camera.onWebSocketOpen()

    expect(errors[errors.length - 1]).toBe('')
    expect(camera.viewerLimitReached).toBe(false)
    expect(Socket.instances).toHaveLength(2)
    expect(Socket.instances[1].send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'webrtc/offer', value: 'offer' })
    )
  })

  it('keeps automatic retries for ordinary socket failures', async () => {
    const closing = camera.onWebSocketClose({ wasClean: false })
    await vi.advanceTimersByTimeAsync(2000)
    await closing

    expect(errors).toEqual([])
    expect(Socket.instances).toHaveLength(2)
  })

  it('does not treat other signaling errors as capacity rejections', async () => {
    await camera.onWebSocketMessage({
      data: JSON.stringify({ type: 'error', value: 'Unknown camera stream' })
    })
    expect(errors).toEqual([])
    expect(camera.viewerLimitReached).toBe(false)
  })

  it('does not send a pending offer after capacity rejection', async () => {
    const opening = camera.onWebSocketOpen()
    await camera.onWebSocketMessage(rejection)
    await opening

    expect(Peer.instances[0].setLocalDescription).not.toHaveBeenCalled()
    expect(Socket.instances[0].send).not.toHaveBeenCalled()
  })

  it('does not send an offer when rejected while applying the local description', async () => {
    let finishDescription = () => {}
    const pendingDescription = new Promise<void>(resolve => {
      finishDescription = resolve
    })
    const opening = camera.onWebSocketOpen()
    Peer.instances[0].setLocalDescription.mockReturnValue(pendingDescription)
    await Promise.resolve()

    await camera.onWebSocketMessage(rejection)
    finishDescription()
    await opening

    expect(Socket.instances[0].send).not.toHaveBeenCalled()
  })

  it('clears a rejection when the camera configuration changes', async () => {
    await camera.onWebSocketMessage(rejection)
    camera.$props.camera = { name: 'Other camera', stream_url: '/webcam/stream.html?src=other' }
    await Vue.nextTick()

    expect(errors[errors.length - 1]).toBe('')
    expect(Socket.instances).toHaveLength(2)
  })
})

describe('local camera ICE configuration', () => {
  it('negotiates the bundled chamber camera without an external STUN server', async () => {
    await camera.onWebSocketOpen()

    expect(Peer.instances[0].config.iceServers).toEqual([])
    expect(Peer.instances[0].addTransceiver).toHaveBeenCalledWith('video', {
      direction: 'recvonly'
    })
    expect(Socket.instances[0].send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'webrtc/offer', value: 'offer' })
    )
  })

  it.each([
    ['/webcam/stream.html?src=chamber', 'database'],
    ['/webcam/stream.html?src=other', 'config'],
    ['https://other.example/webcam/stream.html?src=chamber', 'config']
  ] as const)('preserves STUN for other cameras (%s, %s)', async (streamUrl, source) => {
    camera.$destroy()
    mountCamera(streamUrl, source)
    await camera.onWebSocketOpen()

    expect(Peer.instances[0].config.iceServers).toEqual([{ urls: 'stun:stun.l.google.com:19302' }])
  })
})
