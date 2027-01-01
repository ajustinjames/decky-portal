// Boots Valve's Steam UI bundle far enough for @decky/ui to resolve against it, then loads the
// built Portal plugin the way Decky Loader does. Results go on window.__harness for Playwright.
//
// Approach credit: telyn/decky-plugin-components-demo (BSD-3-Clause) showed that serving the real
// steamui bundle with a permissive SteamClient stub is enough for @decky/ui's module scan.

import { installDeckyApi } from './fakes/decky.js';
import { installSteamClientStub } from './fakes/steam-client.js';
import {
  createMainWindow,
  findWindowInstanceContext,
  installNavTrees,
  withMainWindow,
} from './fakes/steam-windows.js';

const harness = (window.__harness = { status: 'booting', errors: [] });
const statusEl = document.getElementById('boot-status');
const setStatus = (status) => {
  harness.status = status;
  statusEl.textContent = status;
};

// Everything that goes wrong, Steam's own startup noise included (it has no client or network).
// pluginErrors is the subset that matters: errors from our React roots (Portal and @decky/ui
// rendering) and errors whose stack runs through the plugin or @decky/ui.
const fromPlugin = (text) => /\/__(portal|dfl)\//.test(text);
const record = (error) => {
  const text = String(error?.stack ?? error?.message ?? error);
  harness.errors.push(text);
  if (fromPlugin(text)) harness.pluginErrors.push(text);
};
harness.pluginErrors = [];
window.addEventListener('error', (event) => record(event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => record(event.reason));
const rootOptions = {
  onUncaughtError: (error) =>
    harness.pluginErrors.push(`uncaught render error: ${error?.stack ?? error}`),
  onCaughtError: (error) =>
    harness.pluginErrors.push(`caught render error: ${error?.stack ?? error}`),
};

const loadScript = (src, type) =>
  new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.type = type;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(el);
  });

// Steam's library.js keeps loading chunks after its first script runs. @decky/ui scans modules
// once, so wait until chunk <script>/<link> insertion has gone quiet.
const waitForQuiet = (quietMs, timeoutMs) =>
  new Promise((resolve) => {
    let timer;
    const done = () => {
      observer.disconnect();
      resolve();
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(done, quietMs);
    };
    const observer = new MutationObserver((mutations) => {
      if (
        mutations.some((m) =>
          [...m.addedNodes].some((n) => n.nodeName === 'SCRIPT' || n.nodeName === 'LINK'),
        )
      ) {
        reset();
      }
    });
    observer.observe(document.head, { childList: true });
    observer.observe(document.body, { childList: true });
    reset();
    setTimeout(done, timeoutMs);
  });

let steamModules = [];

// @decky/ui also looks at variables Steam's modules don't export. Page code can't reach those, so
// Decky's backend reads a module's scope over the DevTools protocol, given any function from it.
// Playwright plays the backend here (__harnessResolveScope in e2e/harness.ts).
const resolveModuleScope = async (objectFromScope) => {
  const { scopes, scopedObjects } = window._deckyModuleResolverInternals;
  const id = ++lastScopeId;
  scopedObjects.set(id, objectFromScope);
  try {
    await window.__harnessResolveScope(id);
    return scopes.get(id);
  } finally {
    scopes.delete(id);
    scopedObjects.delete(id);
  }
};
let lastScopeId = 0;

// Same steps and lookups Decky Loader 4 uses to expose Steam's React to plugins.
const exposeSteamReact = async () => {
  if (!window.__harnessResolveScope)
    throw new Error('the harness needs Playwright; run pnpm test:e2e or pnpm harness');
  window._deckyModuleResolverInternals = { scopes: new Map(), scopedObjects: new Map() };
  // Extension-less, as @decky/ui imports it: another URL would be a second, empty module registry.
  const {
    initModules,
    findModule: find,
    modules,
    moduleScopes,
  } = await import('/__dfl/module-system');
  await initModules(resolveModuleScope);
  window.SP_REACT = find((m) => m.Component && m.PureComponent && m.useLayoutEffect);
  window.SP_REACTDOM =
    find((m) => m.createPortal && m.createRoot) ||
    find((m) => m.createPortal && m.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE);
  // React 19 moved createRoot to react-dom/client, a separate module. The harness needs it to mount
  // Decky's surfaces; plugins only ever see SP_REACTDOM, as on a real Deck.
  harness.createRoot = find((m) => typeof m.createRoot === 'function')?.createRoot;
  const jsx = find((m) => (m.jsx && m.jsxs) || (m.jsx && Object.keys(m).length === 1));
  window.SP_JSX = jsx?.jsxs
    ? jsx
    : { jsx: jsx?.jsx, jsxs: jsx?.jsx, Fragment: window.SP_REACT?.Fragment };
  steamModules = [...modules.values(), ...moduleScopes.values()].filter(Boolean);
};

const boot = async () => {
  installSteamClientStub();

  setStatus('loading Steam UI bundle');
  const html = await (await fetch('/index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) {
    const el = document.createElement('link');
    el.rel = 'stylesheet';
    el.href = link.getAttribute('href');
    document.head.appendChild(el);
  }
  for (const script of doc.querySelectorAll('script')) {
    if (script.src) {
      await loadScript(script.getAttribute('src'), script.type);
    } else {
      // Inline globals such as CLSTAMP.
      (0, eval)(script.textContent);
    }
  }

  setStatus('waiting for Steam chunks');
  await waitForQuiet(2000, 20000);

  setStatus('exposing Steam React');
  await exposeSteamReact();
  if (!window.SP_REACT || !window.SP_REACTDOM)
    throw new Error('could not find React/ReactDOM in Steam modules');

  setStatus('loading @decky/ui');
  window.DFL = await import('/__dfl/index.js');

  setStatus('installing Steam and Decky fakes');
  const screen = document.getElementById('screen');
  const calls = (harness.calls = []);
  const windows = installNavTrees(screen);
  const mainWindow = createMainWindow(document.getElementById('fake-browser-views'), calls);
  window.DFL = withMainWindow(window.DFL, mainWindow);
  const decky = installDeckyApi(calls);

  setStatus('loading Portal');
  const pluginModule = await import(`/__portal/index.js?t=${Date.now()}`);
  const plugin = pluginModule.default();

  const React = window.SP_REACT;
  const h = React.createElement;
  const WindowContext = findWindowInstanceContext(React, steamModules);
  const inWindow = (children) =>
    WindowContext ? h(WindowContext.Provider, { value: mainWindow }, children) : children;

  // Decky renders global components inside Steam's main window; render them on our fake screen.
  const GlobalComponents = () => {
    const [, force] = React.useReducer((n) => n + 1, 0);
    React.useEffect(() => decky.subscribe(force), []);
    return h(
      React.Fragment,
      null,
      [...decky.globalComponents].map(([name, C]) => h(C, { key: name })),
    );
  };
  const globalRoot = harness.createRoot(document.getElementById('global-components'), rootOptions);
  globalRoot.render(inWindow(h(GlobalComponents)));

  // The QAM panel: Decky shows the plugin's titleView and content inside the Quick Access Menu.
  // The QAM panel. Decky mounts a plugin's titleView and content only while its QAM page is open
  // (Portal relies on that: opening the panel opens the view), so mount and unmount with the QAM.
  const qamEl = document.getElementById('qam');
  let qamRoot = null;
  const setQamPanel = (open) => {
    if (open && !qamRoot) {
      qamRoot = harness.createRoot(qamEl, rootOptions);
      qamRoot.render(
        inWindow(
          h(
            'div',
            { className: 'harness-qam-panel' },
            h('div', { className: 'harness-qam-title' }, plugin.titleView),
            plugin.content,
          ),
        ),
      );
    } else if (!open && qamRoot) {
      qamRoot.unmount();
      qamRoot = null;
    }
    qamEl.hidden = !open;
  };

  harness.api = {
    /** Open or close a fake Steam window: 'nav' | 'qam' | 'keyboard'. Opening 'qam' shows the panel. */
    setWindow(key, open) {
      windows.set(key, open);
      if (key === 'qam') setQamPanel(open);
    },
    /** What Portal has asked of each BrowserView so far. */
    views: () =>
      [...document.querySelectorAll('.fake-browser-view')].map((el) => ({
        name: el.dataset.name,
        visible: !el.hidden,
        bounds: el.style.left
          ? {
              x: parseFloat(el.style.left),
              y: parseFloat(el.style.top),
              width: parseFloat(el.style.width),
              height: parseFloat(el.style.height),
            }
          : null,
        url: el.textContent || null,
      })),
    /** Unload the plugin the way Decky does. */
    unload() {
      setQamPanel(false);
      plugin.onDismount?.();
    },
  };

  setStatus('ready');
};

boot().catch((error) => {
  harness.errors.push(String(error.stack ?? error));
  harness.pluginErrors.push(`boot failed: ${error.stack ?? error}`);
  setStatus(`failed: ${error.message}`);
});
