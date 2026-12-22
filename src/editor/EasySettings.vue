<script setup lang="ts">
import { onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { addPicture, type easySelection, localFonts, pictureTypes } from '../engine/easy.ts'
import { useEditor } from '../engine/index.ts'
import { focusCanvas } from './focus.ts'

const props = defineProps<{
  settings: ReturnType<typeof easySelection>
  mode: 'Selection' | 'Uploads' | 'Colours'
  canvasReady: boolean
}>()
const editor = useEditor()
const picker = useTemplateRef<HTMLInputElement>('picker')
const notice = useTemplateRef<HTMLElement>('notice')
const working = shallowRef('')
const slow = shallowRef(false)
const pending = shallowRef<AbortController>()
onUnmounted(cancel)

function cancel() {
  pending.value?.abort()
  pending.value = undefined
  working.value = ''
  slow.value = false
}

const failure = shallowRef<{ message: string; retry: () => void; action: string } | null>(null)

watch(notice, element => element?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))

async function apply(action: string, message: string, change: (signal: AbortSignal) => void | Promise<void>) {
  failure.value = null
  const request = new AbortController()
  const timers: ReturnType<typeof setTimeout>[] = []
  try {
    const task = change(request.signal)
    if (!task) return
    cancel()
    pending.value = request
    timers.push(setTimeout(() => {
      if (!request.signal.aborted) working.value = action === 'font' ? 'Loading font…' : 'Reading picture…'
    }, 300), setTimeout(() => {
      if (!request.signal.aborted) slow.value = true
    }, 5000))
    await task
  } catch (error) {
    if (request.signal.aborted) return
    console.error(`design.easy.${action}_failed`, error)
    failure.value = { message, action, retry: () => apply(action, message, change) }
  } finally {
    timers.forEach(clearTimeout)
    if (pending.value === request) cancel()
  }
}

/** Back to a text still being typed, unless the keyboard is on the control. */
function goOnTyping(field: HTMLElement) {
  if (editor.state.editingTextId && !field.matches(':focus-visible')) focusCanvas(editor)
}

function chooseFont(field: HTMLSelectElement) {
  const settings = props.settings!
  const family = field.value
  field.value = settings.fontFamily
  void apply('font', 'Font missing. Choose a replacement.', signal => settings.setFont(family, signal)).then(() => goOnTyping(field))
}

function resize(field: HTMLInputElement) {
  const settings = props.settings!
  const size = field.valueAsNumber
  if (!field.validity.valid) {
    failure.value = { action: 'size', message: 'Enter a font size of at least 1 px.', retry: () => field.focus() }
    return
  }
  void apply('size', 'Couldn’t change the font size.', () => settings.setSize(size)).then(() => goOnTyping(field))
}

function chooseColour(field: HTMLInputElement) {
  const settings = props.settings!
  void apply('colour', 'Couldn’t change the colour.', () => settings.setColour(field.value)).then(() => goOnTyping(field))
}

function choosePicture() {
  const input = picker.value!
  const settings = props.settings
  const upload = props.mode === 'Uploads'
  input.value = ''
  input.onchange = () => {
    const file = input.files?.[0]
    if (!file) return
    void apply('picture', `Can’t read “${file.name}”. Choose a PNG, JPEG or WebP.`,
      signal => upload ? addPicture(editor, file, signal) : settings!.replacePicture(file, signal))
  }
  input.click()
}
</script>

<template>
  <template v-if="mode === 'Selection' && settings?.isText">
    <label class="easy-field">Font
      <select :value="settings.fontFamily" class="button-secondary"
        @keydown.space.stop @change="chooseFont($event.target as HTMLSelectElement)">
        <option v-if="!localFonts.includes(settings.fontFamily)" disabled>{{ settings.fontFamily }}</option>
        <option v-for="family in localFonts" :key="family">{{ family }}</option>
      </select>
    </label>
    <label class="easy-field">Size
      <span class="easy-size">
        <input type="number" aria-label="Font size in px" required min="1" step="any" :value="settings.fontSize"
          :aria-describedby="failure?.action === 'size' ? 'size-error' : undefined"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @keydown.esc="($event.target as HTMLInputElement).value = String(settings.fontSize)" @change="resize($event.target as HTMLInputElement)" /><span>px</span>
      </span>
    </label>
  </template>
  <label v-if="mode !== 'Uploads' && settings?.colour" class="easy-field">
    {{ settings.isText ? 'Text colour' : 'Fill colour' }}
    <input type="color" :value="settings.colour" @change="chooseColour($event.target as HTMLInputElement)" />
  </label>
  <p v-else-if="mode === 'Colours'" class="panel-hint">Select text or a shape with a solid fill.</p>
  <template v-if="mode === 'Uploads' || (mode === 'Selection' && settings?.canReplace)">
    <input ref="picker" hidden type="file" :accept="pictureTypes.join(',')" />
    <button type="button" class="button-secondary" :disabled="!canvasReady || !!pending"
      :aria-description="!canvasReady ? 'Waiting for the canvas to start.' : undefined" @click="choosePicture">
      {{ mode === 'Uploads' ? 'Add picture' : 'Replace picture' }}
    </button>
  </template>
  <div v-if="working" ref="notice" role="status">
    {{ working }}
    <button type="button" class="button-quiet" @click="cancel">Cancel</button>
    <progress v-if="slow" class="easy-progress" :aria-label="working" />
  </div>
  <div v-else-if="failure" ref="notice" :id="failure.action === 'size' ? 'size-error' : undefined"
    :class="failure.action === 'font' ? 'save-notice' : 'inline-error'" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01"/>
    </svg>
    {{ failure.message }}
    <button type="button" class="button-quiet" @click="failure.retry()">Retry</button>
  </div>
</template>
