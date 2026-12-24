// Opens the finished page both ways a player can, and plays it.
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { join } = require('node:path');
const { chromium } = require('playwright');

const out = join(__dirname, '..', '..', 'build', 'web');
const page = readFileSync(join(out, 'index.html'));

async function open(browser, address) {
  const tab = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const problems = [];
  tab.on('pageerror', (e) => problems.push(e.message));
  tab.on('console', (m) => { if (m.type() === 'error') { problems.push(m.text()); } });
  tab.on('request', (r) => { if (/^https?:/.test(r.url()) && r.url() !== address && !r.url().endsWith('favicon.ico')) { problems.push(`asked for ${r.url()}`); } });
  await tab.goto(address);
  await tab.waitForFunction(() => window.game, null, { timeout: 90000 });
  await tab.evaluate(() => game.world.setQuality(3)); // no graphics card here
  return { tab, problems };
}
const race = (tab) => tab.evaluate(() => game.core.race());
const until = (tab, test) => tab.waitForFunction(test, null, { timeout: 60000 });

async function play(browser, address, name) {
  const { tab, problems } = await open(browser, address);
  assert.equal((await race(tab)).phase, 0);
  await tab.keyboard.press('Enter');
  await until(tab, () => game.core.race().phase === 1);
  await tab.keyboard.down('ArrowUp');
  await until(tab, () => game.core.cars().at(-1).speed > 28);

  // Sound really comes out.
  const loudest = await tab.evaluate(async () => {
    const { context, volume } = game.sound;
    const ear = context.createAnalyser();
    volume.connect(ear);
    const wave = new Float32Array(ear.fftSize);
    let top = 0;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 50));
      ear.getFloatTimeDomainData(wave);
      top = Math.max(top, ...wave.map(Math.abs));
    }
    return { top, old: Boolean(game.sound.oldNode) };
  });
  assert(loudest.top > 0.01, 'no sound');

  // Lift off while steering: the car slides and fills the nitro.
  await tab.keyboard.down('ArrowRight');
  await tab.keyboard.up('ArrowUp');
  await until(tab, () => game.core.cars().at(-1).drift === 1);
  await tab.keyboard.down('ArrowUp');
  await until(tab, () => game.core.race().nitroGauge > 0);
  await tab.keyboard.up('ArrowRight');

  await tab.keyboard.press('KeyC');
  await until(tab, () => game.camera.bumper);
  await tab.keyboard.press('KeyP');
  await tab.waitForTimeout(500);
  const before = (await race(tab)).clock;
  await tab.waitForTimeout(500);
  assert.equal((await race(tab)).clock, before, 'keeps going while paused');
  await tab.keyboard.press('KeyR');
  await until(tab, () => game.core.race().phase === 1);
  assert.deepEqual(problems, []);
  console.log(`${name}: starts, sounds (${loudest.old ? 'old' : 'new'} way), drifts, pauses and restarts`);
  await tab.close();
}

async function compare(browser) {
  const { tab, problems } = await open(browser, `file://${join(out, 'index.html')}`);
  const got = await tab.evaluate(async () => {
    game.held = true;
    await new Promise((r) => setTimeout(r, 300));
    game.core.start();
    const rows = [];
    for (let tick = 0; tick < 180 * 60; tick++) {
      game.core.advanceDemo(1 / 60);
      if (tick % 60 === 0) { rows.push(Object.values(game.core.race())); }
    }
    return rows;
  });
  const wanted = readFileSync(join(out, 'reference.txt'), 'utf8').trim().split('\n').map((row) => row.trim().split(' ').map(Number));
  assert.equal(got.length, wanted.length);
  let worst = 0;
  got.forEach((row, i) => row.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - wanted[i][k]) / Math.max(1, Math.abs(v))); }));
  assert(worst < 0.001, `differs from the C++ race by ${worst}`);
  const last = await race(tab);
  assert.equal(last.phase, 3);
  assert.deepEqual(problems, []);
  console.log(`same race as the C++ version: position ${last.rank}, ${last.finishTime.toFixed(2)} s, largest difference ${worst.toExponential(1)}`);
  await tab.close();
}

(async () => {
  const server = http.createServer((_, answer) => answer.end(page)).listen(0);
  // Software drawing: slow, but needs no graphics card.
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
  try {
    await compare(browser);
    await play(browser, `file://${join(out, 'index.html')}`, 'double click');
    await play(browser, `http://localhost:${server.address().port}/`, 'link');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
