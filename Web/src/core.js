// The race itself: Source/CarGame/RaceCore, compiled for the browser (see ../bridge.cpp).
import bytes from '../../build/web/core.wasm';

export const PHASE = { TITLE: 0, COUNTDOWN: 1, RACING: 2, FINISHED: 3 };
export const SURFACES = ['Road', 'White', 'Red', 'Concrete', 'Pole', 'Ground', 'Sea', 'Foliage', 'FacadeA', 'FacadeB', 'Sky'];
const CAR = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'yaw', 'course', 'speed', 'steer', 'drift', 'slip', 'nitroTime'];
const RACE = ['phase', 'countdown', 'clock', 'rank', 'lap', 'laps', 'lapStart', 'bestLap', 'finishTime', 'slipstream',
  'wrongWay', 'nitroGauge', 'gear', 'rpm', 'airborne', 'distance'];

export async function loadCore() {
  // The code asks for nothing from the system; answer politely if a library does.
  const module = await WebAssembly.compile(bytes);
  const imports = {};
  for (const { module: from, name } of WebAssembly.Module.imports(module)) { (imports[from] ??= {})[name] = () => 0; }
  const c = (await WebAssembly.instantiate(module, imports)).exports;
  c._initialize?.();
  c.init();

  // Memory can move when it grows, so look at it afresh every time.
  const floats = (at, count) => new Float32Array(c.memory.buffer, at, count);
  const named = (names, at, first = 0) => {
    const values = floats(at + first * 4, names.length);
    return Object.fromEntries(names.map((name, i) => [name, values[i]]));
  };
  return {
    start: () => c.start(),
    advance: (dt, input) => c.advance(dt, input.throttle, input.brake, input.steer, input.nitro ? 1 : 0),
    advanceDemo: (dt) => c.advance_demo(dt),
    cars() {
      const at = c.cars();
      return Array.from({ length: c.racer_count() }, (_, i) => named(CAR, at, i * CAR.length));
    },
    race: () => named(RACE, c.race()),
    cameraSpot: (yaw, behind) => [...floats(c.camera_spot(yaw, behind), 2)],
    line: () => floats(c.line(), c.line_count() * 2).slice(),
    part: (i) => ({
      vertices: floats(c.vertices(i), c.vertex_count(i) * 13).slice(),
      indices: new Uint32Array(c.memory.buffer, c.indices(i), c.index_count(i)).slice(),
    }),
    rocks: () => floats(c.rocks(), c.rock_count() * 5).slice(),
    freeScenery: () => c.free_scenery(),
  };
}
