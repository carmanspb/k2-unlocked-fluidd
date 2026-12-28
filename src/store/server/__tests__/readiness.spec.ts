import { afterEach, expect, it, vi } from 'vitest'
import { SocketActions } from '@/api/socketActions'
import { actions } from '../actions'

vi.mock('@/api/socketActions', () => ({
  SocketActions: { printerInfo: vi.fn(), printerObjectsList: vi.fn(), serverInfo: vi.fn() }
}))
vi.mock('@/plugins/i18n', () => ({ default: {} }))
vi.mock('@/globals', () => ({ Globals: { KLIPPY_RETRY_DELAY: 1000 } }))
vi.mock('@/eventBus', () => ({ EventBus: {} }))

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('polls through startup and discovers objects once on ready', async () => {
  vi.useFakeTimers()
  const state = { info: { klippy_state: 'disconnected' } }
  const context = {
    state,
    dispatch: vi.fn(),
    commit: (key: string, value: typeof state.info) => {
      if (key === 'setServerInfo') state.info = value
    }
  } as unknown as Parameters<typeof actions.onServerInfo>[0]
  const update = (klippy_state: Moonraker.Server.InfoResponse['klippy_state']) =>
    actions.onServerInfo(context, {
      klippy_connected: true,
      klippy_state,
      components: []
    } as unknown as Moonraker.Server.InfoResponse)

  await update('startup')
  vi.advanceTimersByTime(1000)
  expect(SocketActions.serverInfo).toHaveBeenCalledOnce()
  expect(SocketActions.printerInfo).not.toHaveBeenCalled()
  await update('error')
  expect(SocketActions.printerInfo).toHaveBeenCalledOnce()
  expect(SocketActions.printerObjectsList).not.toHaveBeenCalled()
  await update('ready')
  await update('ready')
  expect(SocketActions.printerObjectsList).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
