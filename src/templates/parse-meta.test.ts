import { expect, test } from 'vitest'
import { parseTemplateMeta } from './parse-meta.ts'

test.each([
  '<Frame name="My title ⇄" w={320} h={640}><Frame name="Child" w={20} h={30} /></Frame>',
  "<Frame h={640} name='My title?' w={320} />",
  '<Frame name="My title ⇄ ? " w={320} h={640} />',
])('uses only the root frame and hides reflow marks: %s', (source) => {
  expect(parseTemplateMeta(source)).toEqual({ title: 'My title', width: 320, height: 640 })
})

test.each(['w={10}', 'h={20}', 'w="fill" h={42}', "w={320} h='640'", 'w="320" h={640}'])(
  'rejects incomplete or string dimensions: %s',
  (props) => {
    expect(() => parseTemplateMeta(`<Frame name="Test" ${props}><Frame w={2} h={2} /></Frame>`)).toThrow(/w and h/)
  },
)
