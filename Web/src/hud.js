// Speed, position, map and messages, laid out as in RaceHUD.cpp on a screen 1080 high.
import { PHASE } from './core.js';

const WHITE = '#fff', YELLOW = '#ffe75a', CYAN = '#5ae7ff', RED = '#ff6c5a';
const FONT = '"Arial Black", "Helvetica Neue", Arial, "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
const SUFFIX = ['ST', 'ND', 'RD'];

const formatTime = (seconds) => {
  const total = Math.floor(seconds * 1000);
  const pad = (v, n) => String(v).padStart(n, '0');
  return `${Math.floor(total / 60000)}'${pad(Math.floor(total / 1000) % 60, 2)}"${pad(total % 1000, 3)}`;
};

export class Hud {
  goUntil = 0;

  constructor(canvas, line) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d');
    this.line = line;
    this.low = [Infinity, Infinity];
    this.high = [-Infinity, -Infinity];
    line.forEach((v, i) => { this.low[i % 2] = Math.min(this.low[i % 2], v); this.high[i % 2] = Math.max(this.high[i % 2], v); });
  }

  resize(width, height, ratio) {
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    // Narrow windows get a smaller display instead of a cut one.
    this.unit = Math.min(height / 1080, width / 1500) * ratio;
    this.w = this.canvas.width / this.unit;
    this.h = this.canvas.height / this.unit;
  }

  // X is measured from the left, y from the top; align 0, 0.5 or 1.
  text(value, x, y, size, color, align = 0, weight = 'italic 900') {
    const c = this.c;
    c.font = `${weight} ${size}px ${FONT}`;
    c.textAlign = ['left', 'center', 'right'][align * 2];
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.lineWidth = Math.max(4, size * 0.12);
    c.strokeStyle = 'rgba(0, 20, 45, 0.6)';
    c.strokeText(value, x, y);
    c.fillStyle = color;
    c.fillText(value, x, y);
  }

  bar(x, y, w, h, color) {
    this.c.fillStyle = color;
    this.c.fillRect(x, y, w, h);
  }

  map(cars) {
    const c = this.c, size = 230, line = this.line;
    const scale = size / Math.max(this.high[0] - this.low[0], this.high[1] - this.low[1]);
    const place = (x, y) => [50 + (y - this.low[1]) * scale, this.h - 50 - size + (this.high[0] - x) * scale];
    c.beginPath();
    for (let i = 0; i < line.length; i += 8) { c.lineTo(...place(line[i], line[i + 1])); }
    c.closePath();
    c.lineWidth = 9; c.strokeStyle = 'rgba(0, 20, 45, 0.45)'; c.stroke();
    c.lineWidth = 4; c.strokeStyle = 'rgba(255, 255, 255, 0.85)'; c.stroke();
    cars.forEach((car, i) => {
      const mine = i === cars.length - 1, dot = mine ? 16 : 9;
      const [x, y] = place(car.x, car.y);
      this.bar(x - dot / 2 - 2, y - dot / 2 - 2, dot + 4, dot + 4, 'rgba(0, 20, 45, 0.7)');
      this.bar(x - dot / 2, y - dot / 2, dot, dot, mine ? YELLOW : WHITE);
    });
  }

  draw(race, cars, { now, paused, muted, padName }) {
    const c = this.c, w = this.w, h = this.h, mid = w / 2, plain = '600';
    const me = cars[cars.length - 1];
    c.setTransform(this.unit, 0, 0, this.unit, 0, 0);
    c.clearRect(0, 0, w, h);
    if (muted) { this.text('音: オフ（M）', w - 40, race.phase === PHASE.TITLE ? 40 : 150, 24, WHITE, 1, plain); }

    if (race.phase === PHASE.TITLE) {
      this.text('COASTLINE DRIFT', mid, 130, 130, WHITE, 0.5);
      if (now % 1 < 0.65) { this.text(padName ? 'Enter か スタートボタンで発進' : 'Enter で発進', mid, h - 330, 50, YELLOW, 0.5, '800'); }
      this.text('W / ↑ アクセル　　S / ↓ ブレーキ　　A D / ← → ハンドル　　Space ニトロ', mid, h - 225, 28, WHITE, 0.5, plain);
      this.text('C 視点　　R やり直し　　P 一時停止　　M 音　　F 全画面', mid, h - 180, 28, WHITE, 0.5, plain);
      this.text('ハンドルを切りながらアクセルを一瞬離すとドリフト。滑るほどニトロが溜まります', mid, h - 125, 28, CYAN, 0.5, plain);
      return;
    }
    const suffix = SUFFIX[race.rank - 1] ?? 'TH';
    if (race.phase === PHASE.FINISHED) {
      this.text(race.rank === 1 ? 'YOU WIN!' : 'FINISH', mid, 120, 130, race.rank === 1 ? YELLOW : WHITE, 0.5);
      this.text(`${race.rank}${suffix} / ${cars.length}`, mid, 290, 90, WHITE, 0.5);
      this.text(`TOTAL  ${formatTime(race.finishTime)}`, mid, 430, 48, WHITE, 0.5);
      this.text(`BEST LAP  ${formatTime(race.bestLap)}`, mid, 500, 48, CYAN, 0.5);
      if (now % 1 < 0.65) { this.text('Enter でもう一度', mid, h - 230, 50, YELLOW, 0.5, '800'); }
      return;
    }

    this.text(`${race.rank}${suffix}`, 50, 35, 110, race.rank === 1 ? YELLOW : WHITE);
    this.text(`/ ${cars.length}`, 55, 155, 40, WHITE);
    this.text(`LAP ${race.lap}/${race.laps}`, mid, 35, 56, WHITE, 0.5);
    this.text(`LAP  ${formatTime(Math.max(0, race.clock - race.lapStart))}`, w - 50, 40, 44, WHITE, 1);
    this.text(`BEST  ${race.bestLap > 0 ? formatTime(race.bestLap) : '--'}`, w - 50, 95, 36, CYAN, 1);

    this.text(String(Math.round(me.speed * 3.6)), w - 160, h - 220, 120, WHITE, 1);
    this.text('km/h', w - 145, h - 140, 36, WHITE);
    this.text(String(race.gear), w - 100, h - 220, 60, YELLOW);
    this.bar(w - 450, h - 80, 400, 16, 'rgba(0, 0, 0, 0.5)');
    this.bar(w - 450, h - 80, 400 * race.rpm, 16, race.rpm > 0.9 ? RED : WHITE);

    this.text(me.nitroTime > 0 ? 'NITRO!' : 'NITRO', mid, h - 122, 30, CYAN, 0.5);
    for (let i = 0; i < 3; i++) {
      const x = mid - 230 + 155 * i, fill = Math.min(1, Math.max(0, race.nitroGauge - i));
      this.bar(x, h - 80, 150, 22, 'rgba(0, 0, 0, 0.5)');
      this.bar(x, h - 80, 150 * fill, 22, fill >= 1 ? CYAN : '#3f9fca');
    }
    this.map(cars);

    if (me.drift) { this.text('DRIFT', mid, h - 280, 50, YELLOW, 0.5); }
    else if (race.slipstream) { this.text('SLIPSTREAM', mid, h - 280, 44, CYAN, 0.5); }
    if (race.wrongWay) { this.text('逆走中', mid, 380, 110, RED, 0.5); }

    if (paused) {
      this.bar(0, 0, w, h, 'rgba(0, 15, 35, 0.55)');
      this.text('一時停止', mid, h / 2 - 90, 90, WHITE, 0.5);
      this.text('P で再開　　R で最初から', mid, h / 2 + 40, 36, YELLOW, 0.5, plain);
      return;
    }
    const counting = race.phase === PHASE.COUNTDOWN;
    if (counting) {
      this.goUntil = race.clock + 1;
      this.text(String(Math.ceil(race.countdown)), mid, 300, 220, YELLOW, 0.5);
    } else if (race.clock < this.goUntil) { this.text('GO!', mid, 300, 220, YELLOW, 0.5); }
  }
}
