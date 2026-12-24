import { readFileSync } from 'node:fs'
import type { PlatformSize } from '@hubnx/web-parts/platform-sizes'

const reflow = readFileSync(new URL('./resize-eval.js', import.meta.url), 'utf8')

type ResizeTarget = Pick<PlatformSize, 'shape' | 'kind' | 'retired' | 'width' | 'height' | 'safe'> & { id: string }

// Gate 0 and the template tests use the same rectangular sizes and safe-area insets.
export function resizeScript(platformSizes: readonly ResizeTarget[]) {
  const sizes = platformSizes.filter(size => size.shape === 'rectangle' && size.kind !== 'profile' && !size.retired)
    .map(({ id, width, height, safe }) => [
      id, width, height,
      { left: safe.x, top: safe.y, right: width - safe.x - safe.width, bottom: height - safe.y - safe.height },
    ])
  return `const SIZES = ${JSON.stringify(sizes)}\n${reflow}`
}
