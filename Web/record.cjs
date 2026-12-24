// Films Web/play.gif for the public README: the finished page, driven by the demo driver.
// Needs Playwright with Chromium, and ffmpeg. Run Web/build.sh first.
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright');

const RATE = 12;
// Where each scene begins (metres driven) and how long it runs (seconds).
const SCENES = [{ from: -99, seconds: 2 }, { from: 655, seconds: 3 }, { from: 1475, seconds: 3.5 }];

(async () => {
  const frames = mkdtempSync(join(tmpdir(), 'play-'));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const tab = await browser.newPage({ viewport: { width: 960, height: 540 } });
    await tab.goto(`file://${join(__dirname, '..', 'build', 'web', 'index.html')}`);
    await tab.waitForFunction(() => window.game, null, { timeout: 90000 });
    await tab.evaluate(() => { game.held = true; });
    await tab.waitForTimeout(1000); // the page's own last picture
    await tab.evaluate(() => {
      game.world.setQuality(1);
      game.core.start();
      while (game.core.race().phase === 1) { game.core.advanceDemo(1 / 60); }
    });
    let count = 0;
    for (const { from, seconds } of SCENES) {
      await tab.evaluate((from) => {
        while (game.core.race().distance < from) { game.core.advanceDemo(1 / 60); }
        game.camera.snap = true;
        for (let i = 0; i < 6; i++) { game.step(1 / 60, {}, true); }
      }, from);
      for (let i = 0; i < seconds * RATE; i++) {
        await tab.evaluate((ticks) => {
          // The race runs at 60 steps a second as usual, but only the last one is drawn.
          const { draw } = game.world;
          game.world.draw = () => {};
          for (let k = 1; k < ticks; k++) { game.step(1 / 60, {}, true); }
          game.world.draw = draw;
          game.step(1 / 60, {}, true);
        }, 60 / RATE);
        await tab.screenshot({ path: join(frames, `${String(count++).padStart(4, '0')}.png`) });
      }
    }
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(RATE), '-i', join(frames, '%04d.png'), '-filter_complex',
      // Calm small flicker and use few colours: the file has to load quickly.
      'scale=560:-1:flags=lanczos,hqdn3d=2:2:4:4,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
      join(__dirname, 'play.gif')]);
    console.log(`play.gif: ${count} pictures`);
  } finally {
    await browser.close();
    rmSync(frames, { recursive: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
