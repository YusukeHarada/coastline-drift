// Keyboard and gamepad, laid out as in the Unreal version (RacePawn.cpp).
const down = new Set();
let pressed = new Set();
let padBefore = [];
const USED = /^(Arrow|Space|Enter|Key[WASDCRPMF]$|Escape)/;

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) { return; }
  if (USED.test(e.code)) { e.preventDefault(); }
  if (!e.repeat) { pressed.add(e.code); }
  down.add(e.code);
});
addEventListener('keyup', (e) => {
  down.delete(e.code);
  if (e.key === 'Meta') { down.clear(); } // macOS hides key releases while Command is held
});
addEventListener('blur', () => down.clear());

const hit = (...codes) => codes.some((code) => pressed.has(code));
const held = (...codes) => codes.some((code) => down.has(code));

export function readControls() {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = [...pads].find((p) => p?.connected && p.mapping === 'standard') ?? null;
  const buttons = pad ? pad.buttons.map((b) => b.pressed) : [];
  const padHit = (i) => Boolean(buttons[i] && !padBefore[i]);

  const deadZone = 0.15;
  const stick = pad?.axes[0] ?? 0;
  let steer = Math.abs(stick) > deadZone ? Math.sign(stick) * (Math.abs(stick) - deadZone) / (1 - deadZone) : 0;
  if (held('KeyA', 'ArrowLeft') || buttons[14]) { steer -= 1; }
  if (held('KeyD', 'ArrowRight') || buttons[15]) { steer += 1; }
  const out = {
    steer,
    throttle: held('KeyW', 'ArrowUp') ? 1 : pad?.buttons[7]?.value ?? 0,
    brake: held('KeyS', 'ArrowDown') ? 1 : pad?.buttons[6]?.value ?? 0,
    nitro: held('Space') || Boolean(buttons[0]),
    start: hit('Enter', 'NumpadEnter') || padHit(9) || padHit(0),
    pause: hit('KeyP', 'Escape') || padHit(9),
    restart: hit('KeyR') || padHit(8),
    camera: hit('KeyC') || padHit(3),
    mute: hit('KeyM'),
    fullscreen: hit('KeyF'),
  };
  pressed = new Set();
  padBefore = buttons;
  return out;
}
