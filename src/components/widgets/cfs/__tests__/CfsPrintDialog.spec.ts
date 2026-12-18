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
    printerPrintStart(filename: string): Promise<unknown>
  }
}

interface CfsPrintDialogInstance extends Vue {
  filaments: Array<{ tool: number; color: string; material: string }>
  mapping: Record<number, number>
  canStart: boolean
  metadataUnavailable: boolean
  choicesFor(filament: { tool: number; color: string; material: string }): Array<{ value: number }>
  setMapping(tool: number, slot: number): void
  startPrint(): Promise<void>
}

function fixture(singleSlot = false) {
  const box = Vue.observable({
    print_mapping_version: 1,
    data_ready: true,
    loaded_slot: null as number | null,
    filament_detected: false,
    operation: null,
    boxes: [
      { address: 1, online: true, slots: [0, 1, 2, 3] },
      { address: 4, online: true, slots: [12, 13, 14, 15] }
    ],
    slots: [
      { index: 1, present: true, material: 'PLA', color: '#FF0000', external: false },
      { index: 16, present: true, material: 'PLA', color: '#FFFFFF', external: true },
      ...(!singleSlot
        ? [{ index: 14, present: true, material: 'PLA', color: '#0000FF', external: false }]
        : [])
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
  it.each([
    ['missing metadata', () => Promise.resolve(null), false],
    ['metadata with only total weight', () => Promise.resolve({ filament_weight_total: 5 }), false],
    ['metadata request failure', () => Promise.reject(new Error('Metadata unavailable')), true]
  ])('allows manual slot selection after %s', async (_case, response, unavailable) => {
    vi.spyOn(SocketActions, 'serverFilesMetadata').mockImplementation(response)
    const start = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue({})
    const { dialog } = fixture(true)
    try {
      cfsPrintDialog.filename = 'models/no-filament.gcode'
      await Vue.nextTick()
      await Promise.resolve()
      await Vue.nextTick()

      expect(dialog.filaments).toEqual([{ tool: 0, color: '', material: '' }])
      expect(dialog.metadataUnavailable).toBe(unavailable)
      expect(dialog.choicesFor(dialog.filaments[0]).map(choice => choice.value)).toEqual([1, 16])
      expect(dialog.mapping).toEqual({})
      expect(dialog.canStart).toBe(false)

      dialog.setMapping(0, 1)
      expect(dialog.canStart).toBe(true)
      await dialog.startPrint()
      expect(start).toHaveBeenCalledWith(
        'BOX_PRINT_START FILENAME="models/no-filament.gcode" MAP=0:1'
      )
    } finally {
      dialog.$destroy()
      cfsPrintDialog.filename = ''
      vi.restoreAllMocks()
    }
  })

  it('starts a file with no filament metadata through the normal print endpoint', async () => {
    vi.spyOn(SocketActions, 'serverFilesMetadata').mockResolvedValue({ slicer: 'Unknown' })
    const start = vi.spyOn(SocketActions, 'printerPrintStart').mockResolvedValue({})
    const mappedStart = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue({})
    const { dialog } = fixture()
    try {
      cfsPrintDialog.filename = 'models/benchmark.gcode'
      await Vue.nextTick()
      await Promise.resolve()
      await Vue.nextTick()

      expect(dialog.filaments).toEqual([])
      expect(dialog.canStart).toBe(true)
      await dialog.startPrint()
      expect(start).toHaveBeenCalledWith('models/benchmark.gcode')
      expect(mappedStart).not.toHaveBeenCalled()
    } finally {
      dialog.$destroy()
      cfsPrintDialog.filename = ''
      vi.restoreAllMocks()
    }
  })

  it('shows the configured external spool and waits for loaded filament before starting', async () => {
    vi.spyOn(SocketActions, 'serverFilesMetadata').mockResolvedValue({
      filament_type: 'PLA',
      filament_weights: [5]
    })
    const start = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue({})
    const { dialog, box } = fixture()
    try {
      cfsPrintDialog.filename = 'models/test.gcode'
      await Vue.nextTick()
      await Promise.resolve()
      await Vue.nextTick()

      expect(dialog.choicesFor(dialog.filaments[0]).map(choice => choice.value)).toContain(16)
      dialog.setMapping(0, 16)
      expect(dialog.canStart).toBe(false)
      await dialog.startPrint()
      expect(start).not.toHaveBeenCalled()

      box.loaded_slot = 16
      box.filament_detected = true
      expect(dialog.canStart).toBe(true)
      await dialog.startPrint()
      expect(start).toHaveBeenCalledWith('BOX_PRINT_START FILENAME="models/test.gcode" MAP=0:16')
    } finally {
      dialog.$destroy()
      cfsPrintDialog.filename = ''
      vi.restoreAllMocks()
    }
  })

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
