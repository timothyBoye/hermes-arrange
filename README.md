# hermes-arrange

Click and drag the Hermes Desktop sidebar buttons to reorder them and add dividers to group them.

## Use

- Drag a button up or down and let go.
- Press **Esc** while dragging to cancel.
- Right-click the buttons and select Add Divider Or press ⌘K, then
  **Add sidebar divider** to add movable dividers between the buttons.^
- To undo everything: ⌘K, then **Reset sidebar order and dividers**.

^In the classic layout, buttons keep their own right-click menu, so add dividers
with ⌘K.

## Install

Repository: <https://github.com/timothyBoye/hermes-arrange>

In Hermes Desktop:

1. Open the **Plugins** page and choose **Install from Git**.
2. Paste `https://github.com/timothyBoye/hermes-arrange`.
3. Choose **Review repository**, then **Install**.

Or from a terminal:

```sh
hermes plugins install https://github.com/timothyBoye/hermes-arrange
```

The terminal may warn that there is no `plugin.yaml`. That is expected, because
this plugin only changes the desktop app. If nothing changes, press ⌘K and run
**Reload desktop plugins**.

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

## Licence

© 2026 Timothy Boye. Licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](LICENSE).
You may use, share and change this plugin, including commercially, as long as you
give credit, link to the licence and say if you made changes.
