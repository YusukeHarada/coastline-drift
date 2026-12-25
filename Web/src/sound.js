// Engine, tyre and wind sound, made on the fly by EngineSynth.h.
import bytes from '../../build/web/synth.wasm';

// Runs in the browser's sound thread, so slow pictures do not make it stutter.
const WORKLET = `registerProcessor('engine', class extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.synth = new WebAssembly.Instance(new WebAssembly.Module(options.processorOptions.bytes), {}).exports;
    this.synth._initialize?.();
    this.state = [0, 0, 0, 0];
    this.port.onmessage = (e) => { this.state = e.data; };
  }
  process(_, [[out]]) {
    out.set(new Float32Array(this.synth.memory.buffer, this.synth.render(out.length, sampleRate, ...this.state), out.length));
    return true;
  }
});`;

export class Sound {
  muted = false;
  running = false;

  // Browsers only allow sound after a key press or click.
  async begin() {
    if (this.context) { this.context.resume(); return; }
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) { return; }
    // iPhones otherwise stay silent while the ring switch is off.
    if (navigator.audioSession) { navigator.audioSession.type = 'playback'; }
    this.context = new Context();
    this.context.resume();
    this.volume = this.context.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(this.context.destination);
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      await this.context.audioWorklet.addModule(url);
      const node = new AudioWorkletNode(this.context, 'engine',
        { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { bytes } });
      node.connect(this.volume);
      this.send = (state) => node.port.postMessage(state);
    } catch {
      await this.beginOldWay();
    }
  }

  async beginOldWay() {
    const synth = (await WebAssembly.instantiate(bytes, {})).instance.exports;
    synth._initialize?.();
    let state = [0, 0, 0, 0];
    const node = this.oldNode = this.context.createScriptProcessor(2048, 0, 1);
    node.onaudioprocess = (e) => {
      const out = e.outputBuffer.getChannelData(0);
      out.set(new Float32Array(synth.memory.buffer, synth.render(out.length, this.context.sampleRate, ...state), out.length));
    };
    node.connect(this.volume);
    this.send = (next) => { state = next; };
  }

  update(car, race, throttle, audible) {
    if (!this.send) { return; }
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const counting = race.phase === 1;
    this.send([
      counting ? 0.15 + 0.6 * throttle : race.rpm,
      car.nitroTime > 0 ? 1 : throttle,
      car.drift && !race.airborne ? clamp(Math.abs(car.slip) / 0.5) : 0,
      clamp(car.speed / 80),
    ]);
    this.volume.gain.setTargetAtTime(audible && !this.muted ? 0.8 : 0, this.context.currentTime, 0.05);
  }
}
