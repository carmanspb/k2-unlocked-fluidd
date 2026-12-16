// @vitest-environment jsdom
import Vue, { type VueConstructor } from 'vue'
import { cfsPrintDialog } from '@/util/cfs-print-dialog'

const dialogModule = '../CfsPrintDialog.vue'
const socketModule = '../../../../api/socketActions'
const { default: CfsPrintDialog } = (await import(dialogModule)) as {
  default: VueConstructor<CfsPrintDialogInstance>
}
const { SocketActions } = (await import(socketModule)) as {
  SocketActions: {
    serverFilesMetadata(filename: string): Promise<unknown>
    printerGcodeScript(script: string): Promise<unknown>
  }
}

interface CfsPrintDialogInstance extends Vue {
  mapping: Record<number, number>
  canStart: boolean
  startPrint(): Promise<void>
}

function fixture() {
  const box = Vue.observable({
    print_mapping_version: 1,
    data_ready: true,
    loaded_slot: null,
    filament_detected: false,
    operation: null,
    boxes: [
      { address: 1, online: true, slots: [0, 1, 2, 3] },
      { address: 4, online: true, slots: [12, 13, 14, 15] }
    ],
    slots: [
      { index: 1, present: true, material: 'PLA', color: '#FF0000', external: false },
      { index: 14, present: true, material: 'PLA', color: '#0000FF', external: false }
    ]
  })
  const printer = Vue.observable({
    box,
    box_api: { backend_ready: true, active_request_id: null }
  })
  const getters = Vue.observable({
    'printer/getKlippyReady': true,
    'printer/getPrinterState': 'standby'
  })
  const dialog = new CfsPrintDialog({
    beforeCreate() {
      Object.assign(this, {
        $typedState: { printer: { printer } },
        $typedGetters: getters,
        $t: (key: string) => key,
        $route: { name: 'home' }
      })
    }
  })
  return { dialog, box, getters }
}

describe('CFS print dialog', () => {
  it('suggests slots across units and starts with one native mapping command', async () => {
    const metadata = vi.spyOn(SocketActions, 'serverFilesMetadata').mockResolvedValue({
      filament_colors: ['#FF0000', '#0000FF'],
      filament_type: 'PLA;PLA',
      filament_weights: [5, 4]
    })
    const start = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue({})
    const { dialog, box, getters } = fixture()
    try {
      cfsPrintDialog.filename = 'models/test.gcode'
      await Vue.nextTick()
      await Promise.resolve()
      await Vue.nextTick()
      expect(metadata).toHaveBeenCalledWith('models/test.gcode')
      expect(dialog.mapping).toEqual({ 0: 1, 1: 14 })
      expect(dialog.canStart).toBe(true)
      getters['printer/getPrinterState'] = 'printing'
      await Vue.nextTick()
      expect(dialog.canStart).toBe(false)
      await dialog.startPrint()
      expect(start).not.toHaveBeenCalled()
      getters['printer/getPrinterState'] = 'standby'
      getters['printer/getKlippyReady'] = false
      await Vue.nextTick()
      expect(dialog.canStart).toBe(false)
      getters['printer/getKlippyReady'] = true
      box.boxes[1].online = false
      await Vue.nextTick()
      expect(dialog.canStart).toBe(false)
      box.boxes[1].online = true
      await Vue.nextTick()
      await dialog.startPrint()
      expect(start).toHaveBeenCalledWith(
        'BOX_PRINT_START FILENAME="models/test.gcode" MAP=0:1,1:14'
      )
      expect(cfsPrintDialog.filename).toBe('')
    } finally {
      dialog.$destroy()
      cfsPrintDialog.filename = ''
      vi.restoreAllMocks()
    }
  })
})
