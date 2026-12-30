import { expect, test } from 'vitest'
import { validateTheme, type ThemeFiles } from './validate.ts'

const paper = 'images/paper.svg'
const darkPaper = 'images/paper-dark.svg'
const pictures = { [paper]: { p5: 0.8, p95: 1 }, [darkPaper]: { p5: 0, p95: 0.1 } }
const font = new Uint8Array([119, 79, 70, 50, 0])
const light = {
  background: '#fbf8f1', text: '#1f1d1a', muted: '#5c574f',
  accent: '#9a3412', 'on-accent': '#ffffff', surface: '#f1ece1',
}
const dark = {
  background: '#000000', text: '#ffffff', muted: '#cccccc',
  accent: '#ffcc00', 'on-accent': '#000000', surface: '#111111',
}
const heading = { family: 'Lora', file: 'fonts/Lora.woff2', licence: 'OFL-1.1', weight: 600, lineHeight: 1.05 }
const theme = {
  format: 1, name: 'Paper', author: 'Hub Nexus', licence: 'CC-BY-4.0', aspect: '16:9',
  fonts: {
    heading,
    body: { family: 'Inter', file: 'fonts/Inter.woff2', licence: 'OFL-1.1' },
    mono: { family: 'system' },
  },
  schemes: { light },
  sizes: { title: 64, heading: 44, body: 28, small: 20 },
  spacing: { margin: 72, gap: 24 },
  layouts: {
    title: { align: 'center' }, section: { align: 'left', background: 'accent' },
    content: { align: 'left' }, picture: { fit: 'contain' },
    quote: { align: 'center', background: { light: paper, dark: darkPaper } },
  },
}

function folder(changes: Record<string, unknown> = {}): ThemeFiles {
  return {
    'theme.json': JSON.stringify({ ...theme, ...changes }),
    'fonts/Lora.woff2': font, 'fonts/Inter.woff2': font,
    'fonts/Lora-OFL.txt': 'Lora notice', 'fonts/Inter-OFL.txt': 'Inter notice',
    [paper]: '<svg><use href="#grain" fill="url(#paper)"/></svg>',
    [darkPaper]: '<svg/>',
  }
}

function failures(files: ThemeFiles, measurements = pictures) {
  const result = validateTheme(files, measurements)
  if (result.ok) throw new Error('Expected validation to fail')
  return result.errors.join('\n')
}

test('Paper passes with its fonts, notices and both background files', () => {
  expect(validateTheme(folder(), pictures)).toEqual({ ok: true })
  expect(validateTheme(folder({ schemes: { light, dark } }), pictures)).toEqual({ ok: true })
})

test('unknown metadata is ignored and flat layouts need no picture measurements', () => {
  const files = folder({
    future: true, fonts: { ...theme.fonts, heading: { ...heading, future: true } },
    schemes: { light: { ...light, future: true }, future: {} },
    layouts: { content: { background: 'background', align: 'right', fit: 'cover' } },
  })
  expect(validateTheme(files)).toEqual({ ok: true })
})

test.each([undefined, '{', new Uint8Array()])('unreadable theme.json produces just one error (%s)', json => {
  const files = folder()
  if (json === undefined) delete files['theme.json']
  else files['theme.json'] = json
  expect(validateTheme(files)).toEqual({ ok: false, errors: [expect.stringContaining('theme.json')] })
})

test.each([
  [{ format: 2 }, /format.*1/],
  [{ format: '1' }, /format.*1/],
  [{ licence: '' }, /licence.*SPDX/],
  [{ licence: 'CC BY' }, /licence.*SPDX/],
  [{ schemes: [] }, /^theme\.json: schemes must be an object$/],
  [{ schemes: 'light' }, /^theme\.json: schemes must be an object$/],
  [{ schemes: { dark } }, /schemes.light/],
  [{ sizes: [] }, /sizes.*object/],
  [{ sizes: 'large' }, /sizes.*object/],
  [{ schemes: { light: { ...light, 'on-accent': undefined } } }, /light: on-accent.*#rrggbb/],
  [{ schemes: { light, dark: { ...dark, muted: '#abc' } } }, /dark: muted.*#rrggbb/],
  [{ layouts: { extra: {} } }, /layouts.extra.*unknown/],
  [{ layouts: [] }, /layouts.*object/],
  [{ layouts: { title: { padding: 1 } } }, /layouts.title.padding.*unknown/],
  [{ layouts: { picture: { fit: 'fill' } } }, /layouts.picture.fit.*contain/],
  [{ layouts: { content: { align: 'justify' } } }, /layouts.content.align.*left/],
  [{ layouts: { quote: { background: { light: paper } } } }, /layouts.quote.background.dark.*path/],
  [{ fonts: { heading: { ...heading, file: undefined } } }, /fonts.heading.file.*path/],
  [{ fonts: { heading: { ...heading, file: '../Lora.woff2' } } }, /fonts.heading.file.*inside/],
  [{ fonts: { heading: { ...heading, file: paper } } }, /fonts.heading.file.*woff2/],
  [{ fonts: { mono: { family: 'system', file: 'fonts/Other.woff2' } } }, /missing file fonts\/Other.woff2/],
  [{ fonts: { mono: { family: 'system', lineHeight: 2.5 } } }, /fonts.mono.*lineHeight.*2.0/],
  [{ fonts: { heading: { ...heading, family: '   ', licence: 'MIT' } } }, /fonts.heading.*missing font family/],
  [{ fonts: { heading: { ...heading, licence: undefined } } }, /fonts.heading.*license/],
  [{ fonts: { heading: { ...heading, licence: 'OFL 1.1' } } }, /fonts.heading.*SPDX/],
  [{ fonts: { heading: { ...heading, lineHeight: 2.5 } } }, /fonts.heading.*lineHeight.*2.0/],
  [{ fonts: { heading: { ...heading, lineHeight: 0.79 } } }, /fonts.heading.*lineHeight.*0.8/],
] as const)('rejects invalid metadata %j', (changes, rule) => {
  expect(failures(folder(changes))).toMatch(rule)
})

test('a missing family still reports the missing font file and invalid line height', () => {
  const files = folder({
    fonts: { heading: { file: 'fonts/Missing.woff2', licence: 'OFL-1.1', lineHeight: 2.5 } },
  })
  const errors = failures(files)
  expect(errors).toContain('fonts.heading: missing font family')
  expect(errors).toContain('fonts.heading.file: missing file fonts/Missing.woff2')
  expect(errors).toMatch(/fonts.heading.*lineHeight/)
  expect(errors).not.toContain('undefined')
})

test('all six contrast errors name their pair and scheme alongside unrelated errors', () => {
  const grey = Object.fromEntries(Object.keys(dark).map(key => [key, '#aaaaaa']))
  const errors = failures(folder({ format: 2, schemes: { light, dark: grey } }))
  expect(errors).toContain('format')
  for (const pair of ['text on background', 'text on surface', 'muted on background',
    'muted on surface', 'on-accent on accent', 'accent on background']) {
    expect(errors).toContain(`dark: ${pair} is 1.00:1, needs 4.5:1`)
  }
})

test('flat colours fail at 4.48 and pass just above 4.5 without a picture margin', () => {
  function onWhite(colour: string) {
    const white = { ...light, background: '#ffffff', surface: '#ffffff', muted: colour, accent: colour }
    return folder({ schemes: { light: white } })
  }
  const errors = failures(onWhite('#777777'))
  expect(errors).toContain('light: muted on surface is 4.48:1')
  expect(errors).toContain('light: accent on background is 4.48:1')
  expect(failures(onWhite('#777773'))).toContain('light: muted on surface is 4.496')
  expect(validateTheme(onWhite('#767676'), pictures)).toEqual({ ok: true })
})

test.each(['fonts/Inter.woff2', 'fonts/Lora-OFL.txt', paper, darkPaper])('requires referenced %s', path => {
  const files = folder()
  delete files[path]
  expect(failures(files)).toContain('missing file ' + path)
})

test.each(['OFL-1.1-RFN', 'OFL-1.1-no-RFN'])('%s requires the family notice', licence => {
  const files = folder({ fonts: { heading: { ...heading, licence } } })
  expect(validateTheme(files, pictures)).toEqual({ ok: true })
  delete files['fonts/Lora-OFL.txt']
  expect(failures(files)).toContain('missing file fonts/Lora-OFL.txt')
})

test('only woff2 files count toward the limit of four', () => {
  const files = { ...folder(), 'fonts/A.woff2': font, 'fonts/B.woff2': font }
  expect(validateTheme(files, pictures)).toEqual({ ok: true })
  expect(failures({ ...files, 'fonts/C.woff2': font })).toMatch(/at most 4.*C.woff2/)
  expect(failures({ ...files, 'fonts/A.woff2': 'wOFF' })).toMatch(/A.woff2.*wOF2/)
})

test.each(['extra.WOFF2', 'fonts/nested/extra.woff2'])('%s counts toward the font limit', path => {
  const files = { ...folder(), 'fonts/A.woff2': font, 'fonts/B.woff2': font, [path]: font }
  expect(failures(files)).toContain('at most 4')
})

test.each(['extra.WOFF2', 'fonts/nested/extra.woff2'])('%s needs a WOFF2 header', path => {
  expect(failures({ ...folder(), [path]: 'wOFF' })).toContain(`${path}: must start with wOF2`)
})

test.each(['preview.png', 'images/theme.css', 'images/sunset.gif', 'Images/sunset.gif'])('refuses %s', path => {
  expect(failures({ ...folder(), [path]: '' })).toContain(path)
})

test('counts UTF-8 bytes, with inclusive limits for each picture and the whole folder', () => {
  const files = folder()
  files['fonts/Inter-OFL.txt'] = '© Inter'
  files['images/a.png'] = new Uint8Array(5_000_000)
  const used = Object.values(files).reduce((sum, content) => sum + Buffer.byteLength(content), 0)
  files['images/b.jpeg'] = new Uint8Array(10_000_000 - used)
  expect(validateTheme(files, pictures)).toEqual({ ok: true })
  files['images/a.png'] = new Uint8Array(5_000_001)
  const errors = failures(files)
  expect(errors).toMatch(/a.png.*5 MB/)
  expect(errors).toMatch(/folder.*10 MB/)
})

test.each(['<script/>', '<STYLE>', '<foreignObject>', '<g onload = "x">', '@import',
  '<use xlink:href="https://example.org">', "<image src='//example.org'>", 'url( http://a )', 'url("data:a")',
])('rejects active SVG content %s even in an unused binary file', source => {
  const files = { ...folder(), 'images/extra.svg': new TextEncoder().encode(source) }
  expect(failures(files)).toMatch(/extra.svg.*inert/)
})

test.each([
  '<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>',
  '<svg><a href="javascript:alert(1)"><rect/></a></svg>',
  '<svg/onload="alert(1)"/>',
  '<svg id="x"onload="alert(1)"/>',
  "<svg id='x'onload='alert(1)'/>",
  '<svg xmlns="http://www.w3.org/2000/svg"><iframe xmlns="http://www.w3.org/1999/xhtml" srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"/></svg>',
  '<svg><p><iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe></p></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg"><object xmlns="http://www.w3.org/1999/xhtml" data="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg"><meta xmlns="http://www.w3.org/1999/xhtml" http-equiv="refresh" content="0;url=https://evil.example/"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg"><img xmlns="http://www.w3.org/1999/xhtml" srcset="https://evil.example/t.png"/></svg>',
  '<svg xmlns:h="http://www.w3.org/1999/xhtml"><h:iframe/></svg>',
  '<svg><object/></svg>',
  '<svg><meta/></svg>',
  '<svg><img/></svg>',
  '<svg><source srcset="https://evil.example/t.png"/></svg>',
  '<svg><desc>&lt;script&gt;</desc></svg>',
  `<svg style="background-image: image-set('https://evil.example/t.png' 1x)"/>`,
  '<svg><rect style="fill: red"/></svg>',
  `<svg cursor="image-set('https://evil.example/t.png' 1x), auto"/>`,
  '<svg><use href="\u00a0#grain"/></svg>',
  '<svg><rect fill="url(\u00a0#paper)"/></svg>',
  '<svg><image href="&#x68;ttps://evil.example/t.png"/></svg>',
  '<svg><a id="x"><rect/></a><set href="#x" attributeName="href" to="javascript:alert(1)"/></svg>',
  '<svg><animate attributeName="href" values="#a;#b"/></svg>',
  '<svg><rect fill="&#117;rl(https://example.org)"/></svg>',
  '<svg><image href="other.svg"/></svg>',
  '<svg xml:base="https://example.org/"><use href="#grain"/></svg>',
  '<?xml-stylesheet href="theme.css"?><svg/>',
  '<!DOCTYPE svg SYSTEM "https://example.org/theme.dtd"><svg/>',
  '<svg><rect fill="u\\72l(https://example.org)"/></svg>',
])('rejects active SVG markup %s', source => {
  expect(failures({ ...folder(), [paper]: source })).toMatch(/paper.svg.*inert/)
})

test.each([
  '<html xmlns="http://www.w3.org/1999/xhtml"><form action="javascript:alert(1)"><button>Click</button></form></html>',
  '<svg><p><form action="javascript:alert(1)"><button>Click</button></form></p></svg>',
  '<svg><p><form><button formaction="javascript:alert(1)">Click</button></form></p></svg>',
  '<html xmlns="http://www.w3.org/1999/xhtml"><body background="https://evil.example/t.png">x</body></html>',
  '<svg><table background="https://evil.example/t.png"><tr><td>x</td></tr></table></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg"><a xmlns="http://www.w3.org/1999/xhtml" href="#x" ping="https://evil.example/log">Click</a></svg>',
  '<g><svg/></g>',
  '<svg xmlns="http://www.w3.org/1999/xhtml"/>',
  '<svg xmlns=""/>',
  '<svg xmlns="http://www.w3.org/2000/svg"><rect xmlns="urn:other"/></svg>',
  '<svg xmlns:h="http://www.w3.org/1999/xhtml"><h:a href="#x">Click</h:a></svg>',
  '<svg><a href="#x" ping="https://evil.example/log">Click</a></svg>',
  '<svg><p/></svg>',
  '<svg><desc><a href="#x">Click</a></desc></svg>',
  '<svg><rect/></svg><svg/>',
])('requires an SVG root and only static SVG content throughout %s', source => {
  const files = {
    ...folder(),
    [paper]: source,
    [darkPaper]: `<?xml version="1.0"?>
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
        <title>Paper &amp; ink</title>
        <defs><path id="line" d="M0 0L10 10"/></defs>
        <use xlink:href="#line" stroke="url(#ink)"/>
      </svg>`,
  }
  expect(validateTheme(files, pictures)).toEqual({ ok: false, errors: [`${paper}: SVG must be inert`] })
})

test.each([
  '<svg><rect fill="url&lpar;https://evil.example/t.svg#x&rpar;"/></svg>',
  `<svg><rect cursor="image-set&lpar;'https://evil.example/t.png' 1x&rpar;, auto"/></svg>`,
])('rejects HTML character references that hide CSS functions in inline SVG %s', source => {
  expect(failures({ ...folder(), [paper]: source })).toContain(`${paper}: SVG must be inert`)
})

test.each(['little', 'big'])('checks SVG scripts in %s-endian UTF-16 with a BOM', order => {
  function encode(source: string) {
    const bytes = Buffer.from('\uFEFF' + source, 'utf16le')
    return order === 'big' ? bytes.swap16() : bytes
  }
  const files = { ...folder(), [paper]: encode('<svg><use href="#grain"/></svg>') }
  expect(validateTheme(files, pictures)).toEqual({ ok: true })
  files[paper] = encode('<svg><script>alert(1)</script></svg>')
  expect(failures(files)).toMatch(/paper.svg.*inert/)
})

test.each([Buffer.from('<svg><script/></svg>', 'utf16le'), Uint8Array.of(0xff)])('rejects ambiguous or invalid SVG bytes %#', bytes => {
  expect(failures({ ...folder(), [paper]: bytes })).toMatch(/paper.svg.*inert/)
})

test.each(['<a href=', '<image src=', '<rect fill="url('])('checks long whitespace after %s in bounded CPU time', start => {
  const files = { ...folder(), [paper]: `<svg>${start}${' '.repeat(50_000)}x/></svg>` }
  const before = process.cpuUsage()
  const result = validateTheme(files, pictures)
  const { user, system } = process.cpuUsage(before)
  expect(user + system).toBeLessThan(30_000)
  expect(result.ok).toBe(false)
})

test.each(['../paper.svg', '/paper.svg', 'https://a/paper.svg', '//a/paper.svg', 'data:image/png', 'file:paper.svg'])(
  'checks picture paths before lookup (%s)', background => {
    const errors = failures(folder({ layouts: { title: { background } } }))
    expect(errors).toMatch(/layouts.title.background.*inside/)
    expect(errors).toContain(background)
  },
)

test('a title fails at its own luminance between two passing percentiles', () => {
  const schemes = { light: { ...light, text: '#767676', background: '#ffffff', surface: '#ffffff' } }
  const files = folder({ schemes, layouts: { title: { background: paper } } })
  const errors = failures(files, { ...pictures, [paper]: { p5: 0, p95: 1 } })
  expect(errors).toMatch(/layouts.title: light text on images\/paper.svg is 1.00:1.*needs 3.2:1/)
})

test('a 4:1 picture passes for a 64 pt title even when small text is 20 pt', () => {
  const schemes = { light: { ...light, text: '#000000' } }
  const measurements = { ...pictures, [paper]: { p5: 0.15, p95: 1 } }
  const title = { background: paper }
  expect(validateTheme(folder({ schemes, layouts: { title } }), measurements)).toEqual({ ok: true })
  const files = folder({ schemes, layouts: { title, quote: theme.layouts.quote } })
  expect(validateTheme(files, measurements)).toEqual({
    ok: false, errors: ['layouts.quote: light text on images/paper.svg is 4.00:1 at its darkest 5%, needs 4.7:1'],
  })
})

test.each([
  ['section', 'heading'], ['content', 'body'], ['picture', 'small'], ['quote', 'small'],
])('the %s layout uses the %s size for picture contrast', (layout, role) => {
  const files = folder({
    schemes: { light: { ...light, text: '#000000' } },
    sizes: { title: 20, heading: 20, body: 20, small: 20, [role]: 24 },
    layouts: { [layout]: { background: paper } },
  })
  expect(validateTheme(files, { [paper]: { p5: 0.15, p95: 1 } })).toEqual({ ok: true })
})

test.each([
  { title: 20, p5: 0.185 },
  { title: 24, p5: 0.11 },
])('a $title pt title passes at the exact picture threshold', ({ title, p5 }) => {
  const files = folder({
    schemes: { light: { ...light, text: '#000000' } },
    sizes: { title }, layouts: { title: { background: paper } },
  })
  expect(validateTheme(files, { [paper]: { p5, p95: 1 } })).toEqual({ ok: true })
})

test('small text fails at p5 by 0.1, while text of 24 pt and above passes', () => {
  const schemes = { light: { ...light, text: '#000000' } }
  const measurements = { ...pictures, [paper]: { p5: 0.18, p95: 1 } }
  expect(failures(folder({ schemes }), measurements)).toContain(
    'layouts.quote: light text on images/paper.svg is 4.60:1 at its darkest 5%, needs 4.7:1',
  )
  const files = folder({ schemes, sizes: { ...theme.sizes, small: 24 } })
  expect(validateTheme(files, measurements)).toEqual({ ok: true })
  expect(failures(files, { ...pictures, [paper]: { p5: 0.105, p95: 1 } })).toMatch(/3.10:1.*needs 3.2:1/)
})

test('a shared picture must pass for both schemes, including white text at p95', () => {
  const files = folder({ schemes: { light, dark }, layouts: { content: { background: paper } } })
  expect(failures(files)).toMatch(/layouts.content: dark text on images\/paper.svg.*brightest 5%/)
  expect(validateTheme(files)).toMatchObject({ ok: false, errors: [expect.stringContaining('p5'), expect.stringContaining('p95')] })
})

test('both failing percentiles are reported and out-of-range measurements fail', () => {
  const errors = failures(folder(), { ...pictures, [paper]: { p5: 0, p95: 0.1 } })
  expect(errors).toContain('darkest 5%')
  expect(errors).toContain('brightest 5%')
  expect(failures(folder(), { ...pictures, [paper]: { p5: 0.8, p95: 2 } })).toMatch(/paper.svg.*luminance/)
})
