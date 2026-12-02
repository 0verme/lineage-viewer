# React example

Mount the Workbench MiniMap beside a `LineageViewerCanvas` using its public ref. React effect cleanup detaches the map when the host unmounts, including during Strict Mode remounts.

In a Vite React TypeScript app, install the matching core and React wrapper, then copy `main.tsx` and `style.css` into `src/`.

```sh
npm install --save-exact lineage-viewer@1.4.0 @lineage-viewer/react@1.4.0
```
