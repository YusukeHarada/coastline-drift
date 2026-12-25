// Plays the finished page with fingers only, on the screens of an iPhone and an Android phone.
// Give a folder to keep pictures of what the player sees.
const assert = require('node:assert');
const { join } = require('node:path');
const { chromium, devices } = require('playwright');

const page = `file://${join(__dirname, '..', '..', 'build', 'web', 'index.html')}`;
const pictures = process.argv[2];

async function play(browser, name) {
  const { defaultBrowserType, ...device } = devices[`${name} landscape`];
  const context = await browser.newContext({ ...device, deviceScaleFactor: pictures ? 2 : 1 });
  const tab = await context.newPage();
  const problems = [];
  tab.on('pageerror', (e) => problems.push(e.message));
  tab.on('console', (m) => { if (m.type() === 'error') { problems.push(m.text()); } });
  await tab.goto(page);
  await tab.waitForFunction(() => window.game, null, { timeout: 90000 });
  // There is no graphics card here, so draw small and only now and then.
  await tab.evaluate(() => {
    const { world } = game, draw = world.draw.bind(world);
    let turn = 0;
    world.setQuality(3);
    world.draw = (dt) => { if (dt === 0 || turn++ % 6 === 0) { draw(dt); } };
  });

  const until = (test) => tab.waitForFunction(test, null, { timeout: 20000 });
  const shoot = async (what) => {
    if (!pictures) { return; }
    await tab.evaluate(() => { game.world.setQuality(1); game.world.draw(0); });
    await tab.screenshot({ path: join(pictures, `${name.replaceAll(' ', '-')}-${what}.png`) });
    await tab.evaluate(() => game.world.setQuality(3));
  };
  const cdp = await context.newCDPSession(tab);
  const fingers = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
  const put = async (id, x, y) => { const moving = fingers.has(id); fingers.set(id, { id, x, y }); await send(moving ? 'touchMove' : 'touchStart'); };
  const lift = async (id) => { fingers.delete(id); await send(fingers.size ? 'touchMove' : 'touchEnd'); }; // a finger left out has been lifted
  const middle = async (id) => {
    const box = await tab.locator(id).boundingBox();
    assert(box, `${id} is not shown`);
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const tap = async (id) => tab.touchscreen.tap(...await middle(id));

  await shoot('title');
  await tap('#tap');
  await until(() => game.core.race().phase === 1);
  await until(() => game.sound.context?.state === 'running');
  await until(() => game.core.cars().at(-1).speed > 28); // by itself

  // Two thumbs: steer and drift together.
  const { width, height } = tab.viewportSize();
  await put(1, width * 0.2, height * 0.7);
  await put(1, width * 0.2 + 60, height * 0.7);
  await put(2, ...await middle('#drift'));
  await until(() => game.core.cars().at(-1).drift === 1);
  await until(() => game.core.race().nitroGauge > 0);
  await shoot('drift');
  await lift(2);
  await put(1, width * 0.2 - 30, height * 0.7);
  await until(() => game.core.cars().at(-1).steer < 0);
  await lift(1);
  await put(3, ...await middle('#brake'));
  await tab.evaluate(() => { window.before = game.core.cars().at(-1).speed; });
  await until(() => game.core.cars().at(-1).speed < window.before - 3);
  await lift(3);

  await tap('#pause');
  await tab.waitForTimeout(400);
  const clock = await tab.evaluate(() => game.core.race().clock);
  await shoot('paused');
  assert.equal(await tab.evaluate(() => game.core.race().clock), clock, 'keeps going while paused');
  await tap('#menu-mute');
  await until(() => game.sound.muted);
  await tap('#menu-pause');
  await tab.waitForFunction((at) => game.core.race().clock > at, clock);

  // Upright: stops, and asks to be turned.
  const full = await tab.evaluate(() => Boolean(document.fullscreenElement));
  assert.equal(full, name === 'Pixel 7', 'only Android fills the screen');
  if (full) { await tab.evaluate(() => document.exitFullscreen()); }
  await tab.setViewportSize({ width: height, height: width });
  await tab.waitForTimeout(400);
  assert(await tab.locator('#turn').isVisible());
  await shoot('upright');
  await tab.setViewportSize({ width, height });
  await until(() => document.querySelector('#touch').classList.contains('paused'));

  // The nitro button, once there is something to spend; then to the goal.
  await tab.evaluate(async () => {
    game.held = true;
    await new Promise((r) => setTimeout(r, 300));
    game.core.start();
    while (game.core.race().nitroGauge < 1.5) { game.core.advanceDemo(1 / 60); }
    game.held = false;
    game.resume();
  });
  await tap('#menu-pause');
  await tab.waitForFunction(() => document.querySelector('#touch').classList.contains('race'));
  await put(4, ...await middle('#nitro'));
  await until(() => game.core.cars().at(-1).nitroTime > 0);
  await shoot('nitro');
  await lift(4);
  await tab.evaluate(async () => {
    game.held = true;
    await new Promise((r) => setTimeout(r, 300));
    while (game.core.race().phase !== 3) { game.core.advanceDemo(1 / 60); }
    // A thumb still busy at the goal must not skip the result.
    game.step(0, {});
    window.after = game.step(0, { start: true }).phase;
    game.held = false;
    game.resume();
  });
  assert.equal(await tab.evaluate(() => window.after), 3, 'a late tap skipped the result');
  await shoot('finish');
  await tab.waitForTimeout(1500);
  await tap('#tap');
  await until(() => game.core.race().phase === 1);
  assert.deepEqual(problems, []);
  console.log(`${name}: starts, steers, drifts, brakes, pauses, uses nitro and restarts with fingers`);
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { await Promise.all(['iPhone SE', 'Pixel 7'].map((name) => play(browser, name))); } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
