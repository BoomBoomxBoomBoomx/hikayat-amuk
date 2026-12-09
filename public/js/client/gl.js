/* HIKAYAT AMUK — tiny WebGL2 renderer with a PS1 look (low-res, vertex snapping, dithering, fog) */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});

  /* ---------------- mat4 (column-major) ---------------- */
  const M = {
    ident() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    persp(fovy, asp, n, f) {
      const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
      o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f);
      return o;
    },
    lookAt(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    mul(a, b, o) {
      o = o || new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
      }
      return o;
    },
    // translate * rotY * rotX * rotZ * scale
    trs(x, y, z, ry, rx, rz, sx, sy, sz) {
      const cy = Math.cos(ry), sy_ = Math.sin(ry), cx = Math.cos(rx), sx_ = Math.sin(rx), cz = Math.cos(rz), sz_ = Math.sin(rz);
      // R = Ry * Rx * Rz
      const m00 = cy * cz + sy_ * sx_ * sz_, m01 = -cy * sz_ + sy_ * sx_ * cz, m02 = sy_ * cx;
      const m10 = cx * sz_, m11 = cx * cz, m12 = -sx_;
      const m20 = -sy_ * cz + cy * sx_ * sz_, m21 = sy_ * sz_ + cy * sx_ * cz, m22 = cy * cx;
      return new Float32Array([m00 * sx, m10 * sx, m20 * sx, 0, m01 * sy, m11 * sy, m21 * sy, 0, m02 * sz, m12 * sz, m22 * sz, 0, x, y, z, 1]);
    },
    xform(m, x, y, z) {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w];
    },
  };
  HB.M = M;

  const VS = `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNor;
  layout(location=2) in vec3 aCol;
  layout(location=3) in vec4 iA; // x y z yaw
  layout(location=4) in vec4 iB; // scale flash anim elite
  uniform mat4 uVP, uModel;
  uniform float uTime, uAnim, uSnap;
  uniform vec2 uRes;
  out vec3 vCol; out vec3 vNor; out vec3 vW; out float vFlash; out float vElite;
  vec3 rY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c); }
  vec3 rZ(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c - p.y*s, p.x*s + p.y*c, p.z); }
  vec3 rX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, p.y*c - p.z*s, p.y*s + p.z*c); }
  void main(){
    float s = iB.x;
    vec3 p = aPos * s; vec3 n = aNor;
    float yaw = iA.w;
    float t = floor((uTime + iB.z) * 10.0) / 10.0; // stop-motion animation clock
    if (uAnim > 0.5 && uAnim < 1.5) { // waddle
      float a = sin(t * 9.0) * 0.17; p = rZ(p, a); n = rZ(n, a); p.y += abs(sin(t * 9.0)) * 0.13 * s;
    } else if (uAnim > 1.5 && uAnim < 2.5) { // hop
      float h = abs(sin(t * 5.5)); p.y += h * 0.9 * s; p.y *= 1.0 + (0.5 - h) * 0.12;
    } else if (uAnim > 2.5 && uAnim < 3.5) { // float
      p.y += sin(t * 2.4) * 0.25 * s; float a = sin(t * 3.1) * 0.09; p = rZ(p, a); n = rZ(n, a);
    } else if (uAnim > 3.5 && uAnim < 4.5) { // spin pickup
      yaw += uTime * 2.6 + iB.z; p.y += sin(uTime * 3.0 + iB.z) * 0.12;
    } else if (uAnim > 4.5 && uAnim < 5.5) { // tumble (projectiles)
      float a = uTime * 14.0 + iB.z; p = rX(p, a); n = rX(n, a);
    } else if (uAnim > 5.5 && uAnim < 6.5) { // stalk (quadruped)
      float a = sin(t * 8.0) * 0.07; p = rX(p, a); n = rX(n, a); p.y += abs(sin(t * 8.0)) * 0.08 * s;
    } else if (uAnim > 6.5 && uAnim < 7.5) { // pocong: hop with a lopsided sway and head tilt
      float h = abs(sin(t * 5.5));
      float sway = sin(t * 2.75) * 0.13 + sin(t * 1.3) * 0.05;
      p = rZ(p, sway); n = rZ(n, sway);
      float lean = (h - 0.5) * 0.16; p = rX(p, lean); n = rX(n, lean);
      p.y += h * 0.75 * s; p.y *= 1.0 + (0.5 - h) * 0.1;
    }
    p = rY(p, yaw); n = rY(n, yaw);
    vec4 w = uModel * vec4(p + iA.xyz, 1.0);
    vec4 clip = uVP * w;
    if (uSnap > 0.5 && clip.w > 0.0) {
      vec2 g = uRes * 0.5;
      clip.xy = floor(clip.xy / clip.w * g + 0.5) / g * clip.w;
    }
    gl_Position = clip;
    vNor = mat3(uModel) * n; vCol = aCol; vW = w.xyz; vFlash = iB.y; vElite = iB.w;
  }`;

  const FS = `#version 300 es
  precision highp float;
  in vec3 vCol; in vec3 vNor; in vec3 vW; in float vFlash; in float vElite;
  uniform vec3 uSun, uSunCol, uAmb, uFogCol, uCam, uTint;
  uniform float uFogN, uFogF, uAlpha, uUnlit, uDither, uTime;
  uniform vec4 uLP[6]; uniform vec3 uLC[6];
  out vec4 o;
  float bayer(vec2 p){
    int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
    int i = x + y * 4;
    int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
    return float(m[i]) / 16.0;
  }
  void main(){
    vec3 c;
    bool emis = vCol.r > 1.5; // vertex colours offset by +2 glow in the dark
    vec3 base = emis ? vCol - 2.0 : vCol;
    if (uUnlit > 0.5 || emis) { c = base; }
    else {
      vec3 n = normalize(vNor);
      float d = max(dot(n, uSun), 0.0);
      d = floor(d * 3.0 + 0.6) / 3.0 * 0.7 + d * 0.3;
      float hemi = 0.5 + 0.5 * n.y;
      vec3 light = uAmb * (0.75 + 0.35 * hemi) + uSunCol * d;
      for (int i = 0; i < 6; i++) {
        float r = uLP[i].w;
        if (r <= 0.0) continue;
        vec3 L = uLP[i].xyz - vW;
        float dl = length(L);
        float att = clamp(1.0 - dl / r, 0.0, 1.0); att *= att;
        float a = att * (max(dot(n, L / max(dl, 0.001)), 0.0) * 0.7 + 0.3);
        a = floor(a * 5.0 + 0.5) / 5.0 * 0.55 + a * 0.45; // banded, retro torchlight
        light += uLC[i] * a;
      }
      c = base * light;
    }
    if (vElite > 0.5) c = mix(c, vec3(1.0, 0.78, 0.2), 0.32 + 0.12 * sin(uTime * 6.0)) + vec3(0.06, 0.04, 0.0);
    if (vFlash > 0.5 && vFlash < 1.5) c = mix(c, vec3(1.0), 0.8);
    else if (vFlash > 1.5 && vFlash < 2.5) c = mix(c, vec3(0.55, 0.85, 1.0), 0.65);
    else if (vFlash > 2.5 && vFlash < 3.5) c = mix(c, vec3(0.75, 0.45, 1.0), 0.4);
    else if (vFlash > 3.5 && vFlash < 4.5) c = mix(c, vec3(0.6, 0.6, 0.6), 0.75);
    else if (vFlash > 4.5) c = mix(c, vec3(0.5, 1.0, 0.4), 0.35);
    c *= uTint;
    float dist = length(vW - uCam);
    float f = clamp((dist - uFogN) / (uFogF - uFogN), 0.0, 1.0);
    if (emis) f *= 0.55;
    c = mix(c, uFogCol, f * f * (3.0 - 2.0 * f));
    if (uDither > 0.5) {
      float b = bayer(gl_FragCoord.xy) - 0.5;
      c = floor(c * 31.0 + b + 0.5) / 31.0;
    }
    o = vec4(c, uAlpha);
  }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  class Renderer {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.fixed = opts && opts.fixed; // [w, h] for small offscreen renders (portraits)
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!(opts && opts.preserve) });
      if (!gl) throw new Error('WebGL2 is not available in this browser.');
      this.gl = gl;
      const pr = gl.createProgram();
      gl.attachShader(pr, compile(gl, gl.VERTEX_SHADER, VS));
      gl.attachShader(pr, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      this.pr = pr;
      gl.useProgram(pr);
      this.u = {};
      for (const n of ['uVP', 'uModel', 'uTime', 'uAnim', 'uSnap', 'uRes', 'uSun', 'uSunCol', 'uAmb', 'uFogCol', 'uCam', 'uTint', 'uFogN', 'uFogF', 'uAlpha', 'uUnlit', 'uDither', 'uLP', 'uLC']) this.u[n] = gl.getUniformLocation(pr, n);
      this.cap = 1 << 20; // floats
      this.ibuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
      this.ioff = 0;
      this.one = new Float32Array(8);
      this.identity = M.ident();
      this.pixel = 3; this.snap = true; this.dither = true;
      this.time = 0;
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.resize();
    }

    resize() {
      const c = this.canvas;
      const w = this.fixed ? this.fixed[0] : Math.max(320, Math.floor(window.innerWidth / this.pixel));
      const h = this.fixed ? this.fixed[1] : Math.max(180, Math.floor(window.innerHeight / this.pixel));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      this.w = w; this.h = h;
    }

    mesh(geo) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const mk = (loc, arr) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, arr instanceof Float32Array ? arr : new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
      };
      mk(0, geo.p); mk(1, geo.n); mk(2, geo.c);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.enableVertexAttribArray(3); gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null);
      return { vao, count: geo.p.length / 3 };
    }

    begin(cam, env) {
      const gl = this.gl;
      this.resize();
      gl.viewport(0, 0, this.w, this.h);
      const fc = env.fog;
      gl.clearColor(fc[0], fc[1], fc[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.pr);
      this.proj = M.persp(cam.fov, this.w / this.h, 0.25, 320);
      this.view = M.lookAt(cam.eye, cam.at, [0, 1, 0]);
      this.vp = M.mul(this.proj, this.view);
      const u = this.u;
      gl.uniformMatrix4fv(u.uVP, false, this.vp);
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1f(u.uSnap, this.snap ? 1 : 0);
      gl.uniform1f(u.uDither, this.dither ? 1 : 0);
      gl.uniform2f(u.uRes, this.w, this.h);
      gl.uniform3fv(u.uSun, env.sun); gl.uniform3fv(u.uSunCol, env.sunCol); gl.uniform3fv(u.uAmb, env.amb);
      gl.uniform3fv(u.uFogCol, env.fog); gl.uniform3fv(u.uCam, cam.eye);
      gl.uniform1f(u.uFogN, env.fogN); gl.uniform1f(u.uFogF, env.fogF); this.fogN = env.fogN; this.fogF = env.fogF;
      // orphan the instance buffer every frame
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
      this.ioff = 0;
      this.setBlend(false);
      this.setLights(env.lights || []);
      this.cam = cam;
    }

    // up to 6 point lights: {x,y,z,r,c:[r,g,b]}
    setLights(list) {
      const P = this.lp || (this.lp = new Float32Array(24)), C = this.lc || (this.lc = new Float32Array(18));
      P.fill(0); C.fill(0);
      for (let i = 0; i < Math.min(6, list.length); i++) {
        const l = list[i];
        P[i * 4] = l.x; P[i * 4 + 1] = l.y; P[i * 4 + 2] = l.z; P[i * 4 + 3] = l.r;
        C[i * 3] = l.c[0]; C[i * 3 + 1] = l.c[1]; C[i * 3 + 2] = l.c[2];
      }
      const gl = this.gl;
      gl.uniform4fv(this.u.uLP, P); gl.uniform3fv(this.u.uLC, C);
    }

    setBlend(on) {
      const gl = this.gl;
      if (on) { gl.enable(gl.BLEND); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
      this.blend = on;
    }

    // data: Float32Array of count*8 floats
    drawInst(mesh, data, count, o) {
      if (!mesh || !count) return;
      const gl = this.gl, u = this.u;
      o = o || {};
      const n = count * 8;
      if (this.ioff + n > this.cap) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.cap * 4, gl.DYNAMIC_DRAW);
        this.ioff = 0;
      }
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, this.ioff * 4, data, 0, n);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, this.ioff * 4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, this.ioff * 4 + 16);
      this.ioff += n;
      gl.uniformMatrix4fv(u.uModel, false, o.model || this.identity);
      gl.uniform1f(u.uAnim, o.anim || 0);
      gl.uniform1f(u.uAlpha, o.alpha === undefined ? 1 : o.alpha);
      gl.uniform1f(u.uUnlit, o.unlit ? 1 : 0);
      const t = o.tint || [1, 1, 1];
      gl.uniform3f(u.uTint, t[0], t[1], t[2]);
      const wantBlend = (o.alpha !== undefined && o.alpha < 1) || o.blend;
      if (wantBlend !== this.blend) this.setBlend(wantBlend);
      if (o.noDepth) gl.disable(gl.DEPTH_TEST);
      if (o.nofog) { gl.uniform1f(u.uFogN, 1e5); gl.uniform1f(u.uFogF, 1e5 + 1); }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
      if (o.nofog) { gl.uniform1f(u.uFogN, this.fogN); gl.uniform1f(u.uFogF, this.fogF); }
      if (o.noDepth) gl.enable(gl.DEPTH_TEST);
    }

    draw(mesh, x, y, z, yaw, s, o, flash, anim, elite) {
      const d = this.one;
      d[0] = x; d[1] = y; d[2] = z; d[3] = yaw || 0; d[4] = s === undefined ? 1 : s; d[5] = flash || 0; d[6] = anim || 0; d[7] = elite || 0;
      this.drawInst(mesh, d, 1, o);
    }

    // project a world point to CSS pixels of the window
    project(x, y, z) {
      const p = M.xform(this.vp, x, y, z);
      if (p[3] <= 0) return null;
      return [(p[0] * 0.5 + 0.5) * window.innerWidth, (1 - (p[1] * 0.5 + 0.5)) * window.innerHeight, p[2], p[3]];
    }
  }

  HB.Renderer = Renderer;
})();
