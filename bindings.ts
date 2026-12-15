export const actionsByKey: Record<string, string> = {
  KeyW: "Forward",
  KeyA: "Left",
  KeyS: "Backpedal",
  KeyD: "Right",
  Space: "Jump",
  ShiftLeft: "Sprint",
  KeyE: "Interact",
  KeyR: "Reload",
  KeyQ: "Dash",
  KeyC: "Slide / Slam",
  KeyF: "Route guide",
  KeyP: "Pause",
  KeyH: "Toggle HUD",
  KeyG: "Gravity grenade",
};
export const allowed = (code: string) =>
  /^(Key[A-Z]|Arrow(Up|Left|Down|Right)|ShiftLeft|Space)$/.test(code);
export const defaultKeys = () =>
  Object.fromEntries(Object.keys(actionsByKey).map((k) => [k, k])) as Record<
    string,
    string
  >;
export function parseKeys(data: unknown) {
  const keys = defaultKeys();
  if (!data || typeof data !== "object") return keys;
  for (const k of Object.keys(keys)) {
    const code = (data as Record<string, string>)[k];
    if ((k === "KeyC" || k === "KeyF" || k === "KeyP" || k === "KeyH" || k === "KeyG") && code === undefined) {
      const reserved = new Set([
        ...Object.values(data),
        ...Object.values(keys).filter((code) => code !== k),
      ]);
      const free = [
        k,
        ..."VXZBGHJKLUTYIONPM".split("").map((c) => "Key" + c),
      ].find((c) => !reserved.has(c));
      if (free) keys[k] = free;
      continue;
    }
    if (typeof code !== "string" || !allowed(code)) return defaultKeys();
    keys[k] = code;
  }
  return new Set(Object.values(keys)).size === Object.keys(keys).length
    ? keys
    : defaultKeys();
}
export function bind(
  keys: Record<string, string>,
  action: string,
  code: string,
) {
  if (!allowed(code) || !(action in actionsByKey)) return false;
  const old = Object.keys(keys).find((k) => keys[k] === code);
  if (old) keys[old] = keys[action];
  keys[action] = code;
  return true;
}
export function logical(keys: Record<string, string>, code: string) {
  if (code === "ShiftRight") code = "ShiftLeft";
  return (
    Object.keys(keys).find((k) => keys[k] === code) ??
    (code in actionsByKey ? "" : code)
  );
}
export function keyName(code: string) {
  return code
    .replace(/^Key/, "")
    .replace("ShiftLeft", "Shift")
    .replace("ArrowUp", "↑")
    .replace("ArrowLeft", "←")
    .replace("ArrowDown", "↓")
    .replace("ArrowRight", "→");
}
