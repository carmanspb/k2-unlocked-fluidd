// @vitest-environment jsdom
import Vue, { type VueConstructor } from 'vue'

const statusModule = '../StatusTab.vue'
const { default: StatusTab } = (await import(statusModule)) as {
  default: VueConstructor<Vue & { visible: boolean | string }>
}

it('shows printer activity without a print file or display message', () => {
  const display = Vue.observable({
    message: null,
    activity: null as { phase: string; duration: number | null } | null
  })
  const tab = new StatusTab({
    beforeCreate() {
      Object.assign(this, {
        $typedState: { printer: { printer: { display_status: display } } },
        $typedGetters: { 'printer/getKlippyReady': true, 'printer/getPrinterState': 'standby' },
        $te: () => true,
        $t: () => 'Homing'
      })
    }
  })

  expect(tab.visible).toBe(false)
  display.activity = { phase: 'homing', duration: null }
  expect(tab.visible).toBeTruthy()
  display.activity = null
  expect(tab.visible).toBe(false)
  tab.$destroy()
})
