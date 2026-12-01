export const styles = `
:root { color: #202c30; background: #f7f8f7; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
.controls { position: relative; z-index: 1; }
* { box-sizing: border-box; }
body { margin: 0; }
button, select { font: inherit; }
button, select, a { min-height: 2.4rem; }
button { cursor: pointer; border: 1px solid #cbd5e1; border-radius: .5rem; background: #fff; color: #202c30; padding: .45rem .75rem; }
button:hover { border-color: #287b65; }
button:focus-visible, select:focus-visible, a:focus-visible { outline: 3px solid #86c3af; outline-offset: 2px; }
a { color: #186852; }
.shell { width:min(94%,144rem); margin:auto; padding:0 clamp(.5rem,1.1vw,1.6rem) 1.25rem; }
header { padding:1.1rem 0; border-bottom:1px solid #d6dedb; display:flex; justify-content:space-between; align-items:center; gap:1rem; }
.site-navigation { display:flex; align-items:center; gap:.4rem; margin-left:auto; }
.language-switcher { display:flex; align-items:center; gap:.15rem; white-space:nowrap; }
.language-switcher button { min-height:2rem; padding:.25rem .45rem; border:0; background:transparent; border-radius:.35rem; font-size:.82rem; }
.language-switcher button.active { background:#e2f1eb; color:#186852; font-weight:800; }
.github-link { display:inline-flex; align-items:center; gap:.35rem; min-height:2rem; padding:.25rem .5rem; border:1px solid #d6dedb; border-radius:.4rem; color:#344054; text-decoration:none; font-size:.85rem; font-weight:650; }
.github-link svg, .site-footer svg { width:1rem; height:1rem; fill:currentColor; flex:none; }
.github-link:hover { background:#f1f5f9; border-color:#b9c5d6; }
.site-footer { display:flex; align-items:center; justify-content:center; gap:.15rem; margin-top:3rem; padding:1.15rem 0 .25rem; border-top:1px solid #d6dedb; color:#637086; font-size:.82rem; }
.site-footer a { display:inline-flex; align-items:center; gap:.25rem; min-height:auto; color:#465269; text-decoration:none; }
.site-footer a:hover { color:#186852; text-decoration:underline; }
.site-footer .github-label { font:inherit; }
.brand { color:#202c30; text-decoration:none; font-weight:800; letter-spacing:-.03em; }
.eyebrow { color:#287b65; font-size:.78rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
h1 { font-size:clamp(2rem, 5vw, 4rem); line-height:1.04; letter-spacing:-.05em; margin:.4rem 0 1rem; }
h2 { letter-spacing:-.03em; }
.lead { font-size:1.15rem; max-width:45rem; color:#465269; line-height:1.6; }
.status, .tag { display:inline-block; border-radius:99px; background:#e2f1eb; color:#186852; font-size:.8rem; font-weight:700; padding:.25rem .55rem; }
.actions, .controls { display:flex; gap:.65rem; align-items:end; flex-wrap:wrap; margin:1.4rem 0; }
.primary { background:#186852; color:#fff; border-color:#186852; text-decoration:none; display:inline-flex; align-items:center; padding:.45rem .75rem; border-radius:.5rem; }
.viewer-card, .panel, .card { background:#fff; border:1px solid #d6dedb; border-radius:.75rem; box-shadow:0 1px 2px rgb(24 39 34 / 4%); }
.viewer-card { height:430px; overflow:hidden; }
lineage-viewer { display:block; width:100%; height:100%; }
section { margin:3.5rem 0; }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(245px,1fr)); gap:1rem; }
.card { padding:1rem; }
.card h3 { margin:.25rem 0; }
.muted { color:#637086; }
.counts { display:flex; gap:.75rem; font-size:.85rem; font-weight:700; }
pre { margin:0; overflow:auto; max-height:420px; padding:1rem; background:#111827; color:#e5e7eb; border-radius:.65rem; font-size:.78rem; }
code { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; }
label { display:grid; gap:.3rem; color:#465269; font-size:.85rem; font-weight:700; }
select { border:1px solid #cbd5e1; border-radius:.5rem; background:#fff; padding:.35rem .5rem; }
.demo-layout { display:grid; grid-template-columns:minmax(0,1fr) 310px; gap:1rem; }
.demo-viewer { min-height:560px; }
.panel { padding:1rem; }
.panel h2 { margin-top:0; font-size:1.05rem; }
.details { display:grid; grid-template-columns:minmax(0,1fr); gap:.65rem; min-width:0; }
.details > * { min-width:0; }
.detail { border-top:1px solid #e5eaf2; padding-top:.55rem; }
.diagnostic { border-left:4px solid #64748b; padding:.45rem .6rem; margin:.35rem 0; background:#f8fafc; font-size:.85rem; }
.diagnostic.warning { border-color:#d97706; }
.diagnostic.error { border-color:#dc2626; }
.event { font: .78rem ui-monospace,monospace; padding:.35rem 0; border-bottom:1px solid #e5eaf2; word-break:break-word; }
.summary { display:flex; gap:1rem; flex-wrap:wrap; color:#465269; font-size:.9rem; }
.notice { min-height:1.4rem; color:#166534; font-weight:700; }
.not-found { max-width:42rem; margin:8rem auto; text-align:center; }
@media(max-width:800px) { .demo-layout { grid-template-columns:minmax(0,1fr); }
.demo-layout > * { min-width:0; }
.demo-viewer { min-height:430px; }
.shell { padding:.9rem; }
.hero { padding-top:2rem; }
header { align-items:center; flex-wrap:wrap; }
}
@media(max-width:460px) { .github-link { width:2rem; justify-content:center; padding:.25rem; }
.github-link .github-label { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
}
@media(prefers-reduced-motion:reduce) { * { scroll-behavior:auto !important; transition:none !important; }
}
.detail { display:grid; grid-template-columns:minmax(5.5rem,auto) minmax(0,1fr); gap:.5rem; }
.detail span { overflow-wrap:anywhere; }
.transform-detail { margin:.75rem 0; padding:.75rem; border:1px solid #d6dedb; border-radius:.65rem; background:#f8fafc; }
.transform-detail .detail:first-child { border-top:0; padding-top:0; }
textarea { width:100%; min-height:560px; resize:vertical; border:1px solid #cbd5e1; border-radius:.65rem; padding:.85rem; background:#101827; color:#e5e7eb; font: .82rem/1.55 ui-monospace,SFMono-Regular,Consolas,monospace; }
textarea:focus-visible { outline:3px solid #86c3af; outline-offset:2px; }
.playground-heading { margin:2rem 0 1rem; }
.playground-heading h1 { font-size:clamp(2rem,4vw,3.5rem); }
.playground-layout { display:grid; grid-template-columns:minmax(330px,.75fr) minmax(420px,1.25fr); gap:1rem; align-items:start; }
.playground-layout > .panel { margin:0; }
.playground-viewer { height:560px; }
.playground-details { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:1rem; margin:1rem 0 3rem; }
.playground-details .panel { margin:0; min-width:0; }
.toolbar { align-items:center; }
.toolbar button, .toolbar select { flex-shrink:0; }
.toolbar label { display:flex; align-items:center; gap:.4rem; }
@media(max-width:900px) { .playground-layout, .playground-details { grid-template-columns:1fr; }
.playground-viewer, textarea { min-height:440px; }
}

.flow-demo > section:first-of-type { margin:2rem 0 1.25rem; }
.flow-demo > section:first-of-type > span { display:none; }
.flow-demo h1 { font-size:clamp(1.9rem,4vw,3.3rem); }
.flow-demo .controls { margin:1rem 0; gap:.7rem 1rem; }
.flow-transport { width:100%; display:flex; align-items:center; gap:.8rem 1.2rem; flex-wrap:wrap; padding-bottom:.8rem; border-bottom:1px solid #d6dedb; }
.flow-transport label { display:flex; align-items:center; gap:.4rem; }
.flow-transport .primary:disabled { opacity:.5; cursor:default; }
.flow-demo .demo-layout { display:block; }
.flow-demo .demo-viewer { height:clamp(360px,45vh,540px); min-height:0; }

.flow-demo .controls label:has(input[type="checkbox"]) { display:flex; align-items:center; gap:.35rem; min-height:2.4rem; }
.flow-demo .summary { margin:.6rem 0; }
.flow-demo .details { grid-template-columns:repeat(3,minmax(0,1fr)); }
.flow-demo .details .panel { margin:1rem 0; align-self:start; }
@media(max-width:600px) {
  .flow-demo .details { grid-template-columns:1fr; }
  .flow-demo .demo-viewer { height:660px; }
  .flow-demo .controls { gap:.5rem; }
}

header a { min-height:auto; }
header > a:not(.brand) { font-size:.9rem; text-decoration:none; color:#4b5955; }
header > a:hover { color:#186852; }
.brand { font:650 1.15rem ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:-.07em; }
.gallery-shell header { justify-content:flex-start; }
.gallery-shell .brand { margin-right:clamp(0rem,2vw,2.5rem); }
.gallery-shell section { margin:0; }
.gallery-shell .hero { padding:clamp(1.25rem,2.4vw,3.2rem) 0 0; }
.introduction { display:flex; align-items:baseline; gap:1.4rem; flex-wrap:wrap; margin-bottom:1.3rem; }
.introduction h1 { font-size:clamp(2rem,3.45vw,4rem); margin:0; line-height:1.15; }
.introduction p { color:#53655c; font-size:1rem; margin:0; }
.showcase-stage { display:grid; grid-template-columns:clamp(210px,16%,275px) minmax(0,1fr); border:1px solid #cdd7d1; border-radius:14px; background:#fff; overflow:hidden; }
.showcase-rail { background:#f1f4f2; border-right:1px solid #d6dedb; padding:1.25rem .75rem; }
.showcase-rail h2 { margin:.25rem .65rem 1rem; font-size:.85rem; font-weight:600; color:#54665b; }
.showcase-controls { display:grid; gap:.4rem; }
.showcase-controls button { position:relative; text-align:left; line-height:1.4; font-size:.88rem; background:transparent; border:1px solid transparent; padding:.65rem .7rem; border-radius:7px; color:#4c5b53; }
.showcase-controls button:hover { background:#e9eeea; }
.showcase-controls button[aria-pressed=true] { color:#155b47; background:#fff; border-color:#c5d5cc; font-weight:650; box-shadow:0 1px 2px rgb(13 42 29 / .05); }
.showcase-workspace { min-width:0; }
.showcase-copy { display:flex; align-items:center; gap:1rem; padding:.7rem 1rem; min-height:55px; border-bottom:1px solid #d6dedb; }
.showcase-copy h2 { flex:1; margin:0; font-size:1.05rem; }
.showcase-copy a,.card-links a { display:inline-flex; align-items:center; min-height:2rem; text-decoration:none; font-size:.88rem; font-weight:550; }
.showcase-copy a:hover,.card-links a:hover { text-decoration:underline; }
.trace-button { min-height:2rem; font-size:.85rem; font-weight:600; padding:.32rem .8rem; color:white; border-color:#1b6451; background:#1b6451; }
.trace-button:hover { background:#135340; }
.trace-button::before { content:""; display:inline-block; margin-right:.45rem; border-block:4px solid transparent; border-left:6px solid currentColor; }
.showcase-workspace .viewer-card { height:clamp(320px,37vh,610px); border:0; border-radius:0; box-shadow:none; }
.showcase-workspace lineage-viewer { --lineage-canvas-pattern:radial-gradient(circle,#dce3de .75px,transparent .9px); }
.gallery-shell #demos { padding-top:clamp(2rem,3vw,4rem); }
.gallery-bar { display:flex; justify-content:space-between; align-items:center; gap:1rem; flex-wrap:wrap; margin-bottom:1rem; }
.gallery-bar h2,#quick-start h2 { margin:0; font-size:clamp(1.5rem,2vw,2.1rem); }
.gallery-bar h2 span { font:500 .95rem ui-monospace,monospace; margin-left:.6rem; color:#65756b; }
.gallery-filters { display:flex; gap:.2rem; flex-wrap:wrap; }
.gallery-filters button { min-height:2rem; font-size:.88rem; border-color:transparent; background:transparent; padding:.3rem .75rem; }
.gallery-filters button[aria-pressed=true] { border-color:#c6d4cd; color:#155b47; background:#e6eee8; }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr)); gap:clamp(.85rem,1.2vw,1.6rem); align-items:stretch; }
.card { display:flex; flex-direction:column; padding:0; min-width:0; overflow:hidden; }
.card[hidden],[hidden] { display:none; }
.card img { display:block; width:100%; height:auto; aspect-ratio:12/5; object-fit:contain; background:#f7f8f8; border-bottom:1px solid #dce3df; }
.card-body { padding:1rem 1.05rem .65rem; flex:1; display:flex; flex-direction:column; }
.counts { color:#5c6b63; font:500 .76rem var(--lineage-mono-font-family,ui-monospace,monospace); }
.card h3 { margin:.45rem 0 .3rem; font-size:1.12rem; line-height:1.35; letter-spacing:-.02em; }
.card p { margin:0 0 1rem; color:#53615a; line-height:1.5; font-size:.94rem; }
.card-links { display:flex; align-items:center; justify-content:space-between; margin-top:auto; border-top:1px solid #e5ebe7; padding-top:.35rem; }
.card-links a:last-child { color:#58665f; }
.gallery-shell #quick-start { display:flex; align-items:center; flex-wrap:wrap; gap:1.25rem; margin-top:2.5rem; }
#quick-start pre { background:#26322d; color:#ecf3ed; padding:.75rem 1.1rem; }
@media(max-width:800px) {
  .shell { width:100%; }
  .gallery-shell .brand { margin-right:0; }
  .showcase-stage { display:block; }
  .showcase-rail { padding:.6rem; border-right:0; border-bottom:1px solid #d6dedb; }
  .showcase-rail h2 { margin:.25rem .25rem .45rem; }
  .showcase-controls { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.2rem; }
  .showcase-controls button { padding:.35rem .5rem; min-height:2rem; }
  .introduction { gap:.4rem; }
}
@media(max-width:600px) {
  .gallery-shell header { gap:.5rem; }
  .gallery-shell header > a:not(.brand) { display:none; }
  .showcase-copy { gap:.5rem; padding:.5rem .65rem; flex-wrap:wrap; }
  .showcase-copy h2 { font-size:.92rem; }
  .showcase-workspace .viewer-card { height:clamp(495px,60vh,600px); }
  .gallery-filters button { padding:.25rem .55rem; }
  .grid { grid-template-columns:minmax(0,1fr); }
}
`;
