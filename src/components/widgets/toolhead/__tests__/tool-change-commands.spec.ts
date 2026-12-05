import { createState } from '@/store/printer/state'
import { getGenericToolChangeCommandNames } from '../tool-change-commands'

const commands = {
  T10: { help: 'Tool 10' },
  T2: { help: 'Tool 2' },
  G28: { help: 'Home' }
}

describe('getGenericToolChangeCommandNames', () => {
  it('hides generic tool selection when K2 Unlocked CFS API v1 and box status are available', () => {
    const { printer } = createState()
    printer.box_api = { api_version: 1 }
    printer.box = {}

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual([])
    expect(Object.keys(commands)).toEqual(['T10', 'T2', 'G28'])
  })

  it('retains generic tools on a printer with no CFS objects', () => {
    const { printer } = createState()

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })

  it.each([undefined, 2])('retains generic tools when CFS API version is %s', apiVersion => {
    const { printer } = createState()
    printer.box_api = apiVersion === undefined ? undefined : { api_version: apiVersion }
    printer.box = {}

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })

  it('retains generic tools if box status is unavailable', () => {
    const { printer } = createState()
    printer.box_api = { api_version: 1 }

    expect(getGenericToolChangeCommandNames(printer, commands)).toEqual(['T10', 'T2'])
  })
})
