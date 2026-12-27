import { exportDesign, type DesignExportOptions, type Editor } from '../engine/index.ts'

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

  let warnings: string[] = []
  const exportFailure = new Error('Couldn’t export the selection. Check the selected layers and try again.')
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      return failed('Copying is unavailable in this browser. You can still use Download.')
    }
    const type = format === 'png' ? 'image/png' : 'text/plain'
    const blob = exportDesign(editor, { ...options, selectionStillValid })
      .then(result => {
        warnings = result.warnings
        return new Blob([result.data as BlobPart], { type })
      }).catch(() => { throw exportFailure })

    // Start the write in the click. A browser can refuse without ever reading its promised data.
    await Promise.all([blob, write(type, blob)])
    return { error: '', warnings }
  } catch (cause) {
    return failed(cause === exportFailure ? exportFailure.message
      : 'Couldn’t copy to the clipboard. Allow clipboard access and try again, or use Download.', warnings)
  }
}
