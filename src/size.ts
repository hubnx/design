export function isPixelSize(value: number) {
  return Number.isSafeInteger(value) && value > 0
}
