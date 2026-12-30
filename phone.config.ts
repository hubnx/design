import type { PhoneApp } from '@hubnx/phone/settings'
import { JOBS } from './src/jobs.ts'

const app: PhoneApp = {
  slug: 'design', name: 'hubnx Design', version: '1.0.1',
  web: { command: 'pnpm thumbnails && pnpm exec vite build --configLoader runner -c vite.phone.config.ts', folder: 'dist-phone' },
  icon: 'phone/icon.png',
  background: { light: '#ffffff', dark: '#0a0a0a' },
  oldest: { ios: '18.0', android: 26, webView: 122 },
  turns: true,
  // The pages this app holds and no others. The editor isn't among them: a link to a design kept in the browser has to open there.
  links: ['/', ...JOBS.map(({ path }) => path)],
  reasons: {
    photos: 'hubnx Design puts the pictures you save among your photos.',
    camera: 'hubnx Design opens the picture you take with your camera, to use it in your design.',
  },
}
export default app
