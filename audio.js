// Procedural Web Audio API Horror Sound Engine (Spatial + Zero External Assets)
class HorrorAudio {
  constructor() {
    this.ctx = null;
    this.outGain = null;
    this.bgmGain = null;
    this.master = null; // SFX bus (connected to outGain)
    this.ambientNodes = null;
    this.noiseBuffer = null;
    this.buffers = {};
    this.wantAmbient = false;
    this.initialized = false;
    this.bgmVolume = 0.65;
    this.sfxVolume = 0.85;
    this.muted = false;

    try {
      const savedBgm = localStorage.getItem("blackward_bgm_vol");
      if (savedBgm !== null && !Number.isNaN(parseFloat(savedBgm))) {
        this.bgmVolume = Math.max(0, Math.min(1, parseFloat(savedBgm)));
      }
      const savedSfx = localStorage.getItem("blackward_sfx_vol");
      if (savedSfx !== null && !Number.isNaN(parseFloat(savedSfx))) {
        this.sfxVolume = Math.max(0, Math.min(1, parseFloat(savedSfx)));
      }
      this.muted = localStorage.getItem("blackward_muted") === "true";
    } catch (_) {}
  }

  setBgmVolume(val) {
    this.bgmVolume = Math.max(0, Math.min(1, val));
    if (this.bgmVolume > 0 && this.muted) this.muted = false;
    this._applyGain();
    this._savePrefs();
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(1, val));
    if (this.sfxVolume > 0 && this.muted) this.muted = false;
    this._applyGain();
    this._savePrefs();
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._applyGain();
    this._savePrefs();
  }

  toggleMute() {
    if (this.muted && this.bgmVolume === 0 && this.sfxVolume === 0) {
      this.bgmVolume = 0.5;
      this.sfxVolume = 0.7;
    }
    this.setMuted(!this.muted);
    return this.muted;
  }

  _applyGain() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.outGain) this.outGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.02);
    if (this.bgmGain) this.bgmGain.gain.setTargetAtTime(this.bgmVolume, now, 0.02);
    if (this.master) this.master.gain.setTargetAtTime(this.sfxVolume, now, 0.02);
  }

  _savePrefs() {
    try {
      localStorage.setItem("blackward_bgm_vol", String(this.bgmVolume));
      localStorage.setItem("blackward_sfx_vol", String(this.sfxVolume));
      localStorage.setItem("blackward_muted", String(this.muted));
    } catch (_) {}
  }

  _createPanNode(pan = 0) {
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(this.master);
      return panner;
    }
    return this.master;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.outGain = this.ctx.createGain();
    this.outGain.gain.value = this.muted ? 0 : 1;
    this.outGain.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmVolume;
    this.bgmGain.connect(this.outGain);

    this.master = this.ctx.createGain(); // SFX bus
    this.master.gain.value = this.sfxVolume;
    this.master.connect(this.outGain);

    // Pre-generate 2 seconds of white noise
    const length = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.initialized = true;
    this._decodeRealSamples();
  }

  _decodeRealSamples() {
    const sfx = window.HORROR_SFX;
    if (!sfx || !this.ctx) return;
    Object.keys(sfx).forEach((key) => {
      try {
        const dataUri = sfx[key];
        const commaIdx = dataUri.indexOf(",");
        const b64 = dataUri.slice(commaIdx + 1);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        this.ctx.decodeAudioData(
          bytes.buffer,
          (decoded) => {
            this.buffers[key] = decoded;
            if (key === "ambience" && this.wantAmbient && !this.ambientNodes) {
              this._startRealAmbient();
            }
          },
          () => {}
        );
      } catch (_) {}
    });
  }

  _playSample(key, { volume = 1.0, rate = 1.0, pan = 0, delay = 0, maxDuration = 0, destination = null } = {}) {
    const buf = this.buffers[key];
    if (!buf || !this.ctx) return false;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);

    const out = destination || (pan !== 0 ? this._createPanNode(pan) : this.master);
    src.connect(gain);
    gain.connect(out);
    src.start(now);
    if (maxDuration > 0) {
      src.stop(now + maxDuration);
    }
    return true;
  }

  _startRealAmbient() {
    if (!this.ctx || !this.buffers.ambience || this.ambientNodes) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers.ambience;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 1.8);

    src.connect(gain);
    gain.connect(this.bgmGain);
    src.start(now);
    this.ambientNodes = { src, gain, isSample: true };
  }

  startAmbient() {
    this.wantAmbient = true;
    if (!this.ctx || this.ambientNodes) return;
    if (this.buffers.ambience) {
      this._startRealAmbient();
      return;
    }
    // Wait briefly for ambience sample to decode; if not ready, it starts automatically on decode
  }

  stopAmbient() {
    this.wantAmbient = false;
    if (!this.ambientNodes || !this.ctx) return;
    const nodes = this.ambientNodes;
    const now = this.ctx.currentTime;
    nodes.gain.gain.cancelScheduledValues(now);
    nodes.gain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
    setTimeout(() => {
      try {
        if (nodes.src) nodes.src.stop();
        if (nodes.osc1) nodes.osc1.stop();
        if (nodes.osc2) nodes.osc2.stop();
        if (nodes.lfo) nodes.lfo.stop();
        if (nodes.noise) nodes.noise.stop();
      } catch (_) {}
    }, 500);
    this.ambientNodes = null;
  }

  playFootstep(mode) {
    // mode: "crouch" | "walk" | "sprint"
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = mode === "sprint" ? 560 : mode === "crouch" ? 210 : 350;

    const gain = this.ctx.createGain();
    const vol = mode === "sprint" ? 0.2 : mode === "crouch" ? 0.035 : 0.1;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now, Math.random() * 1.2, 0.11);
  }

  // Spatialized heavy dragging monster footstep
  playMonsterStep(dist, pan) {
    if (!this.ctx || dist > 20) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0, 1 - dist / 20);
    const vol = atten * atten * 0.42;
    if (vol < 0.008) return;

    const out = this._createPanNode(pan);

    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(82, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(vol, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g1);
    g1.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);

    // Slight wet drag scrape
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 620;
    f.Q.value = 2.0;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(vol * 0.35, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(f);
    f.connect(g2);
    g2.connect(out);
    src.start(now, Math.random(), 0.2);
  }

  // Spatialized real guttural undead groan / raspy monster breath
  playMonsterBreath(dist, pan) {
    if (!this.ctx || dist > 17) return;
    const atten = Math.max(0, 1 - dist / 17);
    const vol = atten * atten * 0.65;
    if (vol < 0.015) return;

    const pick = Math.random() > 0.5 ? "zombie1" : "zombie2";
    const rate = 0.85 + Math.random() * 0.25;
    if (this._playSample(pick, { volume: vol, rate, pan })) return;

    const now = this.ctx.currentTime;
    const out = this._createPanNode(pan);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(480, now);
    f.frequency.linearRampToValueAtTime(290, now + 0.75);
    f.Q.value = 4.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol * 0.35, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now, Math.random(), 0.85);
  }

  // Sharp stony/neck-snap freeze cue when player catches The Watcher in flashlight beam
  playWatcherFreeze(pan = 0) {
    if (!this.ctx) return;
    this._playSample("bonecrack", { volume: 0.42, rate: 0.72, pan });
    const now = this.ctx.currentTime;
    const out = this._createPanNode(pan);
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  // Rapid eerie scraping/scuttling step when The Watcher rushes while you look away!
  playWatcherRushStep(dist, pan = 0) {
    if (!this.ctx || dist > 22) return;
    const atten = Math.max(0, 1 - dist / 22);
    const vol = atten * atten * 0.48;
    if (vol < 0.01) return;
    const now = this.ctx.currentTime;
    const out = this._createPanNode(pan);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(980 + Math.random() * 280, now);
    f.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now, Math.random(), 0.09);
  }

  // Aggressive guttural shriek when Blind Stalker locks onto a footstep or door sound
  playBlindRoar(dist, pan = 0) {
    if (!this.ctx || dist > 24) return;
    const atten = Math.max(0.18, 1 - dist / 24);
    this._playSample("monsterShriek", { volume: 0.42 * atten, rate: 0.78, pan, maxDuration: 0.75 });
    this._playSample("zombie2", { volume: 0.55 * atten, rate: 0.85, pan, maxDuration: 0.9 });
  }

  playFlashlightClick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.03);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playDoorCreak(open) {
    if (!this.ctx) return;
    if (this._playSample("gateCreak", { volume: 0.42, rate: open ? 1.05 : 0.88 })) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(open ? 190 : 260, now);
    osc.frequency.linearRampToValueAtTime(open ? 290 : 145, now + 0.32);

    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 520;
    f.Q.value = 6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(f);
    f.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playDoorSlam(dist = 0, pan = 0) {
    if (!this.ctx || dist > 24) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.15, 1 - dist / 24);
    const out = this._createPanNode(pan);

    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(35, now + 0.22);
    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.36 * atten, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g1);
    g1.connect(out);
    osc.start(now);
    osc.stop(now + 0.28);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 700;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.26 * atten, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(f);
    f.connect(g2);
    g2.connect(out);
    src.start(now, 0, 0.2);
  }

  playLockerClank() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [320, 510].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now + i * 0.04);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.4, now + i * 0.04 + 0.09);
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.11);
      osc.connect(f);
      f.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.04);
      osc.stop(now + i * 0.04 + 0.12);
    });
  }

  playItemPickup() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1320].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.26);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.28);
    });
  }

  playKeycardPickup() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [1174, 1567, 2093].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.3);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.32);
    });
  }

  playPowerRestore() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Heavy breaker clunk
    const thud = this.ctx.createOscillator();
    thud.type = "sawtooth";
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.32, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(tg);
    tg.connect(this.master);
    thud.start(now);
    thud.stop(now + 0.24);

    // Rising generator hum
    const hum = this.ctx.createOscillator();
    hum.type = "sawtooth";
    hum.frequency.setValueAtTime(55, now + 0.15);
    hum.frequency.exponentialRampToValueAtTime(120, now + 1.4);
    const hf = this.ctx.createBiquadFilter();
    hf.type = "lowpass";
    hf.frequency.value = 320;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, now + 0.15);
    hg.gain.linearRampToValueAtTime(0.22, now + 0.6);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    hum.connect(hf);
    hf.connect(hg);
    hg.connect(this.master);
    hum.start(now + 0.15);
    hum.stop(now + 1.85);
  }

  playPaperRustle() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1850;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now, Math.random(), 0.24);
  }

  playDoorLocked() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.11].forEach((offset) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(115, now + offset);
      osc.frequency.exponentialRampToValueAtTime(55, now + offset + 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    });
  }

  playDoorUnlock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [330, 440, 554, 659].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + i * 0.085);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now + i * 0.085);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.75);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.8);
    });
  }

  playHeartbeat(intensity) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.45, 0.08 + intensity * 0.34);

    const pulse = (delay, freq, amp) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(30, now + delay + 0.13);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.15);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.16);
    };

    pulse(0, 74, vol);
    pulse(0.18, 56, vol * 0.72);
  }

  playAlertSting() {
    if (!this.ctx) return;
    // Sudden movie-style horror swish + piercing sting + startled gasp!
    const played = this._playSample("horrorSwish", { volume: 1.05, rate: 1.05 });
    this._playSample("monsterShriek", { volume: 0.72, rate: 1.12, delay: 0.04 });
    this._playSample("breathScared", { volume: 0.55, delay: 0.1 });
    if (played) return;

    const now = this.ctx.currentTime;
    [293.6, 311.1, 622.2].forEach((f) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.72);
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.value = 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.8);
    });
  }

  playJumpScare() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Tight envelope so the jump-scare hits hard and cuts off crisply around ~1.3s
    const envGain = this.ctx.createGain();
    envGain.gain.setValueAtTime(1.0, now);
    envGain.gain.setValueAtTime(1.0, now + 0.85);
    envGain.gain.exponentialRampToValueAtTime(0.001, now + 1.32);
    envGain.connect(this.master);

    // Punchy cinema limiter bus so all jump-scare impacts hit instantly at t=0 with maximum shock!
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.knee.value = 4;
    comp.ratio.value = 12;
    comp.attack.value = 0.001;
    comp.release.value = 0.16;
    comp.connect(envGain);

    // 1. Instant 0ms Hollywood Horror Hit Drum + Horror Impact SLAM
    this._playSample("horrorHit", { volume: 1.45, rate: 1.0, maxDuration: 1.38, destination: comp });
    this._playSample("horrorImpact", { volume: 1.35, rate: 1.05, maxDuration: 1.38, destination: comp });

    // 2. Piercing Terror Stinger + Fierce Monster Shriek
    this._playSample("monsterShriek", { volume: 1.3, rate: 1.06, maxDuration: 1.38, destination: comp });
    this._playSample("terrorSting", { volume: 1.15, rate: 1.15, maxDuration: 1.38, destination: comp });

    // 3. Visceral slash & bone-crunch transient right at impact
    this._playSample("stab", { volume: 1.0, rate: 0.95, maxDuration: 1.2, destination: comp });
    this._playSample("bonecrack", { volume: 0.95, rate: 0.92, delay: 0.03, maxDuration: 1.2, destination: comp });
  }

  playRandomCreak() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this._createPanNode((Math.random() - 0.5) * 1.6);
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    const startFreq = 160 + Math.random() * 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.62, now + 0.9);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  // Eerie directional whisper right behind the player
  playWhisper(pan = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this._createPanNode(pan);

    [0, 0.34, 0.65].forEach((offset, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.setValueAtTime(1100 + i * 260, now + offset);
      f.frequency.linearRampToValueAtTime(750, now + offset + 0.28);
      f.Q.value = 9.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.16, now + offset + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.32);

      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(now + offset, Math.random(), 0.34);
    });
  }

  // Sudden camera static interference burst
  playStaticBurst(intensity = 0.5) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 1400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now, Math.random(), 0.24);
  }

  // Distant fluorescent bulb shatter + electric pop
  playBulbShatter(pan = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this._createPanNode(pan);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 2600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now, 0, 0.38);
  }
}

window.HorrorAudio = HorrorAudio;
