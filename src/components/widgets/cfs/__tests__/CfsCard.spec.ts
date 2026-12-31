// @vitest-environment jsdom
import { mdiPencil } from '@mdi/js'
import Vue, { type VNode, type VueConstructor } from 'vue'
import { cfsAlerts } from '@/components/widgets/cfs/protocol'
import type { CfsApiStatus, CfsMaterialPreset, CfsOperation, CfsPrinterStatus } from '../protocol'

// Load the Vue SFC in Vite's runtime. The Node-only test TS project does not
// include Fluidd's Vue instance augmentations or the browser worker types.
const cardModule = '../CfsCard.vue'
const socketModule = '../../../../api/socketActions'
const { default: CfsCard } = (await import(cardModule)) as {
  default: VueConstructor<CfsCardInstance>
}
const { SocketActions } = (await import(socketModule)) as {
  SocketActions: {
    printerGcodeScript(script: string): Promise<string>
    cfsSubmit(
      params: Moonraker.MethodParams<'printer.box.api.submit'>
    ): Promise<Moonraker.MethodResult<'printer.box.api.submit'>>
    cfsProfile(
      params: Moonraker.MethodParams<'printer.box.api.profile'>
    ): Promise<Moonraker.MethodResult<'printer.box.api.profile'>>
  }
}

interface CfsCardInstance extends Vue {
  _render(): VNode
  profileReadOnly: boolean
  profileTemperature: number | null | undefined
  supportsCfs: boolean
  filteredMaterials: (CfsMaterialPreset & { id: string })[]
  chooseMaterial(preset: CfsMaterialPreset): void
  resetProfile(): void
  profilePage: 'details' | 'material' | 'color'
  profile: { readOnly: boolean } | null
  selectedIndex: number | null
  operation: CfsOperation | null
  readingRfid: boolean
  operationSlotIndex: number | null
  operationSlotLabel: string
  spoolActivity(index: number): string | undefined
  error: string
  dismissOperation(): void
  select(index: number): void
  selectUnit(address: number): void
  submit(action: 'load' | 'unload' | 'rfid_refresh', index?: number): Promise<void>
  slotFill(index: number, online: boolean): string
  slotColor(index: number, online: boolean): string | undefined
  isLoaded(index: number): boolean
  openProfile(index: number): Promise<void>
  saveProfile(): Promise<void>
  availableSettings: { field: keyof CfsPrinterStatus }[]
  canSubmit(action: 'rfid_refresh', slot: CfsPrinterStatus['slots'][number]): boolean
  canChangeSetting(setting: { field: keyof CfsPrinterStatus }): boolean
  canOpenSettings: boolean
  settingsError: string
  refillGroups: { material: string; color: string; slots: string[] }[]
  setCfsSetting(setting: { field: keyof CfsPrinterStatus }, enabled: boolean): Promise<void>
}

function descendants(node: VNode): VNode[] {
  return [node, ...(node.componentOptions?.children ?? node.children ?? []).flatMap(descendants)]
}

function fixture() {
  const box: CfsPrinterStatus = {
    data_ready: true,
    driver_ready: true,
    runout_swap_enabled: false,
    rfid_insert_reading_enabled: true,
    loaded_slot: 15,
    runout: null,
    boxes: Array.from({ length: 4 }, (_, box) => ({
      address: box + 1,
      online: true,
      slots: Array.from({ length: 4 }, (_, slot) => box * 4 + slot),
      temp_c: 22,
      humidity_pct: 30,
      fault: null
    })),
    slots: Array.from({ length: 17 }, (_, index) => ({
      index,
      loaded: index === 15,
      present: true,
      material: 'PETG',
      color: index === 15 ? 'E0FF23' : '24A9B8',
      name: '',
      external: index === 16,
      rfid_percent: index === 15 ? 0 : null
    })),
    recovery: { blocked: false, reason: null },
    operation: null
  }
  const api: CfsApiStatus = {
    api_version: 1,
    session_id: 'test',
    next_request_id: 'test:1',
    topology: 'four-boxes',
    backend_ready: true,
    active_request_id: null,
    capabilities: { operations: ['load', 'unload', 'rfid_refresh'] },
    results: []
  }
  const printer = Vue.observable({
    box,
    box_api: api,
    filament_catalog: undefined as { presets: Record<string, CfsMaterialPreset> } | undefined
  })
  const card = new CfsCard({
    beforeCreate() {
      Object.assign(this, {
        $typedState: { printer: { printer } },
        $t: (key: string, values?: { slot: string }) => values?.slot ?? key,
        $typedGetters: {
          'socket/getIsReady': true,
          'printer/getKlippyReady': true,
          'printer/getPrinterState': 'standby',
          'printer/getPrinterSettings': { extruder: { min_extrude_temp: 170, max_temp: 300 } }
        }
      })
    }
  })
  return { card, printer, api, box }
}

afterEach(() => vi.restoreAllMocks())

describe('K2 Unlocked CFS card', () => {
  it('disables RFID refresh across all boxes until filament is unloaded', () => {
    const { card, box } = fixture()
    for (const loaded of [0, 15, 16]) {
      box.loaded_slot = loaded
      for (const slot of box.slots.slice(0, 16)) {
        expect(card.canSubmit('rfid_refresh', slot)).toBe(false)
      }
    }
    box.loaded_slot = null
    expect(card.canSubmit('rfid_refresh', box.slots[0])).toBe(true)
    card.$destroy()
  })

  it('shrinks the colored winding with remaining filament and handles unknown or stale readings', () => {
    const { card, box } = fixture()
    const slot = box.slots[15]
    for (const [percent, fill] of [
      [0, '35%'],
      [50, '50%'],
      [100, '65%'],
      [-10, '35%'],
      [150, '65%'],
      [null, '65%'],
      [undefined, '65%'],
      [NaN, '65%']
    ] as const) {
      slot.rfid_percent = percent
      expect(card.slotFill(15, true)).toBe(fill)
    }
    slot.rfid_percent = 0
    expect(card.slotFill(15, false)).toBe('65%')
    box.data_ready = false
    expect(card.slotFill(15, true)).toBe('65%')
    box.data_ready = true
    slot.present = false
    expect(card.slotFill(15, true)).toBe('65%')
    card.$destroy()
  })

  it('renders RFID beside the material type and keeps pencil buttons below all spools', () => {
    const { card, box } = fixture()
    card.selectUnit(4)
    Object.assign(box.slots[15], { material: 'PLA', name: 'Hyper PLA', rfid_percent: 0 })
    Object.assign(box.slots[16], { material: 'PLA', name: 'Hyper PLA', rfid_identified: true })
    const nodes = descendants(card._render())
    const materials = nodes.filter(node => node.data?.staticClass === 'cfs-material')
    expect(materials).toHaveLength(5)
    const identified = materials.filter(node =>
      descendants(node).some(child =>
        /cfs-?rfid-?icon/i.test(child.componentOptions?.tag ?? child.tag ?? '')
      )
    )
    expect(identified).toHaveLength(2)
    for (const node of identified) {
      expect(
        descendants(node)
          .map(child => child.text ?? '')
          .join('')
          .trim()
      ).toBe('PLA')
    }
    expect(nodes.filter(node => node.text?.trim() === mdiPencil)).toHaveLength(5)
    card.$destroy()
  })

  it('shows refills in slot order for matching material and color on online CFS units', () => {
    const { card, box } = fixture()
    for (const slot of box.slots) slot.present = false
    box.boxes[2].online = false

    const spools: [number, string, string][] = [
      [0, 'PETG', '#AABBCC'],
      [1, 'PETG', 'invalid'],
      [2, 'PLA', 'AABBCC'],
      [3, 'PETG', '112233'],
      [4, 'petg', 'aabbcc'],
      [6, 'PETG', '112233'],
      [8, 'PETG', 'AABBCC'],
      [16, 'PETG', 'AABBCC']
    ]
    for (const [index, material, color] of spools) {
      Object.assign(box.slots[index], { present: true, material, color })
    }
    box.boxes.reverse()

    expect(card.refillGroups).toEqual([
      { material: 'PETG', color: '#AABBCC', slots: ['1A', '2A'] },
      { material: 'PETG', color: '#112233', slots: ['1D', '2C'] }
    ])
    card.$destroy()
  })

  it.each(['printing', 'paused'])(
    'shows the active refill chain from an empty source while %s',
    state => {
      const { card, box } = fixture()
      Object.defineProperty(card, 'printerState', { value: state })
      for (const slot of box.slots) slot.present = false
      Object.assign(box.slots[1], { material: '', color: '' })
      Object.assign(box.slots[3], { present: true, material: 'PLA', color: 'C12E1F' })
      box.runout = { loaded_slot: 1, chain: [3] }

      expect(card.refillGroups).toEqual([
        { material: 'PLA', color: '#C12E1F', slots: ['1B', '1D'] }
      ])
      expect(card.slotColor(1, true)).toBeUndefined()
      expect(box.slots[1].present).toBe(false)
      expect(card.canOpenSettings).toBe(false)
      card.$destroy()
    }
  )

  it('preserves firmware candidate order and unrelated physical refill groups', () => {
    const { card, box } = fixture()
    Object.defineProperty(card, 'printerState', { value: 'printing' })
    for (const slot of box.slots) slot.present = false
    const spools: [number, string, string][] = [
      [0, 'PLA', '#00FF00'],
      [1, 'PLA', '#00FF00'],
      [3, 'PLA', '#C12E1F'],
      [4, 'pla', 'c12e1f'],
      [6, 'PETG', '#AABBCC'],
      [7, 'PETG', '#AABBCC']
    ]
    for (const [index, material, color] of spools) {
      Object.assign(box.slots[index], { present: true, material, color })
    }
    box.runout = { loaded_slot: 1, chain: [4, 3] }

    expect(card.refillGroups).toEqual([
      { material: 'PLA', color: '#00FF00', slots: ['1A', '1B'] },
      { material: 'PLA', color: '#C12E1F', slots: ['1B', '2A', '1D'] },
      { material: 'PETG', color: '#AABBCC', slots: ['2C', '2D'] }
    ])
    expect(card.slotColor(1, true)).toBe('#00FF00')
    expect(box.loaded_slot).toBe(15)
    card.$destroy()
  })

  it.each([
    ['standby', true, 1, [3, 4]],
    ['printing', false, 1, [3, 4]],
    ['printing', true, 1, []],
    ['printing', true, 99, [3, 4]],
    ['printing', true, 1, [1, 3]],
    ['printing', true, 1, [3, 3]],
    ['printing', true, 1, [3, 8]],
    ['printing', true, 1, [3, 5]],
    ['printing', true, 1, [3, 16]]
  ] as const)(
    'keeps physical groups for an unavailable or invalid chain (%s, %s, %s, %s)',
    (state, ready, source, chain) => {
      const { card, box } = fixture()
      Object.defineProperty(card, 'printerState', { value: state })
      for (const slot of box.slots) slot.present = false
      for (const index of [3, 4, 8, 16]) {
        Object.assign(box.slots[index], { present: true, material: 'PLA', color: '#C12E1F' })
      }
      Object.assign(box.slots[5], { present: true, material: 'PETG', color: '#AABBCC' })
      box.boxes[2].online = false
      box.data_ready = ready
      box.runout = { loaded_slot: source, chain: [...chain] }

      expect(card.refillGroups).toEqual([
        { material: 'PLA', color: '#C12E1F', slots: ['1D', '2A'] }
      ])
      card.$destroy()
    }
  )

  it('disables the CFS settings gear during printing and pauses', () => {
    for (const state of ['printing', 'paused']) {
      const { card } = fixture()
      Object.defineProperty(card, 'printerState', { value: state })
      expect(card.canOpenSettings).toBe(false)
      card.$destroy()
    }
  })

  it('locks RFID controls across units until the last automatic read ends', async () => {
    const { card, box } = fixture()
    const request = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue('ok')
    box.rfid_startup_reading_enabled = true
    const [refill, insertion, startup] = card.availableSettings
    const setReading = (index: number, reading: boolean) => {
      box.slots.splice(index, 1, { ...box.slots[index], rfid_reading: reading })
    }
    box.loaded_slot = null
    setReading(0, true)
    setReading(15, true)
    expect(card.canOpenSettings).toBe(false)
    expect(card.canChangeSetting(refill)).toBe(true)
    for (const setting of [insertion, startup]) {
      expect(card.canChangeSetting(setting)).toBe(false)
      await card.setCfsSetting(setting, false)
    }
    expect(request).not.toHaveBeenCalled()
    for (const slot of box.slots.slice(0, 16)) {
      expect(card.canSubmit('rfid_refresh', slot)).toBe(false)
    }
    setReading(0, false)
    expect(card.canOpenSettings).toBe(false)
    expect(card.canSubmit('rfid_refresh', box.slots[0])).toBe(false)
    expect(card.canChangeSetting(startup)).toBe(false)
    setReading(15, false)
    expect(card.canOpenSettings).toBe(true)
    expect(card.canSubmit('rfid_refresh', box.slots[0])).toBe(true)
    expect(card.canChangeSetting(insertion)).toBe(true)
    expect(card.canChangeSetting(startup)).toBe(true)
    card.$destroy()
  })

  it('changes supported CFS settings using printer status and reports rejected writes', async () => {
    const { card, api, box } = fixture()
    const request = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue('ok')
    const [refill, insertion] = card.availableSettings
    expect(card.availableSettings.map(setting => setting.field)).toEqual([
      'runout_swap_enabled',
      'rfid_insert_reading_enabled'
    ])

    api.active_request_id = 'test:1'
    await card.setCfsSetting(refill, true)
    expect(request).not.toHaveBeenCalled()

    api.active_request_id = null
    await card.setCfsSetting(refill, true)
    expect(request).toHaveBeenLastCalledWith('_BOX_SET_RUNOUT_SWAP ENABLE=1')
    expect(box.runout_swap_enabled).toBe(false)

    request.mockRejectedValueOnce(new Error('Printer rejected the change'))
    await card.setCfsSetting(insertion, false)
    expect(request).toHaveBeenLastCalledWith('_BOX_SET_RFID_INSERT_READING ENABLE=0')
    expect(card.settingsError).toContain('Settings.SaveFailed')
    expect(box.rfid_insert_reading_enabled).toBe(true)
    card.$destroy()
  })

  it('requires API v1 and starts without a selected spool', () => {
    const { card, api } = fixture()
    expect(card.supportsCfs).toBe(true)
    expect(card.selectedIndex).toBeNull()
    api.api_version = 2
    expect(card.supportsCfs).toBe(false)
    card.$destroy()
  })

  it('tracks the RFID request slot independently of the selection and scan phase', () => {
    const { card, api } = fixture()
    card.selectUnit(1)
    card.select(0)
    api.active_request_id = 'test:1'
    api.results.push({
      request_id: 'test:1',
      request: { operation: 'rfid_refresh', slot: 15, topology: api.topology },
      state: 'accepted',
      terminal: false,
      cancel_requested: false,
      uncertain: false,
      progress: null,
      error: null
    })
    const operation = api.results[0]
    expect(card.operationSlotLabel).toBe('4D')
    expect(card.readingRfid).toBe(false)
    operation.state = 'running'
    expect(card.canOpenSettings).toBe(false)
    expect(card.readingRfid).toBe(true)
    expect(card.operationSlotIndex).toBe(15)
    expect(card.selectedIndex).toBe(0)
    operation.cancel_requested = true
    expect(card.readingRfid).toBe(true)
    operation.state = 'resolving_metadata'
    expect(card.readingRfid).toBe(false)
    expect(card.operationSlotLabel).toBe('4D')
    api.topology = 'updated'
    expect(card.operationSlotIndex).toBeNull()
    card.$destroy()
  })

  it('animates simultaneous startup reads and a later insertion without a request', () => {
    const { card, box } = fixture()
    box.data_ready = false
    box.slots[0].rfid_reading = true
    box.slots[1].rfid_reading = true
    expect(card.spoolActivity(0)).toBe('cfs-spool-feeding')
    expect(card.spoolActivity(1)).toBe('cfs-spool-feeding')
    expect(card.spoolActivity(2)).toBeUndefined()
    box.data_ready = true
    box.slots[0].rfid_reading = false
    box.slots[1].rfid_reading = false
    box.slots[15].rfid_reading = true
    expect(card.spoolActivity(0)).toBeUndefined()
    expect(card.spoolActivity(15)).toBe('cfs-spool-feeding')
    box.slots[15].rfid_reading = false
    expect(card.spoolActivity(15)).toBeUndefined()
    card.$destroy()
  })

  it('follows the driver during a tool change without an API request', () => {
    const { card, box } = fixture()
    box.operation = {
      state: 'running',
      message: null,
      source: 0,
      target: 15,
      steps: [{ name: 'unload', state: 'active' }]
    }
    expect(card.spoolActivity(0)).toBe('cfs-spool-retracting')
    expect(card.spoolActivity(15)).toBeUndefined()
    box.operation.steps = [{ name: 'load', state: 'active' }]
    expect(card.spoolActivity(0)).toBeUndefined()
    expect(card.spoolActivity(15)).toBe('cfs-spool-feeding')
    box.operation.steps = [{ name: 'purge', state: 'active' }]
    expect(card.spoolActivity(15)).toBe('cfs-spool-feeding')
    box.operation.state = 'failed'
    expect(card.spoolActivity(15)).toBeUndefined()
    box.operation.state = 'running'
    box.operation.target = null
    expect(card.spoolActivity(15)).toBeUndefined()
    card.$destroy()
  })

  it('floats temporary CFS messages together and keeps persistent faults inline', () => {
    const { card, box, api } = fixture()
    Object.assign(card, { $vuetify: { breakpoint: { xsOnly: false } } })
    const count = (tag: string) =>
      descendants(card._render()).filter(node =>
        (node.componentOptions?.tag ?? node.tag ?? '').toLowerCase().replace(/-/g, '').endsWith(tag)
      ).length
    box.data_ready = false
    expect(count('vsnackbar')).toBe(1)
    expect(count('valert')).toBe(0)
    box.data_ready = true
    box.operation = { state: 'running', message: 'Loading filament' }
    card.error = 'Temporary failure'
    expect(count('vsnackbar')).toBe(1)
    expect(count('valert')).toBe(0)
    card.error = ''
    box.operation = null
    api.results.push({
      request_id: 'test:1',
      request: { operation: 'load', slot: 0, topology: api.topology },
      state: 'running',
      terminal: false,
      cancel_requested: false,
      uncertain: false,
      progress: null,
      error: null
    })
    expect(count('vsnackbar')).toBe(1)
    expect(count('valert')).toBe(0)
    box.recovery.blocked = true
    box.boxes.forEach(unit => {
      unit.fault = { title: 'Jam', message: 'Check path' }
    })
    expect(count('valert')).toBe(0)
    box.boxes[1].fault = { title: 'Check feed', message: 'Check spool', category: 'advisory' }
    const notices = cfsAlerts(box)
    expect(notices.map(item => item.address)).toEqual([null, 1, 2, 3, 4])
    expect(notices.map(item => item.type)).toEqual(['error', 'error', 'warning', 'error', 'error'])
    box.recovery.blocked = false
    box.boxes.forEach(unit => {
      unit.fault = null
    })
    expect(cfsAlerts(box)).toEqual([])
    expect(cfsAlerts(undefined)).toEqual([])
    card.$destroy()
  })

  it('animates the spool that is feeding or retracting during a filament change', () => {
    const { card, api } = fixture()
    api.active_request_id = 'test:1'
    api.results.push({
      request_id: 'test:1',
      request: { operation: 'load', slot: 15, topology: api.topology },
      state: 'running',
      terminal: false,
      cancel_requested: false,
      uncertain: false,
      progress: {
        message: null,
        state: 'running',
        source: 0,
        steps: [{ name: 'heat', state: 'active' }]
      },
      error: null
    })
    const operation = api.results[0]
    expect(card.spoolActivity(15)).toBe('cfs-spool-active')
    expect(card.spoolActivity(0)).toBeUndefined()

    operation.progress!.steps = [{ name: 'unload', state: 'active' }]
    expect(card.spoolActivity(0)).toBe('cfs-spool-retracting')
    expect(card.spoolActivity(15)).toBeUndefined()
    expect(card.operationSlotLabel).toBe('1A')

    operation.progress!.steps = [{ name: 'load', state: 'active' }]
    expect(card.spoolActivity(15)).toBe('cfs-spool-feeding')
    expect(card.spoolActivity(0)).toBeUndefined()
    expect(card.operationSlotLabel).toBe('4D')

    operation.request = { operation: 'unload', slot: 'external', topology: api.topology }
    operation.progress = {
      message: null,
      state: 'running',
      source: 16,
      steps: [{ name: 'pull', state: 'active' }]
    }
    expect(card.spoolActivity(16)).toBe('cfs-spool-active')

    operation.state = 'waiting_for_user'
    operation.terminal = true
    expect(card.spoolActivity(16)).toBeUndefined()
    card.$destroy()
  })

  it('expires completed notices after five seconds and errors after thirty', async () => {
    vi.useFakeTimers()
    const { card, api } = fixture()
    try {
      const operation: CfsOperation = {
        request_id: 'test:1',
        request: { operation: 'unload' },
        state: 'succeeded',
        terminal: true,
        cancel_requested: false,
        uncertain: false,
        progress: null,
        error: null
      }
      api.results.push(operation)
      await Vue.nextTick()
      expect(card.operation?.state).toBe('succeeded')
      vi.advanceTimersByTime(4_999)
      expect(card.operation).not.toBeNull()
      vi.advanceTimersByTime(1)
      expect(card.operation).toBeNull()

      api.results.push({
        ...operation,
        request_id: 'test:2',
        state: 'failed',
        error: { code: 'test', message: 'Failed' }
      })
      await Vue.nextTick()
      expect(card.operation?.state).toBe('failed')
      vi.advanceTimersByTime(29_999)
      expect(card.operation).not.toBeNull()
      vi.advanceTimersByTime(1)
      expect(card.operation).toBeNull()

      card.error = 'Local error'
      await Vue.nextTick()
      vi.advanceTimersByTime(30_000)
      expect(card.error).toBe('')
    } finally {
      card.$destroy()
      vi.useRealTimers()
    }
  })

  it('refreshes the actual slot in box four without changing the selected source', async () => {
    const { card, box } = fixture()
    box.loaded_slot = null
    const emit = vi.spyOn(SocketActions, 'cfsSubmit').mockResolvedValue({
      ok: false,
      api_version: 1,
      error: { code: 'test', message: 'Mock response' }
    })

    await card.submit('rfid_refresh', 15)

    expect(emit).toHaveBeenCalledWith({
      request: {
        api_version: 1,
        request_id: 'test:1',
        topology: 'four-boxes',
        operation: 'rfid_refresh',
        slot: 15
      }
    })
    expect(card.selectedIndex).toBeNull()
    expect(card.slotColor(15, true)).toBe('#E0FF23')
    expect(card.slotColor(15, false)).toBeUndefined()
    box.loaded_slot = 15
    expect(card.isLoaded(15)).toBe(true)
    expect(card.isLoaded(16)).toBe(false)
    card.$destroy()
  })

  it.each([false, true])(
    'keeps external-only spool actions available when loaded is %s',
    loaded => {
      const { card, box } = fixture()
      box.boxes = []
      box.slots = box.slots.filter(slot => slot.external)
      box.slots[0].loaded = loaded
      box.loaded_slot = loaded ? 16 : null
      card.select(16)

      const nodes = descendants(card._render())
      const button = (action: string) =>
        nodes.find(node =>
          node.componentOptions?.children?.some(
            child => child.text?.trim() === 'app.cfs.Actions.' + action
          )
        )
      expect(button('load')?.componentOptions?.propsData).toMatchObject({ disabled: loaded })
      expect(button('unload')?.componentOptions?.propsData).toMatchObject({ disabled: !loaded })
      expect(nodes.some(node => node.data?.staticClass?.includes('cfs-readings'))).toBe(false)
      card.$destroy()
    }
  )

  it('routes Load and Unload to the selected physical slot across CFS units', async () => {
    const { card, box } = fixture()
    const emit = vi.spyOn(SocketActions, 'cfsSubmit').mockResolvedValue({
      ok: false,
      api_version: 1,
      error: { code: 'fixture', message: 'Simulated response' }
    })
    box.loaded_slot = 15
    card.select(15)
    card.selectUnit(2)
    await card.submit('unload')
    expect(emit).not.toHaveBeenCalled()

    card.select(5)
    await card.submit('load')
    expect(emit).toHaveBeenLastCalledWith({
      request: expect.objectContaining({ operation: 'load', slot: 5 })
    })

    card.selectUnit(4)
    card.select(15)
    await card.submit('unload')
    expect(emit).toHaveBeenLastCalledWith({
      request: expect.objectContaining({ operation: 'unload', slot: 15 })
    })
    card.$destroy()
  })

  it('does not use a slot selected under a previous topology or a hidden box', async () => {
    const { card, api } = fixture()
    const emit = vi.spyOn(SocketActions, 'cfsSubmit')
    card.select(12)
    card.selectUnit(2)
    expect(card.selectedIndex).toBeNull()
    await card.submit('load')
    card.select(12)
    expect(card.selectedIndex).toBe(12)
    api.topology = 'reconnected'
    await card.submit('load')
    expect(emit).not.toHaveBeenCalled()
    card.$destroy()
  })

  it('uses the catalog in the existing picker and saves its temperature on the external spool', async () => {
    const { card, printer, api } = fixture()
    expect(card.filteredMaterials.map(preset => preset.material)).toEqual([
      'ABS',
      'ASA',
      'PETG',
      'PLA'
    ])
    api.capabilities.profile_write = ['target_temp']
    printer.filament_catalog = {
      presets: {
        'rfid-01001': { material: 'PLA', name: 'Hyper PLA', brand: 'Creality', target_temp: 215 },
        'rfid-00017': { material: 'PPS', name: 'Generic PPS', target_temp: 335 }
      }
    }
    const emit = vi.spyOn(SocketActions, 'cfsProfile').mockResolvedValue({
      ok: true,
      slot: 'external',
      topology: 'four-boxes',
      revision: 'revision-1',
      profile: { material: 'PLA', color: 'E0FF23', brand: '', name: '', target_temperature: 220 }
    })
    await card.openProfile(16)
    expect(card.filteredMaterials.map(preset => preset.name)).toEqual(['Hyper PLA'])
    expect(card.profileTemperature).toBe(220)
    card.chooseMaterial(card.filteredMaterials[0])
    expect(card.profileTemperature).toBe(215)
    await card.saveProfile()
    expect(emit).toHaveBeenLastCalledWith({
      request: {
        api_version: 1,
        slot: 'external',
        topology: 'four-boxes',
        if_revision: 'revision-1',
        changes: {
          material: 'PLA',
          color: 'E0FF23',
          name: 'Hyper PLA',
          brand: 'Creality',
          target_temp: 215
        }
      }
    })
    await card.openProfile(16)
    card.resetProfile()
    card.chooseMaterial(card.filteredMaterials[0])
    expect(card.profileTemperature).toBe(215)
    card.chooseMaterial({ name: 'Other PLA', material: 'PLA', target_temp: 225 })
    expect(card.profileTemperature).toBe(225)
    card.$destroy()
  })

  it('reads RFID without writing it and saves a manual spool profile by revision', async () => {
    const { card, box } = fixture()
    const profile = { material: 'PETG', color: 'E0FF23', brand: '', name: '' }
    const emit = vi.spyOn(SocketActions, 'cfsProfile').mockImplementation(async ({ request }) => ({
      ok: true,
      slot: request.slot,
      topology: 'four-boxes',
      revision: 'revision-1',
      profile
    }))

    box.slots[16].rfid_identified = true
    await card.openProfile(16)
    card.profilePage = 'color'
    card.profile = null
    emit.mockClear()

    await card.openProfile(15)
    expect(card.profilePage).toBe('details')
    expect(card.profile).toMatchObject({ readOnly: true })
    await card.saveProfile()
    expect(emit).toHaveBeenCalledTimes(1)

    await card.openProfile(16)
    Vue.set(box, 'print_locked_slots', [16])
    expect(card.profileReadOnly).toBe(true)
    await card.saveProfile()
    expect(emit).toHaveBeenCalledTimes(2)
    Vue.set(box, 'print_locked_slots', [15])
    expect(card.profileReadOnly).toBe(false)
    await card.saveProfile()
    expect(emit).toHaveBeenLastCalledWith({
      request: {
        api_version: 1,
        slot: 'external',
        topology: 'four-boxes',
        if_revision: 'revision-1',
        changes: { ...profile, target_temp: undefined }
      }
    })
    card.$destroy()
  })
})
