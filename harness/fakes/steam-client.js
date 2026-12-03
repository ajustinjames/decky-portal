// window.SteamClient is the native bridge the real client injects: nested namespaces of methods
// (SteamClient.Apps.RegisterForAppDetails, SteamClient.System.UI.RegisterForFocusChangeEvents, ...).
// Without a client, every PascalCase member at any depth is a callable stub that returns an inert
// result, so Steam's and @decky/ui's incidental calls (sounds, telemetry, focus) don't throw.
//
// Only PascalCase names are synthesised, which is how Steam names every namespace and method.
// @decky/ui's module scans probe camelCase props (`m[prop]?.contextType?._currentValue`,
// `m.render.toString()`); an "answer anything" proxy would match those and make @decky/ui pick the
// wrong Steam modules. This models no Steam state; anything Portal relies on gets its own fake.

// Most methods are async (callers `.then` them); Register* methods return a handle that callers
// `.unregister()` later. A resolved promise with an unregister method serves both.
const result = () => Object.assign(Promise.resolve(undefined), { unregister() {} });

const node = (name) => {
  const children = new Map();
  const fn = () => result();
  Object.defineProperty(fn, 'name', { value: name });
  return new Proxy(fn, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^[A-Z]/.test(prop)) {
        if (!children.has(prop)) children.set(prop, node(`${name}.${prop}`));
        return children.get(prop);
      }
      // Everything else behaves like a plain function (toString, name, call, ...).
      return Reflect.get(target, prop, receiver);
    },
  });
};

export const installSteamClientStub = () => {
  window.SteamClient ??= node('SteamClient');
};
