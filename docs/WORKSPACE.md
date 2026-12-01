# Native workspace mount

`workspace.js` exports `await mount(host, {signal, onContext} = {})` and returns
`{update: async () => ..., destroy: () => ...}`. Both the standalone page and
embedded mode use this implementation. No iframe or runtime code evaluation.

- One ShadowRoot and independent state per host. Mount into an empty host;
  `destroy()` is idempotent, empties the shadow tree and permits remounting.
- Aborting `signal` cancels requests/listeners and tears down the surface.
  In-flight mount rejects with `AbortError`; update refreshes the current view.
- Assets/API URLs derive from the modules' `import.meta.url`. Proxy prefixes
  work without changing the parent page URL or globals.
- Give the host a bounded height (for example `height: 100%` inside a sized flex
  pane). Overlays stay inside that pane; the app owns its internal scrolling.
- No service worker existed in this app; mounting registers none.

`public/app.js` now contains the library, playlist, BPM, local-library and
server playback mirror. `public/view.html` and `style.css` supply its markup and
styles; `local.js` was folded into the same factory. Event actions are ordinary
lexical callbacks with inert data attributes. No `window.fallbackCover` or global
navigation functions remain. Vendor styles and icon fonts remain local; font
faces, ResizeObserver, requests, polling and delayed work are cleaned up.
Unmounting the UI does not stop the independent server/ALSA player.

`public/standalone.js` alone owns browser history and document title. It passes
`route`, `onNavigate` and `onTitle` to the mount; embedded navigation stays local.
`update({route})` optionally opens a route. The standalone bootstrap resolves its
root from deep links, including proxy prefixes. Entry cache version is **13**.

Validation:

```sh
timeout 360s sh e2e/run.sh
timeout 30s python3 -m unittest discover -s scripts -p 'test_*.py'
timeout 120s env NODE_PATH=/home/me/.npm-global/lib/node_modules node e2e/test_workspace.cjs
```

Existing E2E uses only a disposable SQLite snapshot; tests now query the app's
shadow root and wait for real polling instead of calling page globals. Native
smoke tests use synthetic HTTP fixtures in Chromium/WebKit: two mounts,
isolation, prefixes, local navigation, update/destroy/remount, canceled assets
and API calls, and standalone deep links. Real playback/sync is excluded.

Current Go server already serves all new files with JavaScript MIME and reads
static files from disk. **No rebuild/restart required.** Reload existing tabs.
