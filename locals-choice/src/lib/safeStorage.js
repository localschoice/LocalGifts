// localStorage/sessionStorage can throw (Safari Lockdown Mode, "Block All Cookies",
// some in-app WebViews) even for plain getItem/setItem calls. These wrappers make
// storage access a no-op instead of crashing the render tree.
export function safeGet(key, storage = window.localStorage) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key, value, storage = window.localStorage) {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeRemove(key, storage = window.localStorage) {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
