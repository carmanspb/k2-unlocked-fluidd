import { confirmObjectExclusion } from '../confirm-object-exclusion'

type Query = Moonraker.KlippyApis.ObjectsQueryResponse

function response(names: string[] = ['A'], excluded: string[] = [], time = 100): Query {
  return {
    eventtime: time,
    status: {
      print_stats: {
        filename: 'test.gcode',
        state: 'printing',
        total_duration: time - 10,
        print_duration: time - 20,
        filament_used: 1,
        message: ''
      },
      exclude_object: {
        current_object: 'A',
        objects: names.map(name => ({
          name,
          center: [5, 5],
          polygon: [
            [0, 0],
            [5, 0],
            [5, 5]
          ]
        })),
        excluded_objects: excluded
      }
    }
  }
}

function fixture(initial = response(), current = response(['A'], [], 101)) {
  const actions = {
    isCurrent: vi.fn(() => true),
    query: vi
      .fn<() => Promise<Query>>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(current),
    confirm: vi.fn<(last: boolean) => Promise<boolean>>().mockResolvedValue(true),
    cancelPrint: vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined),
    exclude: vi.fn<(name: string) => Promise<unknown>>().mockResolvedValue(undefined)
  }
  return actions
}

describe('shared object exclusion confirmation', () => {
  it('confirms a sole defined object and invokes only ordinary print cancellation after fresh query', async () => {
    const actions = fixture()
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(true)
    expect(actions.query).toHaveBeenCalledTimes(2)
    expect(actions.cancelPrint).toHaveBeenCalledTimes(1)
    expect(actions.exclude).not.toHaveBeenCalled()
    expect(actions.query.mock.invocationCallOrder[1]).toBeLessThan(
      actions.cancelPrint.mock.invocationCallOrder[0]
    )
  })

  it('recognizes the last model after earlier exclusions, even in a paused job', async () => {
    const initial = response(['A', 'B'], ['B'])
    const current = response(['B', 'A'], ['B'], 101)
    current.status.print_stats!.state = 'paused'
    const actions = fixture(initial, current)
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(true)
    expect(actions.cancelPrint).toHaveBeenCalledTimes(1)
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it('preserves ordinary exclusion when another object remains', async () => {
    const actions = fixture(response(['A', 'B']), response(['A', 'B'], [], 101))
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(false)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).toHaveBeenCalledExactlyOnceWith('A')
  })

  it('dismisses without excluding or cancelling when the user selects Cancel', async () => {
    const actions = fixture()
    actions.confirm.mockResolvedValue(false)
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(true)
    expect(actions.query).toHaveBeenCalledTimes(1)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it.each(['center', 'polygon'] as const)(
    'accepts a single positive definition with %s',
    async property => {
      const initial = response()
      const current = response(['A'], [], 101)
      for (const answer of [initial, current]) {
        const object = answer.status.exclude_object!.objects[0]
        if (property === 'center') delete object.polygon
        else delete object.center
      }
      const actions = fixture(initial, current)
      await confirmObjectExclusion('A', actions)
      expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(true)
      expect(actions.cancelPrint).toHaveBeenCalledTimes(1)
    }
  )

  it('does not claim a name-only dynamically discovered object is the last', async () => {
    const initial = response()
    const current = response(['A'], [], 101)
    for (const answer of [initial, current]) answer.status.exclude_object!.objects = [{ name: 'A' }]
    const actions = fixture(initial, current)
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(false)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).toHaveBeenCalledExactlyOnceWith('A')
  })

  it.each<[string, (result: Query) => void]>([
    [
      'new print with same filename',
      result => {
        result.status.print_stats!.total_duration = 1
      }
    ],
    [
      'new filename',
      result => {
        result.status.print_stats!.filename = 'other.gcode'
      }
    ],
    [
      'completed print',
      result => {
        result.status.print_stats!.state = 'complete'
      }
    ],
    [
      'newly defined object',
      result => {
        result.status.exclude_object!.objects.push({ name: 'B', center: [3, 3] })
      }
    ],
    [
      'already excluded object',
      result => {
        result.status.exclude_object!.excluded_objects = ['A']
      }
    ],
    [
      'lost geometry',
      result => {
        result.status.exclude_object!.objects = [{ name: 'A' }]
      }
    ],
    [
      'unknown object set',
      result => {
        delete result.status.exclude_object
      }
    ],
    [
      'empty object set',
      result => {
        result.status.exclude_object!.objects = []
      }
    ]
  ])('does nothing on OK if the current job changed: %s', async (_, change) => {
    const current = response(['A'], [], 101)
    change(current)
    const actions = fixture(response(), current)
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(true)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it('never converts ordinary exclusion confirmation into last-object cancellation', async () => {
    const actions = fixture(response(['A', 'B']), response(['A', 'B'], ['B'], 101))
    await confirmObjectExclusion('A', actions)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(false)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it('ignores selection that is absent from the current object set', async () => {
    const actions = fixture()
    await confirmObjectExclusion('B', actions)
    expect(actions.confirm).not.toHaveBeenCalled()
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it('does not submit after connection identity changes', async () => {
    const actions = fixture()
    actions.confirm.mockImplementationOnce(async () => {
      actions.isCurrent.mockReturnValue(false)
      return true
    })
    await confirmObjectExclusion('A', actions)
    expect(actions.query).toHaveBeenCalledTimes(1)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
  })

  it('reserves the confirmation across both entry points, including pending cancellation', async () => {
    const actions = fixture()
    const duplicate = fixture()
    let release!: () => void
    actions.cancelPrint.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          release = resolve
        })
    )
    const first = confirmObjectExclusion('A', actions)
    await vi.waitFor(() => expect(actions.cancelPrint).toHaveBeenCalled())
    await confirmObjectExclusion('A', duplicate)
    expect(duplicate.query).not.toHaveBeenCalled()
    release()
    await first
    expect(actions.cancelPrint).toHaveBeenCalledTimes(1)
  })

  it('does not send commands when the fresh query fails, and releases the reservation', async () => {
    const actions = fixture()
    actions.query
      .mockReset()
      .mockResolvedValueOnce(response())
      .mockRejectedValueOnce(new Error('Disconnected'))
    await confirmObjectExclusion('A', actions)
    expect(actions.cancelPrint).not.toHaveBeenCalled()
    expect(actions.exclude).not.toHaveBeenCalled()
    const retry = fixture()
    await confirmObjectExclusion('A', retry)
    expect(retry.cancelPrint).toHaveBeenCalledTimes(1)
  })
})
