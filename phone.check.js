// Leave the shell's check running on the start page, even while the editor changes its own address.
(() => {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10'
  const find = selector => frame.contentDocument.querySelector(selector)
  const all = selector => Array.from(frame.contentDocument.querySelectorAll(selector))
  let headline, fieldVisible

  const step = run => async () => {
    const until = performance.now() + 45_000
    await run(async (message, ready) => {
      while (!ready()) {
        if (performance.now() >= until) throw new Error(message)
        await new Promise(done => setTimeout(done, 50))
      }
    })
  }

  // An iPhone gives the main page alone the way to the phone, through which the app keeps designs. The page in the frame is lent it.
  function lend() {
    const { PluginHeaders, nativePromise, nativeCallback, convertFileSrc } = window.Capacitor ?? {}
    if (PluginHeaders) frame.contentWindow.Capacitor ??= { PluginHeaders, nativePromise, nativeCallback, convertFileSrc }
  }

  async function open(path, wait) {
    frame.src = path
    if (!frame.isConnected) document.body.append(frame)
    // Over and over, since it has to be there before the new page's own scripts look for it.
    const lending = setInterval(lend, 4)
    try {
      await wait('The page did not open.', () => frame.contentWindow.location.pathname === path.split('?')[0]
        && frame.contentDocument.readyState === 'complete')
    } finally { clearInterval(lending) }
    const edges = getComputedStyle(document.documentElement)
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const name = '--edge-' + side
      frame.contentDocument.documentElement.style.setProperty(name, edges.getPropertyValue(name))
    }
  }

  function checkFiles(page) {
    const home = new URL('/', location.href).href
    for (const { name } of page.performance.getEntriesByType('resource')) {
      if (!name.startsWith(home) && !/^(data|blob):/.test(name)) throw new Error('A page asked for a file outside the app.')
    }
  }

  function press(button) {
    const { x, y, width, height } = button.getBoundingClientRect()
    const hit = frame.contentDocument.elementFromPoint(x + width / 2, y + height / 2)
    if (width < 44 || height < 44 || !button.contains(hit)) throw new Error('An Appearance control is unreachable.')
    button.click()
  }

  window.phoneSteps = {
    gallery: step(async wait => {
      await open('/instagram-post/', wait)
      const pictures = all('.card-grid img')
      for (const picture of pictures) picture.loading = 'eager'
      await wait('The template pictures did not load.', () => pictures.length && pictures.every(p => p.complete && p.naturalWidth))
      checkFiles(frame.contentWindow)
    }),
    flyer: step(async wait => {
      await open('/editor/?template=flyer/bake-sale-flyer', wait)
      await wait('The flyer did not open.', () => find('.file-controls .title-field:enabled'))
      await wait('The canvas does not fit the space left by the bars.', () => {
        const height = find('#canvas')?.clientHeight
        return height && Math.abs(find('#canvas canvas')?.clientHeight - height) <= 2
      })
      const workspace = find('.editor-main[data-band="phone"]')
      if (!workspace) return
      const uploads = find('.rail-tool[title="Uploads"]')
      if (!uploads.offsetWidth) throw new Error('The phone tools are missing.')
      press(find('.appearance-button'))
      await wait('Appearance must leave the rest of the workspace to the fitted flyer.', () => {
        const panel = find('#editor-appearance')
        const stage = find('.canvas-stage')
        // The 816 × 1056 bake sale flyer needs 28 px clear above it, where its name stands, and 16 px on the other sides.
        const fit = Math.min((stage.clientWidth - 32) / 816, (stage.clientHeight - 44) / 1056)
        return panel.offsetHeight && panel.offsetHeight <= Math.ceil(frame.clientHeight / 3) && !uploads.offsetWidth
          && stage.clientHeight === workspace.clientHeight && stage.clientWidth === workspace.clientWidth
          && Math.abs(find('#canvas canvas').clientHeight - stage.clientHeight) <= 2
          && find('.zoom-control .percentage').textContent === Math.round(fit * 100) + '%'
      })
      press(find('#editor-appearance button'))
      await wait('Closing Appearance did not restore the tools.', () => uploads.offsetWidth && find('#editor-appearance').hidden)
    }),
    words: step(async wait => {
      const text = find('.rail-tool[title="Text"]')
      if (!text) throw new Error('The Text tool is missing.')
      if (text.ariaPressed !== 'true') text.click()
      await wait('The headline is missing.', () => {
        headline = all('.text-layer textarea:enabled').find(field => field.value === 'Bake Sale')
        return headline
      })
      headline.scrollIntoView({ block: 'center' })
      headline.value = 'Pie Day'
      headline.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: headline.value }))
      await wait('The changed headline was not saved.', () => headline.value === 'Pie Day' && find('.save-status.saved')?.textContent.includes('Saved'))
    }),
    typing: step(async wait => {
      if (!headline) throw new Error('The headline is missing.')
      const layout = () => getComputedStyle(find('#left-panel')).flexDirection
      const before = layout()
      const fullHeight = frame.clientHeight
      const shortened = () => frame.clientHeight < fullHeight
      // Only the outer page hears how much screen the keyboard covers.
      const fit = () => {
        frame.style.top = visualViewport.offsetTop + 'px'
        frame.style.height = visualViewport.height + 'px'
      }
      visualViewport.addEventListener('resize', fit)
      visualViewport.addEventListener('scroll', fit)
      headline.focus()
      fieldVisible = () => {
        const field = headline.getBoundingClientRect()
        const panel = headline.closest('.easy-panel').getBoundingClientRect()
        const body = headline.closest('.panel-body').getBoundingClientRect()
        return shortened() && headline.matches(':focus') && layout() === before && field.height > 0
          && field.top >= Math.max(0, panel.top, body.top) && field.bottom <= Math.min(panel.bottom, body.bottom, frame.clientHeight)
          && field.left >= Math.max(panel.left, body.left) && field.right <= Math.min(panel.right, body.right)
      }
      await wait('The keyboard did not shorten the editor.', shortened)
      await wait('Typing moved the tools or hid part of the field.', fieldVisible)
    }),
    asked: step(async () => {
      // Check again after both pictures in case the keyboard was still moving.
      if (!fieldVisible?.()) throw new Error('The keyboard moved the tools or hid the headline.')
      const icon = await fetch('/favicon.svg', { signal: AbortSignal.timeout(45_000) })
        .then(response => response.status < 400 && response.text()).catch(() => '')
      if (!icon || !icon.includes('<svg')) throw new Error('The app could not read its own icon.')
      checkFiles(window)
      checkFiles(frame.contentWindow)
    }),
    saved: step(async wait => {
      const download = all('.toolbar-actions button:enabled').find(button => button.textContent.trim() === 'Download')
      if (!download) throw new Error('Download is unavailable.')
      download.click()
      const submit = () => find('dialog[open] button.download:enabled')
      await wait('Download did not open.', submit)
      submit().click()
    }),
  }
})()
