# Vue example

This example shows how to mount `lineage-viewer` from Vue without a framework adapter.

Create a Vite Vue TypeScript app, install the 1.3.0 core tarball, and copy `App.vue` into the app:

```sh
npm create vite@latest lineage-vue-demo -- --template vue-ts
cd lineage-vue-demo
npm install /path/to/lineage-viewer-1.3.0.tgz
```

Build the candidate tarball with `npm ci && npm run build && npm pack` in the viewer repository. After public release, use `npm install lineage-viewer@1.3.0`.

The example uses a template ref and the Web Component's public properties. No `isCustomElement` compiler option is required.
