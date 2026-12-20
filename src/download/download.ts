import { isRaster, type DownloadFormat } from '../engine/index.ts'

export const formats = {
  png: 'PNG', jpg: 'JPG', webp: 'WebP', svg: 'SVG', pdf: 'PDF (RGB)', fig: '.fig',
} satisfies Record<DownloadFormat, string>

export function buildDownloadFileName(documentName: string, format: DownloadFormat, scale = 1) {
  const name = documentName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().replace(/[. ]+$/, '') || 'design'
  const suffix = isRaster(format) && scale !== 1 ? `@${scale}x` : ''
  return `${name}${suffix}.${format}`
}

export function triggerBrowserDownload(data: Uint8Array | string, mimeType: string, fileName: string) {
  const link = document.createElement('a')
  const blob = new Blob([data as BlobPart], { type: mimeType })
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = fileName
    document.body.append(link)
    link.click()
  } catch (error) {
    console.error('design.download.failed', error)
    throw new Error('Couldn’t start the download. Check your browser’s download settings and try again.')
  } finally {
    link.remove()
    // Give the browser time to start reading the file.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const format = fileName.split('.').pop()
  window.dispatchEvent(new CustomEvent('design:downloaded', { detail: { format } }))
}

export const qualityRange = { min: 60, max: 100 }
const prefsKey = 'hubnx-design:download-prefs'
interface DownloadPrefs { format: DownloadFormat; quality: number }

// The dialog unmounts on close. Only successful downloads write preferences for the next visit.
let session: { prefs: DownloadPrefs; scope: 'page' | 'selection'; scale: number; transparent: boolean }
export function downloadChoices(selectionSize: number) {
  session ??= { prefs: loadDownloadPrefs(), scope: 'page', scale: 1, transparent: false }
  if (!selectionSize) session.scope = 'page'
  return session
}

export function loadDownloadPrefs(): DownloadPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(prefsKey) ?? 'null')
    if (saved && Object.keys(formats).includes(saved.format) && Number.isInteger(saved.quality)
        && saved.quality >= qualityRange.min && saved.quality <= qualityRange.max) {
      return { format: saved.format, quality: saved.quality }
    }
  } catch (error) {
    console.warn('design.download.prefs.read_failed', error)
  }
  return { format: 'png', quality: 90 }
}

export function saveDownloadPrefs({ format, quality }: DownloadPrefs) {
  try {
    localStorage.setItem(prefsKey, JSON.stringify({ format, quality }))
  } catch (error) {
    console.warn('design.download.prefs.write_failed', error)
  }
}
