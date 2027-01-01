export const PIXELS_PER_INCH = 96

/** The most pixels a page may have. The engine draws no larger picture (its MAX_RASTER_PIXELS), so a larger page couldn’t be downloaded. */
export const MAX_PAGE_PIXELS = 8192 * 8192

export function isPixelSize(value: number) {
  return Number.isInteger(value) && value > 0
}
export function isPageSize(width: number, height: number) {
  return isPixelSize(width) && isPixelSize(height) && width * height <= MAX_PAGE_PIXELS
}
