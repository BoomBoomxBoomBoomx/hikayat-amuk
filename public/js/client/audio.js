/* HIKAYAT AMUK — synthesised SFX and a looping gamelan-style soundtrack (WebAudio, no files) */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});

  // dark pelog (pelog bem: tones 1 2 3 5 6) — the unsettling, minor-flavoured gamelan tuning
  const SL = [0, 120, 270, 670, 785].map((c) => Math.pow(2, c / 1200));
  const note = (deg, oct, base) => base * Math.pow(2, oct + Math.floor(deg / 5)) * SL[((deg % 5) + 5) % 5];

  class Audio {
    constructor() {
      this.ctx = null; this.vol = { master: 0.7, music: 0.45, sfx: 0.8 };
      this.last = {}; this.combo = 0; this.comboT = 0; this.mode = 'calm'; this.playing = false;
    }
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx;
      this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
      this.master = c.createGain(); this.music = c.createGain(); this.fxg = c.createGain();
      this.music.connect(this.master); this.fxg.connect(this.master); this.master.connect(this.comp); this.comp.connect(c.destination);
      this.applyVol();
      const len = c.sampleRate * 1.0, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    applyVol() {
      if (!this.ctx) return;
      this.master.gain.value = this.vol.master; this.music.gain.value = this.vol.music; this.fxg.gain.value = this.vol.sfx;
    }
    now() { return this.ctx ? this.ctx.currentTime : 0; }

    env(g, t, a, peak, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    tone(f, dur, type, vol, f2, t, dest) {
      const c = this.ctx; t = t || c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
      this.env(g, t, 0.005, vol, dur);
      o.connect(g); g.connect(dest || this.fxg); o.start(t); o.stop(t + dur + 0.02);
    }
    noise(dur, vol, freq, t, type, dest, q) {
      const c = this.ctx; t = t || c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf;
      const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq || 2000; f.Q.value = q || 0.7;
      const g = c.createGain(); this.env(g, t, 0.003, vol, dur);
      s.connect(f); f.connect(g); g.connect(dest || this.fxg); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    }
    // metallic FM bell (gamelan bronze)
    bell(f, dur, vol, t, dest, ratio, index) {
      const c = this.ctx; t = t || c.currentTime;
      const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      car.frequency.value = f; mod.frequency.value = f * (ratio || 2.76);
      mg.gain.setValueAtTime(f * (index || 1.6), t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dur);
      mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(dest || this.fxg);
      this.env(g, t, 0.004, vol, dur);
      car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
    }

    can(name, gap) {
      const n = performance.now();
      if (this.last[name] && n - this.last[name] < gap) return false;
      this.last[name] = n; return true;
    }

    play(name, v) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      v = v === undefined ? 1 : v;
      const t = this.ctx.currentTime;
      switch (name) {
        case 'bonk': if (!this.can('bonk', 45)) return; this.tone(300 + Math.random() * 80, 0.09, 'sine', 0.35 * v, 85); this.noise(0.03, 0.12 * v, 3000); break;
        case 'crit': if (!this.can('crit', 70)) return; this.tone(620, 0.1, 'square', 0.12 * v, 240); this.tone(300, 0.12, 'sine', 0.3 * v, 70); break;
        case 'die': if (!this.can('die', 35)) return; this.noise(0.12, 0.13 * v, 1200 + Math.random() * 800, t, 'bandpass', null, 2); break;
        case 'xp': {
          if (!this.can('xp', 30)) return;
          this.combo = Math.min(30, this.combo + 1); this.comboT = 0.6;
          this.tone(note(this.combo, 1, 440), 0.07, 'triangle', 0.13, null);
          break;
        }
        case 'coin': if (!this.can('coin', 50)) return; this.tone(1320, 0.05, 'square', 0.07); this.tone(1980, 0.12, 'square', 0.07, null, t + 0.05); break;
        case 'lvl': [0, 2, 4, 5, 7, 9].forEach((d, i) => this.bell(note(d, 0, 392), 0.6, 0.22, t + i * 0.07)); break;
        case 'hurt': if (!this.can('hurt', 120)) return; this.tone(180, 0.18, 'sawtooth', 0.2, 60); this.noise(0.1, 0.2, 800); break;
        case 'gong': this.bell(98, 3.2, 0.5, t, null, 1.41, 0.8); this.bell(196, 2.0, 0.15, t, null, 1.5, 0.5); break;
        case 'boom': if (!this.can('boom', 80)) return; this.noise(0.45, 0.4 * v, 500); this.tone(90, 0.4, 'sine', 0.4 * v, 35); break;
        case 'thud': if (!this.can('thud', 60)) return; this.tone(130, 0.18, 'sine', 0.35 * v, 45); this.noise(0.12, 0.15 * v, 600); break;
        case 'zap': if (!this.can('zap', 90)) return; this.noise(0.15, 0.18 * v, 5000, t, 'highpass'); this.tone(1800, 0.12, 'square', 0.05, 300); break;
        case 'drum': if (!this.can('drum', 90)) return; this.tone(200, 0.15, 'sine', 0.35 * v, 90); this.noise(0.08, 0.15 * v, 1500, t, 'bandpass', null, 1.5); break;
        case 'roar': if (!this.can('roar', 400)) return; this.tone(110, 0.7, 'sawtooth', 0.15 * v, 70); this.noise(0.6, 0.15 * v, 400); break;
        case 'curse': if (!this.can('curse', 300)) return; this.bell(440, 0.8, 0.12 * v, t, null, 3.3, 3); this.tone(660, 0.6, 'triangle', 0.08 * v, 220); break;
        case 'chest': [0, 2, 4, 7, 9, 12].forEach((d, i) => this.bell(note(d, 0, 523), 0.5, 0.18, t + i * 0.06)); break;
        case 'jump': if (!this.can('jump', 80)) return; this.tone(260, 0.08, 'square', 0.05, 520); break;
        case 'slide': if (!this.can('slide', 200)) return; this.noise(0.25, 0.08, 900, t, 'bandpass', null, 1); break;
        case 'skill': [0, 4, 7, 12].forEach((d, i) => this.bell(note(d, 0, 330), 0.7, 0.2, t + i * 0.05)); this.noise(0.3, 0.12, 2500, t, 'highpass'); break;
        case 'select': this.tone(880, 0.05, 'square', 0.05); break;
        case 'hover': if (!this.can('hover', 50)) return; this.tone(660, 0.03, 'square', 0.03); break;
        case 'pot': if (!this.can('pot', 60)) return; this.noise(0.18, 0.2, 2500, t, 'bandpass', null, 3); this.tone(700, 0.08, 'triangle', 0.08, 300); break;
        case 'heal': this.tone(523, 0.15, 'sine', 0.12); this.tone(784, 0.25, 'sine', 0.12, null, t + 0.08); break;
        case 'dodge': if (!this.can('dodge', 100)) return; this.noise(0.1, 0.08, 4000, t, 'highpass'); break;
        case 'down': this.tone(400, 0.9, 'triangle', 0.2, 80); break;
        case 'win': [0, 2, 4, 5, 7, 9, 10, 12].forEach((d, i) => this.bell(note(d, 0, 392), 0.9, 0.22, t + i * 0.12)); break;
        case 'lose': [7, 5, 4, 2, 0].forEach((d, i) => this.bell(note(d, -1, 392), 1.0, 0.2, t + i * 0.2)); break;
      }
    }

    update(dt) { if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; } }

    /* --------------- music: a short gamelan-flavoured loop --------------- */
    startMusic(mode) {
      if (!this.ctx) return;
      this.mode = mode || 'calm';
      if (this.playing) return;
      this.playing = true; this.step = 0; this.nextT = this.ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.sched(), 40);
      this.startAmbience();
    }
    stopMusic() {
      this.playing = false; clearInterval(this.timer);
      if (this.amb) { for (const n of this.amb.nodes) { try { n.stop(); } catch (e) { /* already stopped */ } } this.amb = null; }
    }
    // low drone + night wind under the gamelan
    startAmbience() {
      const c = this.ctx, t = c.currentTime;
      const g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, t + 3); g.connect(this.music);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 2; lp.connect(g);
      const dg = c.createGain(); dg.gain.value = 0.05; dg.connect(lp);
      const o1 = c.createOscillator(), o2 = c.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = 55; o2.frequency.value = 55.6;
      o1.connect(dg); o2.connect(dg);
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency);
      const wind = c.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
      const wg = c.createGain(); wg.gain.value = 0.045;
      const lfo2 = c.createOscillator(), lg2 = c.createGain(); lfo2.frequency.value = 0.11; lg2.gain.value = 260; lfo2.connect(lg2); lg2.connect(bp.frequency);
      wind.connect(bp); bp.connect(wg); wg.connect(g);
      for (const n of [o1, o2, lfo, wind, lfo2]) n.start(t);
      this.amb = { nodes: [o1, o2, lfo, wind, lfo2], o1, o2 };
    }
    setMode(m) {
      this.mode = m;
      if (this.amb && this.ctx) {
        const f = m === 'swarm' ? 46.25 : m === 'boss' ? 49 : 55, t = this.ctx.currentTime;
        this.amb.o1.frequency.setTargetAtTime(f, t, 1.5); this.amb.o2.frequency.setTargetAtTime(f * 1.011, t, 1.5);
      }
    }
    sched() {
      if (!this.ctx || !this.playing) return;
      const bpm = this.mode === 'boss' ? 140 : this.mode === 'swarm' ? 152 : this.mode === 'menu' ? 70 : 108;
      const st = 60 / bpm / 2; // eighth notes
      const base = this.mode === 'swarm' ? 207.6 : 220;
      // balungan (core melody) — 32 eighths, degrees in the scale
      const bal = [2, -1, 3, -1, 2, -1, 1, -1, 0, -1, 1, -1, 2, -1, 4, -1, 3, -1, 2, -1, 1, -1, 2, -1, 0, -1, -1, -1, 1, -1, 0, -1];
      const bon = [4, 5, 4, 7, 5, 4, 3, 4, 2, 3, 5, 3, 4, 5, 7, 5, 6, 5, 4, 5, 3, 4, 5, 4, 2, 3, 2, 0, 3, 2, 1, 2];
      while (this.nextT < this.ctx.currentTime + 0.25) {
        const s = this.step % 32, t = this.nextT, M = this.music;
        if (bal[s] >= 0) this.bell(note(bal[s], 0, base), st * 4, 0.15, t, M, 2.76, 1.4);
        if (this.mode !== 'menu' ? s % 2 === 0 || this.mode !== 'calm' : s % 4 === 0) this.bell(note(bon[s], 1, base), st * 2.2, s % 2 ? 0.035 : 0.05, t, M, 3.9, 0.9);
        if (s === 0) this.bell(base / 4, 3.5, 0.32, t, M, 1.41, 0.7); // gong
        if (s === 16) this.bell(base / 2, 1.8, 0.16, t, M, 1.5, 0.6); // kempul
        if (s % 8 === 4) this.bell(note(2, -1, base), 0.8, 0.08, t, M, 1.9, 0.5); // kenong
        // kendang drum
        if (this.mode !== 'menu') {
          const pat = this.mode === 'calm' ? [1, 0, 0, 0, 0, 0, 1, 0] : [1, 0, 0, 1, 0, 1, 1, 0];
          if (pat[s % 8]) { this.tone(s % 4 === 0 ? 92 : 150, 0.22, 'sine', 0.26, s % 4 === 0 ? 48 : 85, t, M); }
          if (this.mode !== 'calm' && s % 2 === 1) this.noise(0.04, 0.05, 5000, t, 'highpass', M);
        }
        this.step++; this.nextT += st;
      }
    }
  }
  HB.Audio = Audio;
})();
