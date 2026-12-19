import { describe, expect, it } from 'vitest'
import { defaultDashboardLayout } from '../state'

describe('dashboard defaults', () => {
  it('keeps print monitoring at the top of a mobile layout without duplicating cards', () => {
    const layout = defaultDashboardLayout('dashboard-xs-printer')
    const cards = Object.values(layout).flat()
    expect(cards.slice(0, 4).map(card => card.id)).toEqual([
      'printer-status-card',
      'camera-card',
      'cfs-card',
      'temperature-card'
    ])
    expect(cards.find(card => card.id === 'cfs-card')?.collapsed).toBe(true)
    expect(new Set(cards.map(card => card.id)).size).toBe(cards.length)
    expect(cards.length).toBe(
      Object.values(defaultDashboardLayout('dashboard-xl-printer')).flat().length
    )
    expect(cards.find(card => card.id === 'gcode-preview-card')?.enabled).toBe(true)
    expect(cards.find(card => card.id === 'jobs-card')?.collapsed).toBe(false)
  })

  it('matches the approved desktop card order and collapsed state', () => {
    const layout = defaultDashboardLayout('dashboard-xl-printer')
    expect(
      layout.container1.filter(card => card.enabled).map(card => [card.id, card.collapsed])
    ).toEqual([
      ['printer-status-card', false],
      ['jobs-card', true],
      ['camera-card', false],
      ['cfs-card', false],
      ['console-card', true],
      ['macros-card', true]
    ])
    expect(
      layout.container2.filter(card => card.enabled).map(card => [card.id, card.collapsed])
    ).toEqual([
      ['temperature-card', false],
      ['toolhead-card', false],
      ['outputs-card', true]
    ])
  })

  it('uses a saved default without mutating it when creating a mobile layout', () => {
    const dashboard = defaultDashboardLayout('dashboard-xl-printer')
    dashboard.container1.find(card => card.id === 'camera-card')!.enabled = false
    const layout = defaultDashboardLayout('dashboard-sm-printer', dashboard)
    expect(layout.container1.find(card => card.id === 'camera-card')?.enabled).toBe(false)
    expect(layout.container1.find(card => card.id === 'cfs-card')?.collapsed).toBe(true)
    expect(dashboard.container1.find(card => card.id === 'cfs-card')?.collapsed).toBe(false)
  })
})
