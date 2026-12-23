// Drives the stand-in sidebar with real mouse input in headless Chrome.
// Run: node test/drag-test.mjs
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

await import('./build-page.mjs')

const root = new URL('..', import.meta.url)
const server = createServer((req, res) => {
  try {
    const body = readFileSync(new URL(`.${req.url}`, root))
    res.writeHead(200, { 'content-type': req.url.endsWith('.html') ? 'text/html' : 'text/javascript' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(0, '127.0.0.1')
await new Promise(done => server.once('listening', done))

const profile = mkdtempSync(join(tmpdir(), 'arrange-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--window-size=900,800', 'about:blank'
])
const port = await new Promise(done => {
  chrome.stderr.on('data', chunk => {
    const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(chunk)
    if (match) done(match[1])
  })
})
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(done => (socket.onopen = done))

let id = 0
const waiting = new Map()
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data)
  waiting.get(message.id)?.(message)
}
const cdp = (method, params = {}) =>
  new Promise((done, fail) => {
    waiting.set(++id, m => (m.error ? fail(new Error(m.error.message)) : done(m.result)))
    socket.send(JSON.stringify({ id, method, params }))
  })
const js = async expression => {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}
const sleep = ms => new Promise(done => setTimeout(done, ms))
const open = async () => {
  await cdp('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/test/page.html` })
  for (let i = 0; i < 100; i++) {
    await sleep(100)
    if (await js('window.ready === true').catch(() => false)) return
  }
  throw new Error('page did not load')
}

const order = selector =>
  js(`[...document.querySelectorAll('${selector}')].map(b => [b.textContent, b.getBoundingClientRect().top])
      .sort((a, b) => a[1] - b[1]).map(a => a[0])`)
const rail = () => order('nav button')
const classic = () => order('[data-tour=sessions-sidebar] button')
const center = text =>
  js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)});
      const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
const mouse = (type, [x, y], buttons) =>
  cdp('Input.dispatchMouseEvent', { type, x, y, buttons, button: 'left', clickCount: 1 })

async function drag(source, target, dy = 0, { escape = false } = {}) {
  const from = await center(source)
  const to = await center(target)
  to[1] += dy
  await mouse('mousePressed', from, 1)
  for (let i = 1; i <= 12; i++) {
    await mouse('mouseMoved', from.map((v, axis) => v + ((to[axis] - v) * i) / 12), 1)
  }
  if (escape) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await mouse('mouseReleased', to, 0)
  await sleep(50)
}

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      got  ${JSON.stringify(actual)}\n      want ${JSON.stringify(expected)}`}`)
}

try {
  await cdp('Page.enable')
  await open()
  const W = 'Memory "Wiki"'
  const stock = await rail()
  check('the stand-in keeps quotes in names', await js(`document.querySelector('nav [aria-label*="Wiki"]').ariaLabel`), W)
  const top = async () => (await center(stock[0]))[1]
  for (const collapsed of [false, true]) {
    await js(`document.querySelector('nav').dataset.collapsed = '${collapsed}';
      document.documentElement.style.setProperty('--nav-p', '${collapsed ? 0 : 1}')`)
    const stockTop = await top()
    await drag('Library', 'Hermes Market', -8)
    check(`the column does not jump when first arranged (${collapsed ? 'narrow' : 'wide'})`, await top(), stockTop)
    await js('window.reset()')
  }
  await open()

  await drag('Project Progress', 'Chats', -8)
  check('plugin button dragged above the built-in ones', await rail(),
    ['Project Progress', 'Chats', 'Agents', 'Connections', 'Hermes Market', 'Library', W, 'Settings'])
  check('letting go does not click the button', await js('window.clicks'), [])

  await drag('Chats', 'Library', 8)
  check('Chats dragged down', await rail(),
    ['Project Progress', 'Agents', 'Connections', 'Hermes Market', 'Library', 'Chats', W, 'Settings'])

  let before = await rail()
  await drag('Settings', 'Agents')
  check('Settings cannot be dragged', await rail(), before)
  await drag('Library', 'Project Progress', -8, { escape: true })
  check('Escape cancels', await rail(), before)

  await drag(W, 'Agents', -8)
  check('a name with quotes works', await rail(),
    ['Project Progress', W, 'Agents', 'Connections', 'Hermes Market', 'Library', 'Chats', 'Settings'])

  await js('window.clicks = []')
  const library = await center('Library')
  await mouse('mousePressed', library, 1)
  await mouse('mouseReleased', library, 0)
  await sleep(50)
  check('an ordinary click still works', await js('window.clicks'), ['Library'])

  await drag('artifacts', 'new-session', -8)
  check('classic layout', await classic(), ['artifacts', 'new-session', 'capabilities', 'messaging'])

  const saved = [await rail(), await classic()]
  await open()
  check('order survives a reload', [await rail(), await classic()], saved)

  const shot = await cdp('Page.captureScreenshot')
  writeFileSync(new URL('./screenshot.png', import.meta.url), Buffer.from(shot.data, 'base64'))

  // Dividers. They show up in these lists as ''.
  await js('window.reset()')
  const rightClick = async ([x, y]) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 })
    }
    await sleep(50)
  }
  const choose = async () => {
    const [label, x, y] = await js(`(() => { const b = document.querySelector('[data-arrange-menu] button');
      const r = b.getBoundingClientRect(); return [b.textContent, r.x + r.width / 2, r.y + r.height / 2] })()`)
    await mouse('mousePressed', [x, y], 1)
    await mouse('mouseReleased', [x, y], 0)
    await sleep(50)
    return label
  }
  const lines = () => order('nav :is(button.portal-nav-row, [data-arrange-divider])')
  const dividerAt = () =>
    js(`(() => { const r = document.querySelector('nav [data-arrange-divider]').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2] })()`)

  await rightClick(await center('Agents'))
  check('right-click offers a divider', await choose(), 'Add divider below')
  check('divider added below the button', await lines(),
    ['Chats', 'Agents', '', 'Connections', 'Hermes Market', 'Library', W, 'Project Progress', 'Settings'])
  check('the divider is visible', await js(`(() => { const d = document.querySelector('[data-arrange-divider]');
    return [d.offsetHeight, d.offsetWidth > 100, getComputedStyle(d, '::after').height] })()`), [9, true, '1px'])

  check('the app-wide right-click menu is told to stay out',
    await js(`document.querySelector('[data-arrange-divider]').hasAttribute('data-context-menu-skip')`), true)

  const grab = await dividerAt()
  const drop = (await center('Library'))[1] + 8
  await mouse('mousePressed', grab, 1)
  for (let i = 1; i <= 12; i++) await mouse('mouseMoved', [grab[0], grab[1] + ((drop - grab[1]) * i) / 12], 1)
  await mouse('mouseReleased', [grab[0], drop], 0)
  await sleep(50)
  check('divider dragged', await lines(),
    ['Chats', 'Agents', 'Connections', 'Hermes Market', 'Library', '', W, 'Project Progress', 'Settings'])

  await drag('Project Progress', 'Chats', -8)
  check('buttons still drag past a divider', (await lines())[0], 'Project Progress')
  const kept = await lines()
  await open()
  check('divider survives a reload', await lines(), kept)

  await js(`document.querySelector('[data-arrange-divider]').remove()`)
  await sleep(150)
  check('a redraw that drops the divider gets it back', await lines(), kept)

  await rightClick(await dividerAt())
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  check('Escape closes the menu', await js(`document.querySelector('[data-arrange-menu]')`), null)
  await rightClick(await dividerAt())
  check('right-click a divider offers removal', await choose(), 'Remove divider')
  check('divider removed', await lines(), kept.filter(Boolean))

  await js(`window['add-divider']()`)
  check('the command adds a divider above Settings', (await lines()).slice(-2), ['', 'Settings'])

  await rightClick(await center('new-session'))
  check('classic buttons keep their own menu', await js(`document.querySelector('[data-arrange-menu]')`), null)

  await js('window.reset()')
  const count = () => js(`document.querySelectorAll('[data-arrange-divider]').length`)
  check('reset removes dividers', await count(), 0)

  await js(`document.querySelector('nav').style.display = 'none'; window['add-divider']()`)
  check('classic layout gets a divider from the command',
    (await order('[data-tour=sessions-sidebar] li')).at(-1), '')
  await js(`window.reset(); document.querySelector('nav').style.display = ''`)

  await js(`window['add-divider']()`)
  await js('window.reset()')
  check('reset restores the original order', await rail(), stock)
  await js(`window['add-divider']()`)
  await drag('Library', 'Chats', -8)
  await js('window.dispose()')
  check('turning the plugin off removes dividers', await js(`document.querySelectorAll('[data-arrange-divider]').length`), 0)
  check('turning the plugin off restores the original order', await rail(), stock)
} finally {
  socket.close()
  chrome.kill()
  server.close()
  await new Promise(done => chrome.once('exit', done))
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exitCode = failures ? 1 : 0
