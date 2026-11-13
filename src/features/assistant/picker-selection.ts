export function applyPickerSelection(previous: Date | null, candidate: Date, confirm: boolean): Date | null {
  return confirm ? new Date(candidate) : previous;
}
