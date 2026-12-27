import { phone, save, share } from '@hubnx/phone'
import { notifyDownloaded, triggerBrowserDownload } from './download.ts'

export function savedAnnouncement(picked = false): string {
  if (phone === 'android') return 'Saved to Downloads.'
  if (phone === 'ios') return 'Saved.'
  return picked ? 'File saved.' : 'Download started.'
}

export async function handOver(data: Uint8Array | string, mimeType: string, fileName: string): Promise<string | null> {
  if (!phone) {
    triggerBrowserDownload(data, mimeType, fileName)
    return savedAnnouncement()
  }
  const file = new File([data as BlobPart], fileName, { type: mimeType })
  try {
    if (!(await save(file))) return null
  } catch (error) {
    console.error('design.download.failed', error)
    throw new Error('Couldn’t save the file. Try again.')
  }
  notifyDownloaded(fileName)
  return savedAnnouncement()
}

export async function shareFile(data: Uint8Array | string, mimeType: string, fileName: string): Promise<boolean> {
  const file = new File([data as BlobPart], fileName, { type: mimeType })
  try {
    if (!(await share({ files: [file] }))) return false
  } catch (error) {
    console.error('design.share.failed', error)
    throw new Error('Couldn’t share the file. Try again.')
  }
  notifyDownloaded(fileName)
  return true
}
