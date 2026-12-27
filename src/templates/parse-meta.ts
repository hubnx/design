import { templateFrame, templateName } from '../engine/template-source.ts'

export function parseTemplateMeta(source: string) {
  const { name, w, h } = templateFrame(source)
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h) || !(w > 0 && h > 0)) {
    throw new Error('Root <Frame> needs positive dimensions w and h')
  }
  if (typeof name !== 'string') throw new Error('Root <Frame> needs a name')
  return { title: templateName(name), width: w, height: h }
}
