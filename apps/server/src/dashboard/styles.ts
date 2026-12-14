// The dashboard's only stylesheet. The response's Content-Security-Policy allows exactly this text by
// its SHA-256, so views use classes and SVG attributes, never inline style attributes.
export const styles = `
:root {
  color-scheme: light;
  --paper: #faf7f2;
  --card: #fffdf9;
  --card-subtle: #f4efe6;
  --border: #e6dfd4;
  --border-strong: #d5cbbd;
  --ink: #1f1d1a;
  --ink-muted: #57524a;
  --ink-soft: #6c655a;
  --herb: #245a42;
  --herb-bar: #347a5b;
  --herb-bg: #ebf4ef;
  --herb-border: #c5dfd0;
  --amber: #9a4a06;
  --amber-bar: #ba6004;
  --amber-bg: #fef3e2;
  --amber-border: #f3d2a2;
  --alert: #a6261b;
  --alert-bg: #fdecec;
  --alert-border: #f5c2c0;
  --stub: #91887b;
  --radius-card: 14px;
  --radius-sm: 8px;
  --space-page: clamp(12px, 2.5vw, 28px);
  --gap: 20px;
  --serif: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, serif;
  --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 400 0.9375rem/1.45 var(--sans); }
h1, h2, h3, p, ul, ol, dl, dd, figure { margin: 0; }
ul, ol { padding: 0; list-style: none; }
a { color: inherit; }
[id] { scroll-margin-top: 16px; }
:focus-visible { outline: 2px solid var(--herb); outline-offset: 2px; border-radius: 4px; }
.num, td, .qty { font-variant-numeric: tabular-nums; }
.qty { font-weight: 700; }
.page { max-width: 1200px; margin: 0 auto; padding: var(--space-page); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); }
.mast { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; padding-bottom: 14px; border-bottom: 1px solid var(--border); }
.brand { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; min-width: 0; }
.brand h1 { font: 600 clamp(1.5rem, 2.2vw, 1.9rem)/1.1 var(--serif); letter-spacing: -0.02em; }
.brand p { color: var(--ink-muted); }
.mast-end { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.jump { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-width: 100%; }
.jump a { display: inline-flex; align-items: center; min-height: 36px; padding: 0 12px; border-radius: 999px; background: var(--card-subtle); color: var(--ink-muted); text-decoration: none; font-size: 0.8125rem; font-weight: 600; }
.jump a:hover, .jump a:focus-visible { color: var(--ink); background: var(--border); }
.band { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); }
.page > *, .band > *, .card > *, .inset > *, .group > *, .places > *, .list > *, .list > li > *, details > * { min-width: 0; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-card); padding: 18px 20px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-content: start; box-shadow: 0 1px 0 rgb(31 29 26 / 0.03); }
.card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.card-head h2 { font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-muted); margin-right: auto; }
.card-head .sub { flex-basis: 100%; min-width: 0; color: var(--ink-soft); font-size: 0.8125rem; overflow-wrap: break-word; }
.pill { display: inline-flex; align-items: center; gap: 4px; min-height: 24px; max-width: 100%; padding: 2px 10px; border-radius: 14px; border: 1px solid var(--border); background: var(--card-subtle); color: var(--ink-muted); font-size: 0.75rem; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pill.herb, .tone-herb { color: var(--herb); }
.pill.herb { background: var(--herb-bg); border-color: var(--herb-border); }
.pill.amber { color: var(--amber); background: var(--amber-bg); border-color: var(--amber-border); }
.pill.alert { color: var(--alert); background: var(--alert-bg); border-color: var(--alert-border); }
.pill.outline { background: transparent; border-color: var(--amber-border); color: var(--amber); }
.tone-amber { color: var(--amber); }
.tone-alert { color: var(--alert); }
.tone-muted { color: var(--ink-soft); }
.hero { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
.hero-value { font: 600 clamp(1.75rem, 2.6vw, 2.25rem)/1.1 var(--serif); font-variant-numeric: tabular-nums; }
.hero-value small { font: 500 1rem var(--sans); color: var(--ink-muted); margin-left: 4px; }
.hero-status { font-weight: 600; }
.bar { display: block; width: 100%; height: 10px; }
.bar.thin { height: 6px; }
.bar.micro { height: 4px; }
.bar .track { fill: var(--card-subtle); }
.bar .fill { fill: var(--herb-bar); }
.bar .fill.over { fill: var(--amber-bar); }
.bar .fill.far { fill: var(--alert); }
.bar .fill.partial { fill: var(--amber-bg); stroke: var(--amber-bar); stroke-width: 2; stroke-dasharray: 3 2; vector-effect: non-scaling-stroke; }
.triad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.metric { display: grid; gap: 4px; min-width: 0; }
.metric dt { font-size: 0.75rem; font-weight: 600; color: var(--ink-muted); }
.metric dd { font-weight: 600; }
.metric dd small { color: var(--ink-muted); font-weight: 500; }
.metric .note { font-size: 0.75rem; color: var(--ink-soft); font-weight: 500; }
.ledger { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.flags { display: flex; flex-wrap: wrap; gap: 6px; }
.chart { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; align-items: end; }
.chart-day { display: grid; gap: 4px; justify-items: center; text-align: center; min-width: 0; }
.chart-day svg { display: block; width: 100%; height: 112px; }
.chart-day .value { font-size: 0.75rem; font-weight: 600; color: var(--ink-muted); min-height: 1.2em; }
.chart-day .label { font-size: 0.75rem; color: var(--ink-soft); padding: 1px 6px; border-radius: 999px; }
.chart-day.today .label { color: var(--ink); font-weight: 700; background: var(--card-subtle); }
.chart .col { fill: var(--herb-bar); }
.chart .col.over { fill: var(--amber-bar); }
.chart .col.far { fill: var(--alert); }
.chart .col.partial { fill: var(--amber-bg); stroke: var(--amber-bar); stroke-width: 1.5; stroke-dasharray: 3 2; vector-effect: non-scaling-stroke; }
.chart .col.stub { fill: var(--stub); }
.chart .target { stroke: var(--ink-soft); stroke-dasharray: 3 3; stroke-width: 1.5; }
.chart .base { stroke: var(--border-strong); stroke-width: 1; }
.list { display: grid; grid-template-columns: minmax(0, 1fr); }
.list > li { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 6px 14px; padding: 10px 0; border-top: 1px solid var(--border); }
.list > li:first-child { border-top: 0; padding-top: 0; }
.list > li:has(> .buy), .group .list > li { flex-wrap: nowrap; }
.item-main { display: grid; gap: 4px; min-width: 0; flex: 1 1 160px; }
.item-title { font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.item-meta { color: var(--ink-soft); font-size: 0.8125rem; overflow-wrap: anywhere; }
.item-end { display: grid; gap: 4px; justify-items: end; text-align: right; min-width: 0; max-width: 100%; }
.item-end .qty { white-space: nowrap; }
.item-end .chips { justify-content: flex-end; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.chips:empty { display: none; }
.inset { background: var(--card-subtle); border-radius: var(--radius-sm); padding: 12px 14px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.inset h3, .group h3 { font-size: 0.8125rem; font-weight: 700; color: var(--ink-muted); }
.inset .list > li { border-color: var(--border-strong); }
.empty { color: var(--ink-soft); font-size: 0.875rem; }
.empty.good { color: var(--herb); background: var(--herb-bg); border: 1px solid var(--herb-border); border-radius: var(--radius-sm); padding: 10px 12px; }
.marker { flex: none; width: 12px; height: 12px; margin-top: 0.35em; border: 1.5px solid var(--border-strong); border-radius: 50%; }
.buy { display: flex; align-items: flex-start; gap: 10px; min-width: 0; flex: 1 1 0; }
.buy > .item-main { flex: 1 1 0; }
.buy + .qty { flex: none; white-space: nowrap; text-align: right; }
details { border-top: 1px solid var(--border); }
summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; cursor: pointer; list-style: none; font-size: 0.8125rem; font-weight: 600; color: var(--ink-muted); }
summary:hover, summary:focus-visible { color: var(--ink); }
summary::-webkit-details-marker { display: none; }
summary::after { content: ""; flex: none; width: 7px; height: 7px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(-45deg); margin-right: 4px; }
details[open] > summary::after { transform: rotate(45deg); }
details > :not(summary) { margin-bottom: 12px; }
@media (prefers-reduced-motion: no-preference) { summary::after { transition: transform 120ms ease; } }
.table-wrap { overflow-x: auto; max-width: 100%; -webkit-overflow-scrolling: touch; }
table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
th, td { padding: 6px 8px; text-align: right; border-bottom: 1px solid var(--border); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; }
th { color: var(--ink-muted); font-weight: 600; background: var(--card-subtle); }
.attention { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; background: var(--amber-bg); border: 1px solid var(--amber-border); border-radius: var(--radius-sm); padding: 10px 14px; }
.attention strong { font-size: 0.8125rem; color: var(--amber); margin-right: 4px; }
.leftovers { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; background: var(--card-subtle); border-radius: var(--radius-sm); padding: 10px 14px; }
.leftovers strong { font-size: 0.8125rem; color: var(--ink-muted); margin-right: 4px; }
.places { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }
.group { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 12px 14px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; }
.group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.group .list > li { padding: 8px 0; }
.group .item-main { flex: 1 1 0; }
.group .item-end { flex: 0 1 auto; max-width: 50%; }
.foot { color: var(--ink-soft); font-size: 0.8125rem; display: grid; gap: 4px; padding-top: 12px; border-top: 1px solid var(--border); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (min-width: 820px) {
  .band.action { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
}
@media (min-width: 1024px) {
  .band.nutrition { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
  .band.action { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
}
@media (max-width: 479px) {
  .card { padding: 14px; }
  .inset, .group { padding: 10px 12px; }
  .jump { gap: 8px; }
  .jump a { min-height: 40px; padding: 0 11px; }
  .ledger { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .triad { gap: 8px; }
  .metric dd { font-size: 0.875rem; }
  .chart { gap: 3px; }
  .chart-day .label { padding: 1px 2px; }
  .item-end { flex-basis: 100%; justify-items: start; text-align: left; }
  .group .item-end { flex-basis: auto; justify-items: end; text-align: right; }
}
`;
