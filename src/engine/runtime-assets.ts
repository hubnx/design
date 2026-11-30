// Points the engine at the files Vite emits (CanvasKit, HarfBuzz, fonts). main.ts imports this before anything
// else, so nothing loads the engine first.
import '@open-pencil/core/runtime-assets/install'
