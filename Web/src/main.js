import { ChaseCamera } from './camera.js';
import { readControls } from './controls.js';
import { loadCore, PHASE } from './core.js';
import { Hud } from './hud.js';
import { Sound } from './sound.js';
import { fillScreen, isPhone, Touch } from './touch.js';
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
    world = new World(element('picture'), isPhone);
  } catch (error) {
    fail('このブラウザでは3Dの画面を表示できませんでした。最新のChrome、Edge、Safari、Firefoxで開いてみてください。', error);
    return;
  }
  const core = await loadCore();
  const hud = new Hud(element('display'), core.line());
  const sound = new Sound();
  const camera = new ChaseCamera();
  const touch = new Touch();
  let size = '';
  const resize = () => {
    // Checked before every picture: phones report a turn late or not at all.
    const now = `${innerWidth} ${innerHeight} ${touch.on}`;
    if (now === size) { return; }
    size = now;
    const edge = getComputedStyle(element('edges'));
    world.resize(innerWidth, innerHeight);
    hud.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio || 1),
      touch.on, ['Left', 'Right', 'Top', 'Bottom'].map((side) => parseFloat(edge[`padding${side}`])));
  };
  world.width = innerWidth;
  world.height = innerHeight;
  await world.load(core, (part) => { element('progress').value = part; });
  // A finger counts as a click only when it lifts.
  for (const kind of ['keydown', 'pointerdown', 'pointerup', 'click']) { addEventListener(kind, () => sound.begin()); }

  let paused = false;
  let last = performance.now();
  let slow = { time: 0, frames: 0, strikes: 0 };
  let enough = 45, first = null; // pictures a second to aim for, and what we began with
  let finishedAt = 0;
  const upright = matchMedia('(orientation: portrait) and (pointer: coarse)');
  const stop = () => { if (core.race().phase === PHASE.RACING) { paused = true; } };
  addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); } });
  upright.addEventListener('change', () => { if (upright.matches) { stop(); } });
  element('picture').addEventListener('webglcontextlost', () => fail('画面の表示が止まりました。ページを開き直してください。'));

  // Everything that happens in one picture. Dt is in seconds.
  const step = (dt, controls, demo = false) => {
    let race = core.race();
    const waiting = race.phase === PHASE.TITLE || race.phase === PHASE.FINISHED;
    if (controls.mute) { sound.muted = !sound.muted; }
    if (controls.fullscreen) {
      if (document.fullscreenElement) { document.exitFullscreen(); } else { document.documentElement.requestFullscreen?.()?.catch(() => {}); }
    }
    if (controls.camera && !waiting) { camera.bumper = !camera.bumper; }
    if (race.phase !== PHASE.FINISHED) { finishedAt = 0; } else { finishedAt ||= performance.now(); }
    // Fingers are still busy driving when the goal comes.
    if (touch.on && finishedAt && performance.now() - finishedAt < 1500) { controls.start = false; }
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
    touch.show(driving ? 'race' : race.phase === PHASE.TITLE ? 'title' : 'finished', paused, sound.muted);
    resize();
    hud.draw(race, cars, { now: performance.now() / 1000, paused, muted: sound.muted, padName: [...(navigator.getGamepads?.() ?? [])].some(Boolean) });
    return race;
  };

  // Draw less when the computer cannot keep up.
  const watchSpeed = (dt) => {
    slow.time += dt;
    slow.frames += 1;
    if (slow.time < 2) { return; }
    // Twice in a row, so one hiccup does not cost quality for good.
    const speed = slow.frames / slow.time;
    const strikes = speed < enough ? slow.strikes + 1 : 0;
    if (strikes === 2 && world.canGoLower) {
      first ??= { speed, level: world.level };
      world.setQuality(world.level + 1);
    } else if (strikes === 2 && first && speed < first.speed * 1.1) {
      // Drawing less did not help: the device itself holds the speed down, as iPhones do to save power.
      world.setQuality(first.level);
      enough = first.speed * 0.8;
      first = null;
    }
    slow = { time: 0, frames: 0, strikes: strikes % 2 };
  };

  const frame = (now) => {
    const real = (now - last) / 1000;
    last = now;
    if (real < 0.5) { watchSpeed(real); }
    step(Math.min(0.1, Math.max(0, real)), touch.add(readControls(), core.cars().at(-1)));
    if (!window.game.held) { requestAnimationFrame(frame); }
  };
  if (isPhone) { addEventListener('click', fillScreen); }
  step(0, readControls());
  element('loading').hidden = true;
  // Used by the checks in Web/test.
  window.game = { core, world, sound, camera, step, held: false, resume: () => { last = performance.now(); requestAnimationFrame(frame); } };
  window.game.resume();
}

run().catch((error) => fail('ゲームを読み込めませんでした。ページを開き直してみてください。', error));
