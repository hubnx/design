import { setCanvasKitLocator } from '@open-pencil/core/canvaskit'

// The browser fixture has a window but no server to supply CanvasKit for .fig exports.
setCanvasKitLocator(file => new URL(file, import.meta.resolve('@open-pencil/canvaskit')).href)
