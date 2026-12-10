/* HIKAYAT AMUK — authoritative game simulation (host side; also runs in-browser for solo) */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = HB.Data;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const r2 = (v) => Math.round(v * 100) / 100;
  const r1 = (v) => Math.round(v * 10) / 10; // enemy/projectile positions: 10 cm is plenty after interpolation, and keeps snapshots small
  const PK = (k) => D.PROJ_KINDS.indexOf(k);
  const ZK = (k) => D.ZONE_KINDS.indexOf(k);

  class Grid {
    constructor(half, cs) {
      this.half = half; this.cs = cs; this.n = Math.ceil((half * 2) / cs) + 2;
      this.cells = Array.from({ length: this.n * this.n }, () => []);
      this.out = []; this.used = []; // only the cells that hold something get cleared each tick
    }
    clear() { const u = this.used; for (let i = 0; i < u.length; i++) this.cells[u[i]].length = 0; u.length = 0; }
    ci(v) { let i = Math.floor((v + this.half) / this.cs); return i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }
    add(e) { const k = this.ci(e.z) * this.n + this.ci(e.x), c = this.cells[k]; if (!c.length) this.used.push(k); c.push(e); }
    query(x, z, r) {
      const out = this.out; out.length = 0;
      const i0 = this.ci(x - r), i1 = this.ci(x + r), j0 = this.ci(z - r), j1 = this.ci(z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = this.cells[j * this.n + i];
        for (let k = 0; k < c.length; k++) out.push(c[k]);
      }
      return out;
    }
  }

  class Sim {
    constructor(seed, np) {
      this.seed = seed | 0;
      this.np = np || 1;
      this.world = new HB.World(this.seed);
      this.rng = HB.RNG(this.seed ^ 0x5bd1e995);
      this.t = 0; this.realT = 0;
      this.players = new Map(); this.plist = [];
      this.enemies = []; this.projs = []; this.hostile = []; this.zones = []; this.decoys = [];
      this.pickups = new Map(); this.xpCount = 0; this.goldCount = 0;
      this.inter = new Map();
      this.nid = 1;
      this.level = 1; this.xp = 0; this.xpNext = D.xpForLevel(1, this.np);
      this.phase = 'run';
      this.boss = null; this.bossSummoned = false;
      this.spawnAcc = 0; this.hordeT = 50; this.mini1 = false; this.mini2 = false;
      this.userPause = false; this.paused = false;
      this.kills = 0;
      this.sb = { kills: 0, elites: 0, bosses: 0, gold: 0, level: 0 }; // score parts
      this.grid = new Grid(D.MAP_HALF, 4);
      this.ev = []; this.priv = new Map();
      this.dn = []; this.deaths = []; this.pkAdd = []; this.pkDel = []; this.pkMag = [];
      this.cid = 1;
      this.endInfo = null;
      this.genInteractables();
    }

    /* ---------------- utils ---------------- */
    R(a, b) { return a + (b - a) * this.rng(); }
    pick(a) { return a[Math.floor(this.rng() * a.length)]; }
    id() { return this.nid++; }
    emit(o) { this.ev.push(o); }
    emitTo(pid, o) { if (!this.priv.has(pid)) this.priv.set(pid, []); this.priv.get(pid).push(o); }
    fx(k, o) { o.e = 'fx'; o.k = k; this.ev.push(o); }
    toast(msg, c, to) { const o = { e: 'toast', msg, c: c || '#fff' }; if (to) this.emitTo(to, o); else this.emit(o); }
    active(p) { return p && p.alive && !p.downed && !p.escaped && p.connected; }
    targets() { return this.plist.filter((p) => this.active(p)); }
    gy(x, z) { return this.world.height(x, z); }

    /* ---------------- Pak Saudagar: leave without buying and he packs up, then opens shop somewhere else ---------------- */
    merchantLeave(id, p) {
      const o = this.inter.get(id);
      if (!o || o.used || o.gone) return;
      o.gone = 1; o.back = this.t + D.MERCHANT_AWAY;
      this.interUpdate(o);
      this.emit({ e: 'say', x: r2(o.x), y: r2(o.y), z: r2(o.z), msg: 'Adios, kawan!' });
      this.fx('nova', { x: r2(o.x), y: r2(o.y), z: r2(o.z), r: 3, c: '#e8c070' });
      this.toast('"Adios, kawan! Jumpa lagi... di tempat lain." — Pak Saudagar', '#ffd27a', p.pid);
    }
    merchantReturn(o) {
      const W = this.world, R = this.rng;
      const others = [...this.inter.values()].filter((q) => q !== o && !(q.k === 'pot' && q.used));
      for (let i = 0; i < 400; i++) {
        const x = (R() * 2 - 1) * (W.half - 26), z = (R() * 2 - 1) * (W.half - 26);
        if (!W.freeSpot(x, z, 2.2) || W.riverDist(x, z) < 8) continue;
        if (this.plist.some((p) => Math.hypot(p.x - x, p.z - z) < 40)) continue; // somewhere you have to go looking
        if (others.some((q) => Math.hypot(q.x - x, q.z - z) < 10)) continue;
        o.x = x; o.z = z; o.y = W.height(x, z); o.yaw = R() * TAU;
        break;
      }
      o.gone = 0; o.back = 0;
      this.interUpdate(o);
      this.fx('nova', { x: r2(o.x), y: r2(o.y), z: r2(o.z), r: 3, c: '#e8c070' });
      this.toast('Pak Saudagar membuka kedai di tempat lain! · The merchant moved — check the map', '#ffd27a');
    }

    /* ---------------- world objects ---------------- */
    genInteractables() {
      const W = this.world, R = this.rng, sp = W.spawn;
      const placed = [];
      const tryPlace = (k, minSep, minSpawn, extra) => {
        for (let i = 0; i < 300; i++) {
          const x = (R() * 2 - 1) * (W.half - 26), z = (R() * 2 - 1) * (W.half - 26);
          if (Math.hypot(x - sp.x, z - sp.z) < minSpawn) continue;
          if (!W.freeSpot(x, z, 2.2)) continue;
          if (W.riverDist(x, z) < 8) continue;
          if (placed.some((o) => Math.hypot(o.x - x, o.z - z) < minSep)) continue;
          const o = Object.assign({ id: this.id(), k, x, z, y: W.height(x, z), yaw: R() * TAU, used: 0, price: 0, ch: 0 }, extra || {});
          placed.push(o); this.inter.set(o.id, o);
          return o;
        }
        return null;
      };
      tryPlace('portal', 30, 75);
      for (let i = 0; i < 6; i++) tryPlace('shrine', 22, 14);
      for (let i = 0; i < 2; i++) tryPlace('merchant', 40, 18);
      for (let i = 0; i < 2; i++) tryPlace('statue', 40, 18);
      for (let i = 0; i < 2; i++) tryPlace('challenge', 40, 25);
      for (let i = 0; i < 16; i++) tryPlace('chest', 10, 6, { price: i < 3 ? 0 : 1 });
      for (let i = 0; i < 60; i++) tryPlace('pot', 4, 5);
      // a few pots right around spawn to get going
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57 + 0.4, x = sp.x + Math.cos(a) * 6, z = sp.z + Math.sin(a) * 6;
        const o = { id: this.id(), k: 'pot', x, z, y: W.height(x, z), yaw: a, used: 0, price: 0, ch: 0 };
        this.inter.set(o.id, o);
      }
    }
    interNet(o) { return { id: o.id, k: o.k, x: r2(o.x), y: r2(o.y), z: r2(o.z), yaw: r2(o.yaw), used: o.used, price: o.price, ch: r2(o.ch), gone: o.gone ? 1 : 0 }; }
    interUpdate(o) { this.emit({ e: 'it', o: this.interNet(o) }); }

    initData() {
      return {
        seed: this.seed, np: this.np,
        inter: [...this.inter.values()].map((o) => this.interNet(o)),
        pk: [...this.pickups.values()].map((p) => [p.id, D.PICKUP_KINDS.indexOf(p.k), r2(p.x), r2(p.y), r2(p.z), p.v]),
      };
    }

    /* ---------------- players ---------------- */
    addPlayer(pid, name, charId) {
      const c = D.CHARS[charId] || D.CHARS.hang_tuah;
      const sp = this.world.spawn, idx = this.plist.length;
      const x = sp.x + (idx ? 2.5 : -1.5), z = sp.z;
      const p = {
        pid, name: String(name || 'Pemain').slice(0, 16), char: D.CHARS[charId] ? charId : 'hang_tuah',
        x, y: this.gy(x, z), z, yaw: 0, fl: 0, connected: true,
        alive: true, downed: false, escaped: false, hp: c.hp, st: null,
        weapons: [], tomes: [], items: {}, shrine: {}, buffs: {}, gold: 0, kills: 0, dmg: 0,
        choices: [], skillCd: 0, skillInv: 0, slamPending: 0, iframes: 1.5, stun: 0, revive: 0,
        chests: 0, score: 0, lastTrail: null, kemT: 0, auraT: 0, durianCd: 0,
      };
      this.players.set(pid, p); this.plist.push(p);
      this.addWeapon(p, c.weapon);
      this.recalc(p); p.hp = p.st.maxHp;
      return p;
    }
    // connection dropped mid-run: the hero stays in the world (untargeted, weapons idle) until they come back
    suspendPlayer(pid) {
      const p = this.players.get(pid);
      if (!p || !p.connected) return;
      p.connected = false;
      this.toast(p.name + ' terputus — menunggu sambungan semula…', '#ffb0b0');
    }
    resumePlayer(pid) {
      const p = this.players.get(pid);
      if (!p) return false;
      if (!p.connected) this.toast(p.name + ' kembali!', '#b0ffb0');
      p.connected = true; p.iframes = Math.max(p.iframes, 3);
      return true;
    }
    removePlayer(pid) {
      const p = this.players.get(pid);
      if (!p) return;
      p.connected = false; p.choices.length = 0;
      this.players.delete(pid);
      this.plist = this.plist.filter((q) => q !== p);
      this.projs = this.projs.filter((pr) => pr.pid !== pid);
      this.toast(p.name + ' left the game', '#ffb0b0');
    }
    setState(pid, a) {
      const p = this.players.get(pid);
      if (!p || !Array.isArray(a) || p.downed) return;
      for (let i = 0; i < 4; i++) if (!Number.isFinite(a[i])) return;
      const m = D.MAP_HALF;
      p.x = clamp(a[0], -m, m); p.y = clamp(a[1], -20, 80); p.z = clamp(a[2], -m, m); p.yaw = a[3]; p.fl = a[4] | 0;
    }

    addWeapon(p, id) {
      if (p.weapons.find((w) => w.id === id)) return;
      p.weapons.push({ id, lvl: 1, t: 0.3, m: { dmg: 0, cd: 0, count: 0, size: 0, kb: 0, speed: 0, bounce: 0, pierce: 0, poison: 0, dur: 0 } });
    }

    recalc(p) {
      const st = Object.assign({}, D.BASE_STATS);
      const c = D.CHARS[p.char], L = this.level;
      st.maxHp = c.hp; st.moveSpeed = c.spd;
      switch (p.char) {
        case 'hang_tuah': st.block = Math.min(0.35, 0.08 + 0.01 * (L - 1)); break;
        case 'hang_jebat': st.lifesteal += 0.03; break;
        case 'puteri': st.evasion += 0.1 + 0.005 * (L - 1); st.pickup += 0.3; break;
        case 'badang': st.knockback += 0.4; st.armor += 3; st.maxHp += 3 * (L - 1); break;
        case 'kancil': st.extraJumps += 1; st.luck += 0.15 + 0.01 * (L - 1); break;
        case 'mahsuri': st.regen += 1.5 + 0.1 * (L - 1); break;
      }
      for (const t of p.tomes) { const T = D.TOMES[t.id]; st[T.stat] += t.val; }
      for (const id in p.items) {
        const it = D.ITEMS[id], n = p.items[id];
        for (const k in it.mods) st[k] += it.mods[k] * n;
      }
      for (const k in p.shrine) st[k] += p.shrine[k];
      if (p.buffs.rage > 0) { st.atkSpeed += 0.5; st.moveSpeed += 0.3; }
      if (p.buffs.amuk > 0) { st.atkSpeed += 0.6; st.moveSpeed += 0.35; st.lifesteal += 0.12; }
      st.evasion = Math.min(st.evasion, 0.6);
      st.crit = Math.min(st.crit, 1);
      const old = p.st ? p.st.maxHp : st.maxHp;
      p.st = st;
      if (st.maxHp > old) p.hp += st.maxHp - old;
      p.hp = Math.min(p.hp, st.maxHp);
    }

    heal(p, amt) {
      if (!this.active(p) || amt <= 0) return;
      const before = p.hp;
      p.hp = Math.min(p.st.maxHp, p.hp + amt);
      if (p.hp - before >= 5) this.emit({ e: 'heal', pid: p.pid, v: Math.round(p.hp - before) });
    }

    hurtPlayer(p, dmg, src) {
      if (!this.active(p) || p.iframes > 0 || p.skillInv > 0 || p.buffs.shield > 0 || (p.picking && p.kebal > 0)) return false;
      if (this.rng() < p.st.evasion) { p.iframes = 0.15; this.emit({ e: 'dodge', pid: p.pid, t: 'MISS' }); return false; }
      if (p.st.block > 0 && this.rng() < p.st.block) { p.iframes = 0.25; this.emit({ e: 'dodge', pid: p.pid, t: 'BLOCK' }); return false; }
      const red = Math.min(0.75, p.st.armor / (p.st.armor + 20));
      const d = Math.max(1, Math.round(dmg * (1 - red)));
      p.hp -= d; p.iframes = 0.35; p.hurtT = 0.3;
      this.emit({ e: 'hurt', pid: p.pid, v: d });
      if (src && src.hp > 0 && p.st.thorns > 0) this.hitEnemy(src, p, p.st.thorns * (1 + 0.05 * this.level), { noCrit: true });
      if (p.items.durian && p.durianCd <= 0) {
        p.durianCd = 0.6;
        const n = 8 * p.items.durian;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          this.projs.push({ id: this.id(), k: 'thorn', pid: p.pid, x: p.x, y: p.y + 1, z: p.z, vx: Math.sin(a) * 26, vy: 0, vz: Math.cos(a) * 26,
            dmg: 25 * p.st.damage, r: 0.5, life: 0.7, pierce: 2, bounce: 0, kb: 4, hit: new Set(), poison: 0 });
        }
      }
      if (p.hp <= 0) this.downPlayer(p);
      return true;
    }

    downPlayer(p) {
      p.hp = 0;
      const others = this.plist.filter((q) => q !== p && this.active(q));
      if (others.length) {
        p.downed = true; p.revive = 0; p.buffs = {}; this.recalc(p); p.hp = 0;
        this.emit({ e: 'down', pid: p.pid });
        this.toast(p.name + ' has fallen! Stand next to them to revive.', '#ff6060');
      } else {
        p.downed = true; p.hp = 0;
        this.emit({ e: 'down', pid: p.pid });
      }
    }

    /* ---------------- XP / level ---------------- */
    gainXP(v) {
      this.xp += v;
      let ups = 0;
      while (this.xp >= this.xpNext) {
        this.xp -= this.xpNext; this.level++; ups++; this.sb.level += D.SCORE.perLevel;
        this.xpNext = D.xpForLevel(this.level, this.np);
      }
      if (ups) {
        for (const p of this.plist) {
          this.recalc(p);
          if (!p.connected) continue;
          for (let i = 0; i < ups; i++) p.choices.push({ kind: 'level' });
          p.hp = Math.min(p.st.maxHp, p.hp + (p.downed ? 0 : p.st.maxHp * 0.1));
        }
        this.emit({ e: 'lvl', lv: this.level });
      }
    }

    rollRarity(luck, min) {
      const l = Math.max(0, luck);
      const w = [60, 25 * (1 + l), 10 * (1 + l * 1.5), 4 * (1 + l * 2), 1.2 * (1 + l * 3)];
      for (let i = 0; i < (min || 0); i++) w[i] = 0;
      let s = w.reduce((a, b) => a + b, 0), r = this.rng() * s;
      for (let i = 0; i < 5; i++) { r -= w[i]; if (r <= 0) return i; }
      return 4;
    }

    upVal(key, rar) {
      const u = D.WUP[key], m = D.RARITIES[rar].mult;
      if (u.int) return Math.max(1, Math.round(u.amt * m * 0.6));
      return Math.round(u.amt * m * 1000) / 1000;
    }
    tomeVal(id, rar) {
      const T = D.TOMES[id], m = D.RARITIES[rar].mult;
      if (T.int) return Math.max(1, Math.round(T.amt * m * 0.6));
      return Math.round(T.amt * m * 1000) / 1000;
    }
    fmtUp(key, v) {
      const u = D.WUP[key];
      if (u.int) return '+' + v + ' ' + u.name;
      return (v > 0 ? '+' : '') + Math.round(v * 100) + '% ' + u.name;
    }

    makeUpgradeOpts(p, minRar, onlyOwned) {
      const pool = [];
      for (const w of p.weapons) if (w.lvl < D.WEAPON_MAX) pool.push({ type: 'wup', id: w.id, wt: 10 });
      if (!onlyOwned && p.weapons.length < D.MAX_WEAPONS) for (const id of D.WEAPON_IDS) if (!p.weapons.find((w) => w.id === id)) pool.push({ type: 'wnew', id, wt: 3.2 });
      for (const t of p.tomes) if (t.lvl < D.TOME_MAX) pool.push({ type: 'tup', id: t.id, wt: 8 });
      if (!onlyOwned && p.tomes.length < D.MAX_TOMES) for (const id of D.TOME_IDS) if (!p.tomes.find((t) => t.id === id)) pool.push({ type: 'tnew', id, wt: 3 });
      const opts = [];
      while (opts.length < 3 && pool.length) {
        let s = pool.reduce((a, b) => a + b.wt, 0), r = this.rng() * s, k = 0;
        for (; k < pool.length; k++) { r -= pool[k].wt; if (r <= 0) break; }
        k = Math.min(k, pool.length - 1);
        const o = pool.splice(k, 1)[0];
        const rar = o.type === 'wnew' ? 0 : this.rollRarity(p.st.luck, minRar);
        const opt = { type: o.type, id: o.id, r: rar, lines: [], ups: [] };
        if (o.type === 'wnew') {
          const W = D.WEAPONS[o.id];
          opt.name = W.name; opt.lvl = 'NEW'; opt.lines.push(W.desc); opt.icon = W.icon; opt.color = W.color;
        } else if (o.type === 'wup') {
          const W = D.WEAPONS[o.id], w = p.weapons.find((q) => q.id === o.id);
          const keys = W.ups.slice();
          for (let i = 0; i < 2 && keys.length; i++) {
            const kk = keys.splice(Math.floor(this.rng() * keys.length), 1)[0];
            const v = this.upVal(kk, rar);
            opt.ups.push([kk, v]); opt.lines.push(this.fmtUp(kk, v));
          }
          opt.name = W.name; opt.lvl = 'Lv ' + w.lvl + ' → ' + (w.lvl + 1); opt.icon = W.icon; opt.color = W.color;
        } else {
          const T = D.TOMES[o.id], t = p.tomes.find((q) => q.id === o.id);
          const v = this.tomeVal(o.id, rar);
          opt.ups.push([T.stat, v]); opt.lines.push(D.fmtInc(T.stat, v));
          opt.name = T.name; opt.lvl = t ? 'Lv ' + t.lvl + ' → ' + (t.lvl + 1) : 'NEW'; opt.icon = 'book'; opt.color = T.color;
          if (!t) opt.lines.push(T.en);
        }
        opts.push(opt);
      }
      if (!opts.length) {
        // everything maxed: offer raw stats
        for (let i = 0; i < 3; i++) opts.push(this.statOpt(p, minRar));
      }
      return opts;
    }

    statOpt(p, minRar) {
      const [stat, amt] = this.pick(D.SHRINE_STATS);
      const rar = this.rollRarity(p.st.luck, minRar);
      const v = Math.round(amt * D.RARITIES[rar].mult * 1000) / 1000;
      const info = D.STAT_INFO[stat];
      return { type: 'stat', id: stat, r: rar, name: info[0], lvl: '', lines: [D.fmtInc(stat, v)], ups: [[stat, v]], icon: 'star', color: D.RARITIES[rar].color };
    }

    // materialise the head of the choice queue
    currentChoice(p) {
      const c = p.choices[0];
      if (!c) return null;
      if (!c.opts) {
        c.cid = this.cid++;
        if (c.kind === 'level') { c.title = 'NAIK TAHAP!'; c.sub = 'Level ' + this.level; c.opts = this.makeUpgradeOpts(p, 0, false); }
        else if (c.kind === 'statue') { c.title = 'PATUNG GERGASI'; c.sub = 'The statue blesses one of your weapons or tomes'; c.opts = this.makeUpgradeOpts(p, 2, true); while (c.opts.length < 3) c.opts.push(this.statOpt(p, 2)); }
        else if (c.kind === 'shrine') {
          c.title = 'BATU KERAMAT'; c.sub = 'Choose a blessing';
          c.opts = []; const used = new Set();
          for (let i = 0; i < 6 && c.opts.length < 3; i++) { const o = this.statOpt(p, 0); if (!used.has(o.id)) { used.add(o.id); c.opts.push(o); } }
        } else if (c.kind === 'merchant') {
          c.title = 'PAK SAUDAGAR'; c.sub = '"Barang baik, harga murah... hehe"';
          c.opts = [];
          const tmul = 1 + this.t / 500;
          const seen = new Set();
          for (let i = 0; i < 3; i++) {
            const rar = Math.min(4, this.rollRarity(p.st.luck, 1));
            let ids = D.ITEM_IDS.filter((id) => D.ITEMS[id].r === rar && !seen.has(id));
            if (!ids.length) ids = D.ITEM_IDS.filter((id) => !seen.has(id));
            const id = this.pick(ids), it = D.ITEMS[id];
            seen.add(id);
            c.opts.push({ type: 'item', id, r: rar, name: it.name, lvl: 'x' + ((p.items[id] || 0) + 1), lines: [it.desc], icon: it.icon, color: it.color,
              cost: Math.round([15, 25, 45, 80, 140][rar] * tmul) });
          }
        }
        c.skip = c.kind === 'merchant' ? 'Leave' : 'Skip (+5 gold)';
      }
      return c;
    }

    choose(p, cid, idx) {
      const c = p.choices[0];
      if (!c || c.cid !== cid) return;
      if (idx >= 0 && c.opts[idx]) {
        const o = c.opts[idx];
        if (o.type === 'item') {
          if (p.gold < o.cost) { this.emitTo(p.pid, { e: 'nogold', cid }); return; } // client reopens the shop
          p.gold -= o.cost;
          p.items[o.id] = (p.items[o.id] || 0) + 1;
          this.emitTo(p.pid, { e: 'loot', id: o.id, r: o.r, n: p.items[o.id], src: 'buy' });
          this.emit({ e: 'got', pid: p.pid, id: o.id, r: o.r, src: 'buy' });
          this.toast('"Terima kasih, kawan! Hehehe..."', '#c0ffa0', p.pid);
          if (c.merch) { const m = this.inter.get(c.merch); if (m) { m.used = 1; this.interUpdate(m); } }
        } else if (o.type === 'wnew') {
          if (p.weapons.length < D.MAX_WEAPONS) this.addWeapon(p, o.id);
        } else if (o.type === 'wup') {
          const w = p.weapons.find((q) => q.id === o.id);
          if (w) { for (const [k, v] of o.ups) w.m[k] += v; w.lvl++; }
        } else if (o.type === 'tup' || o.type === 'tnew') {
          let t = p.tomes.find((q) => q.id === o.id);
          if (!t && p.tomes.length < D.MAX_TOMES) { t = { id: o.id, lvl: 0, val: 0 }; p.tomes.push(t); }
          if (t) { t.lvl++; t.val += o.ups[0][1]; }
        } else if (o.type === 'stat') {
          const [k, v] = o.ups[0];
          p.shrine[k] = (p.shrine[k] || 0) + v;
        }
      } else if (c.kind !== 'merchant') {
        p.gold += 5;
      } else if (c.merch) {
        this.merchantLeave(c.merch, p); // walked away without buying: "Adios!"
      }
      p.choices.shift();
      // stacked cards (e.g. two level-ups at once): renew Kebal to at least 3s for the next card
      if (p.picking && p.choices.length > 0 && this.coop) {
        const before = p.kebal;
        p.kebal = Math.max(p.kebal, D.KEBAL_STACK);
        if (p.kebal > before + 0.05) this.emitTo(p.pid, { e: 'kebal', v: r2(p.kebal) });
      }
      this.recalc(p);
    }

    /* ---------------- client actions ---------------- */
    action(pid, a) {
      const p = this.players.get(pid);
      if (!p || !a) return;
      if (a.a === 'choose') return this.choose(p, a.cid | 0, a.i | 0);
      if (a.a === 'skill') return this.skill(p, a);
      if (a.a === 'interact') return this.interact(p, a.id | 0);
    }

    skill(p, a) {
      if (!this.active(p) || this.paused) return;
      const L = this.level, sc = (1 + 0.08 * (L - 1)) * p.st.damage;
      if (a.ph === 'land') {
        if (p.slamPending > 0) {
          p.slamPending = 0;
          const x = Number.isFinite(a.x) ? a.x : p.x, z = Number.isFinite(a.z) ? a.z : p.z;
          const R = 9 * p.st.size;
          for (const e of this.grid.query(x, z, R + 3)) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - x, e.z - z);
            if (d > R + e.r) continue;
            this.hitEnemy(e, p, 85 * sc, { kb: 22, kx: e.x - x, kz: e.z - z });
            if (!e.boss) e.stun = Math.max(e.stun, 1.6);
          }
          this.fx('slam', { x: r2(x), y: r2(this.gy(x, z)), z: r2(z), r: R });
        }
        return;
      }
      if (p.skillCd > 0) return;
      const C = D.CHARS[p.char];
      p.skillCd = C.skill.cd;
      this.emit({ e: 'skill', pid: p.pid, c: p.char });
      switch (p.char) {
        case 'hang_tuah': {
          const dur = 4 * p.st.duration;
          p.skillInv = dur;
          for (let i = 0; i < 8; i++) {
            this.projs.push({ id: this.id(), k: 'tuahblade', pid: p.pid, sc: p.st.size, x: p.x, y: p.y + 1, z: p.z, ang: (i / 8) * TAU, rad: 4.6 * p.st.size,
              dmg: 26 * sc, r: 1.1 * p.st.size, life: dur, hitT: new Map(), hitcd: 0.3, kb: 8 });
          }
          break;
        }
        case 'hang_jebat': p.buffs.amuk = 6 * p.st.duration; this.recalc(p); break;
        case 'puteri': {
          const R = 15 * p.st.size;
          for (const e of this.grid.query(p.x, p.z, R + 3)) {
            if (e.dead || Math.hypot(e.x - p.x, e.z - p.z) > R) continue;
            this.hitEnemy(e, p, 48 * sc, {});
            e.stun = Math.max(e.stun, e.boss ? 0.8 : 3); e.frozen = e.boss ? 0.8 : 3;
          }
          this.fx('nova', { x: r2(p.x), y: r2(p.y), z: r2(p.z), r: R, c: '#9fe8ff' });
          break;
        }
        case 'badang': p.slamPending = 2.5; break;
        case 'kancil': {
          const x = Number.isFinite(a.x) ? a.x : p.x, z = Number.isFinite(a.z) ? a.z : p.z;
          this.decoys.push({ id: this.id(), pid: p.pid, x, z, y: this.world.groundAt(x, z, p.y + 0.5, 0.5), t: 5 * p.st.duration, dmg: 75 * sc });
          break;
        }
        case 'mahsuri': {
          for (const q of this.plist) {
            if (q.downed && q.connected && Math.hypot(q.x - p.x, q.z - p.z) < 16) this.revivePlayer(q, 0.35);
            else if (this.active(q)) this.heal(q, q.st.maxHp * 0.35);
          }
          const R = 13 * p.st.size;
          for (const e of this.grid.query(p.x, p.z, R + 3)) {
            if (e.dead || Math.hypot(e.x - p.x, e.z - p.z) > R) continue;
            e.mark = 6 * p.st.duration;
            this.hitEnemy(e, p, 50 * sc, { kb: 10, kx: e.x - p.x, kz: e.z - p.z });
          }
          this.fx('nova', { x: r2(p.x), y: r2(p.y), z: r2(p.z), r: R, c: '#ffffff' });
          break;
        }
      }
    }

    interact(p, id) {
      if (!this.active(p) || this.paused) return;
      const o = this.inter.get(id);
      if (!o || o.used || o.gone) return;
      if (Math.hypot(o.x - p.x, o.z - p.z) > 5.5) return;
      switch (o.k) {
        case 'chest': {
          const price = o.price ? this.chestPrice(p) : 0;
          if (p.gold < price) { this.toast('Need ' + price + ' gold', '#ff8080', p.pid); return; }
          p.gold -= price; if (o.price) p.chests++;
          o.used = 1; this.interUpdate(o);
          const lw = [45, 30, 15, 7, 3], l = Math.max(0, p.st.luck);
          const w = [lw[0], lw[1] * (1 + l), lw[2] * (1 + l * 1.5), lw[3] * (1 + l * 2), lw[4] * (1 + l * 3)];
          let s = w.reduce((a, b) => a + b, 0), r = this.rng() * s, rar = 0;
          for (; rar < 4; rar++) { r -= w[rar]; if (r <= 0) break; }
          const ids = D.ITEM_IDS.filter((i) => D.ITEMS[i].r === rar);
          const item = this.pick(ids);
          p.items[item] = (p.items[item] || 0) + 1;
          this.recalc(p);
          this.emitTo(p.pid, { e: 'loot', id: item, r: rar, n: p.items[item], src: 'chest' });
          this.emit({ e: 'got', pid: p.pid, id: item, r: rar, src: 'chest' });
          this.fx('chest', { x: r2(o.x), y: r2(o.y), z: r2(o.z), r: rar });
          break;
        }
        case 'merchant':
          p.choices.push({ kind: 'merchant', merch: o.id });
          break;
        case 'statue':
          o.used = 1; this.interUpdate(o);
          p.choices.push({ kind: 'statue' });
          this.fx('nova', { x: r2(o.x), y: r2(o.y), z: r2(o.z), r: 4, c: '#ffd060' });
          break;
        case 'challenge': {
          o.used = 1; this.interUpdate(o);
          const types = D.SPAWN_TABLE.filter((s) => s[0] <= this.t + 60).map((s) => s[1]);
          const n = 3 + this.np + Math.floor(this.t / 150);
          o.chal = [];
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU;
            const e = this.spawnEnemy(this.pick(types), o.x + Math.cos(a) * 9, o.z + Math.sin(a) * 9, { elite: true });
            if (e) { e.chal = o.id; o.chal.push(e.id); }
          }
          this.toast('GELANGGANG SILAT! Defeat the champions!', '#ff7050');
          this.emit({ e: 'sfx', s: 'gong' });
          break;
        }
        case 'portal':
          if (this.bossSummoned) return;
          this.summonBoss(o);
          break;
      }
    }
    chestPrice(p) { const c = p.chests; return Math.round((10 + 8 * c + 0.7 * c * c) * (1 + this.t / 900)); }

    revivePlayer(q, frac) {
      q.downed = false; q.revive = 0; q.hp = Math.max(1, q.st.maxHp * frac); q.iframes = 2;
      this.emit({ e: 'revive', pid: q.pid });
      this.toast(q.name + ' is back in the fight!', '#a0ffa0');
    }

    summonBoss(o) {
      this.bossSummoned = true;
      o.used = 1; this.interUpdate(o);
      const e = this.spawnEnemy('kelembai', o.x + 6, o.z + 6, {});
      this.boss = e;
      if (this.phase === 'run') this.phase = 'boss';
      this.emit({ e: 'boss', name: D.ENEMIES.kelembai.name, sub: '"Sila, sila..." — her greeting turns flesh to stone!' });
      this.emit({ e: 'sfx', s: 'gong' });
    }

    /* ---------------- enemies ---------------- */
    spawnEnemy(type, x, z, o) {
      const d = D.ENEMIES[type];
      if (!d) return null;
      [x, z] = this.world.clampToMap(x, z, 10);
      const T = this.t, np = this.np;
      const y = this.world.groundAt(x, z, 999, 0) + (d.fly || 0);
      let hp;
      if (d.boss) hp = d.hp * (1 + 0.75 * (np - 1)) * (1 + (T / 600) * 0.5);
      else hp = d.hp * (1 + (T / 60) * 0.32 + Math.pow(T / 60, 2) * 0.045) * (1 + 0.5 * (np - 1));
      if (type === 'hantu') hp *= 1 + Math.max(0, T - 600) / 40;
      const e = {
        id: this.id(), type, ti: D.ENEMY_TYPES.indexOf(type), x, z, y, vy: 0, hp, mhp: hp,
        spd: d.spd * (0.9 + this.rng() * 0.2) * (1 + (T / 600) * 0.15), dmg: d.dmg * (1 + (T / 600) * 1.2) * (1 + 0.15 * (np - 1)),
        r: d.r, h: d.h, fly: d.fly || 0, kbRes: d.kbRes || 0, xp: d.xp, elite: false, boss: d.boss || null,
        atkCd: 0.6, kbx: 0, kbz: 0, yaw: this.rng() * TAU, flash: 0, stun: 0, frozen: 0, slowT: 0, slow: 0,
        poison: 0, poisonT: 0, burn: 0, burnT: 0, dotAcc: 0, dotPid: 0, mark: 0, busy: 0, mode: 0, mt: 0,
        cd1: 2 + this.rng() * 2, cd2: 3 + this.rng() * 2, cd3: 5, cd4: 8, ph: this.rng() * TAU, chal: 0, dead: false, ld: 0, ldx: 0, ldz: 0,
      };
      if (o && o.elite) {
        e.elite = true; e.hp *= 5; e.mhp = e.hp; e.r *= 1.35; e.h *= 1.35; e.dmg *= 1.4; e.xp *= 6; e.kbRes = Math.min(1, e.kbRes + 0.4);
      }
      this.enemies.push(e);
      return e;
    }

    spawnRingPos(p, rmin, rmax) {
      for (let i = 0; i < 8; i++) {
        const a = this.rng() * TAU, r = this.R(rmin, rmax);
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        const m = D.MAP_HALF - 12;
        if (Math.abs(x) > m || Math.abs(z) > m) continue;
        return [x, z];
      }
      const [x, z] = this.world.clampToMap(p.x + this.R(-30, 30), p.z + this.R(-30, 30), 12);
      return [x, z];
    }

    director(dt) {
      const tg = this.targets();
      if (!tg.length) return;
      const T = this.t, np = this.np;
      if (this.phase === 'swarm') {
        this.swarmAcc = (this.swarmAcc || 0) + dt * (2.5 + (T - 600) * 0.05) * (1 + 0.5 * (np - 1));
        while (this.swarmAcc >= 1 && this.enemies.length < 520) {
          this.swarmAcc -= 1;
          const p = this.pick(tg), [x, z] = this.spawnRingPos(p, 30, 42);
          this.spawnEnemy('hantu', x, z, {});
        }
      }
      const rate = (0.9 + T * 0.021) * (1 + 0.6 * (np - 1)) * (this.phase === 'swarm' ? 0.5 : 1);
      const cap = Math.min(330, 150 + T * 0.35) * (1 + 0.35 * (np - 1));
      this.spawnAcc += rate * dt;
      const table = D.SPAWN_TABLE.filter((s) => s[0] <= T);
      const tw = table.reduce((a, b) => a + b[2], 0);
      while (this.spawnAcc >= 1) {
        this.spawnAcc -= 1;
        if (this.enemies.length >= cap) continue;
        let r = this.rng() * tw, type = table[0][1];
        for (const s of table) { r -= s[2]; if (r <= 0) { type = s[1]; break; } }
        const p = this.pick(tg), [x, z] = this.spawnRingPos(p, 24, 36);
        const eliteChance = 0.006 + (T / 600) * 0.03;
        this.spawnEnemy(type, x, z, { elite: this.rng() < eliteChance });
      }
      // hordes: a ring of enemies closes in
      this.hordeT -= dt;
      if (this.hordeT <= 0) {
        this.hordeT = 55 + this.rng() * 15;
        const p = this.pick(tg);
        const type = T < 150 ? 'toyol' : T < 300 ? 'pocong' : T < 450 ? 'orang_minyak' : 'jerangkung';
        const n = Math.round((14 + T / 15) * (1 + 0.4 * (np - 1)));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          this.spawnEnemy(type, p.x + Math.cos(a) * 24, p.z + Math.sin(a) * 24, {});
        }
        this.toast('Gerombolan ' + D.ENEMIES[type].name + ' datang!', '#ffcf6a');
      }
      if (!this.mini1 && T >= 180) {
        this.mini1 = true;
        const p = this.pick(tg), [x, z] = this.spawnRingPos(p, 20, 26);
        this.spawnEnemy('hantu_raya', x, z, {});
        this.emit({ e: 'boss', name: D.ENEMIES.hantu_raya.name, sub: 'A towering shadow rises from the jungle...', mini: 1 });
      }
      if (!this.mini2 && T >= 390) {
        this.mini2 = true;
        const p = this.pick(tg), [x, z] = this.spawnRingPos(p, 20, 26);
        this.spawnEnemy('harimau_agung', x, z, {});
        this.emit({ e: 'boss', name: D.ENEMIES.harimau_agung.name, sub: 'The great were-tiger hunts you!', mini: 1 });
      }
      if (this.phase !== 'swarm' && this.phase !== 'won' && T >= D.RUN_TIME) {
        this.phase = 'swarm';
        this.emit({ e: 'swarm' });
        this.toast('GERHANA! The eclipse has come. The ghosts will not stop.', '#ff4060');
      }
    }

    hitEnemy(e, p, base, o) {
      if (e.dead || !p) return;
      let dmg = base;
      if (o.exact) { dmg = Math.max(1, Math.round(dmg)); }
      else if (p.char === 'hang_jebat' && p.st) dmg *= 1 + 0.6 * (1 - clamp(p.hp / p.st.maxHp, 0, 1));
      if (e.mark > 0) dmg *= 1.3;
      if (e.elite || e.boss) dmg *= p.st.eliteDmg;
      let crit = 0;
      if (!o.noCrit) {
        let c = p.st.crit;
        while (c > 0 && this.rng() < Math.min(1, c)) { crit++; c -= 1; if (crit > 2) break; }
        if (crit) dmg *= 1 + (p.st.critDmg - 1) * crit;
      }
      dmg = Math.max(1, Math.round(dmg));
      const hpBefore = Math.max(0, e.hp);
      e.hp -= dmg; e.flash = 0.12;
      p.dmg += Math.min(dmg, hpBefore); // overkill does not count as damage dealt
      if (this.dn.length < 300) this.dn.push(r2(e.x), r2(e.y + e.h + 0.3), r2(e.z), dmg, crit);
      if (o.kb && !e.boss) {
        const k = o.kb * p.st.knockback * (1 - e.kbRes);
        const l = Math.hypot(o.kx || 0, o.kz || 0) || 1;
        e.kbx += ((o.kx || 0) / l) * k; e.kbz += ((o.kz || 0) / l) * k;
      }
      if (!o.dot) {
        if (p.st.lifesteal > 0 && this.rng() < p.st.lifesteal) this.heal(p, 1 + p.st.maxHp * 0.006);
        if (p.items.pelita_minyak && this.rng() < 0.1 * p.items.pelita_minyak) { e.burn = 8 * p.st.damage; e.burnT = 3; e.dotPid = p.pid; }
      }
      if (e.hp <= 0) this.killEnemy(e, p);
    }

    killEnemy(e, p) {
      if (e.dead) return;
      e.dead = true; this.kills++;
      if (p) p.kills++;
      const base = D.ENEMIES[e.type].pts || 10;
      const pts = e.boss ? base : e.elite ? base * D.SCORE.eliteMult : base;
      if (e.boss) this.sb.bosses += pts; else if (e.elite) this.sb.elites += pts; else this.sb.kills += pts;
      if (p) p.score += pts;
      this.deaths.push(r2(e.x), r2(e.y), r2(e.z), e.ti, e.elite ? 1 : 0);
      if (e.boss === 'final') { this.bossDead(e); return; }
      if (e.boss === 'mini') {
        const c = { id: this.id(), k: 'chest', x: e.x, z: e.z, y: this.gy(e.x, e.z), yaw: 0, used: 0, price: 0, ch: 0 };
        this.inter.set(c.id, c); this.interUpdate(c);
        for (let i = 0; i < 8; i++) this.dropXP(e.x + this.R(-3, 3), e.z + this.R(-3, 3), e.xp / 8);
        this.addPickup(this.pick(['heal', 'magnet', 'rage']), e.x, e.z, 1);
        this.toast(D.ENEMIES[e.type].name + ' defeated! A chest appears.', '#ffe080');
        this.emit({ e: 'sfx', s: 'gong' });
        return;
      }
      if (e.xp > 0) this.dropXP(e.x, e.z, e.xp);
      const gc = e.elite ? 1 : 0.1;
      if (this.rng() < gc) this.addPickup('gold', e.x + this.R(-0.5, 0.5), e.z + this.R(-0.5, 0.5), e.elite ? 12 : 1);
      if (this.rng() < (e.elite ? 0.3 : 0.0035)) this.addPickup(this.pick(['heal', 'heal', 'magnet', 'nuke', 'shield', 'rage']), e.x, e.z, 1);
      if (e.chal) {
        const o = this.inter.get(e.chal);
        if (o && o.chal) {
          o.chal = o.chal.filter((id) => id !== e.id);
          if (!o.chal.length) {
            o.chal = null;
            const c = { id: this.id(), k: 'chest', x: o.x + 2, z: o.z, y: this.gy(o.x + 2, o.z), yaw: 0, used: 0, price: 0, ch: 0 };
            this.inter.set(c.id, c); this.interUpdate(c);
            this.toast('Challenge complete! A free chest appears.', '#a0ffa0');
          }
        }
      }
    }

    bossDead(e) {
      this.boss = null;
      this.toast('SANG KELEMBAI DEFEATED! The Pintu Kayangan has opened.', '#ffe080');
      this.emit({ e: 'sfx', s: 'gong' });
      const x = e.x, z = e.z;
      const ex = { id: this.id(), k: 'exit', x, z, y: this.gy(x, z), yaw: 0, used: 0, price: 0, ch: 0 };
      this.inter.set(ex.id, ex); this.interUpdate(ex);
      for (let i = 0; i < 2; i++) {
        const cx = x + (i ? 5 : -5), cz = z + 4;
        const c = { id: this.id(), k: 'chest', x: cx, z: cz, y: this.gy(cx, cz), yaw: 0, used: 0, price: 0, ch: 0 };
        this.inter.set(c.id, c); this.interUpdate(c);
      }
      for (let i = 0; i < 12; i++) this.dropXP(x + this.R(-5, 5), z + this.R(-5, 5), 25);
      this.bossKilledAt = this.t;
    }

    dropXP(x, z, v) {
      if (this.xpCount > 380) {
        // merge into a nearby gem so the map never floods
        let best = null, bd = 1e9;
        for (const pk of this.pickups.values()) {
          if (pk.k !== 'xp' || pk.mag) continue;
          const d = (pk.x - x) * (pk.x - x) + (pk.z - z) * (pk.z - z);
          if (d < bd) { bd = d; best = pk; if (d < 9) break; }
        }
        if (best) { best.v += v; return; }
      }
      this.addPickup('xp', x, z, v);
    }

    addPickup(k, x, z, v) {
      if (k === 'gold' && this.goldCount > 140) {
        for (const pk of this.pickups.values()) {
          if (pk.k === 'gold' && !pk.mag && (pk.x - x) * (pk.x - x) + (pk.z - z) * (pk.z - z) < 400) { pk.v += v; return pk; }
        }
      }
      [x, z] = this.world.clampToMap(x, z, 8);
      const y = this.world.groundAt(x, z, 999, 0) + 0.5;
      const pk = { id: this.id(), k, x, y, z, v, mag: 0, ms: 0 };
      this.pickups.set(pk.id, pk);
      if (k === 'xp') this.xpCount++;
      if (k === 'gold') this.goldCount++;
      this.pkAdd.push([pk.id, D.PICKUP_KINDS.indexOf(k), r2(x), r2(y), r2(z), Math.round(v * 10) / 10]);
      return pk;
    }

    /* ---------------- main tick ---------------- */
    tick(dt) {
      this.realT += dt;
      if (this.phase === 'won' || this.phase === 'lost') return;
      for (const p of this.plist) this.currentChoice(p);
      // Solo pauses while you choose. Co-op keeps running: the chooser gets Kebal (immunity) for D.KEBAL seconds instead.
      this.coop = this.plist.filter((p) => p.connected).length > 1;
      this.paused = this.userPause || (!this.coop && this.plist.some((p) => p.connected && p.choices.length > 0));
      if (this.paused) return;
      this.t += dt;
      this.grid.clear();
      for (const e of this.enemies) if (!e.dead) this.grid.add(e);
      this.updatePlayers(dt);
      this.director(dt);
      this.updateWeapons(dt);
      this.updateProjs(dt);
      this.updateEnemies(dt);
      this.updateHostile(dt);
      this.updateZones(dt);
      this.updateDecoys(dt);
      this.updatePickups(dt);
      this.updateInter(dt);
      if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
      this.checkEnd();
    }

    updatePlayers(dt) {
      const mah = this.plist.filter((p) => p.char === 'mahsuri' && this.active(p));
      for (const p of this.plist) {
        if (p.iframes > 0) p.iframes -= dt;
        if (p.hurtT > 0) p.hurtT -= dt;
        // Kebal: 5s when the card screen opens; each further queued card renews it to at least 3s (see choose)
        if (this.coop && p.choices.length > 0) {
          if (!p.picking) { p.picking = true; p.kebal = D.KEBAL; }
          else if (p.kebal > 0) p.kebal = Math.max(0, p.kebal - dt);
        } else if (p.picking) {
          p.picking = false; p.kebal = 0; p.iframes = Math.max(p.iframes, 1.0); // short grace to get your bearings
        }
        if (p.stun > 0) p.stun -= dt;
        if (p.skillCd > 0) p.skillCd -= dt;
        if (p.skillInv > 0) p.skillInv -= dt;
        if (p.durianCd > 0) p.durianCd -= dt;
        if (p.slamPending > 0) { p.slamPending -= dt; if (p.slamPending <= 0) { p.slamPending = 0.001; this.skill(p, { ph: 'land' }); } }
        let changed = false;
        for (const k in p.buffs) {
          if (p.buffs[k] > 0) { p.buffs[k] -= dt; if (p.buffs[k] <= 0) { delete p.buffs[k]; changed = true; } }
        }
        if (changed) this.recalc(p);
        if (p.downed) {
          // revive by standing close
          const helper = this.plist.find((q) => q !== p && this.active(q) && Math.hypot(q.x - p.x, q.z - p.z) < 3.4 && Math.abs(q.y - p.y) < 3);
          if (helper) { p.revive += dt / 3.5; if (p.revive >= 1) this.revivePlayer(p, 0.4); }
          else p.revive = Math.max(0, p.revive - dt * 0.3);
          continue;
        }
        if (!this.active(p)) continue;
        let regen = p.st.regen;
        for (const m of mah) if (m !== p && Math.hypot(m.x - p.x, m.z - p.z) < 12) regen += 1.5 + 0.1 * (this.level - 1);
        if (regen > 0 && p.hp < p.st.maxHp) p.hp = Math.min(p.st.maxHp, p.hp + regen * dt);
        if (p.items.kemenyan) {
          p.kemT -= dt;
          if (p.kemT <= 0) {
            p.kemT = 0.5;
            for (const e of this.grid.query(p.x, p.z, 6)) if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 4.5 + e.r) this.hitEnemy(e, p, 2.5 * p.items.kemenyan * p.st.damage, { noCrit: true, dot: true });
          }
        }
      }
    }

    /* ---------------- weapons ---------------- */
    wstat(p, w) {
      const b = D.WEAPONS[w.id], st = p.st, m = w.m;
      return {
        dmg: b.dmg * (1 + m.dmg) * st.damage,
        cd: (b.cd || 1) * Math.max(0.3, 1 + m.cd) / st.atkSpeed,
        count: Math.max(1, (b.count || 1) + m.count + st.projCount),
        size: (b.size || 1) * (1 + m.size) * st.size,
        kb: (b.kb || 2) * (1 + m.kb),
        speed: (b.speed || 1) * (1 + m.speed) * st.projSpeed,
        pierce: (b.pierce || 0) + m.pierce, bounce: (b.bounce || 0) + m.bounce,
        dur: (b.dur || 1) * (1 + m.dur) * st.duration,
        poison: (b.poison || 0) * (1 + m.poison), range: (b.range || 20) * Math.sqrt(st.size), hitcd: b.hitcd || 0.4, slow: b.slow || 0,
      };
    }

    nearest(x, z, range, skip) {
      let best = null, bd = range * range;
      for (const e of this.enemies) {
        if (e.dead || (skip && skip.has(e.id))) continue;
        const d = (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    nearestN(x, z, range, n) {
      const arr = [];
      const r2v = range * range;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z);
        if (d < r2v) arr.push([d, e]);
      }
      arr.sort((a, b) => a[0] - b[0]);
      return arr.slice(0, n).map((a) => a[1]);
    }
    randomIn(x, z, range) {
      const arr = [];
      const r2v = range * range;
      for (const e of this.enemies) if (!e.dead && (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z) < r2v) arr.push(e);
      return arr.length ? arr[Math.floor(this.rng() * arr.length)] : null;
    }
    inRadius(x, z, r, cb) {
      const list = this.grid.query(x, z, r + 3.5);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead) continue;
        const dx = e.x - x, dz = e.z - z;
        if (dx * dx + dz * dz < (r + e.r) * (r + e.r)) cb(e, dx, dz);
      }
    }

    updateWeapons(dt) {
      for (const p of this.plist) {
        if (!this.active(p)) continue;
        for (const w of p.weapons) {
          const b = D.WEAPONS[w.id];
          const s = this.wstat(p, w);
          if (b.kind === 'orbit') { this.wOrbit(p, w, s, dt); continue; }
          if (b.kind === 'trail') {
            if (!p.lastTrail || Math.hypot(p.x - p.lastTrail[0], p.z - p.lastTrail[1]) > s.size * 0.9) {
              p.lastTrail = [p.x, p.z];
              this.zones.push({ id: this.id(), k: 'fire', x: p.x, z: p.z, r: s.size, t: s.dur, tt: s.dur, dmg: s.dmg, pid: p.pid, tick: 0 });
            }
            continue;
          }
          w.t -= dt;
          if (w.t > 0) continue;
          const fired = this.fire(p, w, b, s);
          w.t = fired ? s.cd : 0.12;
        }
      }
    }

    wOrbit(p, w, s, dt) {
      w.ang = ((w.ang || 0) + dt * s.speed * Math.min(2.2, p.st.atkSpeed)) % TAU;
      if (!w.orbs) w.orbs = [];
      const n = Math.min(12, s.count);
      while (w.orbs.length < n) {
        const pr = { id: this.id(), k: 'orbit', pid: p.pid, x: p.x, y: p.y + 1, z: p.z, dmg: 0, r: 0.9, life: 1e9, hitT: new Map(), hitcd: s.hitcd, kb: s.kb, orbitOf: w };
        w.orbs.push(pr); this.projs.push(pr);
      }
      while (w.orbs.length > n) { const pr = w.orbs.pop(); pr.life = 0; }
      // Size makes each petal bigger; the orbit only widens a little (30% of the size bonus)
      const base = D.WEAPONS[w.id].size, sz = s.size / base, rad = base * (1 + (sz - 1) * 0.3) + 0.25 * Math.max(0, sz - 1);
      for (let i = 0; i < w.orbs.length; i++) {
        const pr = w.orbs[i], a = w.ang + (i / n) * TAU;
        pr.x = p.x + Math.sin(a) * rad; pr.z = p.z + Math.cos(a) * rad; pr.y = p.y + 1.0;
        pr.dmg = s.dmg; pr.r = 0.75 * sz; pr.sc = sz; pr.yaw = a; pr.kb = s.kb;
      }
    }

    fire(p, w, b, s) {
      const px = p.x, pz = p.z, py = p.y + 1;
      switch (b.kind) {
        case 'slash': {
          const t = this.nearest(px, pz, s.size + 3);
          const base = t ? Math.atan2(t.x - px, t.z - pz) : p.yaw;
          const n = Math.min(6, s.count);
          for (let i = 0; i < n; i++) {
            const a = base + (i * TAU) / n;
            const fx = Math.sin(a), fz = Math.cos(a);
            this.inRadius(px, pz, s.size, (e, dx, dz) => {
              const d = Math.hypot(dx, dz) || 1;
              if ((dx * fx + dz * fz) / d < -0.1 && d > e.r + 0.8) return;
              this.hitEnemy(e, p, s.dmg, { kb: s.kb, kx: dx, kz: dz });
            });
            this.fx('slash', { x: r2(px), y: r2(py), z: r2(pz), a: r2(a), r: r2(s.size), c: b.color });
          }
          return true;
        }
        case 'thrust': {
          const ts = this.nearestN(px, pz, s.size + 3, s.count);
          if (!ts.length) return false;
          for (const t of ts) {
            const a = Math.atan2(t.x - px, t.z - pz), fx = Math.sin(a), fz = Math.cos(a);
            this.inRadius(px + fx * s.size * 0.5, pz + fz * s.size * 0.5, s.size * 0.6, (e) => {
              const dx = e.x - px, dz = e.z - pz, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
              if (along < -0.5 || along > s.size + e.r || side > 0.9 + e.r) return;
              this.hitEnemy(e, p, s.dmg, { kb: s.kb, kx: fx, kz: fz });
            });
            this.fx('thrust', { x: r2(px), y: r2(py), z: r2(pz), a: r2(a), r: r2(s.size), c: b.color });
          }
          return true;
        }
        case 'lob': {
          let any = false;
          for (let i = 0; i < Math.min(8, s.count); i++) {
            const t = this.randomIn(px, pz, s.range);
            if (!t) break;
            any = true;
            const ft = 0.75, tx = t.x + this.R(-1, 1), tz = t.z + this.R(-1, 1), ty = this.gy(tx, tz);
            const vy = (ty - py + 0.5 * 30 * ft * ft) / ft;
            this.projs.push({ id: this.id(), k: 'boulder', pid: p.pid, sc: s.size / 3.4, x: px, y: py + 1, z: pz, vx: (tx - px) / ft, vy, vz: (tz - pz) / ft, g: 30,
              dmg: s.dmg, r: s.size, life: 3, kb: s.kb, t: 0 });
          }
          return any;
        }
        case 'bullet': case 'cannon': {
          const n = Math.min(10, s.count);
          const ts = this.nearestN(px, pz, s.range, n);
          if (!ts.length) return false;
          for (let i = 0; i < n; i++) {
            const t = ts[i % ts.length];
            let a = Math.atan2(t.x - px, t.z - pz);
            if (i >= ts.length) a += (i - ts.length + 1) * 0.18 * (i % 2 ? 1 : -1);
            const ty = t.y + t.h * 0.5, d = Math.hypot(t.x - px, t.z - pz) || 1;
            const k = b.kind === 'cannon' ? 'cannon' : b.proj;
            const sp = s.speed;
            this.projs.push({ id: this.id(), k, pid: p.pid, x: px, y: py, z: pz, vx: Math.sin(a) * sp, vy: ((ty - py) / d) * sp, vz: Math.cos(a) * sp,
              dmg: s.dmg, r: k === 'cannon' ? 0.6 : Math.max(0.35, b.size * Math.sqrt(p.st.size)), life: s.range / sp + 0.25,
              pierce: s.pierce, bounce: s.bounce, kb: s.kb, hit: new Set(), poison: s.poison, ex: k === 'cannon' ? s.size : 0 });
          }
          if (b.kind === 'cannon') this.emit({ e: 'sfx', s: 'boom', x: r2(px), z: r2(pz) });
          return true;
        }
        case 'top': {
          const n = Math.min(10, s.count);
          for (let i = 0; i < n; i++) {
            const a = this.rng() * TAU;
            this.projs.push({ id: this.id(), k: 'top', pid: p.pid, sc: s.size, x: px, y: p.y + 0.5, z: pz, vx: Math.sin(a) * s.speed, vy: 0, vz: Math.cos(a) * s.speed,
              dmg: s.dmg, r: 0.8 * s.size, life: s.dur, hitT: new Map(), hitcd: s.hitcd, kb: s.kb });
          }
          return true;
        }
        case 'boomerang': {
          const n = Math.min(8, s.count);
          const t = this.nearest(px, pz, s.range + 5);
          const base = t ? Math.atan2(t.x - px, t.z - pz) : p.yaw;
          for (let i = 0; i < n; i++) {
            const a = base + (i - (n - 1) / 2) * 0.45;
            this.projs.push({ id: this.id(), k: 'wau', pid: p.pid, sc: s.size / 1.4, x: px, y: py + 0.5, z: pz, vx: Math.sin(a) * s.speed, vy: 0, vz: Math.cos(a) * s.speed,
              dmg: s.dmg, r: s.size, life: 6, hitT: new Map(), hitcd: s.hitcd, kb: s.kb, out: s.range, trav: 0, back: false, sp: s.speed });
          }
          return true;
        }
        case 'pulse': {
          if (!this.nearest(px, pz, s.size + 2)) return false;
          this.inRadius(px, pz, s.size, (e, dx, dz) => this.hitEnemy(e, p, s.dmg, { kb: s.kb, kx: dx, kz: dz }));
          this.fx('pulse', { x: r2(px), y: r2(p.y), z: r2(pz), r: r2(s.size), c: '#ffe0a0' });
          this.emit({ e: 'sfx', s: 'drum', x: r2(px), z: r2(pz) });
          return true;
        }
        case 'strike': {
          let any = false;
          for (let i = 0; i < Math.min(12, s.count); i++) {
            const t = this.randomIn(px, pz, s.range);
            if (!t) break;
            any = true;
            const tx = t.x, tz = t.z;
            this.inRadius(tx, tz, s.size, (e, dx, dz) => this.hitEnemy(e, p, s.dmg, { kb: s.kb, kx: dx, kz: dz }));
            this.fx('bolt', { x: r2(tx), y: r2(t.y), z: r2(tz), r: r2(s.size) });
          }
          if (any) this.emit({ e: 'sfx', s: 'zap', x: r2(px), z: r2(pz) });
          return any;
        }
        case 'aura': {
          if (!this.nearest(px, pz, s.size + 3)) return false;
          this.inRadius(px, pz, s.size, (e) => {
            this.hitEnemy(e, p, s.dmg, { noCrit: false });
            e.slow = Math.max(e.slow, s.slow); e.slowT = 0.6;
          });
          return true;
        }
      }
      return false;
    }

    projHits(pr, cb) {
      const list = this.grid.query(pr.x, pr.z, pr.r + 3.5);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead) continue;
        const dx = e.x - pr.x, dz = e.z - pr.z, rr = pr.r + e.r;
        if (dx * dx + dz * dz > rr * rr) continue;
        if (pr.y < e.y - 1 - pr.r || pr.y > e.y + e.h + 0.6 + pr.r) continue;
        if (cb(e) === false) return;
      }
    }

    explode(pr, R) {
      const p = this.players.get(pr.pid);
      this.inRadius(pr.x, pr.z, R, (e, dx, dz) => { if (p) this.hitEnemy(e, p, pr.dmg, { kb: pr.kb, kx: dx, kz: dz }); });
      this.fx('boom', { x: r2(pr.x), y: r2(pr.y), z: r2(pr.z), r: r2(R), c: pr.k === 'boulder' ? '#c8a070' : '#ffa040' });
    }

    updateProjs(dt) {
      const W = this.world;
      for (const pr of this.projs) {
        if (pr.life <= 0) continue;
        pr.life -= dt;
        const p = this.players.get(pr.pid);
        if (!p) { pr.life = 0; continue; }
        switch (pr.k) {
          case 'orbit':
            if (!this.active(p)) continue;
            this.hitT(pr, p, dt);
            continue;
          case 'tuahblade': {
            pr.ang += dt * 5.5;
            pr.x = p.x + Math.sin(pr.ang) * pr.rad; pr.z = p.z + Math.cos(pr.ang) * pr.rad; pr.y = p.y + 1.1; pr.yaw = pr.ang + Math.PI / 2;
            this.hitT(pr, p, dt);
            continue;
          }
          case 'boulder': {
            pr.t += dt;
            pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt; pr.vy -= pr.g * dt;
            pr.yaw = (pr.yaw || 0) + dt * 6;
            if (pr.t > 0.15 && pr.y <= W.height(pr.x, pr.z) + 0.3) { pr.life = 0; this.explode(pr, pr.r); this.emit({ e: 'sfx', s: 'thud', x: r2(pr.x), z: r2(pr.z) }); }
            continue;
          }
          case 'top': {
            pr.x += pr.vx * dt; pr.z += pr.vz * dt;
            const m = D.MAP_HALF - 10;
            if (pr.x < -m || pr.x > m) pr.vx = -pr.vx;
            if (pr.z < -m || pr.z > m) pr.vz = -pr.vz;
            const [cx, cz, hit] = W.collide(pr.x, pr.z, pr.y, 0.4);
            if (hit) { const nx = cx - pr.x, nz = cz - pr.z, l = Math.hypot(nx, nz) || 1; const dot = (pr.vx * nx + pr.vz * nz) / l; pr.vx -= (2 * dot * nx) / l; pr.vz -= (2 * dot * nz) / l; pr.x = cx; pr.z = cz; }
            pr.y = W.groundAt(pr.x, pr.z, pr.y + 1, 1.2) + 0.35;
            this.hitT(pr, p, dt);
            continue;
          }
          case 'wau': {
            if (!pr.back) {
              pr.trav += pr.sp * dt;
              if (pr.trav >= pr.out) pr.back = true;
            } else {
              const dx = p.x - pr.x, dz = p.z - pr.z, d = Math.hypot(dx, dz);
              if (d < 1.2) { pr.life = 0; continue; }
              pr.vx = (dx / d) * pr.sp * 1.15; pr.vz = (dz / d) * pr.sp * 1.15;
            }
            pr.x += pr.vx * dt; pr.z += pr.vz * dt;
            pr.y += ((p.y + 1.6) - pr.y) * Math.min(1, dt * 4);
            pr.yaw = (pr.yaw || 0) + dt * 9;
            this.hitT(pr, p, dt);
            continue;
          }
          default: {
            // straight bullets: pebble, dart, spear, cannon, thorn
            pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
            pr.yaw = Math.atan2(pr.vx, pr.vz);
            if (pr.y < W.height(pr.x, pr.z) - 0.2) {
              if (pr.ex) this.explode(pr, pr.ex);
              pr.life = 0; continue;
            }
            this.projHits(pr, (e) => {
              if (pr.hit.has(e.id)) return true;
              pr.hit.add(e.id);
              if (pr.ex) { pr.life = 0; this.explode(pr, pr.ex); return false; }
              this.hitEnemy(e, p, pr.dmg, { kb: pr.kb, kx: pr.vx, kz: pr.vz });
              if (pr.poison > 0) { e.poison = pr.poison * p.st.damage; e.poisonT = 3 * p.st.duration; e.dotPid = p.pid; }
              if (pr.bounce > 0) {
                pr.bounce--;
                const n = this.nearest(e.x, e.z, 12, pr.hit);
                if (n) {
                  const sp = Math.hypot(pr.vx, pr.vy, pr.vz);
                  const dx = n.x - e.x, dy = n.y + n.h * 0.5 - pr.y, dz = n.z - e.z, l = Math.hypot(dx, dy, dz) || 1;
                  pr.vx = (dx / l) * sp; pr.vy = (dy / l) * sp; pr.vz = (dz / l) * sp; pr.x = e.x; pr.z = e.z;
                  pr.life = Math.max(pr.life, 0.8);
                  return false;
                }
              }
              if (pr.pierce > 0) { pr.pierce--; return true; }
              pr.life = 0; return false;
            });
          }
        }
      }
      if (this.projs.some((p) => p.life <= 0)) this.projs = this.projs.filter((p) => p.life > 0);
    }

    hitT(pr, p, dt) {
      const now = this.t;
      this.projHits(pr, (e) => {
        const last = pr.hitT.get(e.id);
        if (last !== undefined && now - last < pr.hitcd) return true;
        pr.hitT.set(e.id, now);
        this.hitEnemy(e, p, pr.dmg, { kb: pr.kb, kx: e.x - p.x, kz: e.z - p.z });
        return true;
      });
      if (pr.hitT.size > 300) pr.hitT.clear();
    }

    updateEnemies(dt) {
      const W = this.world;
      const tg = this.targets();
      const T = this.t;
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (e.dead) continue;
        if (e.flash > 0) e.flash -= dt;
        if (e.mark > 0) e.mark -= dt;
        if (e.frozen > 0) e.frozen -= dt;
        if (e.poisonT > 0 || e.burnT > 0) {
          e.dotAcc += dt;
          if (e.dotAcc >= 0.5) {
            e.dotAcc -= 0.5;
            const d = (e.poisonT > 0 ? e.poison : 0) * 0.5 + (e.burnT > 0 ? e.burn : 0) * 0.5;
            const p = this.players.get(e.dotPid);
            if (p && d > 0) this.hitEnemy(e, p, d, { noCrit: true, dot: true });
            if (e.dead) continue;
          }
          e.poisonT -= dt; e.burnT -= dt;
        }
        if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 0; }
        if (e.atkCd > 0) e.atkCd -= dt;

        // choose a target: decoys first, else nearest player
        let tx = e.x, tz = e.z, ty = e.y, tp = null, td = 1e9;
        for (const dc of this.decoys) {
          const d = Math.hypot(dc.x - e.x, dc.z - e.z);
          if (d < 22 && d < td) { td = d; tx = dc.x; tz = dc.z; ty = dc.y; tp = null; }
        }
        if (td > 1e8) {
          for (const p of tg) {
            const d = (p.x - e.x) * (p.x - e.x) + (p.z - e.z) * (p.z - e.z);
            if (d < td) { td = d; tp = p; }
          }
          if (tp) { tx = tp.x; tz = tp.z; ty = tp.y; td = Math.sqrt(td); }
        }
        let dx = tx - e.x, dz = tz - e.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        dx /= dist; dz /= dist;

        // far away -> teleport back into the action (not bosses)
        if (tp && dist > 70 && !e.boss && !e.chal) {
          const [nx, nz] = this.spawnRingPos(tp, 26, 34);
          e.x = nx; e.z = nz; e.y = W.groundAt(nx, nz, 999, 0) + e.fly; e.vy = 0;
          continue;
        }

        let spd = e.spd * (1 - e.slow);
        let mvx = dx, mvz = dz;
        if (e.stun > 0) { e.stun -= dt; spd = 0; }
        else if (e.boss || e.type === 'harimau' || e.type === 'penanggal' || e.type === 'pocong') {
          const r = this.special(e, tp, tx, tz, ty, dist, dx, dz, dt);
          if (r) { spd = r.spd; mvx = r.dx; mvz = r.dz; }
        }
        if (!tp && td > 1e8) spd *= 0.3;

        // separation
        let sx = 0, sz = 0;
        if (!e.boss) {
          const nb = this.grid.query(e.x, e.z, 2);
          let cnt = 0;
          for (let i = 0; i < nb.length && cnt < 10; i++) {
            const o = nb[i];
            if (o === e || o.dead) continue;
            const ox = e.x - o.x, oz = e.z - o.z, rr = e.r + o.r, d2 = ox * ox + oz * oz;
            if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), f = (rr - d) / rr; sx += (ox / d) * f; sz += (oz / d) * f; cnt++; }
          }
        }
        const kbDecay = Math.exp(-7 * dt);
        e.kbx *= kbDecay; e.kbz *= kbDecay;
        const vx = mvx * spd + sx * 4 + e.kbx, vz = mvz * spd + sz * 4 + e.kbz;
        e.x += vx * dt; e.z += vz * dt;
        if (spd > 0.1 && e.stun <= 0) e.yaw = Math.atan2(mvx, mvz);
        [e.x, e.z] = W.clampToMap(e.x, e.z, 7);

        if (e.fly) {
          const want = Math.max(W.height(e.x, e.z) + e.fly, (tp ? ty : e.y) + e.fly * 0.6);
          e.y += (want - e.y) * Math.min(1, dt * 3);
        } else {
          const ox = e.x, oz = e.z;
          if (!e.boss) [e.x, e.z] = W.collide(e.x, e.z, e.y, e.r * 0.8);
          const blocked = Math.abs(ox - e.x) + Math.abs(oz - e.z) > 0.001;
          e.vy -= 30 * dt;
          e.y += e.vy * dt;
          const g = W.groundAt(e.x, e.z, e.y, 0.6);
          let grounded = false;
          if (e.y <= g) { e.y = g; e.vy = 0; grounded = true; }
          else if (e.vy <= 0 && e.y - g < 0.35) { e.y = g; e.vy = 0; grounded = true; }
          if (grounded && e.stun <= 0 && !e.boss) {
            const up = ty - e.y;
            if ((blocked && this.rng() < dt * 3) || (up > 1.2 && dist < 4.5 && this.rng() < dt * 2.5)) e.vy = 12;
          }
        }

        // contact damage
        if (tp && e.atkCd <= 0 && e.stun <= 0) {
          const reach = e.r + 0.65;
          if (dist < reach && tp.y > e.y - 2.2 && tp.y < e.y + e.h + 0.3) {
            const hit = this.hurtPlayer(tp, e.dmg, e);
            e.atkCd = hit ? 0.9 : 0.25;
          }
        }
      }
    }

    // special movement / attacks; returns {spd, dx, dz} override or null
    special(e, tp, tx, tz, ty, dist, dx, dz, dt) {
      const W = this.world;
      e.cd1 -= dt; e.cd2 -= dt; e.cd3 -= dt; e.cd4 -= dt;
      if (e.busy > 0) { e.busy -= dt; return { spd: 0, dx, dz }; }
      switch (e.type) {
        case 'pocong': {
          const s = Math.sin(this.t * 5.5 + e.ph);
          return { spd: e.spd * (s > 0 ? 1.7 : 0.15) * (1 - e.slow), dx, dz };
        }
        case 'penanggal': {
          if (!tp) return null;
          if (e.cd1 <= 0 && dist < 20) {
            e.cd1 = 2.8 + this.rng();
            const sp = 11, d3 = Math.hypot(tp.x - e.x, tp.y + 1 - e.y, tp.z - e.z) || 1;
            this.hostile.push({ id: this.id(), k: 'blood', x: e.x, y: e.y, z: e.z, vx: ((tp.x - e.x) / d3) * sp, vy: ((tp.y + 1 - e.y) / d3) * sp, vz: ((tp.z - e.z) / d3) * sp,
              dmg: e.dmg * 1.1, r: 0.5, life: 4, stun: 0 });
          }
          if (dist < 8) return { spd: e.spd * (1 - e.slow), dx: -dx, dz: -dz };
          if (dist < 12) return { spd: e.spd * 0.4 * (1 - e.slow), dx: -dz, dz: dx };
          return null;
        }
        case 'harimau': case 'harimau_agung': {
          const agung = e.type === 'harimau_agung';
          if (e.mode === 1) {
            e.mt -= dt;
            if (e.mt <= 0) { e.mode = 2; e.mt = agung ? 0.8 : 0.6; }
            return { spd: 0, dx: e.ldx, dz: e.ldz };
          }
          if (e.mode === 2) {
            e.mt -= dt;
            if (e.mt <= 0) { e.mode = 0; e.cd1 = agung ? 2.4 : 4; }
            return { spd: agung ? 22 : 17, dx: e.ldx, dz: e.ldz };
          }
          if (tp && dist < (agung ? 18 : 13) && e.cd1 <= 0) {
            e.mode = 1; e.mt = agung ? 0.8 : 0.65; e.ldx = dx; e.ldz = dz;
            this.emit({ e: 'sfx', s: 'roar', x: r2(e.x), z: r2(e.z) });
            return { spd: 0, dx, dz };
          }
          if (agung && e.cd2 <= 0) {
            e.cd2 = 9;
            for (let i = 0; i < 4 + this.np * 2; i++) {
              const a = this.rng() * TAU;
              this.spawnEnemy('harimau', e.x + Math.cos(a) * 5, e.z + Math.sin(a) * 5, {});
            }
          }
          return null;
        }
        case 'hantu_raya': {
          if (tp && dist < 9 && e.cd1 <= 0) {
            e.cd1 = 4.5; e.busy = 1.3;
            this.tele(e.x, e.z, 7, 1.25, { dmg: e.dmg * 1.2, kb: 16, vy: 8 });
            return { spd: 0, dx, dz };
          }
          if (e.cd2 <= 0) {
            e.cd2 = 7;
            for (let i = 0; i < 5 + this.np * 2; i++) {
              const a = this.rng() * TAU;
              this.spawnEnemy('toyol', e.x + Math.cos(a) * 4, e.z + Math.sin(a) * 4, {});
            }
          }
          return null;
        }
        case 'kelembai': {
          const rage = e.hp < e.mhp * 0.5 ? 0.65 : 1;
          if (!tp) return null;
          if (dist < 10 && e.cd1 <= 0) {
            e.cd1 = 6 * rage; e.busy = 1.4;
            this.tele(e.x, e.z, 9.5, 1.3, { dmg: e.dmg * 1.1, kb: 20, vy: 10 });
            this.emit({ e: 'sfx', s: 'roar', x: r2(e.x), z: r2(e.z) });
            return { spd: 0, dx, dz };
          }
          if (e.cd2 <= 0) {
            e.cd2 = 4.5 * rage; e.busy = 0.6;
            const n = rage < 1 ? 9 : 5;
            const base = Math.atan2(tp.x - e.x, tp.z - e.z);
            for (let i = 0; i < n; i++) {
              const a = base + (i - (n - 1) / 2) * 0.16;
              this.hostile.push({ id: this.id(), k: 'curse', x: e.x + Math.sin(a) * 2, y: e.y + 6, z: e.z + Math.cos(a) * 2,
                vx: Math.sin(a) * 11, vy: (tp.y + 1 - (e.y + 6)) / Math.max(4, dist) * 11, vz: Math.cos(a) * 11, dmg: e.dmg * 0.5, r: 0.85, life: 5, stun: 1.2 });
            }
            this.emit({ e: 'sfx', s: 'curse', x: r2(e.x), z: r2(e.z) });
            return { spd: 0, dx, dz };
          }
          if (e.cd3 <= 0) {
            e.cd3 = 7.5 * rage;
            for (const p of this.targets()) {
              for (let i = 0; i < (rage < 1 ? 5 : 3); i++) {
                const x = p.x + this.R(-5, 5), z = p.z + this.R(-5, 5);
                this.tele(x, z, 2.8, 1.6 + i * 0.15, { dmg: e.dmg * 0.85, kb: 6, vy: 4 }, 'rock');
              }
            }
          }
          if (e.cd4 <= 0) {
            e.cd4 = 12;
            for (let i = 0; i < 3 + this.np * 2; i++) {
              const a = this.rng() * TAU;
              this.spawnEnemy('anak_batu', e.x + Math.cos(a) * 6, e.z + Math.sin(a) * 6, {});
            }
          }
          return null;
        }
      }
      return null;
    }

    tele(x, z, r, t, hit, kind) {
      this.zones.push({ id: this.id(), k: kind || 'tele', x, z, r, t, tt: t, hit });
    }

    updateHostile(dt) {
      const W = this.world;
      for (const h of this.hostile) {
        h.life -= dt;
        h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
        if (h.y < W.height(h.x, h.z)) { h.life = 0; continue; }
        for (const p of this.plist) {
          if (!this.active(p)) continue;
          const dx = p.x - h.x, dz = p.z - h.z;
          if (dx * dx + dz * dz < (h.r + 0.6) * (h.r + 0.6) && h.y > p.y - 0.4 && h.y < p.y + 2.2) {
            if (this.hurtPlayer(p, h.dmg, null) && h.stun) { p.stun = h.stun; this.emit({ e: 'stun', pid: p.pid, t: h.stun }); }
            h.life = 0; break;
          }
        }
      }
      if (this.hostile.some((h) => h.life <= 0)) this.hostile = this.hostile.filter((h) => h.life > 0);
    }

    updateZones(dt) {
      for (const z of this.zones) {
        z.t -= dt;
        if (z.k === 'fire') {
          z.tick -= dt;
          if (z.tick <= 0) {
            z.tick = 0.4;
            const p = this.players.get(z.pid);
            if (p) this.inRadius(z.x, z.z, z.r, (e) => { if (!e.fly || e.y - this.gy(e.x, e.z) < 2.5) this.hitEnemy(e, p, z.dmg, { noCrit: true }); });
          }
        } else if ((z.k === 'tele' || z.k === 'rock') && z.t <= 0) {
          const gy = this.gy(z.x, z.z);
          for (const p of this.plist) {
            if (!this.active(p)) continue;
            const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
            if (d < z.r + 0.4 && p.y < gy + 4) {
              if (this.hurtPlayer(p, z.hit.dmg, null)) {
                const l = d || 1;
                this.emitTo(p.pid, { e: 'kb', x: (dx / l) * z.hit.kb, z: (dz / l) * z.hit.kb, vy: z.hit.vy });
              }
            }
          }
          this.fx(z.k === 'rock' ? 'rockfall' : 'stomp', { x: r2(z.x), y: r2(gy), z: r2(z.z), r: r2(z.r) });
        }
      }
      if (this.zones.some((z) => z.t <= 0)) this.zones = this.zones.filter((z) => z.t > 0);
    }

    updateDecoys(dt) {
      for (const d of this.decoys) {
        d.t -= dt;
        if (d.t <= 0) {
          const p = this.players.get(d.pid);
          if (p) this.inRadius(d.x, d.z, 6.5, (e, dx, dz) => this.hitEnemy(e, p, d.dmg, { kb: 14, kx: dx, kz: dz }));
          this.fx('boom', { x: r2(d.x), y: r2(d.y), z: r2(d.z), r: 6.5, c: '#ffb040' });
          this.emit({ e: 'sfx', s: 'boom', x: r2(d.x), z: r2(d.z) });
        }
      }
      if (this.decoys.some((d) => d.t <= 0)) this.decoys = this.decoys.filter((d) => d.t > 0);
    }

    updatePickups(dt) {
      const act = this.targets();
      for (const pk of this.pickups.values()) {
        if (!pk.mag) {
          for (const p of act) {
            const rng = (pk.k === 'xp' ? 3.4 : 2.4) * p.st.pickup;
            const dx = p.x - pk.x, dz = p.z - pk.z;
            if (dx * dx + dz * dz < rng * rng && Math.abs(p.y - pk.y) < rng + 1) { pk.mag = p.pid; pk.ms = 6; this.pkMag.push(pk.id, p.pid); break; }
          }
          continue;
        }
        const p = this.players.get(pk.mag);
        if (!p || !this.active(p)) { pk.mag = 0; continue; }
        pk.ms += dt * 45;
        const dx = p.x - pk.x, dy = p.y + 1 - pk.y, dz = p.z - pk.z, d = Math.hypot(dx, dy, dz);
        if (d < 0.9 || d < pk.ms * dt) { this.collect(pk, p); continue; }
        const s = Math.min(d, pk.ms * dt);
        pk.x += (dx / d) * s; pk.y += (dy / d) * s; pk.z += (dz / d) * s;
      }
    }

    collect(pk, p) {
      this.pickups.delete(pk.id);
      if (pk.k === 'xp') this.xpCount--;
      if (pk.k === 'gold') this.goldCount--;
      this.pkDel.push(pk.id, p.pid);
      switch (pk.k) {
        case 'xp': this.gainXP(pk.v * p.st.xpGain); break;
        case 'gold': { const g = Math.max(1, Math.round(pk.v * p.st.goldGain)); p.gold += g; this.sb.gold += g * D.SCORE.perGold; break; }
        case 'heal': this.heal(p, p.st.maxHp * 0.35); this.toast(D.POWERUPS.heal.name + '! ' + D.POWERUPS.heal.desc, '#80ff80', p.pid); break;
        case 'magnet':
          for (const o of this.pickups.values()) if (o.k === 'xp' && !o.mag) { o.mag = p.pid; o.ms = 10; this.pkMag.push(o.id, p.pid); }
          this.toast(D.POWERUPS.magnet.name + '! ' + D.POWERUPS.magnet.desc, '#80c0ff', p.pid);
          break;
        case 'nuke':
          this.inRadius(p.x, p.z, 32, (e) => this.hitEnemy(e, p, e.boss ? 300 : Math.ceil(e.hp) + 1, { noCrit: true, exact: true }));
          this.fx('nuke', { x: r2(p.x), y: r2(p.y), z: r2(p.z), r: 32 });
          this.emit({ e: 'sfx', s: 'boom', x: r2(p.x), z: r2(p.z) });
          break;
        case 'shield': p.buffs.shield = 8; this.toast(D.POWERUPS.shield.name + '! ' + D.POWERUPS.shield.desc, '#ffe080', p.pid); break;
        case 'rage': p.buffs.rage = 10; this.recalc(p); this.toast(D.POWERUPS.rage.name + '! ' + D.POWERUPS.rage.desc, '#ffb070', p.pid); break;
      }
    }

    updateInter(dt) {
      const act = this.targets();
      for (const o of this.inter.values()) {
        if (o.used) continue;
        if (o.k === 'pot') {
          for (const p of act) {
            if (Math.hypot(p.x - o.x, p.z - o.z) < 1.5 && Math.abs(p.y - o.y) < 2) {
              o.used = 1; this.interUpdate(o);
              const g = 2 + Math.floor(this.rng() * 6);
              for (let i = 0; i < 3; i++) this.addPickup('gold', o.x + this.R(-1, 1), o.z + this.R(-1, 1), Math.ceil(g / 3));
              if (this.rng() < 0.15) this.addPickup(this.pick(['heal', 'magnet', 'rage', 'shield', 'nuke']), o.x, o.z, 1);
              this.fx('pot', { x: r2(o.x), y: r2(o.y), z: r2(o.z) });
              break;
            }
          }
        } else if (o.k === 'shrine') {
          let who = null;
          for (const p of act) if (Math.hypot(p.x - o.x, p.z - o.z) < 4.2 && Math.abs(p.y - o.y) < 3) { who = p; break; }
          const before = o.ch;
          if (who) { o.ch += dt / 4.5; o.who = who.pid; }
          else o.ch = Math.max(0, o.ch - dt / 9);
          if (o.ch >= 1) {
            o.used = 1; o.ch = 1; this.interUpdate(o);
            const p = this.players.get(o.who);
            if (p) p.choices.push({ kind: 'shrine' });
            this.fx('nova', { x: r2(o.x), y: r2(o.y), z: r2(o.z), r: 4.5, c: '#80ffe0' });
          } else if (Math.abs(o.ch - (o.lastSent || 0)) > 0.04 || (before > 0 && o.ch === 0)) { o.lastSent = o.ch; this.interUpdate(o); }
        } else if (o.k === 'merchant') {
          if (o.gone && this.t >= o.back) this.merchantReturn(o);
        } else if (o.k === 'exit') {
          for (const p of act) {
            if (Math.hypot(p.x - o.x, p.z - o.z) < 2.6) { p.escaped = true; this.win(); return; }
          }
        }
      }
    }

    win() {
      if (this.phase === 'won') return;
      this.phase = 'won';
      this.finish(true);
    }

    checkEnd() {
      if (this.phase === 'won' || this.phase === 'lost') return;
      const anyAlive = this.plist.some((p) => p.connected && p.alive && !p.downed);
      if (!anyAlive && this.plist.length) { this.phase = 'lost'; this.finish(false); }
    }

    scoreNow() {
      const sb = this.sb;
      return sb.kills + sb.elites + sb.bosses + sb.gold + sb.level + Math.floor(this.t) * D.SCORE.perSecond;
    }

    finish(won) {
      const T = Math.floor(this.t), S = D.SCORE, sb = this.sb;
      const rows = [
        ['Hantu ditumpaskan', 'Kills', sb.kills], ['Elit', 'Elites', sb.elites], ['Bos', 'Bosses', sb.bosses],
        ['Masa bertahan', 'Time survived', T * S.perSecond], ['Naik tahap', 'Levels', sb.level], ['Emas', 'Gold', sb.gold],
        ['Bonus pantas', 'Speed bonus', won ? Math.max(0, D.RUN_TIME - T) * S.fastWinPerSec : 0],
      ];
      // MENANG: the whole score x1.5. TUMBANG: no bonus at all.
      const earned = rows.reduce((a, r) => a + r[2], 0);
      rows.push(['Kemenangan \u00d7' + S.winMult, 'Victory \u00d7' + S.winMult, won ? Math.round(earned * (S.winMult - 1)) : 0]);
      const total = rows.reduce((a, r) => a + r[2], 0);
      this.endInfo = {
        won, time: T, level: this.level, kills: this.kills, boss: !!this.bossKilledAt, score: { total, rows },
        players: this.plist.map((p) => ({ name: p.name, char: p.char, kills: p.kills, dmg: Math.round(p.dmg), gold: p.gold, score: p.score,
          weapons: p.weapons.map((w) => [w.id, w.lvl]), items: Object.keys(p.items).length })),
      };
      this.emit(Object.assign({ e: 'end' }, this.endInfo));
    }

    /* ---------------- network out ---------------- */
    snapshot(nt) {
      const E = [];
      for (const e of this.enemies) {
        if (e.dead) continue;
        let f = 0;
        if (e.elite) f |= 1;
        if (e.flash > 0) f |= 2;
        if (e.frozen > 0) f |= 4;
        if (e.stun > 0 && !(e.frozen > 0)) f |= 8;
        if (e.busy > 0 || e.mode === 1) f |= 16;
        if (e.mark > 0) f |= 32;
        if (e.poisonT > 0 || e.burnT > 0) f |= 64;
        E.push(e.id, e.ti, r1(e.x), r1(e.y), r1(e.z), r1(e.yaw), f);
      }
      const P = [];
      for (const p of this.projs) if (p.life > 0) P.push(p.id, PK(p.k), r1(p.x), r1(p.y), r1(p.z), r1(p.yaw || 0), r2(p.sc || 1));
      for (const h of this.hostile) P.push(h.id, PK(h.k), r1(h.x), r1(h.y), r1(h.z), 0, 1);
      const Z = [];
      for (const z of this.zones) Z.push(z.id, ZK(z.k), r2(z.x), r2(z.z), r2(z.r), Math.round((1 - z.t / z.tt) * 100));
      for (const p of this.plist) if (p.downed && p.connected) Z.push(-p.pid, ZK('revive'), r2(p.x), r2(p.z), 3.4, Math.round(p.revive * 100));
      const DC = [];
      for (const d of this.decoys) DC.push(d.id, r2(d.x), r2(d.y), r2(d.z), r2(d.t));
      const pl = this.plist.map((p) => {
        const c = p.choices[0];
        const st = p.st;
        return {
          pid: p.pid, name: p.name, ch: p.char, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(p.yaw), fl: p.fl, away: p.connected ? 0 : 1,
          hp: Math.ceil(p.hp), mhp: Math.round(st.maxHp), dn: p.downed ? 1 : 0, rv: r2(p.revive), esc: p.escaped ? 1 : 0,
          gold: p.gold, kills: p.kills, sk: r2(Math.max(0, p.skillCd)), skm: D.CHARS[p.char].skill.cd, slam: p.slamPending > 0 ? 1 : 0,
          inv: p.skillInv > 0 || p.buffs.shield > 0 ? 1 : 0, pick: p.picking ? 1 : 0, kebal: p.picking ? r2(p.kebal) : 0, stun: r2(Math.max(0, p.stun)), hurt: p.hurtT > 0 ? 1 : 0,
          bf: Object.keys(p.buffs).map((k) => [k, r2(p.buffs[k])]),
          w: p.weapons.map((w) => [w.id, w.lvl]), tm: p.tomes.map((t) => [t.id, t.lvl]), it: Object.entries(p.items),
          st: { moveSpeed: r2(st.moveSpeed), jump: r2(st.jump), extraJumps: st.extraJumps, maxHp: Math.round(st.maxHp), regen: r2(st.regen),
            armor: r2(st.armor), evasion: r2(st.evasion), block: r2(st.block), lifesteal: r2(st.lifesteal), damage: r2(st.damage), crit: r2(st.crit),
            critDmg: r2(st.critDmg), atkSpeed: r2(st.atkSpeed), projCount: st.projCount, size: r2(st.size), duration: r2(st.duration),
            luck: r2(st.luck), xpGain: r2(st.xpGain), goldGain: r2(st.goldGain), pickup: r2(st.pickup), thorns: r2(st.thorns) },
          aura: (() => { const w = p.weapons.find((q) => q.id === 'sumpahan'); return w ? r2(this.wstat(p, w).size) : 0; })(),
          chp: this.chestPrice(p),
          choice: c && c.opts ? { cid: c.cid, kind: c.kind, title: c.title, sub: c.sub, opts: c.opts, skip: c.skip } : null,
        };
      });
      let boss = null;
      const bigs = this.enemies.filter((e) => e.boss && !e.dead);
      if (bigs.length) { const b = bigs.find((e) => e.boss === 'final') || bigs[0]; boss = { name: D.ENEMIES[b.type].name, hp: Math.ceil(b.hp), mhp: Math.ceil(b.mhp) }; }
      return {
        t: 'snap', nt: r2(nt), st: r2(this.t), ph: this.phase, pz: this.paused ? 1 : 0, lv: this.level, xp: Math.floor(this.xp), xn: this.xpNext,
        kills: this.kills, sc: this.scoreNow(), E, P, Z, DC, pl, boss,
      };
    }

    drain() {
      if (this.dn.length) { this.ev.push({ e: 'dn', l: this.dn }); this.dn = []; }
      if (this.deaths.length) { this.ev.push({ e: 'die', l: this.deaths }); this.deaths = []; }
      if (this.pkAdd.length) { this.ev.push({ e: 'pk', l: this.pkAdd }); this.pkAdd = []; }
      if (this.pkMag.length) { this.ev.push({ e: 'pkm', l: this.pkMag }); this.pkMag = []; }
      if (this.pkDel.length) { this.ev.push({ e: 'pkx', l: this.pkDel }); this.pkDel = []; }
      const out = { all: this.ev, priv: this.priv };
      this.ev = []; this.priv = new Map();
      return out;
    }
  }

  HB.Sim = Sim;
})();
