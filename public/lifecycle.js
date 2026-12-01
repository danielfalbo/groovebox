// A mount owns its DOM, requests, listeners and scheduled work.
export async function surface(host, {signal} = {}, files = ['view.html', 'style.css']) {
  const lifetime = new AbortController();
  const root = host.shadowRoot || host.attachShadow({mode: 'open'});
  if (root.childNodes.length) throw new Error('Host is already mounted.');
  const timers = new Set(), intervals = new Set(), pending = new Set(), cleanups = [];
  let destroyed = false;
  const abort = () => destroy();
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    lifetime.abort();
    signal?.removeEventListener('abort', abort);
    timers.forEach(id => globalThis.clearTimeout(id));
    intervals.forEach(id => globalThis.clearInterval(id));
    pending.forEach(reject => reject(new DOMException('Unmounted', 'AbortError')));
    cleanups.forEach(fn => fn());
    timers.clear(); intervals.clear(); pending.clear();
    root.replaceChildren();
  }
  signal?.addEventListener('abort', abort, {once:true});
  if (signal?.aborted) destroy();
  const url = path => new URL(String(path).replace(/^\/(?!\/)/, ''), import.meta.url);
  async function request(path, options = {}) {
    lifetime.signal.throwIfAborted();
    const res = await globalThis.fetch(url(path), {...options, signal: options.signal
      ? AbortSignal.any([lifetime.signal, options.signal]) : lifetime.signal});
    lifetime.signal.throwIfAborted();
    return res;
  }
  function on(target, event, listener, options = {}) {
    const wrapped = function(event) {
      try { Promise.resolve(listener.call(this,event)).catch(report); } catch(error) { report(error); }
    };
    target.addEventListener(event, wrapped, {...options, signal:lifetime.signal});
  }
  function later(fn, ms) {
    if (destroyed) return;
    const id = globalThis.setTimeout(() => { timers.delete(id); if (!destroyed) Promise.resolve().then(fn).catch(report); }, ms);
    timers.add(id); return id;
  }
  function every(fn, ms) {
    if (destroyed) return;
    const id = globalThis.setInterval(() => { if (!destroyed) Promise.resolve().then(fn).catch(report); }, ms);
    intervals.add(id); return id;
  }
  function delay(ms) {
    return new Promise((resolve, reject) => {
      if (destroyed) { reject(new DOMException('Unmounted','AbortError')); return; }
      pending.add(reject);
      later(() => { pending.delete(reject); resolve(); }, ms);
    });
  }
  function report(error) { if (!destroyed && error?.name !== 'AbortError') console.error(error); }
  try {
    const assets = await Promise.all(files.map(async path => {
      const res = await request(path, {cache:'no-cache'});
      if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      const text = await res.text(); lifetime.signal.throwIfAborted(); return text;
    }));
    root.innerHTML = '<style>:host{display:block;height:100%;min-width:0;isolation:isolate} .mount-boundary{height:100%;min-height:0;overflow:hidden;transform:translateZ(0)} .app-surface{box-sizing:border-box;position:relative;isolation:isolate;min-width:0;height:100%;overflow:auto}</style><div class="mount-boundary"><div class="app-surface"></div></div>';
    const shell = root.querySelector('.app-surface');
    // Rewrite inert markup before connecting it: WebKit can fetch an image
    // immediately on insertion, before a later src correction would run.
    const template = document.createElement('template');
    template.innerHTML = assets[0];
    template.content.querySelectorAll('[src],[href],[poster]').forEach(element => {
      for (const attr of ['src','href','poster']) {
        const value = element.getAttribute(attr);
        if (value && !value.startsWith('#')) element.setAttribute(attr,url(value).href);
      }
    });
    shell.append(template.content);
    const style = document.createElement('style'); style.textContent = assets[1].replace(/url\((['"]?)([^'")]+)\1\)/g,
      (_, quote, value) => `url("${new URL(value, url(files[1]))}")`); root.prepend(style);
    return {root, shell, url, fetch:request, on, later, every, delay, report, destroy,
      signal:lifetime.signal, cleanups,
      cancelLater:id=>{timers.delete(id);globalThis.clearTimeout(id);},
      cancelEvery:id=>{intervals.delete(id);globalThis.clearInterval(id);},
      get destroyed(){return destroyed;}};
  } catch (error) { destroy(); throw error; }
}
