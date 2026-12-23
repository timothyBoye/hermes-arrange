// hermes-arrange: click and drag the sidebar navigation buttons to reorder them.
//
// The order is applied with a generated stylesheet (CSS `order`), so React's
// own elements are never moved and re-renders cannot undo it.
import { host, PALETTE_AREA } from '@hermes/plugin-sdk'

const ID = 'hermes-arrange'
const DRAG_THRESHOLD = 6 // px of movement before a click becomes a drag

const NAV = '[data-slot="global-nav"]'
const RAIL_ROWS = `${NAV} :is([data-slot="rail-core"], [data-slot="rail-plugins"]) .portal-nav-row`
const CLASSIC_PREFIX = 'sidebar-nav-'
const CLASSIC_ITEM = `[data-tour="sessions-sidebar"] li:has([data-tour^="${CLASSIC_PREFIX}"])`

const quote = value => `"${String(value).replace(/["\\]/g, '\\$&')}"`

// The two sidebar layouts. A row is identified by its label in the newer
// layout (the only stable handle it has) and by its id in the classic one.
const LAYOUTS = {
  rail: {
    rows: () => [...document.querySelectorAll(RAIL_ROWS)],
    rowAt: target => target.closest?.(RAIL_ROWS) ?? null,
    key: row => row.getAttribute('aria-label'),
    selector: key => `${NAV} .portal-nav-row[aria-label=${quote(key)}]`,
    // Built-in and plugin buttons live in two boxes either side of a divider.
    // Dissolving the boxes lets any button go anywhere in one column.
    css: () => `
      ${NAV} :is([data-slot="rail-core"], [data-slot="rail-plugins"]) { display: contents !important; }
      ${NAV} [data-slot="rail-divider"] { display: none !important; }
      :root[data-shell] ${NAV}.portal-rail { gap: calc(0.5rem - 0.375rem * var(--nav-p, 0)) !important; }
      ${NAV} [data-slot="global-nav-header"] { order: -1; margin-bottom: calc(var(--portal-rail-gap, 1rem) + 0.375rem * var(--nav-p, 0)) !important; }
      ${NAV}[data-collapsed="true"] [data-slot="global-nav-header"] { margin-bottom: calc(var(--portal-rail-gap, 1rem) - 0.25rem) !important; }
      ${NAV} .portal-rail-foot { order: 100000; margin-top: auto !important; }
      ${RAIL_ROWS} { order: 500; flex-shrink: 0; }`,
    order: (key, index) => `${NAV} .portal-rail-group .portal-nav-row[aria-label=${quote(key)}] { order: ${index}; }`
  },
  classic: {
    rows: () => [...document.querySelectorAll(CLASSIC_ITEM)],
    rowAt: target => target.closest?.(CLASSIC_ITEM) ?? null,
    key: row => row.querySelector(`[data-tour^="${CLASSIC_PREFIX}"]`)?.getAttribute('data-tour'),
    selector: key => `${CLASSIC_ITEM}:has([data-tour=${quote(key)}])`,
    css: () => `${CLASSIC_ITEM} { order: 500; }`,
    order: (key, index) => `${CLASSIC_ITEM}:has([data-tour=${quote(key)}]) { order: ${index}; }`
  }
}

/** Merge the on-screen order into the saved one. Buttons that are not showing
 *  right now (a disabled plugin, say) keep their saved slot. */
export function mergeOrder(saved, visible) {
  const showing = new Set(visible)
  const queue = [...visible]
  const merged = saved.map(key => (showing.has(key) ? queue.shift() : key)).filter(Boolean)

  return [...merged, ...queue]
}

/** Move `key` so that it sits at `index` among the other keys. */
export function moveTo(keys, key, index) {
  const rest = keys.filter(k => k !== key)
  rest.splice(index, 0, key)

  return rest
}

export default {
  id: ID,
  name: 'Arrange sidebar',
  description: 'Click and drag the sidebar navigation buttons to reorder them.',

  register(ctx) {
    const load = name => {
      const value = ctx.storage.get(`order.${name}`, [])

      return Array.isArray(value) ? value.filter(k => typeof k === 'string' && k) : []
    }

    const orders = { rail: load('rail'), classic: load('classic') }
    let drag = null

    const style = document.createElement('style')
    style.dataset.plugin = ID
    document.head.appendChild(style)

    const paint = () => {
      const rules = []

      for (const [name, layout] of Object.entries(LAYOUTS)) {
        if (!orders[name].length) continue
        rules.push(layout.css(), ...orders[name].map(layout.order))
      }

      if (drag?.active) {
        rules.push(
          '*, *::before, *::after { cursor: grabbing !important; user-select: none !important; }',
          `${drag.layout.selector(drag.key)} { opacity: 0.55; outline: 1px dashed currentColor; outline-offset: -1px; }`
        )
      }

      style.textContent = rules.join('\n')
    }

    // What the user sees, top to bottom.
    const visibleKeys = layout =>
      layout
        .rows()
        .map(row => ({ key: layout.key(row), top: row.getBoundingClientRect().top }))
        .filter(row => row.key)
        .sort((a, b) => a.top - b.top)
        .map(row => row.key)

    const finish = keep => {
      if (!drag) return
      const { active, name, before } = drag
      drag = null

      if (!active) return

      if (keep) ctx.storage.set(`order.${name}`, orders[name])
      else orders[name] = before

      paint()

      // Letting go over a button must not also open its page.
      const swallow = event => {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      window.addEventListener('click', swallow, true)
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    }

    const onDown = event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || !(event.target instanceof Element)) return

      for (const [name, layout] of Object.entries(LAYOUTS)) {
        const row = layout.rowAt(event.target)
        const key = row && layout.key(row)
        if (!key) continue

        drag = { name, layout, key, x: event.clientX, y: event.clientY, active: false, before: orders[name] }

        // The classic "New session" row has its own drag (into a split), which
        // would fight this one.
        if (name === 'classic') event.stopPropagation()

        return
      }
    }

    const onMove = event => {
      if (!drag) return

      // The button was released somewhere this window never heard about.
      if (event.buttons === 0) return finish(true)

      if (!drag.active) {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_THRESHOLD) return
        drag.active = true
      }

      event.preventDefault()
      const { layout, name, key } = drag

      // The new position is the number of other buttons above the pointer.
      const index = layout.rows().filter(row => {
        if (layout.key(row) === key) return false
        const box = row.getBoundingClientRect()

        return box.top + box.height / 2 < event.clientY
      }).length

      orders[name] = mergeOrder(orders[name], moveTo(visibleKeys(layout), key, index))
      paint()
    }

    const onKey = event => {
      if (event.key !== 'Escape' || !drag?.active) return
      event.preventDefault()
      event.stopImmediatePropagation()
      finish(false)
    }

    ctx.addEventListener(window, 'pointerdown', onDown, true)
    ctx.addEventListener(window, 'pointermove', onMove, true)
    ctx.addEventListener(window, 'pointerup', () => finish(true), true)
    ctx.addEventListener(window, 'pointercancel', () => finish(false), true)
    ctx.addEventListener(window, 'keydown', onKey, true)
    ctx.addEventListener(window, 'blur', () => finish(true))
    ctx.onDispose(() => {
      drag = null
      style.remove()
    })

    ctx.register({
      id: 'reset',
      area: PALETTE_AREA,
      data: {
        id: `${ID}.reset`,
        label: 'Reset sidebar button order',
        keywords: ['sidebar', 'arrange', 'reorder', 'nav', 'default'],
        run: () => {
          for (const name of Object.keys(orders)) {
            orders[name] = []
            ctx.storage.remove(`order.${name}`)
          }

          paint()
          host.notify({ kind: 'success', message: 'Sidebar buttons are back in their original order.' })
        }
      }
    })

    paint()
  }
}
