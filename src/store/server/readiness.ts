type KlippyStatus = Pick<Moonraker.Server.InfoResponse, 'klippy_connected' | 'klippy_state'>

// Moonraker connects the socket before it registers Klipper's endpoints.
export function printerRequests(previous: Moonraker.Server.KlippyState, current: KlippyStatus) {
  const state = current.klippy_state
  const info = current.klippy_connected && state !== 'startup' && state !== 'disconnected'

  return {
    info,
    objects: info && state === 'ready' && previous !== 'ready'
  }
}
