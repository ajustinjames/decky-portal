// Fakes for the Steam windows Portal looks at. On a Deck these are separate CEF windows; Portal
// only reads their bounds and visibility through @decky/ui's getGamepadNavigationTrees(), and
// creates its BrowserView through Router.WindowStore.GamepadUIMainWindowInstance.

// Approximate Deck layout in CSS px on the 854×534 logical screen. Calibrate against a real Deck
// (screenLeft/outerWidth of each window) before trusting pixel-exact assertions.
export const DECK_WINDOWS = {
  nav: {
    id: 'MainNavMenuContainer',
    x: 0,
    y: 0,
    width: 260,
    height: 534,
    color: 'rgba(23, 26, 33, 0.92)',
  },
  qam: {
    id: 'QuickAccess-NA',
    x: 854 - 330,
    y: 0,
    width: 330,
    height: 534,
    color: 'rgba(23, 26, 33, 0.92)',
  },
  keyboard: {
    id: 'virtual keyboard',
    x: 0,
    y: 534 - 240,
    width: 854,
    height: 240,
    color: 'rgba(40, 44, 52, 0.95)',
  },
};

/** Installs fake nav trees; returns setters to open and close each Steam window. */
export const installNavTrees = (screen) => {
  const trees = [];
  const state = {};

  for (const [key, spec] of Object.entries(DECK_WINDOWS)) {
    const el = document.createElement('div');
    el.className = 'fake-steam-window';
    el.dataset.window = key;
    el.hidden = true;
    Object.assign(el.style, {
      left: `${spec.x}px`,
      top: `${spec.y}px`,
      width: `${spec.width}px`,
      height: `${spec.height}px`,
      background: spec.color,
    });
    el.textContent = spec.id;
    screen.appendChild(el);

    const fakeWindow = {
      document: {
        get hidden() {
          return el.hidden;
        },
      },
      screenLeft: spec.x,
      screenTop: spec.y,
      outerWidth: spec.width,
      outerHeight: spec.height,
    };
    const tree = {
      id: spec.id,
      m_ID: spec.id,
      m_Root: { m_element: { ownerDocument: { defaultView: fakeWindow } } },
    };
    state[key] = { el, tree };
  }

  const sync = () => {
    trees.length = 0;
    for (const { el, tree } of Object.values(state)) {
      // Portal treats the keyboard as open whenever its tree exists, and the nav/QAM as open when
      // their window's document is visible. Keep hidden nav/QAM trees around, as Steam does.
      if (tree.id === DECK_WINDOWS.keyboard.id && el.hidden) continue;
      trees.push(tree);
    }
  };
  sync();

  const controller = { m_ActiveContext: { m_rgGamepadNavigationTrees: trees } };
  // @decky/ui's getFocusNavController() checks window.GamepadNavTree first.
  window.GamepadNavTree = { m_context: { m_controller: controller } };

  return {
    set(key, open) {
      state[key].el.hidden = !open;
      sync();
    },
    isOpen: (key) => !state[key].el.hidden,
  };
};

/**
 * Steam components read their window instance (stores for composition, menus, keyboard...) from a
 * React context. Find it without relying on minified names: take Steam's own accessor for the
 * composition store and see which context feeds it.
 */
export const findWindowInstanceContext = (React, modules) => {
  const contextType = Symbol.for('react.context');
  const contexts = new Set();
  let accessor;
  for (const m of modules) {
    for (const value of Object.values(m)) {
      try {
        if (value?.$$typeof === contextType) contexts.add(value);
        else if (
          typeof value === 'function' &&
          /^function \w*\(\)\{return\(0,[\w$]+\.[\w$]+\)\(\)\?\.CompositionStateStore\}$/.test(
            value.toString(),
          )
        ) {
          accessor = value;
        }
      } catch {
        // Getters of modules that failed to initialise.
      }
    }
  }
  if (!accessor) return null;

  // Call the accessor during a render with each candidate context primed with a marker.
  const marker = { CompositionStateStore: {} };
  let found = null;
  const Probe = () => {
    for (const context of contexts) {
      const previous = context._currentValue;
      context._currentValue = marker;
      try {
        if (accessor() === marker.CompositionStateStore) found = context;
      } catch {
        // Not this one.
      } finally {
        context._currentValue = previous;
      }
      if (found) break;
    }
    return null;
  };
  const root = window.__harness.createRoot(document.createElement('div'));
  window.SP_REACTDOM.flushSync(() => root.render(React.createElement(Probe)));
  root.unmount();
  return found;
};

/**
 * Fake GamepadUIMainWindowInstance whose CreateBrowserView draws a box where the real view would
 * be and records every call, so tests can assert what Portal asked Steam to do. Also stands in for
 * the window instance Steam components get from context (composition requests are recorded).
 */
export const createMainWindow = (layer, calls) => {
  let nextId = 1;
  const compositionRequests = new Map();
  return {
    CompositionStateStore: {
      AddMinimumCompositionStateRequest: (state, owner) => {
        calls.push({ method: 'AddMinimumCompositionStateRequest', args: [state] });
        compositionRequests.set(owner ?? 'default', state);
      },
      ChangeMinimumCompositionStateRequest: (from, to, owner) => {
        calls.push({ method: 'ChangeMinimumCompositionStateRequest', args: [from, to] });
        if (to == null) compositionRequests.delete(owner ?? 'default');
        else compositionRequests.set(owner ?? 'default', to);
      },
      RemoveMinimumCompositionStateRequest: (state, owner) => {
        calls.push({ method: 'RemoveMinimumCompositionStateRequest', args: [state] });
        compositionRequests.delete(owner ?? 'default');
      },
      GetCompositionState: () => Math.max(0, ...compositionRequests.values()),
    },
    CreateBrowserView(name, options) {
      const id = nextId++;
      const el = document.createElement('div');
      el.className = 'fake-browser-view';
      el.dataset.name = name;
      el.dataset.viewId = String(id);
      el.hidden = true;
      layer.appendChild(el);
      const record = (method, ...args) =>
        calls.push({ view: id, method, args, at: performance.now() });
      record('CreateBrowserView', name, ...(options === undefined ? [] : [options]));

      const view = { id, url: null, visible: false, bounds: null, destroyed: false };
      const browser = {
        SetVisible(visible) {
          record('SetVisible', visible);
          view.visible = visible;
          el.hidden = !visible;
        },
        SetBounds(x, y, width, height) {
          record('SetBounds', x, y, width, height);
          view.bounds = { x, y, width, height };
          Object.assign(el.style, {
            left: `${x}px`,
            top: `${y}px`,
            width: `${width}px`,
            height: `${height}px`,
          });
        },
      };
      return {
        GetBrowser: () => browser,
        LoadURL(url) {
          record('LoadURL', url);
          view.url = url;
          el.textContent = url;
        },
        Destroy() {
          record('Destroy');
          view.destroyed = true;
          el.remove();
        },
        __state: view,
      };
    },
  };
};

/** A read-only view of `target` with some properties replaced. Steam's own object is untouched. */
const overlay = (target, overrides) =>
  new Proxy(
    {},
    {
      get: (_t, prop) => (prop in overrides ? overrides[prop] : Reflect.get(target, prop, target)),
      has: (_t, prop) => prop in overrides || prop in target,
    },
  );

/**
 * Returns a DFL object for plugins whose Router.WindowStore.GamepadUIMainWindowInstance is our fake.
 * Steam defines that property as non-configurable, so we hand plugins a forwarding view instead
 * of patching Steam's store.
 */
export const withMainWindow = (dfl, mainWindow) => {
  const store = dfl.Router?.WindowStore;
  if (!store) throw new Error('Router.WindowStore not found in Steam modules');
  const router = overlay(dfl.Router, {
    WindowStore: overlay(store, { GamepadUIMainWindowInstance: mainWindow }),
  });
  return { ...dfl, Router: router };
};
