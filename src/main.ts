// Points OpenPencil's engine at the files Vite emits (CanvasKit, HarfBuzz, fonts) before anything loads it.
import '@open-pencil/core/runtime-assets/install'
import { createApp } from 'vue'
import App from './App.vue'

createApp(App).mount('#app')
