import type { CfsApiStatus, CfsPrinterStatus } from '@/components/widgets/cfs/protocol'
import { createState } from '@/store/printer/state'
import { getGenericToolChangeCommandNames } from '../tool-change-commands'

const commands = {
  T10: { help: 'Tool 10' },
  T2: { help: 'Tool 2' },
  G28: { help: 'Home' }
}

function api(apiVersion: number): CfsApiStatus {
  return {
    api_version: apiVersion,
    session_id: 'test',
    next_request_id: 'test:1',
    topology: 'test',
    backend_ready: true,
    active_request_id: null,
    capabilities: { operations: [] },
    results: []
  }
}

function box(): CfsPrinterStatus {
  return {
    data_ready: true,
    loaded_slot: null,
    boxes: [],
    slots: [],
    recovery: { blocked: false, reason: null },
    operation: null
  }
}

describe('getGenericToolChangeCommandNames', () => {
  it('hides generic tool selection when K2 Unlocked CFS API v1 and box status are available', () => {
    const { printer } = createState()
    printer.box_api = api(1)
    printer.box = box()

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual([])
    expect(Object.keys(commands)).toEqual(['T10', 'T2', 'G28'])
  })

  it('retains generic tools on a printer with no CFS objects', () => {
    const { printer } = createState()

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })

  it.each([undefined, 2])('retains generic tools when CFS API version is %s', apiVersion => {
    const { printer } = createState()
    printer.box_api = apiVersion === undefined ? undefined : api(apiVersion)
    printer.box = box()

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })

  it('retains generic tools if box status is unavailable', () => {
    const { printer } = createState()
    printer.box_api = api(1)

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })
})
