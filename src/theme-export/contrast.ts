export function relativeLuminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function ratio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export function contrastRatio(hexA: string, hexB: string): number {
  return ratio(relativeLuminance(hexA), relativeLuminance(hexB))
}

export type PictureLuminance = { p5: number; p95: number }

export function pictureChecks(textHex: string, { p5, p95 }: PictureLuminance, required: number) {
  const text = relativeLuminance(textHex)
  const minimum = required + 0.2
  function contrastAt(luminance: number) {
    const contrast = ratio(text, luminance)
    // Division can put an exact match one floating-point step below the limit.
    return Math.abs(contrast - minimum) <= minimum * Number.EPSILON ? minimum : contrast
  }
  return [
    { end: 'darkest 5%', contrast: contrastAt(p5), minimum },
    { end: 'brightest 5%', contrast: contrastAt(p95), minimum },
  ] as const
}

export function contrastOverPicture(textHex: string, picture: PictureLuminance, required: number) {
  const [dark, bright] = pictureChecks(textHex, picture, required)
  const worst = Math.min(dark.contrast, bright.contrast)
  return { ok: worst >= dark.minimum, worst }
}
