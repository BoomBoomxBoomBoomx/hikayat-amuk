/* HIKAYAT AMUK — deterministic world: terrain, river, kampung, props, colliders */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});

  // mulberry32
  HB.RNG = function (seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hash2(ix, iz, seed) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, z, seed) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }
  function fbm(x, z, seed, oct) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += vnoise(x * f, z * f, seed + i * 17) * a; n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  }
  const smooth = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  HB.noise = { fbm, vnoise, hash2, smooth, lerp };

  class World {
    constructor(seed) {
      this.seed = seed | 0;
      const R = (this.rand = HB.RNG(this.seed * 7 + 13));
      this.half = HB.Data.MAP_HALF;
      this.cell = 2;
      this.N = Math.round((this.half * 2) / this.cell);
      this.waterY = 0.0;
      this.riv = { a: R() * 6.28, f: 0.02 + R() * 0.01, amp: 18 + R() * 14, off: (R() - 0.5) * 40, horiz: R() < 0.5 };
      this.hills = [];
      for (let i = 0; i < 10; i++) {
        this.hills.push({ x: (R() * 2 - 1) * (this.half - 30), z: (R() * 2 - 1) * (this.half - 30), r: 9 + R() * 15, h: 4 + R() * 8 });
      }
      this.flats = [];
      // spawn: near centre, away from river
      let sp = { x: 0, z: 0 };
      for (let i = 0; i < 200; i++) {
        const a = i * 2.4, r = i * 0.6;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (this.riverDist(x, z) > 22) { sp = { x, z }; break; }
      }
      this.spawn = sp;
      // hills must not sit on spawn
      this.hills = this.hills.filter((h) => Math.hypot(h.x - sp.x, h.z - sp.z) > h.r + 16);
      this.flats.push({ x: sp.x, z: sp.z, r: 13, h: this.heightNoFlat(sp.x, sp.z) });
      // kampung villages
      this.villages = [];
      for (let tries = 0; tries < 400 && this.villages.length < 3; tries++) {
        const x = (R() * 2 - 1) * (this.half - 40), z = (R() * 2 - 1) * (this.half - 40);
        if (this.riverDist(x, z) < 20) continue;
        if (Math.hypot(x - sp.x, z - sp.z) < 35) continue;
        if (this.villages.some((v) => Math.hypot(v.x - x, v.z - z) < 60)) continue;
        const h = Math.max(1.5, this.heightNoFlat(x, z));
        const v = { x, z, r: 18, h };
        this.villages.push(v);
        this.flats.push(v);
      }
      // heights
      const N = this.N;
      this.H = new Float32Array((N + 1) * (N + 1));
      for (let iz = 0; iz <= N; iz++) {
        for (let ix = 0; ix <= N; ix++) {
          this.H[iz * (N + 1) + ix] = this.heightRaw(ix * this.cell - this.half, iz * this.cell - this.half);
        }
      }
      this.props = [];
      this.colliders = [];
      this.genProps();
      this.buildGrid();
    }

    riverDist(x, z) {
      const r = this.riv;
      if (r.horiz) {
        const zc = Math.sin(x * r.f + r.a) * r.amp + Math.sin(x * r.f * 2.3 + r.a * 2) * r.amp * 0.3 + r.off;
        return Math.abs(z - zc);
      }
      const xc = Math.sin(z * r.f + r.a) * r.amp + Math.sin(z * r.f * 2.3 + r.a * 2) * r.amp * 0.3 + r.off;
      return Math.abs(x - xc);
    }

    heightNoFlat(x, z) {
      const s = this.seed;
      let h = fbm(x * 0.016, z * 0.016, s, 4) * 5.5 + 2.4;
      h += fbm(x * 0.06, z * 0.06, s + 99, 2) * 0.7;
      for (const hl of this.hills) {
        const d = Math.hypot(x - hl.x, z - hl.z);
        if (d < hl.r * 1.7) h += hl.h * (1 - smooth(hl.r * 0.6, hl.r * 1.7, d));
      }
      const rd = this.riverDist(x, z);
      if (rd < 15) h = lerp(h, -1.8, smooth(15, 4.5, rd));
      const e = Math.max(Math.abs(x), Math.abs(z));
      const b = this.half - 20;
      if (e > b) { const k = (e - b) / 20; h += k * k * 26 + fbm(x * 0.08, z * 0.08, s + 7, 2) * 4 * k; }
      return h;
    }

    heightRaw(x, z) {
      let h = this.heightNoFlat(x, z);
      for (const f of this.flats) {
        const d = Math.hypot(x - f.x, z - f.z);
        if (d < f.r * 1.4) h = lerp(h, f.h, smooth(f.r * 1.4, f.r * 0.7, d));
      }
      return h;
    }

    // exact height of the rendered terrain mesh (same triangulation)
    height(x, z) {
      const N = this.N, c = this.cell;
      let fx = (x + this.half) / c, fz = (z + this.half) / c;
      if (fx < 0) fx = 0; else if (fx > N - 1e-4) fx = N - 1e-4;
      if (fz < 0) fz = 0; else if (fz > N - 1e-4) fz = N - 1e-4;
      const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz;
      const i = iz * (N + 1) + ix, H = this.H;
      const h00 = H[i], h10 = H[i + 1], h01 = H[i + N + 1], h11 = H[i + N + 2];
      if (u >= v) return h00 + (h10 - h00) * u + (h11 - h10) * v;
      return h00 + (h01 - h00) * v + (h11 - h01) * u;
    }

    isWater(x, z) { return this.height(x, z) < this.waterY - 0.25; }

    /* ---------- props ---------- */
    freeSpot(x, z, rad) {
      if (Math.abs(x) > this.half - 24 || Math.abs(z) > this.half - 24) return false;
      if (this.height(x, z) < 0.5) return false;
      for (const c of this.colliders) {
        if (c.k === 'c') { if (Math.hypot(c.x - x, c.z - z) < c.r + rad) return false; }
        else if (x > c.x0 - rad && x < c.x1 + rad && z > c.z0 - rad && z < c.z1 + rad) return false;
      }
      return true;
    }

    addProp(p) { this.props.push(p); return p; }

    genProps() {
      const R = this.rand, sp = this.spawn;
      const nearSpawn = (x, z, r) => Math.hypot(x - sp.x, z - sp.z) < r;
      const inVillage = (x, z, pad) => this.villages.some((v) => Math.hypot(v.x - x, v.z - z) < v.r + pad);

      // karst limestone pillars (landmarks, like Langkawi / Ipoh)
      for (let i = 0, n = 0; i < 200 && n < 7; i++) {
        const x = (R() * 2 - 1) * (this.half - 30), z = (R() * 2 - 1) * (this.half - 30);
        if (nearSpawn(x, z, 30) || inVillage(x, z, 10) || this.riverDist(x, z) < 12) continue;
        const r = 4 + R() * 3, h = 12 + R() * 10, y = this.height(x, z);
        if (!this.freeSpot(x, z, r + 4)) continue;
        this.addProp({ t: 'karst', x, z, y, r, h, rot: R() * 6.28, v: R() });
        this.colliders.push({ k: 'c', x, z, r: r * 0.95, top: 999 });
        n++;
      }
      // kampung houses
      for (const v of this.villages) {
        const nh = 3 + Math.floor(R() * 2);
        for (let i = 0; i < nh; i++) {
          const a = (i / nh) * 6.28 + R() * 0.5, d = 8 + R() * 5;
          const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
          const rotq = Math.round(R() * 3);
          const w = 4.2, dp = 5.4;
          const hw = rotq % 2 ? dp / 2 : w / 2, hd = rotq % 2 ? w / 2 : dp / 2;
          const y = this.height(x, z);
          this.addProp({ t: 'house', x, z, y, rot: (rotq * Math.PI) / 2, v: R() });
          this.colliders.push({ k: 'b', x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top: 999 });
        }
        // padi field patch + fence + palms
        const fa = R() * 6.28;
        this.addProp({ t: 'padi', x: v.x + Math.cos(fa) * 2, z: v.z + Math.sin(fa) * 2, y: v.h, r: 5, v: R() });
        for (let i = 0; i < 6; i++) {
          const a = R() * 6.28, d = v.r + 2 + R() * 6;
          const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
          if (!this.freeSpot(x, z, 1.2)) continue;
          this.addProp({ t: 'palm', x, z, y: this.height(x, z), s: 0.9 + R() * 0.4, rot: R() * 6.28, v: R() });
          this.colliders.push({ k: 'c', x, z, r: 0.45, top: 999 });
        }
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * 6.28;
          const x = v.x + Math.cos(a) * (v.r + 1), z = v.z + Math.sin(a) * (v.r + 1);
          if (i % 5 === 0) continue; // gaps
          this.addProp({ t: 'fence', x, z, y: this.height(x, z), rot: -a });
        }
        this.addProp({ t: 'lamp', x: v.x + 1.5, z: v.z - 1.5, y: this.height(v.x + 1.5, v.z - 1.5) });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * 6.28 + 0.3, x = v.x + Math.cos(a) * (v.r - 1), z = v.z + Math.sin(a) * (v.r - 1);
          this.addProp({ t: 'torch', x, z, y: this.height(x, z) });
        }
      }
      // torches around the spawn clearing
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.28 + 0.8, x = sp.x + Math.cos(a) * 7, z = sp.z + Math.sin(a) * 7;
        this.addProp({ t: 'torch', x, z, y: this.height(x, z) });
      }
      // runtuhan candi: overgrown ruins of an ancient kingdom (like Lembah Bujang)
      for (let g = 0, tries = 0; g < 5 && tries < 200; tries++) {
        const cx = (R() * 2 - 1) * (this.half - 32), cz = (R() * 2 - 1) * (this.half - 32);
        if (nearSpawn(cx, cz, 22) || inVillage(cx, cz, 8) || this.riverDist(cx, cz) < 10 || !this.freeSpot(cx, cz, 5)) continue;
        g++;
        const n = 5 + Math.floor(R() * 6);
        for (let i = 0; i < n; i++) {
          const x = cx + (R() - 0.5) * 12, z = cz + (R() - 0.5) * 12;
          if (!this.freeSpot(x, z, 1.4)) continue;
          const v = R(), y = this.height(x, z);
          this.addProp({ t: 'ruin', x, z, y, rot: R() * 6.28, v });
          const top = v < 0.35 ? y + 1.7 + v * 3 : v < 0.7 ? y + 1.75 : y + 1.0;
          this.colliders.push({ k: 'c', x, z, r: v < 0.35 ? 0.65 : 1.05, top });
        }
        this.addProp({ t: 'torch', x: cx, z: cz, y: this.height(cx, cz) });
      }
      // boulders (climbable)
      for (let i = 0, n = 0; i < 500 && n < 46; i++) {
        const x = (R() * 2 - 1) * (this.half - 26), z = (R() * 2 - 1) * (this.half - 26);
        if (nearSpawn(x, z, 10) || inVillage(x, z, 4)) continue;
        const r = 1.6 + R() * 2.2, hh = 1.4 + R() * 2.6;
        if (!this.freeSpot(x, z, r + 1)) continue;
        const y = Math.min(this.height(x - r * 0.6, z), this.height(x + r * 0.6, z), this.height(x, z - r * 0.6), this.height(x, z + r * 0.6));
        this.addProp({ t: 'rock', x, z, y, r, h: hh + (this.height(x, z) - y), rot: R() * 6.28, v: R() });
        this.colliders.push({ k: 'c', x, z, r: r * 0.92, top: this.height(x, z) + hh });
        n++;
      }
      // trees: rainforest clusters
      for (let i = 0, n = 0; i < 3000 && n < 250; i++) {
        const x = (R() * 2 - 1) * (this.half - 8), z = (R() * 2 - 1) * (this.half - 8);
        if (nearSpawn(x, z, 12) || inVillage(x, z, 3)) continue;
        const dense = fbm(x * 0.03, z * 0.03, this.seed + 55, 2);
        if (dense < -0.05 && R() > 0.15) continue;
        const rd = this.riverDist(x, z);
        const border = Math.max(Math.abs(x), Math.abs(z)) > this.half - 24;
        if (rd < 7) continue;
        if (!border && !this.freeSpot(x, z, 2)) continue;
        const y = this.height(x, z);
        if (rd < 13 && R() < 0.7) {
          this.addProp({ t: 'palm', x, z, y, s: 0.9 + R() * 0.5, rot: R() * 6.28, v: R() });
          if (!border) this.colliders.push({ k: 'c', x, z, r: 0.45, top: 999 });
        } else {
          const s = 0.85 + R() * 0.7;
          this.addProp({ t: R() < 0.24 ? 'deadtree' : 'tree', x, z, y, s, rot: R() * 6.28, v: R() });
          if (!border) this.colliders.push({ k: 'c', x, z, r: 0.55 * s + 0.1, top: 999 });
        }
        n++;
      }
      // decoration (no collision)
      for (let i = 0; i < 260; i++) {
        const x = (R() * 2 - 1) * (this.half - 18), z = (R() * 2 - 1) * (this.half - 18);
        const y = this.height(x, z);
        if (y < 0.3 || nearSpawn(x, z, 7)) continue;
        const r = R();
        this.addProp({ t: r < 0.45 ? 'bush' : r < 0.75 ? 'banana' : 'flower', x, z, y, s: 0.7 + R() * 0.6, rot: R() * 6.28, v: R() });
      }
      for (let i = 0; i < 700; i++) {
        const x = (R() * 2 - 1) * (this.half - 16), z = (R() * 2 - 1) * (this.half - 16);
        const y = this.height(x, z);
        if (y < 0.2 || nearSpawn(x, z, 9)) continue;
        this.addProp({ t: 'grass', x, z, y, s: 0.6 + R() * 0.8, rot: R() * 6.28, v: R() });
      }
      // reeds in the river shallows
      for (let i = 0; i < 160; i++) {
        const x = (R() * 2 - 1) * (this.half - 16), z = (R() * 2 - 1) * (this.half - 16);
        const rd = this.riverDist(x, z);
        if (rd < 4 || rd > 9) continue;
        this.addProp({ t: 'reed', x, z, y: this.height(x, z), s: 0.8 + R() * 0.5, rot: R() * 6.28 });
      }
    }

    buildGrid() {
      this.gcs = 8;
      this.gn = Math.ceil((this.half * 2) / this.gcs) + 1;
      this.grid = Array.from({ length: this.gn * this.gn }, () => []);
      for (const c of this.colliders) {
        let x0, x1, z0, z1;
        if (c.k === 'c') { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
        else { x0 = c.x0; x1 = c.x1; z0 = c.z0; z1 = c.z1; }
        const i0 = this.gi(x0 - 1), i1 = this.gi(x1 + 1), j0 = this.gi(z0 - 1), j1 = this.gi(z1 + 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.grid[j * this.gn + i].push(c);
      }
    }
    gi(v) { let i = Math.floor((v + this.half) / this.gcs); return i < 0 ? 0 : i >= this.gn ? this.gn - 1 : i; }
    near(x, z) { return this.grid[this.gi(z) * this.gn + this.gi(x)]; }

    // highest walkable surface under (x,z) that is not above y+step
    groundAt(x, z, y, step) {
      let g = this.height(x, z);
      const cs = this.near(x, z), lim = y + step;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c.top > 500 || c.top > lim || c.top <= g) continue;
        if (c.k === 'c') { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r) g = c.top; }
        else if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) g = c.top;
      }
      if (g < this.waterY - 0.9) g = this.waterY - 0.9; // wade through rivers waist-deep
      return g;
    }

    // push a circle (x,z,r) at height y out of solid props; returns [x,z,hit]
    collide(x, z, y, r) {
      const cs = this.near(x, z);
      let hit = false;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (y >= c.top - 0.08) continue;
        if (c.k === 'c') {
          const dx = x - c.x, dz = z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 0.001;
            x = c.x + (dx / d) * rr; z = c.z + (dz / d) * rr; hit = true;
          }
        } else {
          const cx = x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x;
          const cz = z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z;
          const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            if (d2 > 1e-6) { const d = Math.sqrt(d2); x = cx + (dx / d) * r; z = cz + (dz / d) * r; }
            else {
              // inside the box: push out the shortest way
              const l = x - c.x0, rr2 = c.x1 - x, t = z - c.z0, b = c.z1 - z, m = Math.min(l, rr2, t, b);
              if (m === l) x = c.x0 - r; else if (m === rr2) x = c.x1 + r; else if (m === t) z = c.z0 - r; else z = c.z1 + r;
            }
            hit = true;
          }
        }
      }
      return [x, z, hit];
    }

    clampToMap(x, z, pad) {
      const m = this.half - (pad || 6);
      return [x < -m ? -m : x > m ? m : x, z < -m ? -m : z > m ? m : z];
    }
  }
  HB.World = World;
})();
