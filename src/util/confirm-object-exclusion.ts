interface ExclusionSnapshot {
  filename: string
  printStart: number
  names: string[]
  excluded: string[]
  last: boolean
}

interface ExclusionActions {
  isCurrent: () => boolean
  query: () => Promise<Moonraker.KlippyApis.ObjectsQueryResponse>
  confirm: (last: boolean) => Promise<boolean | undefined>
  cancelPrint: () => Promise<unknown>
  exclude: (name: string) => Promise<unknown>
}

// Status dialog and G-code preview share the same confirmation reservation.
let confirming = false

function snapshot(
  result: Moonraker.KlippyApis.ObjectsQueryResponse,
  name: string
): ExclusionSnapshot | undefined {
  const { print_stats: print, exclude_object: objects } = result.status
  if (
    !print ||
    (print.state !== 'printing' && print.state !== 'paused') ||
    !print.filename ||
    !Number.isFinite(result.eventtime) ||
    !Number.isFinite(print.total_duration) ||
    print.total_duration < 0 ||
    !objects ||
    !Array.isArray(objects.objects) ||
    !Array.isArray(objects.excluded_objects)
  ) {
    return
  }

  const names = [...new Set(objects.objects.map(object => object.name))].sort()
  const excluded = [...new Set(objects.excluded_objects)].sort()
  if (!names.includes(name) || excluded.includes(name)) return

  // EXCLUDE_OBJECT_START auto-adds name-only records; they do not prove that
  // every object in the job is known. Preserve ordinary exclusion in that case.
  const defined =
    objects.objects.length === names.length &&
    objects.objects.every(
      object =>
        object.name &&
        ((Array.isArray(object.center) &&
          (object.center.length === 2 || object.center.length === 3) &&
          object.center.every(Number.isFinite)) ||
          (Array.isArray(object.polygon) &&
            object.polygon.length >= 3 &&
            object.polygon.every(
              point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
            )))
    )
  return {
    filename: print.filename,
    // Klipper's total_duration includes paused time, so this is the start
    // timestamp in the same monotonic timebase as the query, not a filename guess.
    printStart: result.eventtime - print.total_duration,
    names,
    excluded,
    last: defined && names.filter(object => !excluded.includes(object)).length === 1
  }
}

function sameSnapshot(previous: ExclusionSnapshot, current: ExclusionSnapshot) {
  return (
    previous.filename === current.filename &&
    Math.abs(previous.printStart - current.printStart) < 0.001 &&
    previous.last === current.last &&
    JSON.stringify(previous.names) === JSON.stringify(current.names) &&
    JSON.stringify(previous.excluded) === JSON.stringify(current.excluded)
  )
}

export async function confirmObjectExclusion(name: string, actions: ExclusionActions) {
  if (confirming || !actions.isCurrent()) return
  confirming = true
  try {
    const id = name.toUpperCase().replace(/\s/g, '_')
    const before = snapshot(await actions.query(), id)
    if (!before || !actions.isCurrent() || !(await actions.confirm(before.last))) return

    // Requery at OK; a reconnect, new print (even same filename), newly
    // defined/excluded object or changed last-object classification invalidates
    // the previous confirmation. Never silently reinterpret it as Cancel Print.
    if (!actions.isCurrent()) return
    const current = snapshot(await actions.query(), id)
    if (!current || !sameSnapshot(before, current) || !actions.isCurrent()) return

    if (current.last) await actions.cancelPrint()
    else await actions.exclude(id)
  } catch {
    // SocketActions already surfaces RPC errors. A failed query cannot justify
    // cancellation or exclusion based on stale dashboard state.
  } finally {
    confirming = false
  }
}
