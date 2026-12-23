// @vitest-environment jsdom
import Vue, { type VueConstructor } from 'vue'
import Vuetify from 'vuetify'

Vue.use(Vuetify)

const componentModule = '../CameraItem.vue'
const { default: CameraItem } = (await import(componentModule)) as {
  default: VueConstructor<Vue>
}

it('renders the limit message and working Retry button inside the camera field', async () => {
  const retry = vi.fn()
  const player = Vue.extend({
    render: h => h('video'),
    mounted() {
      this.$emit('update:error', 'Camera viewer limit reached — 3/3 slots occupied.')
    },
    methods: {
      retryPlayback() {
        retry()
        this.$emit('update:error', '')
      }
    }
  })
  const camera = new CameraItem({
    vuetify: new Vuetify(),
    propsData: { camera: { name: 'Chamber', service: 'webrtc-go2rtc' }, fullscreen: true },
    computed: { cameraComponent: () => player },
    beforeCreate() {
      Object.assign(this, {
        $typedState: { printer: { printer: {} } },
        $typedGetters: { 'printer/getKlippyReady': false },
        $t: () => 'Retry'
      })
    }
  })

  try {
    camera.$mount()
    await Vue.nextTick()

    expect(camera.$el.classList.contains('camera-container')).toBe(true)
    expect(camera.$el.querySelector('.camera-error')?.textContent).toContain('3/3 slots occupied')
    const button = camera.$el.querySelector('button')
    expect(button?.textContent).toContain('Retry')
    button?.click()
    await Vue.nextTick()

    expect(retry).toHaveBeenCalledOnce()
    expect(camera.$el.querySelector('.camera-error')).toBeNull()
  } finally {
    camera.$destroy()
  }
})
