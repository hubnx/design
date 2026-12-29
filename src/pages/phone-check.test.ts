import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, test } from 'vitest'

test('the typing step waits for a shorter frame even when the headline is visible at focus', async () => {
  const visualViewport = Object.assign(new EventTarget(), { height: 640, offsetTop: 0 })
  const headline = {
    value: 'Bake Sale', scrollIntoView() {}, dispatchEvent() {}, focus() {}, matches: () => true,
    getBoundingClientRect: () => ({ top: 180, bottom: 246, height: 66, left: 16, right: 304 }),
    closest: () => ({ getBoundingClientRect: () => ({ top: 175, bottom: 260, left: 0, right: 320 }) }),
  }
  const frame = {
    style: { height: '' },
    get clientHeight() { return parseFloat(this.style.height) || 640 },
    contentDocument: {
      querySelectorAll: () => [headline],
      querySelector: () => ({ ariaPressed: 'true', textContent: 'Saved' }),
    },
  }
  const window = {} as { phoneSteps: Record<'words' | 'typing', () => Promise<void>> }
  runInNewContext(readFileSync('phone.check.js', 'utf8'), {
    window, visualViewport, performance, InputEvent: Event, document: { createElement: () => frame },
    getComputedStyle: () => ({ flexDirection: 'column' }),
    setTimeout(done: () => void) {
      if (visualViewport.height === 260) throw new Error('Still waiting after the keyboard opened')
      visualViewport.height = 260
      visualViewport.dispatchEvent(new Event('resize'))
      done()
    },
  })
  await window.phoneSteps.words()
  await window.phoneSteps.typing()
  expect(frame.clientHeight).toBe(260)
})
