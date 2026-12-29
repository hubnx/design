import { exportDesign, ExportError, type DesignExportOptions, type Editor } from '../engine/index.ts'
import { here } from '../place.ts'

function failed(error: string, warnings: string[] = []) {
  console.error('design.copy_export.failed')
  return { error, warnings }
}

// An async function turns even a synchronous refusal into a promise observed alongside the blob.
async function write(type: string, blob: Promise<Blob>) {
  await navigator.clipboard.write([new ClipboardItem({ [type]: blob })])
}

export async function copyExport(editor: Editor, options: DesignExportOptions) {
  const { format, scope } = options
  const ids = [...editor.state.selectedIds]
  const selectionStillValid = () => ids.length > 0 && ids.length === editor.state.selectedIds.size &&
    ids.every(id => editor.state.selectedIds.has(id) && editor.graph.getNode(id))
  if (scope !== 'selection' || (format !== 'png' && format !== 'svg') || !selectionStillValid()) {
    return failed('Close this dialog and select a layer to copy as PNG or SVG.')
  }

  const clipboardFailure = 'Couldn’t copy to the clipboard. Allow clipboard access and try again, or use Download.'
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      return failed(`Copying is unavailable ${here}. You can still use Download.`)
    }
    const type = format === 'png' ? 'image/png' : 'text/plain'
    const file = exportDesign(editor, { ...options, clipboard: { selectionStillValid } })
    // Keep layer names in the dialog, out of the promise handed to the browser.
    const blob = file.then(result => new Blob([result.data as BlobPart], { type }))
      .catch(() => { throw new Error('Export failed') })

    // Start the write in the click, but keep the dialog busy even if the browser refuses before reading the blob.
    const [result, data, clipboard] = await Promise.allSettled([file, blob, write(type, blob)])
    if (result.status === 'rejected' && result.reason instanceof ExportError) return failed(result.reason.message)
    const warnings = result.status === 'fulfilled' ? result.value.warnings : []
    if (clipboard.status === 'rejected') return failed(clipboardFailure, warnings)
    if (data.status === 'rejected') return failed('Couldn’t export the selection. Check the selected layers and try again.', warnings)
    return { error: '', warnings }
  } catch {
    return failed(clipboardFailure)
  }
}
