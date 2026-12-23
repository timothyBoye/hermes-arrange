# hermes-arrange

Click and drag the Hermes Desktop sidebar buttons to reorder them. The order is
kept when you quit and reopen Hermes.

## Use

- Drag a button up or down and let go.
- Press **Esc** while dragging to cancel.
- To undo everything: ⌘K, then **Reset sidebar order and dividers**.

## Dividers

- Right-click a button, then **Add divider below**. Or press ⌘K, then
  **Add sidebar divider** (it appears at the bottom).
- Drag a divider to move it.
- Right-click a divider, then **Remove divider**.

In the classic layout, buttons keep their own right-click menu, so add dividers
with ⌘K.

The bell and Settings buttons at the bottom stay where they are.

Once you have arranged the buttons, the line between built-in and plugin buttons
is hidden, so they can be mixed freely.

## Install

```sh
ln -s ~/Code_Projects/Hermes-Plugins/hermes-arrange ~/.hermes/desktop-plugins/hermes-arrange
```

Hermes loads it within a few seconds (or ⌘K, **Reload desktop plugins**).

## Limits

- In the newer layout, buttons are remembered by their name. If you change the
  app's language, or a plugin renames its page, arrange those buttons again.
- In the classic layout, dragging "New session" reorders it, so you can no longer
  drag it into a split view while this plugin is on.
- Keyboard Tab order stays the original one.
- It depends on how Hermes draws its sidebar, so a future update could stop it
  working. If that happens the buttons simply return to their original order.

## Test

`node test/build-page.mjs` writes `test/page.html`, a stand-in sidebar that loads
the real plugin. Serve this folder over HTTP and drag its buttons.
