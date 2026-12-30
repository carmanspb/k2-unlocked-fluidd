import { cfsAlerts, type CfsPrinterStatus } from '../protocol'

// Same external-only state as a live T0 -> T1 manual spool change. The backend
// reports a waiting operation and a blocked resume, not a hardware failure.
function plannedChange(cfsCount = 0): CfsPrinterStatus {
  const target = cfsCount * 4
  return {
    data_ready: true,
    loaded_slot: null,
    boxes: Array.from({ length: cfsCount }, (_, index) => ({
      address: index + 1,
      online: true,
      slots: Array.from({ length: 4 }, (_, slot) => index * 4 + slot),
      temp_c: null,
      humidity_pct: null,
      fault: null
    })),
    slots: Array.from({ length: target + 1 }, (_, index) => ({
      index,
      present: true,
      loaded: false,
      material: 'PLA',
      color: '',
      name: '',
      external: index === target
    })),
    recovery: {
      blocked: true,
      automatic: true,
      target,
      step: 'attendance',
      reason: 'Change the spool for T1'
    },
    filament_prompt: { kind: 'change', start: false },
    operation: {
      state: 'waiting',
      message:
        'Change the spool for T1. Remove the old filament, insert the new filament, then resume.',
      source: null,
      target,
      target_tool: 1,
      steps: [
        { name: 'cut', state: 'done' },
        { name: 'insert', state: 'active' }
      ]
    }
  }
}

describe('CFS dashboard alerts', () => {
  it.each([0, 1, 2, 4])('omits only the planned external change alert with %i CFS units', count => {
    const box = plannedChange(count)
    expect(cfsAlerts(box)).toEqual([])
    // Presenting a normal prompt must not clear the recovery gate or progress.
    expect(box.recovery.blocked).toBe(true)
    expect(box.operation?.state).toBe('waiting')
    expect(box.filament_prompt?.kind).toBe('change')
  })

  it('preserves independent faults of installed units during an external change', () => {
    const box = plannedChange(2)
    box.boxes[0].fault = { title: 'Jam', message: 'Check path' }
    box.boxes[1].fault = { title: 'Check feed', message: 'Check spool', category: 'advisory' }
    expect(cfsAlerts(box)).toEqual([
      { address: 1, title: 'Jam', message: 'Check path', type: 'error' },
      { address: 2, title: 'Check feed', message: 'Check spool', type: 'warning' }
    ])
  })

  it.each<[string, (box: CfsPrinterStatus) => void]>([
    [
      'stale CFS status',
      box => {
        box.data_ready = false
      }
    ],
    [
      'incomplete retry',
      box => {
        box.recovery.reason = 'The external spool change is incomplete'
      }
    ],
    [
      'runout',
      box => {
        box.recovery.reason = 'The External spool has no filament'
      }
    ],
    [
      'other recovery reason',
      box => {
        box.recovery.reason = 'CFS recovery is incomplete'
      }
    ],
    [
      'wrong tool reason',
      box => {
        box.recovery.reason = 'Change the spool for T2'
      }
    ],
    [
      'unspecified target tool',
      box => {
        if (box.operation) delete box.operation.target_tool
      }
    ],
    [
      'noninteger tool',
      box => {
        if (box.operation) box.operation.target_tool = 1.5
      }
    ],
    [
      'negative tool',
      box => {
        if (box.operation) box.operation.target_tool = -1
      }
    ],
    [
      'physical CFS slot',
      box => {
        box.slots[box.slots.length - 1]!.external = false
      }
    ],
    [
      'missing target slot',
      box => {
        box.slots.pop()
      }
    ],
    [
      'different operation target',
      box => {
        if (box.operation) box.operation.target = 0
      }
    ],
    [
      'different recovery target',
      box => {
        box.recovery.target = 0
      }
    ],
    [
      'missing automatic flag',
      box => {
        delete box.recovery.automatic
      }
    ],
    [
      'nonautomatic recovery',
      box => {
        box.recovery.automatic = false
      }
    ],
    [
      'other recovery step',
      box => {
        box.recovery.step = 'load'
      }
    ],
    [
      'no prompt',
      box => {
        box.filament_prompt = null
      }
    ],
    [
      'startup prompt',
      box => {
        if (box.filament_prompt) box.filament_prompt.start = true
      }
    ],
    [
      'insert prompt',
      box => {
        if (box.filament_prompt) box.filament_prompt.kind = 'insert'
      }
    ],
    [
      'failed operation',
      box => {
        if (box.operation) box.operation.state = 'failed'
      }
    ],
    [
      'missing operation',
      box => {
        box.operation = null
      }
    ]
  ])('preserves recovery errors for %s', (_, mutate) => {
    const box = plannedChange(1)
    mutate(box)
    expect(cfsAlerts(box)).toEqual([
      { address: null, title: '', message: box.recovery.reason, type: 'error' }
    ])
  })

  it('clears the planned exception immediately if the prompt disappears', () => {
    const box = plannedChange()
    expect(cfsAlerts(box)).toEqual([])
    box.filament_prompt = null
    expect(cfsAlerts(box)).toHaveLength(1)
    box.recovery.blocked = false
    expect(cfsAlerts(box)).toEqual([])
  })
})
