import type { GcodeCommands } from '@/store/printer/types'

export function getGenericToolChangeCommandNames(
  printer: Klipper.PrinterState,
  availableCommands: GcodeCommands
): string[] {
  if (printer.box_api?.api_version === 1 && printer.box) return []

  return Object.keys(availableCommands).filter(command => /^t\d+$/i.test(command))
}
