import { ChaseCamera } from './camera.js';
import { readControls } from './controls.js';
import { loadCore, PHASE } from './core.js';
import { Hud } from './hud.js';
import { Sound } from './sound.js';
import { World } from './world.js';

const element = (id) => document.getElementById(id);

function fail(message, error) {
  console.error(error);
  element('loading').hidden = false;
  element('message').textContent = message;
  element('progress').hidden = true;
}

async function run() {
  let world;
  try {
    world = new World(element('picture'));
  } catch (error) {
    fail('このブラウザでは3Dの画面を表示できませんでした。最新のChrome、Edge、Safari、Firefoxで開いてみてください。', error);
    return;
  }
  const core = await loadCore();
  const hud = new Hud(element('display'), core.line());
  const sound = new Sound();
  const camera = new ChaseCamera();
  const resize = () => {
    world.resize(innerWidth, innerHeight);
    hud.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio || 1));
  };
  world.width = innerWidth;
  world.height = innerHeight;
  await world.load(core, (part) => { element('progress').value = part; });
  resize();
  addEventListener('resize', resize);
  for (const kind of ['keydown', 'pointerdown']) { addEventListener(kind, () => sound.begin()); }

  let paused = false;
  let last = performance.now();
  let slow = { time: 0, frames: 0, strikes: 0 };
  addEventListener('blur', () => { if (core.race().phase === PHASE.RACING) { paused = true; } });

  // Everything that happens in one picture. Dt is in seconds.
  const step = (dt, controls, demo = false) => {
    let race = core.race();
    const waiting = race.phase === PHASE.TITLE || race.phase === PHASE.FINISHED;
    if (controls.mute) { sound.muted = !sound.muted; }
    if (controls.fullscreen) {
      if (document.fullscreenElement) { document.exitFullscreen(); } else { document.documentElement.requestFullscreen?.()?.catch(() => {}); }
    }
    if (controls.camera && !waiting) { camera.bumper = !camera.bumper; }
    if (waiting ? controls.start : controls.restart) {
      core.start();
      camera.snap = true;
      paused = false;
    } else if (controls.pause && !waiting) { paused = !paused; }

    const passed = paused ? 0 : dt;
    if (demo) { core.advanceDemo(passed); } else { core.advance(passed, controls); }
    race = core.race();
    const cars = core.cars(), me = cars[cars.length - 1];
    world.showCars(cars, passed);
    world.look(camera.update(core, me, race, passed));
    world.draw(passed);
    const driving = race.phase === PHASE.RACING || race.phase === PHASE.COUNTDOWN;
    sound.update(me, race, driving ? controls.throttle : 0, !paused && !document.hidden);
    hud.draw(race, cars, { now: performance.now() / 1000, paused, muted: sound.muted, padName: [...(navigator.getGamepads?.() ?? [])].some(Boolean) });
    return race;
  };

  // Draw less when the computer cannot keep up.
  const watchSpeed = (dt) => {
    slow.time += dt;
    slow.frames += 1;
    if (slow.time < 2) { return; }
    // Twice in a row, so one hiccup does not cost quality for good.
    const strikes = slow.frames / slow.time < 45 ? slow.strikes + 1 : 0;
    if (strikes === 2 && world.canGoLower) { world.setQuality(world.level + 1); }
    slow = { time: 0, frames: 0, strikes: strikes % 2 };
  };

  const frame = (now) => {
    const real = (now - last) / 1000;
    last = now;
    if (real < 0.5) { watchSpeed(real); }
    step(Math.min(0.1, Math.max(0, real)), readControls());
    if (!window.game.held) { requestAnimationFrame(frame); }
  };
  step(0, readControls());
  element('loading').hidden = true;
  // Used by the checks in Web/test.
  window.game = { core, world, sound, camera, step, held: false, resume: () => { last = performance.now(); requestAnimationFrame(frame); } };
  window.game.resume();
}

run().catch((error) => fail('ゲームを読み込めませんでした。ページを開き直してみてください。', error));
