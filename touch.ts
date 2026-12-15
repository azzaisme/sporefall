type Actions = {
  press: (code: string) => void;
  release: (code: string) => void;
  aim: (x: number, y: number) => void;
  mouse: (button: number, down: boolean) => void;
  cycle: () => void;
};
export function touchControls(input: Actions) {
  const pad = document.createElement("div");
  pad.id = "touchpad";
  const buttons: Record<string, string> = {
    Escape: "Pause",
    Tab: "Map",
    KeyF: "Route",
    KeyG: "Rift",
    KeyR: "Reload",
    Cycle: "Swap",
    KeyC: "Slide",
    Space: "Jump",
    KeyQ: "Dash",
    KeyE: "Use",
    Mine: "Mine",
    Fire: "Fire",
  };
  pad.innerHTML =
    '<div class="stick"><span></span></div>' +
    Object.entries(buttons)
      .map(
        ([code, label]) =>
          '<button type="button" data-code="' +
          code +
          '">' +
          label +
          "</button>",
      )
      .join("");
  document.body.append(pad);
  const stick = pad.querySelector<HTMLElement>(".stick")!;
  const knob = pad.querySelector<HTMLElement>(".stick span")!;
  const contacts = new Map<
    number,
    { action: string; x: number; y: number; button?: HTMLElement }
  >();
  const arrows = ["KeyA", "KeyD", "KeyW", "KeyS", "ShiftLeft"];
  const held = new Set<string>();
  function move(x: number, y: number) {
    const r = Math.hypot(x, y);
    const dx = x / Math.max(r, 1),
      dy = y / Math.max(r, 1);
    const directions = [-dx, dx, -dy, dy, 1];
    arrows.forEach((code, i) => {
      const active = r > (i === 4 ? 38 : 9) && directions[i] > 0.39;
      if (active && !held.has(code)) {
        held.add(code);
        input.press(code);
      }
      if (!active && held.delete(code)) input.release(code);
    });
    knob.style.transform =
      "translate(" +
      dx * Math.min(r, 32) +
      "px," +
      dy * Math.min(r, 32) +
      "px)";
  }
  function center() {
    move(0, 0);
    stick.style.left = stick.style.top = "";
  }
  function stop(id: number) {
    const c = contacts.get(id);
    if (!c) return;
    contacts.delete(id);
    c.button?.classList.remove("pressed");
    if (c.action === "Move") center();
    else if (c.action === "Fire" || c.action === "Mine")
      input.mouse(c.action === "Fire" ? 0 : 2, false);
    else input.release(c.action);
  }
  function clear() {
    for (const id of contacts.keys()) stop(id);
  }
  // In a portrait-locked browser the play surface is turned clockwise.
  // Invert that rotation for every contact, including simultaneous drags.
  function point(e: PointerEvent) {
    return innerHeight > innerWidth
      ? { x: e.clientY, y: innerWidth - e.clientX }
      : { x: e.clientX, y: e.clientY };
  }
  pad.oncontextmenu = (e) => e.preventDefault();
  pad.onpointerdown = (e) => {
    e.preventDefault();
    const { x, y } = point(e);
    const button = (e.target as HTMLElement).closest("button") ?? undefined;
    const action =
      button?.dataset.code ??
      (x < Math.max(innerWidth, innerHeight) * 0.43 ? "Move" : "Look");
    if ([...contacts.values()].some((c) => c.action === action)) return;
    pad.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId, { action, x, y, button });
    button?.classList.add("pressed");
    if (action === "Move") {
      stick.style.left = x + "px";
      stick.style.top = y + "px";
    } else if (action === "Fire" || action === "Mine")
      input.mouse(action === "Fire" ? 0 : 2, true);
    else if (action === "Cycle") input.cycle();
    else if (action !== "Look") input.press(action);
  };
  pad.onpointermove = (e) => {
    const c = contacts.get(e.pointerId);
    if (!c) return;
    const { x, y } = point(e);
    const dx = x - c.x,
      dy = y - c.y;
    if (c.action === "Move") move(dx, dy);
    else if (["Look", "Mine", "Fire"].includes(c.action)) {
      input.aim(dx * 2.5, dy * 2.5);
      c.x = x;
      c.y = y;
    }
  };
  pad.onpointerup =
    pad.onpointercancel =
    pad.onlostpointercapture =
      (e) => stop(e.pointerId);
  return { clear };
}
