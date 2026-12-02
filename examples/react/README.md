# React example

This example shows how to mount `lineage-viewer` from React without a framework adapter.

Create a Vite React TypeScript app, install the 1.3.0 core tarball, and copy `main.tsx` into the app's `src/` directory:

```sh
npm create vite@latest lineage-react-demo -- --template react-ts
cd lineage-react-demo
npm install /path/to/lineage-viewer-1.3.0.tgz
```

Build the candidate tarball with `npm ci && npm run build && npm pack` in the viewer repository. After public release, use `npm install lineage-viewer@1.3.0`.

The example uses a ref and the Web Component's public properties, so it works with React 18 and React 19.
