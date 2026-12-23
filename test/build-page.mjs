// Builds page.html: a stand-in for both Hermes sidebars, styled with the app's
// real sidebar stylesheet, that loads the real plugin.js with a stub SDK.
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

const css = readFileSync(`${homedir()}/.hermes/hermes-agent/apps/desktop/src/app/redesign/portal-shell.css`, 'utf8')
const here = name => new URL(name, import.meta.url)

const row = label =>
  `<button class="portal-nav-row" aria-label="${label.replaceAll('"', '&quot;')}" type="button"><span class="portal-nav-row-label">${label}</span></button>`
const li = id =>
  `<li><button type="button"><span data-tour="sidebar-nav-${id}">${id}</span></button></li>`

writeFileSync(
  here('page.html'),
  `<!doctype html><html data-shell="portal"><head><meta charset="utf-8">
<style>
:root { --nav-p: 1; --portal-rail-gap: 1rem; --portal-rail-glyph: 1rem; }
* { box-sizing: border-box; } body { margin: 0; display: flex; gap: 40px; font: 14px system-ui; }
button { border: 0; background: none; }
ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; width: 200px; }
nav { height: 700px; width: 220px; }
</style>
<style>${css}</style></head><body>
<nav class="portal-rail" data-slot="global-nav">
  <div class="portal-nav-header" data-slot="global-nav-header">Hermes Agent</div>
  <div class="portal-rail-group shrink-0" data-slot="rail-core">${['Chats', 'Agents', 'Connections', 'Hermes Market', 'Library'].map(row).join('')}</div>
  <div class="portal-rail-divider" data-slot="rail-divider"></div>
  <div class="portal-rail-group portal-rail-plugins" data-slot="rail-plugins" style="flex:1">${['Memory "Wiki"', 'Project Progress'].map(row).join('')}</div>
  <div class="portal-rail-group portal-rail-foot">${row('Settings')}</div>
</nav>
<div data-tour="sessions-sidebar"><ul>${['new-session', 'capabilities', 'messaging', 'artifacts'].map(li).join('')}</ul></div>
<script type="importmap">{"imports":{"@hermes/plugin-sdk":"./sdk-stub.mjs"}}</script>
<script type="module">
import plugin from '../plugin.js'
const disposers = []
window.clicks = []
document.addEventListener('click', e => window.clicks.push(e.target.closest('button')?.textContent))
plugin.register({
  storage: {
    get: (k, f) => JSON.parse(localStorage.getItem(k) ?? 'null') ?? f,
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
    remove: k => localStorage.removeItem(k)
  },
  addEventListener: (t, type, fn, o) => { t.addEventListener(type, fn, o); disposers.push(() => t.removeEventListener(type, fn, o)) },
  onDispose: fn => disposers.push(fn),
  register: c => { window[c.id] = c.data.run }
})
window.dispose = () => disposers.forEach(fn => fn())
window.ready = true
</script></body></html>
`
)
