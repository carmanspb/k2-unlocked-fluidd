import { printerRequests } from '../readiness'

it('defers printer requests until the endpoints are registered', () => {
  const startup = { klippy_connected: true, klippy_state: 'startup' } as const
  expect(printerRequests('disconnected', startup)).toEqual({ info: false, objects: false })
  expect(printerRequests('startup', startup)).toEqual({ info: false, objects: false })
})

it('preserves diagnostics without subscribing on error or shutdown', () => {
  for (const state of ['error', 'shutdown'] as const) {
    expect(printerRequests('startup', { klippy_connected: true, klippy_state: state })).toEqual({
      info: true,
      objects: false
    })
  }
})

it('discovers objects on each transition to ready', () => {
  const ready = { klippy_connected: true, klippy_state: 'ready' } as const
  expect(printerRequests('startup', ready)).toEqual({ info: true, objects: true })
  expect(printerRequests('ready', ready).objects).toBe(false)
  expect(printerRequests('disconnected', ready).objects).toBe(true)
  expect(printerRequests('startup', { ...ready, klippy_connected: false }).objects).toBe(false)
})
