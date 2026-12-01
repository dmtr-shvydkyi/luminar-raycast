// Stand-in for @raycast/api outside Raycast (scripts only). Every export is a proxy whose
// properties are their own names, e.g. Icon.Cart === "Cart"; functions are no-ops.
const named = (name) => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => name : String(k)) });
const NAMES = ["Icon", "Color", "Image", "Keyboard", "Action", "ActionPanel", "List", "Toast", "LocalStorage",
  "environment", "closeMainWindow", "showHUD", "showToast", "open", "getPreferenceValues", "LaunchType"];
const api = {};
for (const n of NAMES) api[n] = named(n);
module.exports = api;
