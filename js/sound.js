// All sounds are made on the spot with the Web Audio API. There are no audio files.

(function (root) {
  const RedPen = (root.RedPen = root.RedPen || {});
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // notes that always sound good together

  class Sound {
    constructor(on) {
      this.on = on;
      this.audio = null;
    }

    // Browsers only allow sound after a tap or key press, so call this from one.
    wake() {
      if (!this.audio) {
        const Audio = root.AudioContext || root.webkitAudioContext;
        if (!Audio) return;
        this.audio = new Audio();
        const length = this.audio.sampleRate;
        this.noise = this.audio.createBuffer(1, length, length);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      // Safari also has an "interrupted" state, for example after a phone call.
      if (this.audio.state !== "running") this.audio.resume().catch(() => {});
    }

    fade(volume, start, length) {
      const gain = this.audio.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      gain.connect(this.audio.destination);
      return gain;
    }

    tone(from, to, length, volume, delay = 0, type = "triangle") {
      const start = this.audio.currentTime + delay;
      const osc = this.audio.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, start + length);
      osc.connect(this.fade(volume, start, length));
      osc.start(start);
      osc.stop(start + length);
    }

    // Filtered noise: pen scratches and paper.
    scratch(pitch, length, volume, delay = 0) {
      const start = this.audio.currentTime + delay;
      const source = this.audio.createBufferSource();
      source.buffer = this.noise;
      const filter = this.audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = pitch * (0.9 + Math.random() * 0.2);
      filter.Q.value = 1.2;
      source.connect(filter).connect(this.fade(volume, start, length));
      source.start(start, Math.random() * 0.5, length);
    }

    onEvent(name, e) {
      if (!this.on || !this.audio) return;
      if (name === "turn") this.scratch(3200, 0.07, 0.07);
      if (name === "eat") this.scratch(1500, 0.09, 0.12);
      if (name === "capture") {
        this.scratch(2400, 0.22, 0.2);
        // One rising note per bug.
        for (let i = 0; i < Math.min(e.count, SCALE.length); i++) {
          const pitch = 440 * 2 ** (SCALE[i] / 12);
          this.tone(pitch, pitch * 1.02, 0.2, 0.16, i * 0.06);
        }
        if (e.extraLife) this.tone(880, 1760, 0.35, 0.12, 0.15, "sine");
      }
      if (name === "hit") {
        this.tone(190, 55, 0.35, 0.35);
        this.scratch(500, 0.25, 0.3);
      }
      if (name === "cleared") {
        this.scratch(1800, 0.45, 0.22, 0.85);
        [0, 4, 7].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.25, 0.12, 0.25 + i * 0.09));
      }
      if (name === "over" && e.won) {
        // A little fanfare, climbing to a long top note.
        [523, 659, 784, 1047, 784].forEach((f, i) => this.tone(f, f, 0.2, 0.15, 0.1 + i * 0.13));
        [1047, 1319, 1568].forEach((f) => this.tone(f, f, 0.9, 0.09, 0.78));
      }
      if (name === "over" && !e.won) [392, 330, 262].forEach((f, i) => this.tone(f, f * 0.98, 0.35, 0.15, 0.4 + i * 0.16));
    }
  }

  RedPen.Sound = Sound;
})(globalThis);
