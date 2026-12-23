// hermes-arrange: click and drag the sidebar navigation buttons to reorder them.
//
// The order is applied with a generated stylesheet (CSS `order`), so React's
// own elements are never moved and re-renders cannot undo it. Dividers are the
// one thing the plugin adds: its own elements, placed among the buttons.
import { host, PALETTE_AREA } from '@hermes/plugin-sdk'

const ID = 'hermes-arrange'
const DRAG_THRESHOLD = 6 // px of movement before a click becomes a drag

const NAV = '[data-slot="global-nav"]'
const RAIL_ROWS = `${NAV} :is([data-slot="rail-core"], [data-slot="rail-plugins"]) .portal-nav-row`
const CLASSIC_PREFIX = 'sidebar-nav-'
const CLASSIC_ITEM = `[data-tour="sessions-sidebar"] li:has([data-tour^="${CLASSIC_PREFIX}"])`
const CLASSIC_DIVIDER = '[data-tour="sessions-sidebar"] li[data-arrange-divider]'

const DIVIDER = 'data-arrange-divider'
const MENU = 'data-arrange-menu'
const isDivider = key => key.startsWith('divider:')

const quote = value => `"${String(value).replace(/["\\]/g, '\\$&')}"`

// The two sidebar layouts. A row is identified by its label in the newer
// layout (the only stable handle it has) and by its id in the classic one.
const LAYOUTS = {
  rail: {
    // Where this layout's dividers live, and what element one is.
    host: () => document.querySelector(NAV),
    tag: 'div',
    rows: () => [...document.querySelectorAll(`${RAIL_ROWS}, ${NAV} > [${DIVIDER}]`)],
    rowAt: target => target.closest?.(`${RAIL_ROWS}, ${NAV} > [${DIVIDER}]`) ?? null,
    key: row => row.getAttribute(DIVIDER) ?? row.getAttribute('aria-label'),
    selector: key =>
      isDivider(key) ? `[${DIVIDER}=${quote(key)}]` : `${NAV} .portal-nav-row[aria-label=${quote(key)}]`,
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
    order: (key, index) =>
      isDivider(key)
        ? `${NAV} > [${DIVIDER}=${quote(key)}] { order: ${index}; }`
        : `${NAV} .portal-rail-group .portal-nav-row[aria-label=${quote(key)}] { order: ${index}; }`
  },
  classic: {
    host: () => document.querySelector(CLASSIC_ITEM)?.parentElement ?? null,
    tag: 'li',
    rows: () => [...document.querySelectorAll(`${CLASSIC_ITEM}, ${CLASSIC_DIVIDER}`)],
    rowAt: target => target.closest?.(`${CLASSIC_ITEM}, ${CLASSIC_DIVIDER}`) ?? null,
    key: row =>
      row.getAttribute(DIVIDER) ??
      row.querySelector(`[data-tour^="${CLASSIC_PREFIX}"]`)?.getAttribute('data-tour'),
    selector: key =>
      isDivider(key) ? `[${DIVIDER}=${quote(key)}]` : `${CLASSIC_ITEM}:has([data-tour=${quote(key)}])`,
    css: () => `${CLASSIC_ITEM} { order: 500; }`,
    order: (key, index) =>
      isDivider(key)
        ? `[${DIVIDER}=${quote(key)}] { order: ${index}; }`
        : `${CLASSIC_ITEM}:has([data-tour=${quote(key)}]) { order: ${index}; }`
  }
}

// A divider is a thin line inside a taller strip, so there is something to grab.
const BASE_CSS = `
  [${DIVIDER}] { display: flex; align-items: center; flex: none; height: 9px; padding-inline: 8px;
    order: 500; list-style: none; cursor: grab; -webkit-app-region: no-drag; }
  [${DIVIDER}]::after { content: ""; flex: 1; height: 1px;
    background: var(--portal-stroke-divider, var(--ui-stroke-secondary, currentColor)); }
  [${MENU}] { position: fixed; z-index: 2147483647; min-width: 170px; padding: 4px; border-radius: 8px;
    border: 1px solid var(--ui-stroke-secondary, #8884); background: var(--ui-bg-elevated, Canvas);
    color: var(--ui-text-primary, CanvasText); box-shadow: 0 8px 24px #0004; -webkit-app-region: no-drag; }
  [${MENU}] button { display: block; width: 100%; padding: 5px 8px; border: 0; border-radius: 5px;
    background: none; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
  [${MENU}] button:is(:hover, :focus-visible) { background: var(--ui-control-hover-background, #8883); }`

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
  description: 'Drag the sidebar navigation buttons to reorder them, and add dividers.',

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

    let menu = null
    let serial = 0

    // Make the dividers on screen match the saved ones. Hermes can rebuild the
    // sidebar at any time, so this also puts back any that went with it.
    const sync = () => {
      for (const [name, layout] of Object.entries(LAYOUTS)) {
        const parent = layout.host()
        const wanted = new Set(orders[name].filter(isDivider))

        for (const node of document.querySelectorAll(`${layout.tag}[${DIVIDER}][data-layout="${name}"]`)) {
          const key = node.getAttribute(DIVIDER)

          if (node.parentElement === parent && wanted.has(key)) wanted.delete(key)
          else node.remove()
        }

        if (!parent) continue

        for (const key of wanted) {
          const node = document.createElement(layout.tag)
          node.setAttribute(DIVIDER, key)
          node.dataset.layout = name
          node.setAttribute('role', 'separator')
          // Keeps Hermes's own app-wide right-click menu from opening too.
          node.setAttribute('data-context-menu-skip', '')
          node.title = 'Drag to move, right-click to remove'
          parent.appendChild(node)
        }
      }
    }

    const paint = () => {
      sync()
      const rules = [BASE_CSS]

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

    const save = name => {
      ctx.storage.set(`order.${name}`, orders[name])
      paint()
    }

    // Add a divider under the button `after`, or at the bottom.
    const addDivider = (name, after) => {
      const keys = visibleKeys(LAYOUTS[name])
      const key = `divider:${Date.now().toString(36)}-${++serial}`
      const at = keys.indexOf(after)
      keys.splice(at < 0 ? keys.length : at + 1, 0, key)
      orders[name] = mergeOrder(orders[name], keys)
      save(name)
    }

    const removeDivider = (name, key) => {
      orders[name] = orders[name].filter(k => k !== key)
      save(name)
    }

    const closeMenu = () => {
      menu?.remove()
      menu = null
    }

    const openMenu = (x, y, label, run) => {
      closeMenu()
      menu = document.createElement('div')
      menu.setAttribute(MENU, '')
      menu.setAttribute('role', 'menu')

      const item = document.createElement('button')
      item.type = 'button'
      item.setAttribute('role', 'menuitem')
      item.textContent = label
      item.addEventListener('click', () => {
        closeMenu()
        run()
      })

      menu.appendChild(item)
      document.body.appendChild(menu)
      const box = menu.getBoundingClientRect()
      menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - box.width - 4))}px`
      menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - box.height - 4))}px`
      item.focus()
    }

    const onContextMenu = event => {
      if (!(event.target instanceof Element)) return

      for (const [name, layout] of Object.entries(LAYOUTS)) {
        const row = layout.rowAt(event.target)
        const key = row && layout.key(row)

        // Classic buttons already have a right-click menu of their own.
        if (!key || (name === 'classic' && !isDivider(key))) continue

        event.preventDefault()
        event.stopImmediatePropagation()

        if (isDivider(key)) openMenu(event.clientX, event.clientY, 'Remove divider', () => removeDivider(name, key))
        else openMenu(event.clientX, event.clientY, 'Add divider below', () => addDivider(name, key))

        return
      }
    }

    const onDown = event => {
      if (menu && event.target instanceof Node && !menu.contains(event.target)) closeMenu()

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
      if (event.key !== 'Escape' || !(menu || drag?.active)) return
      event.preventDefault()
      event.stopImmediatePropagation()

      if (menu) closeMenu()
      else finish(false)
    }

    ctx.addEventListener(window, 'pointerdown', onDown, true)
    ctx.addEventListener(window, 'pointermove', onMove, true)
    ctx.addEventListener(window, 'pointerup', () => finish(true), true)
    ctx.addEventListener(window, 'pointercancel', () => finish(false), true)
    ctx.addEventListener(window, 'keydown', onKey, true)
    ctx.addEventListener(window, 'blur', () => {
      closeMenu()
      finish(true)
    })
    ctx.addEventListener(window, 'contextmenu', onContextMenu, true)

    // Put dividers back after Hermes redraws the sidebar. At most once a frame,
    // because chat text streaming in changes the page constantly.
    let frame = 0
    const observer = new MutationObserver(() => {
      if (frame || !Object.values(orders).some(keys => keys.some(isDivider))) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        sync()
      })
    })
    observer.observe(document.body, { childList: true, subtree: true })

    ctx.onDispose(() => {
      drag = null
      observer.disconnect()
      window.cancelAnimationFrame(frame)
      closeMenu()
      document.querySelectorAll(`[${DIVIDER}]`).forEach(node => node.remove())
      style.remove()
    })

    ctx.register({
      id: 'add-divider',
      area: PALETTE_AREA,
      data: {
        id: `${ID}.add-divider`,
        label: 'Add sidebar divider',
        keywords: ['sidebar', 'arrange', 'separator', 'line', 'nav'],
        run: () => {
          const name = Object.keys(LAYOUTS).find(n => LAYOUTS[n].rows().some(row => row.offsetHeight))

          if (!name) {
            host.notify({ kind: 'error', message: 'Show the sidebar first, then add the divider.' })

            return
          }

          addDivider(name)
          host.notify({ kind: 'success', message: 'Divider added at the bottom. Drag it where you want it.' })
        }
      }
    })

    ctx.register({
      id: 'reset',
      area: PALETTE_AREA,
      data: {
        id: `${ID}.reset`,
        label: 'Reset sidebar order and dividers',
        keywords: ['sidebar', 'arrange', 'reorder', 'nav', 'default'],
        run: () => {
          for (const name of Object.keys(orders)) {
            orders[name] = []
            ctx.storage.remove(`order.${name}`)
          }

          paint()
          host.notify({ kind: 'success', message: 'Sidebar buttons are back in their original order, with no dividers.' })
        }
      }
    })

    paint()
  }
}
