/* HIKAYAT AMUK — procedural low-poly models (flat shaded, vertex colours) */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const TAU = Math.PI * 2;

  // '#rgb' / '#rrggbb'; a leading '!' makes the colour glow in the dark (emissive, offset +2)
  function hex(c) {
    if (Array.isArray(c)) return c;
    let glow = 0;
    if (c[0] === '!') { glow = 2; c = c.slice(1); }
    let h = c.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255 + glow, ((n >> 8) & 255) / 255 + glow, (n & 255) / 255 + glow];
  }

  class MB {
    constructor(seed) {
      this.p = []; this.n = []; this.c = [];
      this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.st = [];
      this.rng = HB.RNG(seed || 7); this.jit = 0.06;
    }
    push() { this.st.push(this.m.slice()); return this; }
    pop() { this.m = this.st.pop(); return this; }
    mulM(b) {
      const a = this.m, o = new Array(12);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
      }
      this.m = o; return this;
    }
    T(x, y, z) { return this.mulM([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]); }
    RY(a) { const c = Math.cos(a), s = Math.sin(a); return this.mulM([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]); }
    RX(a) { const c = Math.cos(a), s = Math.sin(a); return this.mulM([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); }
    RZ(a) { const c = Math.cos(a), s = Math.sin(a); return this.mulM([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); }
    S(x, y, z) { if (y === undefined) { y = x; z = x; } return this.mulM([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]); }
    ap(v) { const m = this.m; return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3], m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7], m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11]]; }
    tri(a, b, c, col, center, upOnly) {
      const A = this.ap(a), B = this.ap(b), C = this.ap(c);
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (center) {
        const W = this.ap(center);
        const mx = (A[0] + B[0] + C[0]) / 3 - W[0], my = (A[1] + B[1] + C[1]) / 3 - W[1], mz = (A[2] + B[2] + C[2]) / 3 - W[2];
        if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      } else if (upOnly && ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const k = hex(col), j = 1 + (this.rng() - 0.5) * this.jit * 2;
      let r, g, bb;
      if (k[0] >= 2) { r = k[0]; g = k[1]; bb = k[2]; }
      else { r = Math.min(1, k[0] * j); g = Math.min(1, k[1] * j); bb = Math.min(1, k[2] * j); }
      this.p.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
      for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(r, g, bb); }
      return this;
    }
    quad(a, b, c, d, col, center, up) { this.tri(a, b, c, col, center, up); this.tri(a, c, d, col, center, up); return this; }
    box(x, y, z, sx, sy, sz, col, colTop) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2, ce = [x, y, z];
      const v = (i, j, k) => [x + i * hx, y + j * hy, z + k * hz];
      this.quad(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), col, ce);
      this.quad(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), col, ce);
      this.quad(v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), col, ce);
      this.quad(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), col, ce);
      this.quad(v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1), colTop || col, ce);
      this.quad(v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1), col, ce);
      return this;
    }
    cyl(x, y, z, rb, rt, h, seg, col, colTop, a0) {
      seg = seg || 6; a0 = a0 || 0;
      const ce = [x, y + h / 2, z];
      for (let i = 0; i < seg; i++) {
        const a = a0 + (i / seg) * TAU, b = a0 + ((i + 1) / seg) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const p0 = [x + ca * rb, y, z + sa * rb], p1 = [x + cb * rb, y, z + sb * rb];
        const p2 = [x + cb * rt, y + h, z + sb * rt], p3 = [x + ca * rt, y + h, z + sa * rt];
        if (rt > 0.0001) this.quad(p0, p1, p2, p3, col, ce); else this.tri(p0, p1, [x, y + h, z], col, ce);
        if (rt > 0.0001) this.tri([x, y + h, z], p3, p2, colTop || col, ce);
        if (rb > 0.0001) this.tri([x, y, z], p1, p0, col, ce);
      }
      return this;
    }
    cone(x, y, z, r, h, seg, col) { return this.cyl(x, y, z, r, 0, h, seg, col); }
    sph(x, y, z, rx, ry, rz, col, seg, rings) {
      seg = seg || 6; rings = rings || 4;
      const ce = [x, y, z];
      const P = (i, j) => {
        const th = (j / rings) * Math.PI, ph = (i / seg) * TAU;
        return [x + Math.sin(th) * Math.cos(ph) * rx, y + Math.cos(th) * ry, z + Math.sin(th) * Math.sin(ph) * rz];
      };
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
        const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
        if (j === 0) this.tri(a, c, d, col, ce);
        else if (j === rings - 1) this.tri(a, b, c, col, ce);
        else this.quad(a, b, c, d, col, ce);
      }
      return this;
    }
    // triangular prism: base width w at y, apex at y+h, along z depth d
    prism(x, y, z, w, h, d, col, colEnd) {
      const ce = [x, y + h / 3, z], hw = w / 2, hd = d / 2;
      const A = [x - hw, y, -hd + z], B = [x + hw, y, -hd + z], C = [x, y + h, -hd + z];
      const A2 = [x - hw, y, hd + z], B2 = [x + hw, y, hd + z], C2 = [x, y + h, hd + z];
      this.tri(A, B, C, colEnd || col, ce); this.tri(A2, B2, C2, colEnd || col, ce);
      this.quad(A, C, C2, A2, col, ce); this.quad(B, B2, C2, C, col, ce); this.quad(A, A2, B2, B, col, ce);
      return this;
    }
    disc(x, y, z, r, seg, col) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU;
        this.tri([x, y, z], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], col, null, true);
      }
      return this;
    }
    ring(x, y, z, r0, r1, seg, col, a0, a1) {
      a0 = a0 || 0; a1 = a1 === undefined ? TAU : a1;
      for (let i = 0; i < seg; i++) {
        const a = a0 + (i / seg) * (a1 - a0), b = a0 + ((i + 1) / seg) * (a1 - a0);
        this.quad([x + Math.sin(a) * r0, y, z + Math.cos(a) * r0], [x + Math.sin(a) * r1, y, z + Math.cos(a) * r1],
          [x + Math.sin(b) * r1, y, z + Math.cos(b) * r1], [x + Math.sin(b) * r0, y, z + Math.cos(b) * r0], col, null, true);
      }
      return this;
    }
    oct(x, y, z, r, h, col, col2) {
      const ce = [x, y, z], t = [x, y + h, z], b = [x, y - h, z];
      const q = [[x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r]];
      for (let i = 0; i < 4; i++) { const a = q[i], c = q[(i + 1) % 4]; this.tri(t, a, c, i % 2 ? col : (col2 || col), ce); this.tri(b, c, a, i % 2 ? (col2 || col) : col, ce); }
      return this;
    }
    geo() { return { p: new Float32Array(this.p), n: new Float32Array(this.n), c: new Float32Array(this.c) }; }
  }
  HB.MB = MB;

  /* ======================= HEROES (part based) ======================= */
  // Parts: legL legR (pivot hip, geometry down), body (pivot hip, up), armL armR (pivot shoulder, down), head (pivot neck, up)
  const HIP = 0.9, SH = 1.52, NECK = 1.56;
  function heroParts(id) {
    const parts = {};
    const mk = (fn) => { const b = new MB(id.length * 31 + Object.keys(parts).length); b.jit = 0.03; fn(b); return b.geo(); };
    const skin = { hang_tuah: '#c98d5f', hang_jebat: '#b97a4e', puteri: '#e8b48c', badang: '#8a5a35', kancil: '#b8742f', mahsuri: '#e3ad86' }[id];
    const S = {
      hang_tuah: { top: '#e8c228', pant: '#e0b420', sash: '#7a1f2b', trim: '#ffe680', shoe: '#4a2e1a' },
      hang_jebat: { top: '#26262e', pant: '#26262e', sash: '#b01c25', trim: '#e03030', shoe: '#3a2414' },
      puteri: { top: '#c97ad6', pant: '#c97ad6', sash: '#ffd6f4', trim: '#ffd84a', shoe: '#b05aa0' },
      badang: { top: skin, pant: skin, sash: '#2a7a40', trim: '#e8e0c0', shoe: skin },
      kancil: { top: '#b8742f', pant: '#a5652a', sash: '#d02828', trim: '#f4ead8', shoe: '#2a1a10' },
      mahsuri: { top: '#f6f4ee', pant: '#f6f4ee', sash: '#e8d090', trim: '#ffffff', shoe: '#d8d0c0' },
    }[id];
    const skirt = id === 'puteri' || id === 'mahsuri';
    // legs
    const leg = (side) => mk((b) => {
      if (skirt) { b.box(0, -0.78, 0.02, 0.2, 0.24, 0.26, S.shoe); return; }
      if (id === 'kancil') { b.box(0, -0.35, 0, 0.16, 0.7, 0.18, S.pant); b.box(0, -0.82, 0.02, 0.17, 0.18, 0.2, S.shoe); return; }
      b.box(0, -0.4, 0, 0.27, 0.8, 0.29, S.pant);
      if (id === 'badang') b.box(0, -0.15, 0, 0.3, 0.3, 0.31, S.sash);
      b.box(0, -0.84, 0.04, 0.27, 0.14, 0.36, S.shoe);
    });
    parts.legL = leg(-1); parts.legR = leg(1);
    // body
    parts.body = mk((b) => {
      if (skirt) {
        b.cyl(0, -0.86, 0, 0.56, 0.36, 0.98, 8, S.top);
        b.cyl(0, -0.86, 0, 0.58, 0.56, 0.12, 8, S.trim);
      }
      if (id === 'kancil') {
        b.box(0, 0.3, 0, 0.5, 0.62, 0.36, S.top);
        b.box(0, 0.28, 0.12, 0.34, 0.5, 0.16, S.trim);
        b.box(0, 0.6, 0, 0.56, 0.14, 0.42, S.sash); // red scarf
        b.box(-0.14, 0.42, 0.24, 0.14, 0.3, 0.06, S.sash);
        b.push().T(0, 0.12, -0.2).RX(-0.6).box(0, 0, -0.1, 0.16, 0.12, 0.26, S.trim).pop(); // tail
        return;
      }
      const w = id === 'badang' ? 0.86 : 0.7;
      b.box(0, 0.34, 0, w, 0.68, 0.42, S.top);
      if (id === 'badang') {
        b.box(-0.18, 0.5, 0.2, 0.3, 0.22, 0.06, '#7a4e2c'); b.box(0.18, 0.5, 0.2, 0.3, 0.22, 0.06, '#7a4e2c');
        b.box(0, 0.06, 0, 0.92, 0.28, 0.48, S.sash); b.box(0, 0.06, 0.245, 0.94, 0.06, 0.02, '#1a5a30');
        b.box(0, 0.14, 0.245, 0.94, 0.04, 0.02, '#e8e0a0');
        return;
      }
      if (!skirt) b.box(0, 0.04, 0, w + 0.06, 0.32, 0.48, S.sash);
      if (!skirt) b.box(0, 0.12, 0.245, w + 0.07, 0.05, 0.02, S.trim);
      if (id === 'hang_tuah' || id === 'hang_jebat') {
        b.box(0, 0.45, 0.215, 0.06, 0.4, 0.02, S.trim); // baju buttons strip
        b.push().T(-0.32, 0.12, 0.2).RZ(0.5).box(0, 0.12, 0, 0.08, 0.22, 0.08, '#6a3a1a').box(0, 0.26, 0.02, 0.12, 0.08, 0.1, '#d4a017').pop(); // keris at waist
      }
      if (id === 'puteri') {
        b.box(0, 0.62, -0.05, 0.78, 0.12, 0.5, S.sash); // selendang over shoulders
        b.push().T(0.3, 0.5, -0.24).RX(0.2).box(0, -0.5, 0, 0.16, 1.0, 0.04, S.sash).pop();
        b.box(0, 0.4, 0.215, 0.3, 0.06, 0.02, S.trim);
      }
      if (id === 'mahsuri') {
        b.box(0, 0.36, 0.215, 0.08, 0.5, 0.02, S.sash);
        b.box(0, 0.04, 0.0, 0.74, 0.1, 0.46, S.sash);
      }
    });
    // arms
    const arm = (side) => mk((b) => {
      const big = id === 'badang' ? 1.3 : 1;
      const sleeve = id === 'badang' ? skin : S.top;
      if (id === 'kancil') { b.box(0, -0.28, 0, 0.14, 0.56, 0.15, S.top); b.box(0, -0.6, 0.02, 0.15, 0.12, 0.17, S.shoe); }
      else {
        b.box(0, -0.28, 0, 0.22 * big, 0.6, 0.24 * big, sleeve);
        if (id !== 'badang') b.box(0, -0.52, 0, 0.24, 0.08, 0.26, S.trim);
        b.box(0, -0.66, 0.02, 0.19 * big, 0.18, 0.21 * big, skin);
      }
      // weapons in hand
      if ((id === 'hang_tuah' && side > 0) || id === 'hang_jebat') {
        b.push().T(0, -0.7, 0.12).RX(1.45);
        b.box(0, 0.02, 0, 0.1, 0.16, 0.1, '#5a3218');
        b.box(0, 0.12, 0, 0.2, 0.06, 0.12, '#d4a017');
        for (let i = 0; i < 5; i++) b.box((i % 2 ? 0.035 : -0.035), 0.2 + i * 0.11, 0, 0.07, 0.12, 0.03, id === 'hang_tuah' ? '#f0d060' : '#c8c8d4');
        b.pop();
      }
      if (id === 'kancil' && side > 0) { b.push().T(0, -0.66, 0.1).box(0, 0.12, 0, 0.04, 0.3, 0.04, '#6a4020').box(-0.06, 0.3, 0, 0.12, 0.04, 0.04, '#6a4020').pop(); }
      if (id === 'badang' && side > 0) { b.sph(0, -0.82, 0.05, 0.26, 0.22, 0.26, '#9a8a70', 5, 3); }
    });
    parts.armL = arm(-1); parts.armR = arm(1);
    // head
    parts.head = mk((b) => {
      if (id === 'kancil') {
        b.box(0, 0.26, 0, 0.46, 0.42, 0.44, skin);
        b.box(0, 0.18, 0.3, 0.26, 0.22, 0.3, skin); // snout
        b.box(0, 0.22, 0.46, 0.12, 0.1, 0.06, '#1a1010'); // nose
        b.box(0, 0.12, 0.36, 0.2, 0.08, 0.2, S.trim);
        b.box(-0.13, 0.34, 0.215, 0.08, 0.1, 0.04, '#111'); b.box(0.13, 0.34, 0.215, 0.08, 0.1, 0.04, '#111');
        b.box(-0.11, 0.37, 0.235, 0.03, 0.03, 0.02, '#fff'); b.box(0.15, 0.37, 0.235, 0.03, 0.03, 0.02, '#fff');
        b.push().T(-0.18, 0.46, -0.04).RZ(0.5).box(0, 0.22, 0, 0.12, 0.44, 0.06, skin).box(0, 0.22, 0.03, 0.07, 0.34, 0.02, '#e8b090').pop();
        b.push().T(0.18, 0.46, -0.04).RZ(-0.5).box(0, 0.22, 0, 0.12, 0.44, 0.06, skin).box(0, 0.22, 0.03, 0.07, 0.34, 0.02, '#e8b090').pop();
        return;
      }
      const hs = id === 'badang' ? 0.6 : 0.56;
      b.box(0, 0.3, 0, hs, 0.56, 0.52, skin);
      // eyes & brows
      const eyeY = 0.32;
      b.box(-0.13, eyeY, 0.262, 0.09, 0.11, 0.02, '#141414'); b.box(0.13, eyeY, 0.262, 0.09, 0.11, 0.02, '#141414');
      b.box(-0.11, eyeY + 0.03, 0.272, 0.03, 0.03, 0.01, '#fff'); b.box(0.15, eyeY + 0.03, 0.272, 0.03, 0.03, 0.01, '#fff');
      const brow = id === 'hang_jebat' ? 0.35 : id === 'badang' ? 0.15 : 0;
      b.push().T(-0.13, eyeY + 0.1, 0.265).RZ(-brow).box(0, 0, 0, 0.14, id === 'badang' ? 0.06 : 0.035, 0.02, '#1a1410').pop();
      b.push().T(0.13, eyeY + 0.1, 0.265).RZ(brow).box(0, 0, 0, 0.14, id === 'badang' ? 0.06 : 0.035, 0.02, '#1a1410').pop();
      b.box(0, 0.24, 0.27, 0.08, 0.1, 0.04, skin); // nose
      if (id === 'hang_tuah' || id === 'hang_jebat') b.box(0, 0.15, 0.265, 0.24, 0.05, 0.02, '#1a1410'); // misai
      else b.box(0, 0.13, 0.262, 0.12, 0.03, 0.02, '#8a3a30');
      if (id === 'hang_tuah') {
        b.box(0, 0.6, 0, 0.64, 0.16, 0.58, '#7a1f2b');
        b.box(0, 0.6, 0.295, 0.62, 0.04, 0.01, '#ffe080');
        b.push().T(0.12, 0.66, 0.02).RZ(-0.35).prism(0, 0, 0, 0.42, 0.42, 0.5, '#d4a017', '#b8860b').pop(); // tengkolok peak
      } else if (id === 'hang_jebat') {
        b.box(0, 0.6, 0, 0.64, 0.16, 0.58, '#b01c25');
        b.push().T(-0.12, 0.66, 0.02).RZ(0.4).prism(0, 0, 0, 0.36, 0.38, 0.5, '#d42a2a', '#901820').pop();
        b.push().T(0.1, 0.55, -0.3).RX(-0.5).box(0, -0.2, 0, 0.1, 0.4, 0.03, '#b01c25').pop();
        b.push().T(-0.08, 0.55, -0.3).RX(-0.7).box(0, -0.2, 0, 0.1, 0.36, 0.03, '#b01c25').pop();
      } else if (id === 'badang') {
        b.box(0, 0.64, 0, 0.6, 0.06, 0.54, skin);
        b.box(0, 0.52, 0, 0.64, 0.1, 0.56, '#f0ead0'); // ikat kepala
        b.box(0, 0.76, -0.12, 0.16, 0.18, 0.16, '#1a1410'); // topknot
        b.box(0, 0.06, 0.24, 0.36, 0.14, 0.06, '#1a1410'); // beard
      } else if (id === 'puteri') {
        b.box(0, 0.5, -0.06, 0.62, 0.22, 0.58, '#120e10');
        b.box(0, 0.0, -0.3, 0.62, 1.1, 0.14, '#120e10');
        b.box(-0.3, 0.2, 0, 0.06, 0.5, 0.5, '#120e10'); b.box(0.3, 0.2, 0, 0.06, 0.5, 0.5, '#120e10');
        for (let i = 0; i < 5; i++) b.cone(-0.2 + i * 0.1, 0.62, 0.05, 0.05, 0.16 + (i === 2 ? 0.1 : 0), 4, '#ffd84a');
        b.cyl(0, 0.6, 0.05, 0.3, 0.3, 0.06, 8, '#ffd84a');
        b.sph(0, 0.74, 0.24, 0.05, 0.05, 0.05, '#ff3c7a', 4, 3);
      } else if (id === 'mahsuri') {
        b.box(0, 0.55, -0.04, 0.66, 0.16, 0.6, '#ffffff'); // selendang over head
        b.box(-0.31, 0.26, -0.02, 0.06, 0.6, 0.58, '#ffffff'); b.box(0.31, 0.26, -0.02, 0.06, 0.6, 0.58, '#ffffff');
        b.box(0, 0.1, -0.3, 0.6, 0.9, 0.1, '#ffffff');
        b.box(0, 0.12, -0.24, 0.46, 0.8, 0.06, '#120e10');
        b.box(0, 0.47, 0.262, 0.5, 0.06, 0.02, '#120e10'); // fringe
      }
    });
    if (id === 'badang') parts.scale = 1.22;
    else if (id === 'kancil') parts.scale = 0.92;
    else parts.scale = 1;
    parts.HIP = HIP; parts.SH = SH; parts.NECK = NECK;
    return parts;
  }

  /* ======================= ENEMIES ======================= */
  const EN = {
    toyol(b) {
      const g = '#5fae4a', d = '#3e8a34';
      b.box(-0.13, 0.18, 0, 0.14, 0.36, 0.16, d); b.box(0.13, 0.18, 0, 0.14, 0.36, 0.16, d);
      b.box(0, 0.5, 0, 0.42, 0.36, 0.34, g); b.box(0, 0.38, 0, 0.46, 0.16, 0.38, '#f0f0e8');
      b.box(-0.27, 0.56, 0.05, 0.12, 0.34, 0.12, g); b.box(0.27, 0.56, 0.05, 0.12, 0.34, 0.12, g);
      b.box(0, 0.92, 0, 0.66, 0.56, 0.56, g);
      b.push().T(-0.33, 1.0, 0).RZ(1.2).cone(0, 0, 0, 0.12, 0.3, 4, d).pop();
      b.push().T(0.33, 1.0, 0).RZ(-1.2).cone(0, 0, 0, 0.12, 0.3, 4, d).pop();
      b.box(-0.15, 0.98, 0.285, 0.14, 0.14, 0.02, '!#ff2a1a'); b.box(0.15, 0.98, 0.285, 0.14, 0.14, 0.02, '!#ff2a1a');
      b.box(-0.15, 0.98, 0.295, 0.05, 0.05, 0.01, '!#ffe0a0'); b.box(0.15, 0.98, 0.295, 0.05, 0.05, 0.01, '!#ffe0a0');
      b.box(0, 0.76, 0.285, 0.26, 0.06, 0.02, '#2a4a20');
      b.box(0, 1.22, 0, 0.08, 0.06, 0.08, d);
    },
    pocong(b) {
      // shroud-wrapped body: flared foot bundle, bound legs, bulging torso, egg head, knotted top
      const w = '#bdb6be', t = '#9b949e', dk = '#7e7882';
      const j = b.jit; b.jit = 0.15;
      b.cyl(0, 0, 0, 0.25, 0.17, 0.3, 7, w);            // flared foot bundle
      b.cyl(0, 0.27, 0, 0.18, 0.18, 0.07, 7, t);         // ankle tie
      b.cyl(0, 0.32, 0, 0.17, 0.27, 0.55, 7, w);         // bound legs widen upward
      b.cyl(0, 0.87, 0, 0.27, 0.25, 0.18, 7, w);
      b.box(0, 0.66, 0.2, 0.025, 0.62, 0.03, dk);        // crease between the legs
      b.cyl(0, 1.03, 0, 0.245, 0.245, 0.06, 7, t);       // waist tie
      b.cyl(0, 1.07, 0, 0.25, 0.38, 0.26, 7, w);         // torso bulges out...
      b.cyl(0, 1.33, 0, 0.38, 0.17, 0.3, 7, w);          // ...then narrows to the neck
      b.cyl(0, 1.6, 0, 0.165, 0.165, 0.07, 7, t);        // neck tie
      b.sph(0, 1.9, 0, 0.33, 0.35, 0.3, w, 8, 5);        // egg-shaped head
      b.cyl(0, 2.1, 0, 0.24, 0.08, 0.2, 7, w);           // pinched top
      b.cyl(0, 2.29, 0, 0.085, 0.085, 0.06, 6, t);       // knot tie
      b.push().T(0, 2.48, 0).RY(0.5).RZ(0.18).oct(0, 0, 0, 0.17, 0.2, w, t).pop();    // twisted tuft
      b.push().T(0.14, 2.44, 0.02).RZ(-0.5).RY(0.3).box(0.12, 0, 0, 0.28, 0.16, 0.05, w).pop(); // loose flap
      b.jit = 0.04;
      b.sph(0, 1.87, 0.17, 0.2, 0.25, 0.15, '#221a1e', 8, 4);   // dark face opening
      b.box(-0.075, 1.84, 0.312, 0.06, 0.075, 0.02, '!#cfc6d0'); b.box(0.075, 1.84, 0.312, 0.06, 0.075, 0.02, '!#cfc6d0'); // pale eyes
      b.jit = j;
    },
    pontianak(b) {
      const w = '#f4f2f8', hair = '#0c0a10', face = '#e4e8e0';
      b.cyl(0, 0, 0, 0.62, 0.26, 1.35, 7, w);
      b.box(0, 1.5, 0, 0.5, 0.4, 0.34, w);
      b.box(0, 1.95, 0.02, 0.44, 0.46, 0.42, face);
      b.box(0, 1.9, -0.14, 0.56, 0.7, 0.3, hair); b.box(0, 1.2, -0.2, 0.56, 1.2, 0.16, hair);
      b.box(-0.26, 1.85, 0.08, 0.08, 0.6, 0.36, hair); b.box(0.26, 1.85, 0.08, 0.08, 0.6, 0.36, hair);
      b.box(0, 2.18, 0.08, 0.5, 0.12, 0.4, hair);
      b.box(-0.1, 1.98, 0.235, 0.08, 0.06, 0.02, '!#ff1020'); b.box(0.1, 1.98, 0.235, 0.08, 0.06, 0.02, '!#ff1020');
      b.box(0, 1.8, 0.235, 0.14, 0.05, 0.02, '#300810');
      b.push().T(-0.3, 1.5, 0.15).RX(-1.3).box(0, -0.3, 0, 0.12, 0.62, 0.12, w).box(0, -0.66, 0, 0.1, 0.12, 0.1, face).pop();
      b.push().T(0.3, 1.5, 0.15).RX(-1.3).box(0, -0.3, 0, 0.12, 0.62, 0.12, w).box(0, -0.66, 0, 0.1, 0.12, 0.1, face).pop();
    },
    orang_minyak(b) {
      const k = '#121216', h = '#3a3a48';
      b.box(-0.16, 0.42, 0, 0.24, 0.84, 0.26, k); b.box(0.16, 0.42, 0, 0.24, 0.84, 0.26, k);
      b.box(0, 1.2, 0, 0.7, 0.8, 0.42, k); b.box(0.15, 1.35, 0.215, 0.12, 0.4, 0.02, h);
      b.push().T(-0.44, 1.5, 0.05).RX(-0.4).box(0, -0.38, 0, 0.22, 0.78, 0.24, k).pop();
      b.push().T(0.44, 1.5, 0.05).RX(-0.4).box(0, -0.38, 0, 0.22, 0.78, 0.24, k).pop();
      b.box(0, 1.86, 0, 0.5, 0.52, 0.46, k); b.box(0.12, 1.98, 0.235, 0.1, 0.18, 0.02, h);
      b.box(-0.12, 1.9, 0.235, 0.12, 0.08, 0.02, '!#ffffff'); b.box(0.12, 1.9, 0.235, 0.12, 0.08, 0.02, '!#ffffff');
      b.box(0, 1.72, 0.235, 0.2, 0.04, 0.02, '#e0e0e0');
    },
    penanggal(b) {
      const sk = '#e2c0a0', hair = '#0e0a0e';
      b.box(0, 0.62, 0, 0.56, 0.56, 0.52, sk);
      b.box(0, 0.86, -0.06, 0.62, 0.16, 0.6, hair); b.box(0, 0.5, -0.3, 0.62, 0.8, 0.12, hair);
      b.box(-0.3, 0.6, 0, 0.06, 0.5, 0.5, hair); b.box(0.3, 0.6, 0, 0.06, 0.5, 0.5, hair);
      b.box(-0.13, 0.66, 0.265, 0.12, 0.08, 0.02, '!#ff1a1a'); b.box(0.13, 0.66, 0.265, 0.12, 0.08, 0.02, '!#ff1a1a');
      b.box(0, 0.48, 0.265, 0.24, 0.08, 0.02, '#401010');
      b.cone(-0.06, 0.4, 0.27, 0.025, -0.08, 3, '#f4f0e0'); b.cone(0.06, 0.4, 0.27, 0.025, -0.08, 3, '#f4f0e0');
      const st = ['#c0203a', '#e05070', '#a01830', '#d84060'];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.push().T(Math.cos(a) * 0.14, 0.36, Math.sin(a) * 0.12).RZ(Math.cos(a) * 0.2).box(0, -0.3, 0, 0.07, 0.6 - (i % 3) * 0.12, 0.07, st[i % 4]).pop(); }
      b.sph(0, 0.22, 0, 0.16, 0.12, 0.16, '#c0203a', 5, 3);
    },
    jerangkung(b) {
      const bo = '#ece6d0', dk = '#2a2420';
      b.box(-0.16, 0.45, 0, 0.1, 0.9, 0.1, bo); b.box(0.16, 0.45, 0, 0.1, 0.9, 0.1, bo);
      b.box(0, 0.94, 0, 0.44, 0.14, 0.2, bo); b.box(0, 1.25, 0, 0.08, 0.6, 0.08, bo);
      for (let i = 0; i < 4; i++) b.box(0, 1.15 + i * 0.13, 0.02, 0.56 - i * 0.03, 0.06, 0.34, bo);
      b.box(-0.36, 1.2, 0, 0.09, 0.7, 0.09, bo); b.box(0.36, 1.2, 0, 0.09, 0.7, 0.09, bo);
      b.box(0, 1.92, 0, 0.5, 0.48, 0.46, bo); b.box(0, 1.68, 0.06, 0.36, 0.12, 0.36, bo);
      b.box(-0.12, 1.95, 0.235, 0.14, 0.14, 0.02, dk); b.box(0.12, 1.95, 0.235, 0.14, 0.14, 0.02, dk);
      b.box(-0.12, 1.95, 0.245, 0.04, 0.04, 0.01, '!#ff4020'); b.box(0.12, 1.95, 0.245, 0.04, 0.04, 0.01, '!#ff4020');
      b.box(0, 1.8, 0.235, 0.06, 0.08, 0.02, dk);
      b.box(0.36, 0.84, 0.25, 0.06, 0.06, 0.6, '#8a6a40'); // club
    },
    harimau(b) {
      const o = '#e08a24', k = '#1c140c', w = '#f4ecd8';
      for (const [x, z] of [[-0.24, 0.55], [0.24, 0.55], [-0.24, -0.55], [0.24, -0.55]]) { b.box(x, 0.3, z, 0.2, 0.6, 0.22, o); b.box(x, 0.04, z + 0.04, 0.22, 0.08, 0.26, w); }
      b.box(0, 0.86, 0, 0.66, 0.56, 1.5, o, o);
      b.box(0, 0.62, 0.1, 0.6, 0.1, 1.2, w);
      for (let i = 0; i < 5; i++) b.box(0, 1.15, -0.55 + i * 0.26, 0.68, 0.04, 0.08, k);
      for (let i = 0; i < 4; i++) { b.box(0.335, 0.9, -0.4 + i * 0.28, 0.02, 0.4, 0.07, k); b.box(-0.335, 0.9, -0.4 + i * 0.28, 0.02, 0.4, 0.07, k); }
      b.box(0, 1.2, 0.86, 0.6, 0.52, 0.5, o);
      b.box(0, 1.08, 1.12, 0.34, 0.24, 0.2, w); b.box(0, 1.16, 1.23, 0.1, 0.08, 0.02, '#2a1010');
      b.box(-0.16, 1.32, 1.115, 0.1, 0.08, 0.02, '!#ffe040'); b.box(0.16, 1.32, 1.115, 0.1, 0.08, 0.02, '!#ffe040');
      b.box(-0.22, 1.5, 0.84, 0.12, 0.14, 0.08, o); b.box(0.22, 1.5, 0.84, 0.12, 0.14, 0.08, o);
      b.box(0, 1.42, 0.86, 0.06, 0.04, 0.4, k);
      b.push().T(0, 1.0, -0.75).RX(-0.7).box(0, 0, -0.35, 0.1, 0.1, 0.7, o).box(0, 0, -0.72, 0.11, 0.11, 0.12, k).pop();
    },
    anak_batu(b) {
      const g = '#8a8a82', d = '#6a6a64';
      b.sph(0, 0.55, 0, 0.55, 0.5, 0.5, g, 6, 4);
      b.sph(0, 1.05, 0.05, 0.38, 0.3, 0.34, d, 6, 3);
      b.sph(-0.5, 0.6, 0.1, 0.2, 0.32, 0.2, d, 5, 3); b.sph(0.5, 0.6, 0.1, 0.2, 0.32, 0.2, d, 5, 3);
      b.box(-0.12, 1.08, 0.36, 0.1, 0.06, 0.04, '!#ff6a20'); b.box(0.12, 1.08, 0.36, 0.1, 0.06, 0.04, '!#ff6a20');
      b.box(0.1, 0.4, 0.45, 0.18, 0.12, 0.06, '#5a8a40');
    },
    hantu(b) {
      const p = '#3a2850', d = '#22183a';
      b.cyl(0, 0.1, 0, 0.6, 0.32, 1.3, 7, p);
      b.sph(0, 1.6, 0, 0.42, 0.42, 0.42, p, 7, 4);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; b.push().T(Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5).RX(Math.PI).cone(0, 0, 0, 0.13, 0.4, 3, d).pop(); }
      b.box(-0.14, 1.66, 0.38, 0.12, 0.16, 0.04, '!#e0ffff'); b.box(0.14, 1.66, 0.38, 0.12, 0.16, 0.04, '!#e0ffff');
      b.box(0, 1.4, 0.38, 0.18, 0.12, 0.04, '#0a0612');
      b.push().T(-0.5, 1.2, 0.2).RX(-1.2).box(0, -0.35, 0, 0.14, 0.7, 0.14, p).pop();
      b.push().T(0.5, 1.2, 0.2).RX(-1.2).box(0, -0.35, 0, 0.14, 0.7, 0.14, p).pop();
    },
    hantu_raya(b) {
      b.push().S(2.4);
      const k = '#1a1222', d = '#2c1e3a';
      b.box(-0.2, 0.45, 0, 0.3, 0.9, 0.32, k); b.box(0.2, 0.45, 0, 0.3, 0.9, 0.32, k);
      b.cyl(0, 0.5, 0, 0.62, 0.48, 1.2, 7, d);
      b.box(0, 1.5, 0, 0.9, 0.7, 0.5, k);
      b.push().T(-0.6, 1.8, 0).RZ(0.3).box(0, -0.5, 0, 0.26, 1.1, 0.28, k).box(0, -1.08, 0.06, 0.3, 0.2, 0.34, d).pop();
      b.push().T(0.6, 1.8, 0).RZ(-0.3).box(0, -0.5, 0, 0.26, 1.1, 0.28, k).box(0, -1.08, 0.06, 0.3, 0.2, 0.34, d).pop();
      b.box(0, 2.1, 0, 0.62, 0.6, 0.56, k);
      b.push().T(-0.26, 2.36, 0).RZ(0.5).cone(0, 0, 0, 0.09, 0.5, 4, '#d8d0c0').pop();
      b.push().T(0.26, 2.36, 0).RZ(-0.5).cone(0, 0, 0, 0.09, 0.5, 4, '#d8d0c0').pop();
      b.box(-0.14, 2.14, 0.285, 0.14, 0.1, 0.02, '!#ff2020'); b.box(0.14, 2.14, 0.285, 0.14, 0.1, 0.02, '!#ff2020');
      b.box(0, 1.96, 0.285, 0.3, 0.08, 0.02, '!#ff6040');
      b.pop();
    },
    harimau_agung(b) {
      b.push().S(2.1);
      const o = '#f2efe8', k = '#18141c', g = '#ffc83a';
      for (const [x, z] of [[-0.24, 0.55], [0.24, 0.55], [-0.24, -0.55], [0.24, -0.55]]) b.box(x, 0.3, z, 0.22, 0.6, 0.24, o);
      b.box(0, 0.86, 0, 0.7, 0.6, 1.55, o);
      for (let i = 0; i < 6; i++) b.box(0, 1.17, -0.6 + i * 0.24, 0.72, 0.04, 0.08, k);
      for (let i = 0; i < 5; i++) { b.box(0.355, 0.9, -0.5 + i * 0.25, 0.02, 0.44, 0.07, k); b.box(-0.355, 0.9, -0.5 + i * 0.25, 0.02, 0.44, 0.07, k); }
      b.box(0, 1.22, 0.88, 0.64, 0.56, 0.52, o);
      b.box(0, 1.1, 1.16, 0.36, 0.26, 0.2, o); b.box(0, 1.18, 1.27, 0.1, 0.08, 0.02, '#401818');
      b.box(-0.17, 1.34, 1.145, 0.1, 0.08, 0.02, '!#40c0ff'); b.box(0.17, 1.34, 1.145, 0.1, 0.08, 0.02, '!#40c0ff');
      for (let i = 0; i < 5; i++) b.cone(-0.2 + i * 0.1, 1.5, 0.88, 0.05, 0.18, 4, g);
      b.cyl(0, 1.48, 0.88, 0.28, 0.28, 0.05, 6, g);
      b.push().T(0, 1.0, -0.78).RX(-0.5).box(0, 0, -0.4, 0.12, 0.12, 0.8, o).pop();
      b.pop();
    },
    kelembai(b) {
      b.push().S(3.7);
      const sk = '#7e8f68', dk = '#5d6c4a', hair = '#2a2018', sar = '#6a3a24', sar2 = '#c89a40';
      b.box(-0.22, 0.4, 0, 0.32, 0.8, 0.34, sk); b.box(0.22, 0.4, 0, 0.32, 0.8, 0.34, sk);
      b.box(-0.22, 0.05, 0.08, 0.36, 0.12, 0.5, dk); b.box(0.22, 0.05, 0.08, 0.36, 0.12, 0.5, dk);
      b.cyl(0, 0.45, 0, 0.6, 0.5, 0.8, 8, sar); b.cyl(0, 0.8, 0, 0.52, 0.52, 0.08, 8, sar2); b.cyl(0, 0.55, 0, 0.6, 0.6, 0.06, 8, sar2);
      b.box(0, 1.5, 0, 1.0, 0.85, 0.6, sk);
      b.box(0, 1.25, 0.1, 0.9, 0.3, 0.52, '#8a5030');
      b.push().T(-0.62, 1.85, 0).RZ(0.25).RX(-0.3).box(0, -0.55, 0, 0.32, 1.1, 0.34, sk).box(0, -1.15, 0.05, 0.42, 0.3, 0.42, dk).pop();
      b.push().T(0.62, 1.85, 0).RZ(-0.25).RX(-0.3).box(0, -0.55, 0, 0.32, 1.1, 0.34, sk).box(0, -1.15, 0.05, 0.42, 0.3, 0.42, dk).pop();
      // head
      b.box(0, 2.3, 0.02, 0.78, 0.72, 0.68, sk);
      b.push().T(-0.5, 2.3, -0.02).RY(0.3).box(-0.14, 0, 0, 0.36, 0.62, 0.06, '#9aa880').pop(); // elephant ears
      b.push().T(0.5, 2.3, -0.02).RY(-0.3).box(0.14, 0, 0, 0.36, 0.62, 0.06, '#9aa880').pop();
      b.box(0, 2.72, -0.06, 0.9, 0.22, 0.76, hair); b.box(0, 2.3, -0.36, 0.9, 0.9, 0.14, hair);
      for (let i = 0; i < 6; i++) b.push().T(-0.36 + i * 0.145, 2.86, -0.1).RZ((i - 2.5) * 0.25).cone(0, 0, 0, 0.1, 0.28, 4, hair).pop();
      b.box(-0.18, 2.44, 0.355, 0.26, 0.08, 0.04, hair); b.box(0.18, 2.44, 0.355, 0.26, 0.08, 0.04, hair); // thick brows
      b.box(-0.17, 2.34, 0.36, 0.13, 0.1, 0.02, '!#ffd000'); b.box(0.17, 2.34, 0.36, 0.13, 0.1, 0.02, '!#ffd000');
      b.box(0, 2.2, 0.39, 0.22, 0.18, 0.1, dk); // big nose
      b.box(0, 2.04, 0.36, 0.4, 0.08, 0.02, '#401818');
      b.push().T(-0.14, 2.06, 0.36).RX(Math.PI).cone(0, 0, 0, 0.05, 0.16, 4, '#f4f0e0').pop();
      b.push().T(0.14, 2.06, 0.36).RX(Math.PI).cone(0, 0, 0, 0.05, 0.16, 4, '#f4f0e0').pop();
      b.box(0, 1.92, 0.22, 0.5, 0.06, 0.2, '#d4a017'); // necklace
      b.pop();
    },
  };
  // animation style per enemy (shader uAnim)
  const EN_ANIM = { toyol: 1, pocong: 7, pontianak: 3, orang_minyak: 1, penanggal: 3, jerangkung: 1, harimau: 6, anak_batu: 1, hantu: 3, hantu_raya: 1, harimau_agung: 6, kelembai: 1 };

  /* ======================= INTERACTABLES ======================= */
  const INT = {
    chest(b) {
      const w = '#8b5a2b', g = '#e8b830', d = '#5a3a1c';
      b.box(0, 0.35, 0, 1.3, 0.7, 0.85, w);
      b.box(0, 0.82, 0, 1.32, 0.26, 0.87, w, '#9a6a34');
      b.box(-0.5, 0.5, 0, 0.1, 0.92, 0.9, g); b.box(0.5, 0.5, 0, 0.1, 0.92, 0.9, g);
      b.box(0, 0.68, 0.44, 0.22, 0.24, 0.04, g); b.box(0, 0.64, 0.465, 0.07, 0.1, 0.01, d);
    },
    chest_open(b) {
      const w = '#6a4520', g = '#b89020';
      b.box(0, 0.35, 0, 1.3, 0.7, 0.85, w);
      b.push().T(0, 0.72, -0.42).RX(-1.9).box(0, 0.13, 0.43, 1.32, 0.26, 0.87, w).pop();
      b.box(-0.5, 0.36, 0, 0.1, 0.72, 0.9, g); b.box(0.5, 0.36, 0, 0.1, 0.72, 0.9, g);
      b.box(0, 0.68, 0, 1.1, 0.04, 0.7, '#20140a');
    },
    pot(b) {
      const k = '#1c1a1c', g = '#d4a017';
      b.sph(0, 0.42, 0, 0.42, 0.4, 0.42, k, 7, 4);
      b.sph(0, 0.92, 0, 0.22, 0.2, 0.22, k, 6, 3);
      b.cyl(0, 1.02, 0, 0.1, 0.12, 0.3, 6, k);
      b.cyl(0, 0.5, 0, 0.425, 0.425, 0.06, 7, g); b.cyl(0, 0.28, 0, 0.39, 0.39, 0.04, 7, '#e8e0d0');
    },
    pot_broken(b) { const k = '#1c1a1c'; b.box(-0.2, 0.08, 0.1, 0.3, 0.16, 0.24, k); b.box(0.18, 0.06, -0.1, 0.26, 0.12, 0.3, k); b.box(0.05, 0.05, 0.25, 0.2, 0.1, 0.16, '#d4a017'); },
    shrine(b) {
      const s = '#9a968a', y = '#f0c020';
      b.cyl(0, 0, 0, 1.4, 1.3, 0.3, 8, '#7a766a');
      b.cyl(0, 0.3, 0, 0.55, 0.42, 2.6, 6, s);
      b.cyl(0, 1.4, 0, 0.53, 0.5, 0.5, 6, y); b.cyl(0, 1.95, 0, 0.47, 0.46, 0.12, 6, '#d82020');
      b.push().T(0.45, 1.55, 0.2).RZ(-0.3).box(0, -0.3, 0, 0.12, 0.6, 0.03, y).pop();
      b.sph(0, 3.0, 0, 0.3, 0.25, 0.3, '!#5ae0c0', 6, 3);
      for (let i = 0; i < 3; i++) { const a = i * 2.1; b.cyl(Math.cos(a) * 0.95, 0.3, Math.sin(a) * 0.95, 0.06, 0.06, 0.35, 4, '#c8a070'); b.box(Math.cos(a) * 0.95, 0.68, Math.sin(a) * 0.95, 0.08, 0.12, 0.08, '!#ffa030'); }
    },
    merchant(b) {
      const wd = '#8a6038';
      b.box(0, 0.5, 0.9, 1.8, 0.1, 0.8, wd); b.box(-0.8, 0.25, 0.9, 0.1, 0.5, 0.7, wd); b.box(0.8, 0.25, 0.9, 0.1, 0.5, 0.7, wd);
      b.box(-0.4, 0.66, 0.9, 0.3, 0.22, 0.3, '#d02828'); b.box(0.1, 0.64, 0.95, 0.28, 0.18, 0.28, '#3a8a40'); b.sph(0.5, 0.7, 0.85, 0.15, 0.15, 0.15, '#ffd030', 5, 3);
      b.cyl(1.2, 0, 0.3, 0.05, 0.05, 2.6, 4, '#555'); b.box(1.2, 2.2, 0.3, 0.3, 0.36, 0.3, '!#ffb850');
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, c = i % 2 ? '#f0f0f0' : '#d02828'; b.tri([1.2, 2.9, 0.3], [1.2 + Math.cos(a) * 1.5, 2.35, 0.3 + Math.sin(a) * 1.5], [1.2 + Math.cos(a + TAU / 8) * 1.5, 2.35, 0.3 + Math.sin(a + TAU / 8) * 1.5], c, [1.2, 2.0, 0.3]); }
      // Pak Saudagar
      b.box(-0.15, 0.4, 0, 0.22, 0.8, 0.24, '#3a3060'); b.box(0.15, 0.4, 0, 0.22, 0.8, 0.24, '#3a3060');
      b.box(0, 1.15, 0, 0.66, 0.72, 0.42, '#2a7aa0'); b.box(0.12, 1.2, 0.215, 0.14, 0.14, 0.02, '#f0d040'); b.box(-0.16, 0.98, 0.215, 0.14, 0.14, 0.02, '#e05050');
      b.box(-0.42, 1.1, 0.1, 0.18, 0.6, 0.2, '#2a7aa0'); b.box(0.42, 1.1, 0.1, 0.18, 0.6, 0.2, '#2a7aa0');
      b.box(0, 1.78, 0, 0.52, 0.52, 0.48, '#b07a50');
      b.box(0, 1.85, 0.245, 0.44, 0.1, 0.02, '#101010'); // sunglasses
      b.box(0, 1.66, 0.245, 0.3, 0.05, 0.02, '#1a1410');
      b.box(0, 2.12, 0, 0.5, 0.24, 0.46, '#141418'); // songkok
    },
    statue(b) {
      const s = '#8e8a7e', d = '#6e6a60', m = '#4e7a3a';
      b.box(0, 0.4, 0, 2.2, 0.8, 1.8, d, m);
      b.box(0, 2.2, 0, 1.8, 2.8, 1.5, s);
      b.box(0, 3.1, 0.78, 1.5, 0.35, 0.1, d); // brow
      b.box(-0.42, 2.75, 0.76, 0.36, 0.24, 0.08, '!#30c8b4'); b.box(0.42, 2.75, 0.76, 0.36, 0.24, 0.08, '!#30c8b4');
      b.box(0, 2.25, 0.95, 0.4, 0.9, 0.4, s); // nose
      b.box(0, 1.35, 0.78, 0.9, 0.18, 0.1, '#3a3a34');
      b.box(0, 3.8, 0, 1.9, 0.5, 1.6, '#3a2a40'); b.box(0, 3.8, 0.81, 1.92, 0.1, 0.02, '#d4a017');
      b.push().T(0.25, 4.05, 0).RZ(-0.35).prism(0, 0, 0, 1.0, 0.9, 1.4, '#4a3a58').pop();
      b.box(0.7, 1.6, 0.4, 0.5, 0.6, 0.8, m);
    },
    challenge(b) {
      b.disc(0, 0.04, 0, 5.5, 12, '#8a6a4a');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU, x = Math.sin(a) * 5.5, z = Math.cos(a) * 5.5;
        b.cyl(x, 0, z, 0.1, 0.1, 2.8, 5, '#6a4420');
        b.push().T(x, 2.5, z).RY(a).box(0.36, 0, 0, 0.7, 0.45, 0.03, i % 2 ? '#e8e8e8' : '#d02020').pop();
      }
      b.box(-0.9, 1.1, 0, 0.12, 2.2, 0.12, '#6a4420'); b.box(0.9, 1.1, 0, 0.12, 2.2, 0.12, '#6a4420'); b.box(0, 2.15, 0, 1.95, 0.14, 0.14, '#6a4420');
      b.push().T(0, 1.3, 0).RX(Math.PI / 2).cyl(0, -0.08, 0, 0.7, 0.7, 0.16, 10, '#c8962a').cyl(0, -0.14, 0, 0.18, 0.18, 0.14, 8, '#e8b840').pop();
    },
    portal(b) {
      const s = '#5a5258', d = '#3a3238';
      b.box(-2.3, 2.5, 0, 1.0, 5.0, 1.2, s); b.box(2.3, 2.5, 0, 1.0, 5.0, 1.2, s);
      b.box(0, 5.4, 0, 5.8, 1.0, 1.4, d); b.prism(0, 5.9, 0, 4.4, 1.2, 1.2, s);
      b.box(0, 6.1, 0.65, 0.7, 0.7, 0.2, '!#ff3030');
      for (const x of [-2.3, 2.3]) { b.cone(x, 5.0, 0, 0.35, 0.8, 4, '#e8e0d0'); b.box(x, 3.6, 0.62, 0.6, 0.5, 0.1, '#e8e0d0'); b.box(x - 0.12, 3.6, 0.68, 0.12, 0.12, 0.02, '!#ff2010'); b.box(x + 0.12, 3.6, 0.68, 0.12, 0.12, 0.02, '!#ff2010'); }
      b.box(0, 0.1, 0, 6, 0.2, 2.6, d);
    },
    portal_core(b) { b.quad([-1.8, 0.2, 0], [1.8, 0.2, 0], [1.8, 4.9, 0], [-1.8, 4.9, 0], '#ff1a2a'); b.quad([-1.2, 0.8, 0.05], [1.2, 0.8, 0.05], [1.2, 4.2, 0.05], [-1.2, 4.2, 0.05], '#ff7a30'); b.quad([-0.5, 1.6, 0.1], [0.5, 1.6, 0.1], [0.5, 3.4, 0.1], [-0.5, 3.4, 0.1], '#ffe080'); },
    exit(b) {
      const g = '#e8c040', w = '#fff6d0';
      b.box(-2.2, 2.5, 0, 0.7, 5.0, 0.8, g); b.box(2.2, 2.5, 0, 0.7, 5.0, 0.8, g);
      b.box(0, 5.3, 0, 5.4, 0.7, 1.0, g); b.prism(0, 5.6, 0, 3.6, 1.4, 0.9, w);
      b.sph(0, 7.2, 0, 0.4, 0.4, 0.4, '!#80e0ff', 6, 4);
    },
    exit_core(b) { b.quad([-1.85, 0.1, 0], [1.85, 0.1, 0], [1.85, 4.95, 0], [-1.85, 4.95, 0], '#a0f0ff'); b.quad([-1.1, 0.8, 0.05], [1.1, 0.8, 0.05], [1.1, 4.2, 0.05], [-1.1, 4.2, 0.05], '#ffffff'); },
    decoy(b) {
      b.box(0, 0.9, 0, 0.12, 1.8, 0.12, '#7a5030'); b.box(0, 1.35, 0, 1.4, 0.1, 0.1, '#7a5030');
      b.box(0, 1.25, 0, 0.6, 0.7, 0.36, '#c07a3a'); b.box(0, 1.8, 0, 0.44, 0.4, 0.4, '#b8742f');
      b.box(0, 1.74, 0.26, 0.2, 0.16, 0.2, '#b8742f'); b.box(0, 1.76, 0.37, 0.08, 0.06, 0.04, '#111');
      b.push().T(-0.16, 2.0, 0).RZ(0.5).box(0, 0.18, 0, 0.1, 0.36, 0.05, '#b8742f').pop();
      b.push().T(0.16, 2.0, 0).RZ(-0.5).box(0, 0.18, 0, 0.1, 0.36, 0.05, '#b8742f').pop();
      b.cone(0, 2.0, 0, 0.6, 0.35, 8, '#e0c070'); // tudung (conical hat)
      b.box(0, 1.45, 0.19, 0.6, 0.1, 0.04, '#d02828');
    },
  };

  /* ======================= PICKUPS ======================= */
  const PKM = {
    xp1(b) { b.oct(0, 0, 0, 0.24, 0.34, '#4aa8ff', '#9ad4ff'); },
    xp2(b) { b.oct(0, 0, 0, 0.32, 0.46, '#40e070', '#a0ffb0'); },
    xp3(b) { b.oct(0, 0, 0, 0.42, 0.6, '#ff3a6a', '#ffa0c0'); },
    gold(b) { b.push().RX(Math.PI / 2).cyl(0, -0.05, 0, 0.32, 0.32, 0.1, 8, '#ffcc22', '#ffe680').pop(); b.box(0, 0, 0.055, 0.14, 0.14, 0.01, '#d09a10'); },
    heal(b) { b.oct(0, 0, 0, 0.42, 0.42, '#7ac040', '#c8e870'); b.box(0, 0.5, 0, 0.04, 0.3, 0.04, '#5a8a30'); },
    magnet(b) { b.box(-0.24, 0, 0, 0.16, 0.6, 0.16, '#d02828'); b.box(0.24, 0, 0, 0.16, 0.6, 0.16, '#d02828'); b.box(0, -0.28, 0, 0.64, 0.16, 0.16, '#d02828'); b.box(-0.24, 0.32, 0, 0.17, 0.12, 0.17, '#e0e0e0'); b.box(0.24, 0.32, 0, 0.17, 0.12, 0.17, '#e0e0e0'); },
    nuke(b) { b.sph(0, 0, 0, 0.38, 0.38, 0.38, '#d01818', 7, 4); b.cyl(0, 0.0, 0, 0.39, 0.39, 0.06, 7, '#ffd020'); b.box(0, 0.48, 0, 0.05, 0.22, 0.05, '#e0d0a0'); b.sph(0, 0.62, 0, 0.07, 0.07, 0.07, '#ffa020', 4, 2); },
    shield(b) { b.push().RX(Math.PI / 2).cyl(0, -0.06, 0, 0.36, 0.36, 0.12, 6, '#e8b830').pop(); b.sph(0, 0, 0.08, 0.13, 0.13, 0.08, '#e02040', 5, 3); b.box(0, 0.45, 0, 0.04, 0.14, 0.04, '#806020'); },
    rage(b) { b.cyl(0, -0.3, 0, 0.26, 0.3, 0.55, 7, '#f4f0e8'); b.cyl(0, 0.22, 0, 0.27, 0.27, 0.04, 7, '#4a2a14'); b.box(0.33, 0, 0, 0.1, 0.3, 0.06, '#f4f0e8'); b.box(0, -0.06, 0.27, 0.3, 0.1, 0.02, '#d02020'); },
  };

  /* ======================= PROJECTILES ======================= */
  const PRJ = {
    orbit(b) { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; b.sph(Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28, 0.22, 0.08, 0.22, i % 2 ? '#ff8ad0' : '#ffb0e0', 5, 2); } b.sph(0, 0.04, 0, 0.13, 0.1, 0.13, '#ffe040', 5, 2); },
    pebble(b) { b.sph(0, 0, 0, 0.2, 0.18, 0.2, '#a08a6a', 5, 3); },
    dart(b) { b.box(0, 0, 0, 0.06, 0.06, 0.7, '#6a8a30'); b.cone(0, 0, 0.35, 0.05, 0.15, 3, '#c0c0c0'); b.box(0, 0, -0.35, 0.16, 0.16, 0.1, '#e0e0d0'); },
    boulder(b) { b.sph(0, 0, 0, 1.0, 0.85, 0.95, '#9a8466', 6, 4); b.sph(0.4, 0.3, 0.2, 0.4, 0.35, 0.4, '#7a6a50', 5, 3); },
    cannon(b) { b.sph(0, 0, 0, 0.36, 0.36, 0.36, '#1a1a1e', 6, 4); },
    top(b) { b.push().RX(Math.PI).cone(0, 0.0, 0, 0.5, 0.45, 8, '#d02828').pop(); b.cyl(0, 0, 0, 0.5, 0.3, 0.2, 8, '#ffd030'); b.cyl(0, 0.2, 0, 0.08, 0.08, 0.25, 5, '#6a4020'); },
    wau(b) {
      const bl = '#3a8ae0', g = '#ffd040', r = '#d02828';
      b.tri([0, 0, 0.9], [-0.9, 0, 0.1], [0, 0, 0], bl, null, true); b.tri([0, 0, 0.9], [0.9, 0, 0.1], [0, 0, 0], bl, null, true);
      b.tri([0, 0, 0], [-0.7, 0, -0.5], [0, 0, -0.9], g, null, true); b.tri([0, 0, 0], [0.7, 0, -0.5], [0, 0, -0.9], g, null, true);
      b.tri([-0.9, 0, 0.1], [-1.3, 0, -0.4], [-0.7, 0, -0.5], r, null, true); b.tri([0.9, 0, 0.1], [1.3, 0, -0.4], [0.7, 0, -0.5], r, null, true);
      b.box(0, 0.02, 0, 0.06, 0.04, 1.8, '#5a3a20');
    },
    spear(b) { b.box(0, 0, -0.3, 0.08, 0.08, 1.9, '#8a5a30'); b.push().T(0, 0, 0.65).RX(Math.PI / 2).cone(0, 0, 0, 0.13, 0.5, 4, '#e0e0f0').pop(); b.box(0, 0, 0.58, 0.18, 0.06, 0.06, '#d02020'); },
    blood(b) { b.sph(0, 0, 0, 0.4, 0.4, 0.4, '#d01020', 6, 4); b.sph(0, 0, 0, 0.22, 0.22, 0.22, '#ff6070', 5, 3); },
    curse(b) { b.sph(0, 0, 0, 0.75, 0.75, 0.75, '#6a6070', 6, 4); b.sph(0, 0, 0.3, 0.4, 0.4, 0.4, '#c060ff', 5, 3); },
    tuahblade(b) { b.box(0, 0, 0, 0.18, 0.06, 0.3, '#6a3a1a'); for (let i = 0; i < 5; i++) b.box(i % 2 ? 0.05 : -0.05, 0, 0.3 + i * 0.22, 0.12, 0.04, 0.24, '#ffe060'); },
    thorn(b) { b.push().RX(Math.PI / 2).cone(0, -0.3, 0, 0.12, 0.6, 4, '#7aa020').pop(); },
  };

  /* ======================= FX ======================= */
  const FX = {
    disc(b) { b.disc(0, 0, 0, 1, 20, '#ffffff'); },
    ring(b) { b.ring(0, 0, 0, 0.86, 1, 28, '#ffffff'); },
    ringThin(b) { b.ring(0, 0, 0, 0.94, 1, 32, '#ffffff'); },
    slash(b) { b.ring(0, 0, 0, 0.55, 1, 10, '#ffffff', -1.3, 1.3); },
    thrust(b) { b.tri([-0.35, 0, 0], [0.35, 0, 0], [0, 0, 1], '#ffffff', null, true); b.tri([0, -0.3, 0], [0, 0.3, 0], [0, 0, 1], '#ffffff'); },
    ball(b) { b.sph(0, 0, 0, 1, 1, 1, '#ffffff', 8, 5); },
    bolt(b) { let x = 0, z = 0; for (let i = 0; i < 8; i++) { const nx = (b.rng() - 0.5) * 1.2, nz = (b.rng() - 0.5) * 1.2; b.box((x + nx) / 2, i * 2.2 + 1.1, (z + nz) / 2, 0.35, 2.4, 0.35, '#ffffff'); x = nx; z = nz; } },
    shadow(b) { b.disc(0, 0, 0, 1, 10, '#000000'); },
    puff(b) { b.sph(0, 0, 0, 1, 0.8, 1, '#ffffff', 5, 3); },
    beam(b) { b.cyl(0, 0, 0, 1, 1, 1, 10, '#ffffff'); },
    star(b) { for (let i = 0; i < 4; i++) { b.push().RY((i * Math.PI) / 4).box(0, 0, 0, 0.12, 0.12, 1.2, '#ffffff').pop(); } b.box(0, 0, 0, 0.12, 1.2, 0.12, '#ffffff'); },
  };

  /* ======================= WORLD MESHES (dark fantasy palette) ======================= */
  function terrainGeo(W) {
    const b = new MB(W.seed + 1); b.jit = 0;
    const N = W.N, c = W.cell, H = W.H, h0 = W.half, R = HB.RNG(W.seed + 5);
    const P = (ix, iz) => [ix * c - h0, H[iz * (N + 1) + ix], iz * c - h0];
    const colAt = (x, z, y, slope) => {
      const n = HB.noise.vnoise(x * 0.09, z * 0.09, W.seed + 3);
      const e = Math.max(Math.abs(x), Math.abs(z));
      if (y < -0.4) return [0.24, 0.22, 0.2];
      if (y < 0.5) return [0.38, 0.33, 0.25];
      if (e > W.half - 16 || y > 14 || slope > 0.85) return n > 0 ? [0.36, 0.36, 0.4] : [0.29, 0.3, 0.34];
      if (slope > 0.6) return [0.33, 0.27, 0.22];
      const chk = ((Math.floor(x / 6) + Math.floor(z / 6)) & 1) ? 0.025 : 0;
      if (n < -0.55) return [0.3 + chk, 0.28 + chk, 0.19]; // withered, dead patches
      const g = n > 0.3 ? [0.2, 0.38, 0.21] : n < -0.25 ? [0.15, 0.29, 0.18] : [0.17, 0.34, 0.19];
      return [g[0] + chk, g[1] + chk, g[2] + chk * 0.5];
    };
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
      const a = P(ix, iz), b1 = P(ix + 1, iz), cc = P(ix + 1, iz + 1), d = P(ix, iz + 1);
      const j = 1 + (R() - 0.5) * 0.08;
      for (const t of [[a, cc, b1], [a, d, cc]]) {
        const cy = (t[0][1] + t[1][1] + t[2][1]) / 3, cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cz = (t[0][2] + t[1][2] + t[2][2]) / 3;
        const dy = Math.max(t[0][1], t[1][1], t[2][1]) - Math.min(t[0][1], t[1][1], t[2][1]);
        const col = colAt(cx, cz, cy, dy / c);
        b.tri(t[0], t[1], t[2], [col[0] * j, col[1] * j, col[2] * j], null, true);
      }
    }
    return b.geo();
  }

  function waterGeo(W) {
    const b = new MB(9); b.jit = 0.08;
    const n = 30, s = (W.half * 2) / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -W.half + i * s, z = -W.half + j * s;
      let low = false;
      for (let k = 0; k < 9 && !low; k++) { const px = x + ((k % 3) / 2) * s, pz = z + (Math.floor(k / 3) / 2) * s; if (W.height(px, pz) < 0.4) low = true; }
      if (!low) continue;
      const col = (i + j) % 2 ? '#14414c' : '#184a58';
      b.quad([x, W.waterY, z], [x + s, W.waterY, z], [x + s, W.waterY, z + s], [x, W.waterY, z + s], col, null, true);
    }
    return b.geo();
  }

  function propsGeo(W) {
    const b = new MB(W.seed + 77); b.jit = 0.1;
    const greens = ['#1f4a2c', '#27573a', '#1a3d27', '#2d5a31'];
    const bark = '#4a3828', bark2 = '#3a2c20';
    for (const p of W.props) {
      b.push().T(p.x, p.y, p.z).RY(p.rot || 0);
      switch (p.t) {
        case 'tree': {
          const s = p.s, g = greens[Math.floor(p.v * 4)];
          if (p.v > 0.62) { // tall dipterocarp draped in vines
            b.cyl(0, -0.3, 0, 0.5 * s, 0.32 * s, 6.5 * s, 6, bark);
            for (let i = 0; i < 3; i++) b.push().RY(i * 2.1).box(0.45 * s, 0.4 * s, 0, 0.7 * s, 1.4 * s, 0.12 * s, bark2).pop();
            b.sph(0, 6.6 * s, 0, 3.0 * s, 1.1 * s, 3.0 * s, g, 7, 3);
            b.sph(0.8 * s, 7.4 * s, 0.4 * s, 1.8 * s, 0.9 * s, 1.8 * s, greens[(Math.floor(p.v * 4) + 1) % 4], 6, 3);
            for (let i = 0; i < 4; i++) { const a = i * 1.6 + p.v * 3; b.box(Math.cos(a) * 2.4 * s, 4.6 * s, Math.sin(a) * 2.4 * s, 0.1, 3.2 * s, 0.1, '#24402a'); }
          } else {
            b.cyl(0, -0.3, 0, 0.36 * s, 0.26 * s, 3.4 * s, 6, bark);
            b.sph(0, 3.6 * s, 0, 2.1 * s, 1.7 * s, 2.1 * s, g, 6, 4);
            b.sph(0.9 * s, 4.6 * s, 0.3 * s, 1.3 * s, 1.1 * s, 1.3 * s, greens[(Math.floor(p.v * 4) + 1) % 4], 6, 3);
            b.sph(-0.7 * s, 4.3 * s, -0.6 * s, 1.2 * s, 1.0 * s, 1.2 * s, greens[(Math.floor(p.v * 4) + 2) % 4], 6, 3);
            if (p.v < 0.12) for (let i = 0; i < 4; i++) b.sph(Math.cos(i * 1.6) * 1.6 * s, 3.8 * s + (i % 2) * 0.7, Math.sin(i * 1.6) * 1.6 * s, 0.18, 0.18, 0.18, '!#ff4a5a', 4, 2);
          }
          break;
        }
        case 'deadtree': {
          const s = p.s, k = '#2e2622', k2 = '#3a302a';
          b.cyl(0, -0.3, 0, 0.42 * s, 0.22 * s, 4.2 * s, 5, k);
          const br = (y, a, tilt, len, th) => { b.push().T(0, y * s, 0).RY(a).RZ(tilt).box(0, len * s * 0.5, 0, th, len * s, th, k2);
            b.push().T(0, len * s, 0).RZ(-tilt * 1.2).box(0, len * s * 0.3, 0, th * 0.7, len * s * 0.6, th * 0.7, k).pop(); b.pop(); };
          br(2.6, p.v * 6, 0.9, 2.0, 0.22); br(3.2, p.v * 6 + 2.2, 0.75, 1.8, 0.2); br(3.8, p.v * 6 + 4.1, 0.6, 1.6, 0.16); br(1.8, p.v * 6 + 1.1, 1.1, 1.4, 0.18);
          b.push().T(0, 2.4 * s, 0).RY(p.v * 9).box(0.95 * s, -0.4 * s, 0, 0.05, 1.4 * s, 0.05, '#556b4a').pop(); // hanging moss
          if (p.v < 0.3) b.box(0.3 * s, 3.0 * s, 0.25 * s, 0.12, 0.12, 0.04, '!#ffd040'); // something watches from the hollow
          break;
        }
        case 'ruin': { // runtuhan candi: laterite bricks and weathered stone, half eaten by the jungle
          const lat = p.v > 0.5 ? '#7a4a36' : '#6a4032', lat2 = '#56362a', st = '#6e6a64', m = '#2e4a2c';
          if (p.v < 0.35) { // broken pillar on a plinth, its top lying beside it
            const h = 1.4 + p.v * 3;
            b.box(0, 0.15, 0, 1.3, 0.3, 1.3, st);
            b.cyl(0, 0.3, 0, 0.45, 0.4, h, 6, lat);
            b.cyl(0, 0.3 + h - 0.12, 0, 0.42, 0.3, 0.3, 6, lat2);
            b.box(0, 0.3 + h + 0.12, 0, 0.5, 0.1, 0.5, m);
            b.push().T(1.0, 0.25, 0.5).RZ(1.4).cyl(0, -0.5, 0, 0.38, 0.38, 1.0, 6, lat).pop();
          } else if (p.v < 0.7) { // crumbling brick wall
            for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
              if (i === 3 && j !== 1) continue;
              if (i === 2 && j === 2) continue;
              b.box(-0.92 + j * 0.92 + (i % 2) * 0.2, 0.22 + i * 0.44, 0, 0.88, 0.4, 0.55, (i + j) % 2 ? lat : lat2);
            }
            b.box(-0.6, 0.95, 0.29, 0.7, 0.5, 0.04, m); b.box(0.9, 0.1, 0.6, 0.5, 0.2, 0.4, lat2);
          } else { // stepped stone plinth (the base of a lost shrine)
            b.box(0, 0.2, 0, 2.4, 0.4, 1.8, st); b.box(0, 0.55, 0, 1.8, 0.3, 1.3, lat); b.box(0, 0.85, 0, 1.2, 0.3, 0.9, st);
            b.box(-0.9, 0.42, 0.5, 0.6, 0.05, 0.6, m);
            for (let i = 0; i < 3; i++) b.box(0, 0.12 + i * 0.12, 1.05 + i * -0.12, 0.7, 0.12, 0.25, st);
          }
          if (p.v < 0.25 || p.v > 0.86) b.push().T(0.5, p.v < 0.25 ? 0.3 : 1.0, 0.45).cyl(0, 0, 0, 0.12, 0.16, 0.1, 5, '#5a3a20').cone(0, 0.1, 0, 0.06, 0.18, 4, '!#ffc060').pop(); // pelita offering lamp
          break;
        }
        case 'torch': {
          b.box(0, 0.9, 0, 0.14, 1.8, 0.14, '#3a2818');
          b.cyl(0, 1.75, 0, 0.18, 0.24, 0.22, 5, '#5a4020');
          b.cone(0, 1.95, 0, 0.2, 0.55, 5, '!#ff9a30'); b.cone(0, 1.98, 0, 0.11, 0.38, 4, '!#ffe080');
          break;
        }
        case 'palm': {
          const s = p.s; let x = 0, y = 0;
          for (let i = 0; i < 6; i++) { const nx = x + 0.22 * s * (i / 3); b.cyl(nx, y, 0, 0.24 * s, 0.21 * s, 1.05 * s, 5, i % 2 ? '#5a4a3a' : '#4e4032', null, 0.3); x = nx; y += 1.0 * s; }
          for (let i = 0; i < 7; i++) {
            b.push().T(x, y, 0).RY((i / 7) * TAU).RX(0.45 + (i % 2) * 0.35);
            b.box(0, 0.1, 1.3 * s, 0.5 * s, 0.06, 2.6 * s, i % 3 === 0 ? '#4a4a2a' : i % 2 ? '#24502c' : '#1e4426');
            b.pop();
          }
          for (let i = 0; i < 3; i++) b.sph(x + Math.cos(i * 2) * 0.28, y - 0.25, Math.sin(i * 2) * 0.28, 0.2, 0.2, 0.2, '#3a2a18', 4, 3);
          break;
        }
        case 'banana': {
          const s = p.s;
          b.cyl(0, 0, 0, 0.18 * s, 0.14 * s, 1.4 * s, 5, '#3a5a2a');
          for (let i = 0; i < 5; i++) b.push().T(0, 1.3 * s, 0).RY(i * 1.3).RX(0.7).box(0, 0, 0.75 * s, 0.6 * s, 0.05, 1.6 * s, i % 2 ? '#2e5a2a' : '#284e24').pop();
          break;
        }
        case 'rock': {
          b.jit = 0.14;
          b.cyl(0, 0, 0, p.r, p.r * 0.82, p.h, 7, '#56565c', '#34503a');
          b.cyl(0, p.h, 0, p.r * 0.82, p.r * 0.5, 0.25, 7, '#34503a');
          b.jit = 0.1;
          break;
        }
        case 'karst': {
          b.jit = 0.16;
          b.cyl(0, -1, 0, p.r, p.r * 0.72, p.h * 0.55 + 1, 8, '#5e5c62');
          b.cyl(0, p.h * 0.55, 0, p.r * 0.72, p.r * 0.5, p.h * 0.45, 8, '#54525a', '#2a4a2c');
          b.sph(0, p.h, 0, p.r * 0.6, 1.2, p.r * 0.6, '#244428', 6, 3);
          for (let i = 0; i < 4; i++) { const a = i * 1.7 + p.v; b.box(Math.cos(a) * p.r * 0.72, p.h * (0.35 + i * 0.12), Math.sin(a) * p.r * 0.72, 1.2, 0.8, 1.2, '#244428'); b.box(Math.cos(a) * p.r * 0.75, p.h * (0.2 + i * 0.12), Math.sin(a) * p.r * 0.75, 0.12, 2.5, 0.12, '#1c3820'); }
          if (p.v < 0.5) b.box(Math.cos(p.v * 9) * p.r * 0.86, p.h * 0.3, Math.sin(p.v * 9) * p.r * 0.86, 1.4, 2.0, 1.4, '#0c0a10'); // cave mouth
          b.jit = 0.1;
          break;
        }
        case 'house': { // abandoned rumah kampung — but someone still lights the lamps
          const wood = p.v > 0.5 ? '#5a4232' : '#4a3628', roof = p.v > 0.7 ? '#3e4248' : '#3a2620', post = '#2e2218';
          const win = p.v > 0.3 ? '!#ffae4a' : '#120c0a';
          for (const [x, z] of [[-1.9, -2.5], [1.9, -2.5], [-1.9, 2.5], [1.9, 2.5], [-1.9, 0], [1.9, 0]]) b.box(x, 0.7, z, 0.24, 1.6, 0.24, post);
          b.box(0, 1.5, 0, 4.4, 0.2, 5.6, '#3e2c1e');
          b.box(0, 2.7, -0.3, 4.0, 2.2, 4.6, wood);
          for (let i = 0; i < 4; i++) b.box(0, 1.9 + i * 0.5, -0.3, 4.04, 0.04, 4.64, '#33241a');
          b.box(-1.2, 2.8, 1.95, 0.9, 0.9, 0.06, win); b.box(1.2, 2.8, 1.95, 0.9, 0.9, 0.06, p.v > 0.6 ? win : '#120c0a');
          b.box(-1.2, 2.8, 2.0, 0.08, 0.9, 0.04, '#2a1e14'); b.box(1.2, 2.8, 2.0, 0.08, 0.9, 0.04, '#2a1e14');
          b.box(0, 2.5, 1.95, 0.8, 1.6, 0.06, '#1e140c');
          b.push().T(0.7, 2.5, 2.15).RZ(0.4).box(0, 0, 0, 0.5, 1.4, 0.04, '#33241a').pop(); // broken plank
          b.prism(0, 3.8, -0.3, 5.2, 2.3, 6.0, roof, '#5a4a3a');
          b.box(0, 6.1, -0.3, 0.2, 0.2, 6.2, '#2a1810');
          for (let i = 0; i < 4; i++) b.box(0, 1.4 - i * 0.35, 3.1 + i * 0.35, 1.2, 0.08, 0.35, '#3e2c1e');
          b.box(-1.6, 1.85, 2.55, 0.08, 0.6, 0.08, post); b.box(1.6, 1.85, 2.55, 0.08, 0.6, 0.08, post); b.box(0, 2.15, 2.6, 3.3, 0.08, 0.08, post);
          b.box(1.6, 2.6, 2.6, 0.22, 0.3, 0.22, '!#ffb050'); // hanging pelita
          break;
        }
        case 'fence': {
          b.box(-1.6, 0.5, 0, 0.12, 1.0, 0.12, '#3a2c20'); b.push().T(1.6, 0.4, 0).RZ(0.3).box(0, 0, 0, 0.12, 0.9, 0.12, '#3a2c20').pop(); b.box(0, 0.5, 0, 0.12, 1.0, 0.12, '#3a2c20');
          b.box(-0.8, 0.75, 0, 1.7, 0.08, 0.06, '#4a3a2a'); b.box(0, 0.4, 0, 3.4, 0.08, 0.06, '#4a3a2a');
          if ((Math.abs(p.rot) * 7) % 1 < 0.2) b.push().T(0, 1.1, 0).sph(0, 0, 0, 0.16, 0.18, 0.16, '#d8d0bc', 4, 3).box(-0.05, 0, 0.13, 0.05, 0.05, 0.02, '!#ff3020').box(0.05, 0, 0.13, 0.05, 0.05, 0.02, '!#ff3020').pop(); // skull on a post
          break;
        }
        case 'padi': {
          b.box(0, 0.04, 0, p.r * 2, 0.1, p.r * 2, '#2a3a24');
          for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
            const x = -p.r + 0.8 + i * (p.r * 2 - 1.6) / 5, z = -p.r + 0.8 + j * (p.r * 2 - 1.6) / 5;
            b.cone(x, 0.08, z, 0.22, 0.75, 3, (i + j) % 2 ? '#5a5a2c' : '#4a5a2a');
          }
          b.push().T(0, 0, 0).box(0, 1.0, 0, 0.1, 2.0, 0.1, '#3a2818').box(0, 1.5, 0, 1.2, 0.08, 0.08, '#3a2818').box(0, 1.4, 0, 0.5, 0.6, 0.3, '#4a3a30').cone(0, 1.85, 0, 0.45, 0.3, 6, '#6a5a3a').pop(); // scarecrow
          break;
        }
        case 'lamp': {
          b.box(0, 0.9, 0, 0.12, 1.8, 0.12, '#2e2218'); b.box(0, 1.9, 0, 0.36, 0.3, 0.36, '!#ffbe50'); b.cone(0, 2.05, 0, 0.3, 0.3, 4, '#1e140c');
          break;
        }
        case 'bush': { const s = p.s, g = greens[Math.floor(p.v * 4)]; b.sph(0, 0.4 * s, 0, 0.8 * s, 0.6 * s, 0.8 * s, g, 5, 3); b.sph(0.5 * s, 0.35 * s, 0.3 * s, 0.5 * s, 0.4 * s, 0.5 * s, '#1e3a22', 5, 3); break; }
        case 'flower': { // glowing jungle blooms and pale mushrooms
          const s = p.s;
          if (p.v < 0.5) { b.box(0, 0.3 * s, 0, 0.05, 0.6 * s, 0.05, '#2a4a24'); const c = ['!#7a3ad0', '!#3ad0c0', '#a01828', '!#d04a8a'][Math.floor(p.v * 8)]; for (let i = 0; i < 5; i++) b.sph(Math.cos(i * 1.256) * 0.14 * s, 0.62 * s, Math.sin(i * 1.256) * 0.14 * s, 0.12 * s, 0.05, 0.12 * s, c, 4, 2); }
          else { for (let i = 0; i < 3; i++) { const x = Math.cos(i * 2.1) * 0.3, z = Math.sin(i * 2.1) * 0.3, h = (0.25 + i * 0.12) * s; b.box(x, h / 2, z, 0.06, h, 0.06, '#c8c0b0'); b.sph(x, h, z, 0.18 * s, 0.08 * s, 0.18 * s, i ? '!#5ae0c8' : '!#8af0d8', 5, 2); } }
          break;
        }
        case 'grass': {
          const s = p.s, c1 = p.v > 0.5 ? '#21401f' : '#2a4a24';
          for (let i = 0; i < 3; i++) { const a = i * 2.1; b.tri([Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], [Math.cos(a + 0.4) * 0.15, 0, Math.sin(a + 0.4) * 0.15], [Math.cos(a) * 0.35 * s, 0.7 * s, Math.sin(a) * 0.35 * s], c1); }
          break;
        }
        case 'reed': { const s = p.s; for (let i = 0; i < 4; i++) b.box(Math.cos(i * 1.6) * 0.3, 0.6 * s, Math.sin(i * 1.6) * 0.3, 0.06, 1.6 * s, 0.06, i % 2 ? '#34442a' : '#40502e'); break; }
      }
      b.pop();
    }
    return b.geo();
  }

  function skyGeo() {
    const b = new MB(3); b.jit = 0;
    const R = 280, seg = 16, rings = 8;
    const top = [0.015, 0.015, 0.045], hor = [0.11, 0.09, 0.17];
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const t0 = (j / rings) * Math.PI * 0.6, t1 = ((j + 1) / rings) * Math.PI * 0.6;
      const p0 = (i / seg) * TAU, p1 = ((i + 1) / seg) * TAU;
      const P = (t, p) => [Math.sin(t) * Math.cos(p) * R, Math.cos(t) * R * 0.6, Math.sin(t) * Math.sin(p) * R];
      const k = Math.pow(j / rings, 1.6), col = [top[0] + (hor[0] - top[0]) * k, top[1] + (hor[1] - top[1]) * k, top[2] + (hor[2] - top[2]) * k];
      b.quad(P(t0, p0), P(t0, p1), P(t1, p1), P(t1, p0), col);
    }
    for (let i = 0; i < seg; i++) {
      const p0 = (i / seg) * TAU, p1 = ((i + 1) / seg) * TAU, t = Math.PI * 0.6;
      const P = (pp, y) => [Math.sin(t) * Math.cos(pp) * R, y, Math.sin(t) * Math.sin(pp) * R];
      b.quad(P(p0, Math.cos(t) * R * 0.6), P(p1, Math.cos(t) * R * 0.6), P(p1, -80), P(p0, -80), hor);
    }
    const rr = HB.RNG(11);
    // stars
    for (let i = 0; i < 260; i++) {
      const a = rr() * TAU, el = 0.12 + rr() * 1.3, d = 250;
      const x = Math.cos(a) * Math.cos(el) * d, y = Math.sin(el) * d * 0.62, z = Math.sin(a) * Math.cos(el) * d;
      const s = 0.5 + rr() * 1.1, c = rr() < 0.15 ? [0.85, 0.75, 1] : [0.9, 0.9, 1];
      b.box(x, y, z, s, s, s, [c[0] * (0.5 + rr() * 0.5), c[1] * (0.5 + rr() * 0.5), c[2] * (0.6 + rr() * 0.4)]);
    }
    // the moon (bulan) with halo and craters
    b.push().T(-90, 120, -170).RY(0.5).RX(-0.6);
    b.disc(0, 0, 0, 34, 18, [0.1, 0.09, 0.18]); b.disc(0, 0.3, 0, 26, 16, [0.16, 0.15, 0.26]);
    b.disc(0, 0.6, 0, 19, 14, [0.93, 0.9, 0.8]);
    b.disc(5, 0.9, 4, 4, 8, [0.78, 0.76, 0.68]); b.disc(-6, 0.9, -3, 3, 7, [0.8, 0.78, 0.7]); b.disc(-2, 0.9, 8, 2.4, 6, [0.76, 0.74, 0.66]);
    b.pop();
    // drifting dark clouds
    for (let i = 0; i < 18; i++) {
      const a = rr() * TAU, d = 120 + rr() * 120, y = 60 + rr() * 50;
      for (let k = 0; k < 3; k++) b.box(Math.cos(a) * d + k * 9 - 9, y + (k === 1 ? 3 : 0), Math.sin(a) * d, 14 + rr() * 8, 4 + (k === 1 ? 3 : 0), 10 + rr() * 6, [0.13, 0.12, 0.19]);
    }
    return b.geo();
  }

  function build(R) {
    const mk = (fn, seed) => { const b = new MB(seed || 1); fn(b); return R.mesh(b.geo()); };
    const out = { heroes: {}, enemies: {}, enemyAnim: EN_ANIM, inter: {}, pick: {}, proj: {}, fx: {} };
    for (const id of HB.Data.CHAR_IDS) {
      const parts = heroParts(id), m = { scale: parts.scale };
      for (const k of ['legL', 'legR', 'body', 'armL', 'armR', 'head']) m[k] = R.mesh(parts[k]);
      out.heroes[id] = m;
    }
    let s = 10;
    for (const k in EN) out.enemies[k] = mk(EN[k], s++);
    for (const k in INT) out.inter[k] = mk(INT[k], s++);
    for (const k in PKM) out.pick[k] = mk(PKM[k], s++);
    for (const k in PRJ) out.proj[k] = mk(PRJ[k], s++);
    for (const k in FX) { const b = new MB(s++); b.jit = 0; FX[k](b); out.fx[k] = R.mesh(b.geo()); }
    out.sky = R.mesh(skyGeo());
    return out;
  }

  HB.Models = { build, terrainGeo, waterGeo, propsGeo, heroParts, hex };

  // Hero portraits (head and shoulders), rendered once from the real 3D models into small pixel images
  HB.Portraits = {
    urls: {},
    make() {
      const c = document.createElement('canvas');
      const S = 60;
      let R;
      try { R = new HB.Renderer(c, { fixed: [S, S], preserve: true }); } catch (e) { return; }
      R.snap = false; R.dither = true;
      const heroes = {};
      for (const id of HB.Data.CHAR_IDS) {
        const parts = heroParts(id), m = { scale: parts.scale };
        for (const k of ['legL', 'legR', 'body', 'armL', 'armR', 'head']) m[k] = R.mesh(parts[k]);
        heroes[id] = m;
      }
      const ctx = { R, MD: { heroes } };
      for (const id of HB.Data.CHAR_IDS) {
        const s = heroes[id].scale, hy = (id === 'kancil' ? 2.02 : 1.98) * s;
        R.time = 0;
        R.begin({ eye: [0.62 * s, hy + 0.15 * s, 2.7 * s], at: [0, hy - 0.06 * s, 0], fov: 0.54 },
          { fog: [0.06, 0.1, 0.16], sun: [0.35, 0.55, 0.76], sunCol: [0.85, 0.8, 0.74], amb: [0.42, 0.42, 0.52], fogN: 50, fogF: 90,
            lights: [{ x: 1.2 * s, y: hy + 0.6, z: 1.4 * s, r: 5, c: [0.9, 0.55, 0.3] }] });
        HB.ClientGame.prototype.drawHero.call(ctx, id, 0, 0, 0, 0.22, { grounded: true }, 0, 0, 0);
        try { this.urls[id] = c.toDataURL(); } catch (e) { /* tainted or unavailable */ }
      }
      const lose = R.gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    },
    url(id) { return this.urls[id] || ''; },
  };
})();
