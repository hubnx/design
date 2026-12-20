import { templateFrame, templateName } from '../engine/template-source.ts'

export function parseTemplateMeta(source: string) {
  const { name, w, h } = templateFrame(source)
  const width = Number(w)
  const height = Number(h)
  if (!(width > 0 && height > 0)) throw new Error('Root <Frame> needs positive dimensions w and h')
  if (typeof name !== 'string') throw new Error('Root <Frame> needs a name')
  return { title: templateName(name), width, height }
}
