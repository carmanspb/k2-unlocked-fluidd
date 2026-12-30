// @vitest-environment jsdom
import type Vue from 'vue'

interface ExclusionView extends Vue {
  cancelObject(name: string): Promise<void>
  cancelPrint(): Promise<void>
}

const { default: StateMixin } = await vi.importActual<{
  default: new (options: object) => ExclusionView
}>('../state')
const apiModule = '../../api/socketActions'
const { SocketActions } = (await import(apiModule)) as {
  SocketActions: {
    printerObjectsQuery(
      objects: Record<string, null>
    ): Promise<Moonraker.KlippyApis.ObjectsQueryResponse>
    printerPrintCancel(): Promise<string>
    printerGcodeScript(script: string): Promise<string>
  }
}

function fixture(names: string[], agreed = true) {
  const query = vi.spyOn(SocketActions, 'printerObjectsQuery').mockImplementation(async () => ({
    eventtime: 100,
    status: {
      print_stats: {
        filename: 'job.gcode',
        total_duration: 90,
        print_duration: 80,
        filament_used: 1,
        state: 'printing',
        message: ''
      },
      exclude_object: {
        objects: names.map(name => ({ name, center: [5, 5] })),
        excluded_objects: [],
        current_object: names[0]
      }
    }
  }))
  const cancellation = vi.spyOn(SocketActions, 'printerPrintCancel').mockResolvedValue('ok')
  const exclusion = vi.spyOn(SocketActions, 'printerGcodeScript').mockResolvedValue('ok')
  const confirm = vi.fn().mockResolvedValue(agreed)
  const dispatch = vi.fn()
  const view = new StateMixin({
    beforeCreate() {
      Object.assign(this, {
        $typedState: { socket: { connectionId: 42 } },
        $typedGetters: { 'socket/getIsReady': true, 'printer/getKlippyReady': true },
        $tc: (key: string) => key,
        $confirm: confirm,
        $typedDispatch: dispatch
      })
    }
  })
  return { view, query, cancellation, exclusion, confirm, dispatch }
}

afterEach(() => vi.restoreAllMocks())

describe('native object exclusion and print cancellation', () => {
  it('uses the existing native confirmation and ordinary print cancellation lifecycle, with no exclude command', async () => {
    const { view, query, cancellation, exclusion, confirm, dispatch } = fixture(['A'])
    try {
      await view.cancelObject('A')
      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        'app.general.simple_form.msg.confirm_exclude_last_object',
        {
          title: 'app.general.label.confirm',
          color: 'card-heading',
          icon: '$error'
        }
      )
      expect(query).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenCalledWith({ print_stats: null, exclude_object: null })
      expect(cancellation).toHaveBeenCalledTimes(1)
      expect(exclusion).not.toHaveBeenCalled()
      expect(dispatch).toHaveBeenCalledExactlyOnceWith('console/onAddConsoleEntry', {
        message: 'CANCEL_PRINT',
        type: 'command'
      })
      // Existing Cancel Print button remains the same API and confirmation.
      await view.cancelPrint()
      expect(confirm).toHaveBeenLastCalledWith(
        'app.general.simple_form.msg.confirm_cancel_print',
        expect.any(Object)
      )
      expect(cancellation).toHaveBeenCalledTimes(2)
    } finally {
      view.$destroy()
    }
  })

  it('retains the ordinary exclusion confirmation and script when another object remains', async () => {
    const { view, cancellation, exclusion, confirm, dispatch } = fixture(['A', 'B'])
    try {
      await view.cancelObject('A')
      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        'app.general.simple_form.msg.confirm_exclude_object',
        expect.any(Object)
      )
      expect(cancellation).not.toHaveBeenCalled()
      expect(exclusion).toHaveBeenCalledExactlyOnceWith('EXCLUDE_OBJECT NAME=A')
      expect(dispatch).toHaveBeenCalledExactlyOnceWith('console/onAddConsoleEntry', {
        message: 'EXCLUDE_OBJECT NAME=A',
        type: 'command'
      })
    } finally {
      view.$destroy()
    }
  })

  it('dismisses last object confirmation with no printer command', async () => {
    const { view, query, cancellation, exclusion, confirm, dispatch } = fixture(['A'], false)
    try {
      await view.cancelObject('A')
      expect(confirm).toHaveBeenCalledTimes(1)
      expect(query).toHaveBeenCalledTimes(1)
      expect(cancellation).not.toHaveBeenCalled()
      expect(exclusion).not.toHaveBeenCalled()
      expect(dispatch).not.toHaveBeenCalled()
    } finally {
      view.$destroy()
    }
  })
})
