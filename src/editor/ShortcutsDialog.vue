<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { shortcutGroups } from '../engine/index.ts'

defineEmits<{ close: [] }>()
const groups = shortcutGroups()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
onMounted(() => dialog.value!.showModal())
</script>

<template>
  <!-- The engine checks role before taking keys. Clipboard events also need to stay off the canvas. -->
  <dialog ref="dialog" data-private role="dialog" aria-modal="true" aria-labelledby="shortcuts-title"
    @copy.stop @cut.stop @paste.stop @close="$emit('close')">
    <div class="heading">
      <h2 id="shortcuts-title">Keyboard shortcuts</h2>
      <button type="button" class="button-secondary" @click="dialog?.close()">Close</button>
    </div>
    <section v-for="group in groups" :key="group.title">
      <h3>{{ group.title }}</h3>
      <dl>
        <div v-for="row in group.rows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>
            <template v-for="(way, index) in row.keys" :key="index">
              <span v-if="index">or</span>
              <kbd v-for="key in way" :key="key">{{ key }}</kbd>
            </template>
          </dd>
        </div>
      </dl>
    </section>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(30rem, 100% - 2 * var(--gutter-dialog)); max-height: 80dvh; overflow-y: auto;
  box-sizing: border-box; padding: var(--space-6); border: 0; border-radius: var(--radius-panel);
  box-shadow: var(--shadow); background: var(--page); color: var(--ink); overflow-wrap: anywhere;
}
dialog::backdrop { background: #0006; }
.heading, dl > div {
  display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap;
}
h2, h3 { margin: 0; font-size: var(--text-heading-dialog); font-weight: var(--weight-semibold); }
h3 { font-size: var(--text-heading-panel); margin-block: var(--space-4) var(--space-2); }
dl { margin: 0; }
dl > div { min-height: var(--height-compact); }
dd { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin: 0 0 0 auto; }
kbd {
  padding-inline: var(--space-2); font: inherit; font-weight: var(--weight-medium);
  background: var(--surface-2); border: var(--stroke-width) solid var(--line); border-radius: var(--radius);
}
@media (max-width: 899px), (any-pointer: coarse) {
  dialog { padding: var(--space-4); }
}
</style>
