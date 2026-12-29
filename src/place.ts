import { phone } from '@hubnx/phone'

export const here = phone ? 'on this device' : 'in this browser'
export const thePlace = phone ? 'this device' : 'the browser'
export const inThePlace = phone ? 'on this device' : 'in the browser'
export const thisPlace = phone ? 'This device' : 'This browser'
export const conflictReason = phone ? 'because it was changed elsewhere' : 'because another tab updated the original'
export const clearingNotice = phone
  ? 'This device can clear saved designs when it runs out of space. Keep a copy as a file.'
  : 'This browser can clear saved designs: Safari after 7 days without a visit, a private window when it closes. Keep a copy as a file.'
export const fontStorageError = phone
  ? 'Couldn’t save this font. Free some space on this device and try again.'
  : 'Couldn’t save this font. Check browser storage and try again.'
export const startStageError = phone
  ? 'Couldn’t open that file. Free some space on this device and try again.'
  : 'Couldn’t open that file in this browser. Check browser storage settings and try again.'
export const cutOnlyHereNotice = phone
  ? 'Only this app could keep what you cut. Paste it here, or bring it back with Undo.'
  : 'Your browser let only this tab keep what you cut. Paste it here, or bring it back with Undo.'
