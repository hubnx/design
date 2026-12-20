// Compile Vue components for the client so their event handlers run in our test renderer.
export default {
  name: 'vue-client',
  viteEnvironment: 'client',
  setup: () => ({ teardown() {} }),
}
