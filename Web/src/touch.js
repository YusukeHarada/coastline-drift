// Fingers instead of keys: steering on the left half, buttons on the right.
// The car drives forward by itself, so two thumbs are enough.
const make = (id, text, parent = document.body) => {
  const node = document.createElement('div');
  node.id = id;
  node.textContent = text;
  parent.append(node);
  return node;
};
const FULL_LOCK = 55; // how far to slide for full steering, in points
const DRIFT_STEER = 0.36, DRIFT_SPEED = 25; // just past what CarSim.cpp asks for

// Phones and tablets, where a finger is the main way to point.
export const isPhone = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;

export class Touch {
  on = isPhone;
  steer = 0;
  held = { drift: false, nitro: false, brake: false };
  hits = {};

  constructor() {
    const root = this.root = make('touch', '');
    const stick = make('stick', '', root), knob = this.knob = make('knob', '◀　▶', root);
    make('tap', '', root).addEventListener('click', () => { this.hits.start = true; });
    for (const [name, text] of [['drift', 'ドリフト'], ['nitro', 'ニトロ'], ['brake', 'ブレーキ']]) {
      const node = make(name, text, root);
      const set = (value) => (e) => { e.preventDefault(); this.held[name] = value; node.classList.toggle('down', value); };
      node.addEventListener('pointerdown', set(true));
      // The finger keeps the button even when it slides off.
      for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) { node.addEventListener(kind, set(false)); }
    }
    make('pause', 'Ⅱ', root).addEventListener('click', () => { this.hits.pause = true; });
    const menu = make('menu', '', root);
    for (const [name, text] of [['pause', '再開'], ['restart', '最初から'], ['camera', '視点'], ['mute', '音']]) {
      const node = make(`menu-${name}`, text, menu);
      node.addEventListener('click', () => { this.hits[name] = true; });
    }

    let finger = null, from = 0;
    const release = (e) => {
      if (e.pointerId !== finger) { return; }
      finger = null;
      this.steer = 0;
      knob.hidden = true;
    };
    knob.hidden = true;
    stick.addEventListener('pointerdown', (e) => {
      if (finger !== null) { return; }
      finger = e.pointerId;
      stick.setPointerCapture(finger);
      from = e.clientX;
      knob.hidden = false;
      knob.style.left = `${from}px`;
      knob.style.top = `${e.clientY}px`;
      knob.style.setProperty('--turn', 0);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== finger) { return; }
      const turn = (e.clientX - from) / FULL_LOCK;
      this.steer = Math.min(1, Math.max(-1, turn));
      // Past full lock the middle follows, so turning back answers at once.
      if (Math.abs(turn) > 1) { from = e.clientX - this.steer * FULL_LOCK; }
      knob.style.setProperty('--turn', this.steer);
    });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) { stick.addEventListener(kind, release); }
    // Keeps iOS from reading a slide at the edge as "back", or a long press as "select".
    for (const node of [stick, root.querySelector('#drift'), root.querySelector('#nitro'), root.querySelector('#brake')]) {
      node.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    }
    addEventListener('gesturestart', (e) => e.preventDefault());
    addEventListener('contextmenu', (e) => { if (this.on) { e.preventDefault(); } });

    // Computers with a touch screen can use either; the last one used wins.
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { this.on = true; } }, true);
    addEventListener('keydown', () => { this.on = false; });
  }

  // Adds the fingers to what keys and gamepad say.
  add(controls, car) {
    const { hits, held } = this;
    this.hits = {};
    if (!this.on) { return controls; }
    for (const name of Object.keys(hits)) { controls[name] = true; }
    controls.steer += this.steer;
    controls.brake = Math.max(controls.brake, held.brake ? 1 : 0);
    controls.nitro ||= held.nitro;
    // Lifting off while steering starts a drift; the button does just that, then drives on.
    const lift = held.drift && !car.drift && car.speed > DRIFT_SPEED && Math.abs(controls.steer) > DRIFT_STEER;
    controls.throttle = held.brake || lift ? 0 : 1;
    return controls;
  }

  // Phase: 'title', 'race' or 'finished'.
  show(phase, paused, muted) {
    const state = `${this.on ? 'on' : 'off'} ${paused ? 'paused' : phase} ${muted ? 'muted' : ''}`;
    if (state === this.state) { return; }
    this.state = state;
    this.root.className = state;
    this.root.querySelector('#menu-mute').textContent = muted ? '音を出す' : '音を消す';
    if (phase !== 'race' || paused || !this.on) {
      this.steer = 0;
      this.held = { drift: false, nitro: false, brake: false };
      this.knob.hidden = true;
      this.root.querySelectorAll('.down').forEach((node) => node.classList.remove('down'));
    }
  }
}

// Android can fill the screen and stay sideways; iPhones do not allow either.
export async function fillScreen() {
  if (!/Android/.test(navigator.userAgent) || document.fullscreenElement) { return; }
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch { /* plays just as well without */ }
}
