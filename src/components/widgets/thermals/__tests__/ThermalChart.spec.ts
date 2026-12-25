// @vitest-environment jsdom
import type { ChartDataSource } from '@/store/charts/types'

const chartModule = '../ThermalChart.vue'
const { default: ThermalChart } = await import(chartModule)

it('keeps every sample frozen when zooming paused thermal history', () => {
  const date = Float64Array.from({ length: 1200 }, (_, i) => i * 1000)
  const heater = new Float64Array(1200).fill(200)
  const setOption = vi.fn()
  const vm = {
    ...ThermalChart.options.methods,
    chart: { setOption, getWidth: () => 400 },
    paused: false,
    zoomed: false,
    smoothedChartData: { date, heater },
    renderFrame: null,
    renderTimer: null
  }
  vm.togglePause()
  date[0] = 9000
  heater[0] = 220
  vm.onZoom({ batch: [{ start: 1, end: 10 }] })
  const source: ChartDataSource = setOption.mock.lastCall?.[0].dataset.source
  expect(source.date).toHaveLength(1200)
  expect(source.date[0]).toBe(0)
  expect(source.heater[0]).toBe(200)
  expect(vm.paused).toBe(true)
  expect(vm.renderFrame).toBeNull()
  vm.onDataChange = vi.fn()
  vm.togglePause()
  expect(vm.onDataChange).toHaveBeenCalledOnce()
})
