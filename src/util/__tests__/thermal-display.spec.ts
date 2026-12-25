import { ThermalDisplay } from '../thermal-display'

function show(display: ThermalDisplay, rows: number[], width = 20, history: object = rows) {
  const source = {
    date: rows.map(i => i * 1000),
    hotend: rows.map(i => (i === 13 ? 210 : i === 17 ? 3 : i === 23 ? NaN : 25)),
    bed: rows.map(i => (i === 15 ? 95 : 40)),
    'bed#target': rows.map(i => (i < 26 ? 0 : 60))
  }
  return Array.from(display.displaySource(source, width, history).date, t => t / 1000)
}

describe('thermal display', () => {
  const rows = Array.from({ length: 100 }, (_, i) => i)
  it('keeps aligned extrema, gap edges, setpoint changes and the newest sample', () => {
    const result = show(new ThermalDisplay(), rows)
    expect(result.length).toBeLessThan(rows.length)
    expect(result).toEqual(expect.arrayContaining([0, 13, 15, 17, 22, 23, 24, 25, 26, 99]))
    expect(result).toEqual([...new Set(result)].sort((a, b) => a - b))
  })
  it('keeps the complete data at full resolution and before layout', () => {
    const display = new ThermalDisplay()
    expect(show(display, rows, 100)).toEqual(rows)
    expect(show(display, rows, 0)).toEqual(rows)
    expect(show(display, [])).toEqual([])
  })

  it('matches a fresh projection through eviction, append, resize and history replacement', () => {
    const display = new ThermalDisplay()
    for (const width of [20, 30, 24]) {
      const next = rows.map(i => i + width)
      expect(show(display, next, width, rows)).toEqual(show(new ThermalDisplay(), next, width))
    }
    const date = rows.map(i => i * 1000)
    const values = rows.map(i => (i === 14 ? 10 : 0))
    const old = display.displaySource({ date, sensor: values }, 20, {})
    const updated = display.displaySource(
      { date, sensor: values.map((_, i) => (i === 12 ? 9 : 0)) },
      20,
      {}
    )
    expect(Array.from(old.date)).toContain(14000)
    expect(Array.from(updated.date)).toContain(12000)
  })
})
