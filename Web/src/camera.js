// The player's camera, a copy of ARacePawn::UpdateView in RacePawn.cpp.
import { PHASE } from './core.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rad = Math.PI / 180;

export class ChaseCamera {
  bumper = false;
  snap = true;
  orbit = 0;

  update(core, car, race, dt) {
    if (race.phase === PHASE.TITLE || race.phase === PHASE.FINISHED) {
      // Slow orbit around the car.
      this.orbit += dt;
      const angle = car.yaw + 2.4 + this.orbit * 0.25;
      const x = Math.cos(angle) * 6.5, y = Math.sin(angle) * 6.5;
      this.snap = true;
      return { x: car.x + x, y: car.y + y, z: car.z + 2.1, yaw: Math.atan2(-y, -x), pitch: Math.atan2(0.7 - 2.1, 6.5), fov: 70 };
    }

    // Follow the direction of travel more than the nose, so slides are visible.
    const yaw = car.course + car.slip * 0.35;
    const fov = 78 + 14 * Math.min(1, Math.max(0, car.speed / 70)) + (car.nitroTime > 0 ? 10 : 0);
    if (this.snap) { Object.assign(this, { yaw, fov, height: car.z, snap: false }); }
    this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-9 * dt));
    this.height += (car.z - this.height) * (1 - Math.exp(-14 * dt));
    this.fov += (fov - this.fov) * (1 - Math.exp(-5 * dt));

    const climb = -(car.nx * Math.cos(this.yaw) + car.ny * Math.sin(this.yaw)) / Math.max(car.nz, 0.3);
    const pitch = Math.atan(climb);
    if (this.bumper) {
      return { x: car.x + Math.cos(car.yaw) * 2.25, y: car.y + Math.sin(car.yaw) * 2.25, z: car.z + climb * 2.25 + 0.75,
        yaw: this.yaw, pitch, fov: this.fov };
    }
    const behind = 5.6;
    const [x, y] = core.cameraSpot(this.yaw, behind);
    return { x, y, z: this.height - climb * behind + 2.1, yaw: this.yaw, pitch: pitch - 8 * rad, fov: this.fov };
  }
}
