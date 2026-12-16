// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import type Vue from 'vue'

describe('uploadFiles', () => {
  it('returns the destination G-code path provided by Moonraker for a UFP upload', async () => {
    const { default: FilesMixin } = await vi.importActual<{
      default: new (options: object) => Vue
    }>('../files')
    const uploads: Array<{ uid: string }> = []
    const mixin = new FilesMixin({
      beforeCreate() {
        Object.assign(this, {
          $typedState: { files: { uploads } },
          $typedDispatch: (action: string, payload: { uid: string }) => {
            if (action === 'files/updateFileUpload') uploads.push({ uid: payload.uid })
          }
        })
      }
    })
    const uploadFile = vi.fn().mockResolvedValue({
      data: { item: { root: 'gcodes', path: 'models/extracted.gcode' } }
    })
    Reflect.set(mixin, 'uploadFile', uploadFile)

    try {
      const file = new File(['archive'], 'model.ufp')
      const uploadFiles = Reflect.get(mixin, 'uploadFiles') as (
        files: File[],
        path: string,
        root: string,
        andPrint: boolean
      ) => Promise<string[]>
      const paths = await uploadFiles.call(mixin, [file], 'models', 'gcodes', false)
      expect(uploadFile).toHaveBeenCalledOnce()
      expect(paths).toEqual(['models/extracted.gcode'])
    } finally {
      mixin.$destroy()
    }
  })
})
