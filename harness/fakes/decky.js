// Fake of the API Decky Loader hands to @decky/api (window.__DECKY_SECRET_INTERNALS_…). Global
// components are kept in a small store the harness renders; backend calls are recorded and resolve
// to undefined (Portal has no Python backend).

export const installDeckyApi = (calls) => {
  const globalComponents = new Map();
  const listeners = new Set();
  const notify = () => {
    for (const listener of listeners) listener();
  };

  const routerHook = {
    addGlobalComponent(name, component) {
      calls.push({ method: 'addGlobalComponent', args: [name] });
      globalComponents.set(name, component);
      notify();
    },
    removeGlobalComponent(name) {
      calls.push({ method: 'removeGlobalComponent', args: [name] });
      globalComponents.delete(name);
      notify();
    },
    addRoute: (path) => calls.push({ method: 'addRoute', args: [path] }),
    removeRoute: (path) => calls.push({ method: 'removeRoute', args: [path] }),
    addPatch: () => undefined,
    removePatch: () => undefined,
  };

  const api = {
    _version: 1,
    routerHook,
    toaster: { toast: (toast) => calls.push({ method: 'toast', args: [toast] }) },
    call: async (method, ...args) => void calls.push({ method: `backend:${method}`, args }),
    callable:
      (method) =>
      async (...args) =>
        void calls.push({ method: `backend:${method}`, args }),
    addEventListener: (_event, listener) => listener,
    removeEventListener: () => undefined,
    openFilePicker: async () => undefined,
    executeInTab: async () => ({ success: false, result: 'not available in the harness' }),
    fetchNoCors: async () => ({ success: false, result: 'not available in the harness' }),
    getExternalResourceURL: (url) => url,
    injectCssIntoTab: async () => undefined,
    removeCssFromTab: async () => undefined,
  };

  window.__DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit = {
    connect: (version, pluginName) => {
      calls.push({ method: 'connect', args: [version, pluginName] });
      return api;
    },
  };

  return {
    globalComponents,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
