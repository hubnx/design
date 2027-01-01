import { isRaster, type DownloadFormat } from '../engine/index.ts'
import { finished } from './job-count.ts'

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
  notifyDownloaded(fileName)
}

export function notifyDownloaded(fileName: string) {
  finished()
  const format = fileName.split('.').pop()
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('design:downloaded', { detail: { format } }))
  }
}

export const qualityRange = { min: 60, max: 100 }
export const sizeLimits = [
  { label: 'No limit', bytes: 0 },
  { label: '200 KB', bytes: 200_000 },
  { label: '500 KB', bytes: 500_000 },
  { label: '1 MB', bytes: 1_000_000 },
  { label: '2 MB', bytes: 2_000_000 },
  { label: '5 MB', bytes: 5_000_000 },
]
const prefsKey = 'hubnx-design:download-prefs'
interface DownloadPrefs { format: DownloadFormat; quality: number; limit: number }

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
      const limit = sizeLimits.find(option => option.bytes === saved.limit)?.bytes ?? 0
      return { format: saved.format, quality: saved.quality, limit }
    }
  } catch (error) {
    console.warn('design.download.prefs.read_failed', error)
  }
  return { format: 'png', quality: 90, limit: 0 }
}

export function saveDownloadPrefs({ format, quality, limit }: DownloadPrefs) {
  try {
    localStorage.setItem(prefsKey, JSON.stringify({ format, quality, limit }))
  } catch (error) {
    console.warn('design.download.prefs.write_failed', error)
  }
}
