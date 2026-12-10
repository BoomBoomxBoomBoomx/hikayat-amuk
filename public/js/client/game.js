/* HIKAYAT AMUK — client-side game: local movement, interpolation, rendering, HUD */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = HB.Data, M = HB.M, UI = HB.UI;
  const TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAng = (a, b, t) => { const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; return a + d * t; };
  const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeOut = (p) => 1 - (1 - p) * (1 - p);
  const $ = (s) => document.querySelector(s);

  const ENV = {
    // moonlit jungle night
    day: { fog: [0.1, 0.085, 0.16], sun: [-0.4, 0.62, -0.67], sunCol: [0.48, 0.52, 0.74], amb: [0.24, 0.23, 0.34], fogN: 22, fogF: 108, sky: [1, 1, 1] },
    // Gerhana: blood-moon eclipse
    eclipse: { fog: [0.17, 0.02, 0.05], sun: [-0.4, 0.62, -0.67], sunCol: [0.75, 0.16, 0.14], amb: [0.24, 0.1, 0.14], fogN: 16, fogF: 88, sky: [1.25, 0.32, 0.32] },
  };
  HB.ENV = ENV;

  const FXDUR = { slash: 0.2, thrust: 0.16, pulse: 0.35, nova: 0.6, boom: 0.4, bolt: 0.25, slam: 0.5, stomp: 0.5, rockfall: 0.45, chest: 1.4, pot: 0.4, nuke: 0.8, lvl: 0.7, skillring: 0.6 };

  class ClientGame {
    constructor(app, msg) {
      this.app = app; this.R = app.R; this.MD = app.models; this.pid = msg.you; this.solo = !!msg.solo;
      const init = msg.init;
      this.WM = app.getWorld(init.seed);
      this.W = this.WM.world;
      this.inter = new Map(); for (const o of init.inter) this.inter.set(o.id, o);
      this.pk = new Map(); for (const a of init.pk) this.addPk(a);
      this.snaps = []; this.off = null; this.latest = null; this.meS = null; this.partner = null;
      const sp = this.W.spawn;
      this.me = { x: sp.x, y: this.W.height(sp.x, sp.z), z: sp.z, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, jumps: 0, slideT: 0, sdx: 0, sdz: 1, sspd: 0,
        coyote: 0, jumpBuf: 0, landT: 1, dashT: 0, slam: false, glide: false, moving: false, initd: false, stunT: 0, hspd: 0 };
      this.cam = { yaw: 0, pitch: 0.38, dist: 9.5, shake: 0 };
      this.fx = []; this.dn = []; this.puffs = [];
      this.sendT = 0; this.time = 0; this.choiceCid = 0; this.ended = false; this.env = ENV.day; this.envName = 'day';
      this.pools = {}; this.epos = [];
      this.hudT = 0; this.hc = {};
      this.redFlash = 0;
      this.buildMinimap();
      $('#mmlegend').innerHTML = HB.MapIcons.legend.map(([k, label]) => `<span><img src="${HB.MapIcons.url(k)}" width="16" height="16" alt="">${label}</span>`).join('');
      // fixed light sources baked into the world: torches, lamps, lit windows
      this.statLights = this.W.props.filter((p) => p.t === 'torch' || p.t === 'lamp' || (p.t === 'house' && p.v > 0.3) || (p.t === 'ruin' && (p.v < 0.25 || p.v > 0.86)))
        .map((p) => ({ x: p.x, y: p.y + (p.t === 'house' ? 3 : p.t === 'ruin' ? (p.v < 0.25 ? 0.8 : 1.5) : 2.2), z: p.z, k: p.t }));
      this.flies = [];
      app.audio.setMode('calm');
      $('#hud').classList.add('on');
      $('#downed').classList.remove('on');
      $('#endscr').classList.remove('on');
    }

    destroy() {
      $('#hud').classList.remove('on');
      $('#vig').classList.remove('eclipse');
      $('#kebal').classList.remove('on');
      UI.hideChoice();
      $('#downed').classList.remove('on');
      $('#statspanel').classList.remove('on');
      $('#bossbar').classList.remove('on');
    }

    /* ---------------- network in ---------------- */
    addPk(a) { this.pk.set(a[0], { id: a[0], k: D.PICKUP_KINDS[a[1]], x: a[2], y: a[3], z: a[4], v: a[5], mag: 0, ms: 0 }); }

    onSnap(s) {
      const rt = performance.now() / 1000;
      const o = s.nt - rt;
      if (this.off === null || Math.abs(o - this.off) > 0.4) { this.off = o; this.jit = 0; }
      else { this.jit = this.jit * 0.9 + Math.abs(o - this.off) * 0.1; this.off = this.off * 0.92 + o * 0.08; }
      // snapshot interval (30 Hz local/LAN-solo, 15 Hz online) sets how far behind we render
      if (this.latest && s.nt > this.latest.nt) this.snapIv = this.snapIv ? this.snapIv * 0.9 + (s.nt - this.latest.nt) * 0.1 : s.nt - this.latest.nt;
      this.snaps.push(s);
      if (this.snaps.length > 40) this.snaps.shift();
      this.latest = s;
      this.snapRT = performance.now() / 1000;
      const me = s.pl.find((p) => p.pid === this.pid);
      this.partner = s.pl.find((p) => p.pid !== this.pid) || null;
      if (me) {
        this.meS = me;
        if (!this.me.initd) { this.me.x = me.x; this.me.y = me.y; this.me.z = me.z; this.me.initd = true; }
        if (me.dn) { this.me.x = me.x; this.me.y = me.y; this.me.z = me.z; }
        // choices (level-up, shrine, merchant, statue)
        // ignore a card we already answered (a snapshot sent just before our pick reached the host)
        if (me.choice && me.choice.cid !== this.choiceCid && me.choice.cid !== this.answeredCid) {
          this.choiceCid = me.choice.cid;
          this.app.openModal();
          this.choiceData = me.choice;
          UI.showChoice(me.choice, (i, el) => this.choose(i, el), me.gold);
          this.app.audio.play(me.choice.kind === 'level' ? 'lvl' : 'chest');
        } else if (me.choice && this.choiceCid > 0 && me.choice.cid === this.choiceCid && this.choiceData) {
          UI.choiceGold(this.choiceData, me.gold); // gold can change while the shop is open
        } else if (!me.choice && this.choiceCid) {
          const wasOpen = this.choiceCid > 0;
          this.choiceCid = 0;
          if (wasOpen) { UI.hideChoice(); this.app.closeModal(); }
        }
        $('#downed').classList.toggle('on', !!me.dn && !this.ended);
        if (me.dn) $('#revfill').style.width = Math.round(me.rv * 100) + '%';
      }
      $('#waitpartner').classList.toggle('on', !!s.pz && !(me && me.choice) && !this.solo && !this.app.paused);
      if (s.ph === 'swarm' && this.envName !== 'eclipse') { this.envName = 'eclipse'; this.env = ENV.eclipse; this.app.audio.setMode('swarm'); $('#vig').classList.add('eclipse'); }
    }

    choose(i, el) {
      if (!this.choiceCid || this.choiceCid < 0) return;
      const ch = this.choiceData, o = ch && i >= 0 ? ch.opts[i] : null;
      const gold = this.latest && this.latest.pl ? (this.latest.pl.find((p) => p.pid === this.pid) || {}).gold : null;
      if (o && o.cost && gold != null && o.cost > gold) { // can't afford it: stay in the shop
        UI.nope(el); UI.nope(document.querySelector('#choice .cgold'));
        const v = document.querySelector('#cgoldv'); if (v) v.title = 'Perlu ' + (o.cost - Math.floor(gold)) + ' lagi';
        this.app.audio.play('hurt', 0.5);
        return;
      }
      this.answeredCid = this.choiceCid;
      this.app.send({ t: 'act', a: { a: 'choose', cid: this.choiceCid, i } });
      this.app.audio.play('select');
      UI.hideChoice();
      this.choiceCid = -1; // wait for server to confirm
      this.app.closeModal(true);
    }

    onEv(list) {
      const A = this.app.audio, me = this.me;
      for (const e of list) {
        switch (e.e) {
          case 'fx': this.addFx(e); break;
          case 'dn': {
            const l = e.l;
            let near = false, crit = false;
            for (let i = 0; i < l.length; i += 5) {
              // keep the screen readable: when busy, show crits and a sample of the rest
              if (this.dn.length > 60 && !l[i + 4] && Math.random() < Math.min(0.85, (this.dn.length - 60) / 60)) continue;
              if (this.dn.length > 140) this.dn.shift();
              this.dn.push({ x: l[i] + (Math.random() - 0.5) * 0.6, y: l[i + 1], z: l[i + 2], v: l[i + 3], c: l[i + 4], t: 0, col: null });
              if (!near && Math.abs(l[i] - me.x) < 30 && Math.abs(l[i + 2] - me.z) < 30) near = true;
              if (l[i + 4]) crit = true;
            }
            if (near) A.play(crit ? 'crit' : 'bonk', 0.8);
            break;
          }
          case 'die': {
            const l = e.l;
            for (let i = 0; i < l.length; i += 5) {
              const ti = l[i + 3], type = D.ENEMY_TYPES[ti];
              const col = l[i + 4] ? 2 : type === 'hantu' || type === 'hantu_raya' ? 1 : 0;
              for (let k = 0; k < 3; k++) this.puffs.push({ x: l[i] + (Math.random() - 0.5), y: l[i + 1] + 0.5 + Math.random(), z: l[i + 2] + (Math.random() - 0.5), s: 0.4 + Math.random() * 0.4, t: 0, tt: 0.35 + Math.random() * 0.2, c: col });
            }
            if (this.puffs.length > 300) this.puffs.splice(0, this.puffs.length - 300);
            A.play('die', 0.6);
            break;
          }
          case 'pk': for (const a of e.l) this.addPk(a); break;
          case 'pkm': for (let i = 0; i < e.l.length; i += 2) { const p = this.pk.get(e.l[i]); if (p) { p.mag = e.l[i + 1]; p.ms = 6; } } break;
          case 'pkx':
            for (let i = 0; i < e.l.length; i += 2) {
              const p = this.pk.get(e.l[i]);
              if (!p) continue;
              this.pk.delete(p.id);
              if (e.l[i + 1] === this.pid) {
                if (p.k === 'xp') A.play('xp'); else if (p.k === 'gold') A.play('coin'); else A.play('heal');
              }
            }
            break;
          case 'it': {
            const old = this.inter.get(e.o.id);
            this.inter.set(e.o.id, e.o);
            if (old && !old.used && e.o.used && e.o.k === 'merchant') A.play('coin');
            break;
          }
          case 'toast': UI.toast(e.msg, e.c); break;
          case 'nogold': // the server refused a purchase (gold changed): reopen the shop instead of leaving you stuck
            if (this.answeredCid === e.cid) { this.answeredCid = 0; this.choiceCid = 0; }
            UI.toast('Emas tidak cukup! · Not enough gold', '#ff8080');
            break;
          case 'say': // a speech line floating over someone (Pak Saudagar's "Adios!")
            this.dn.push({ x: e.x, y: e.y + 3.2, z: e.z, v: e.msg, c: 0, t: 0, col: '#ffd27a', life: 2.4 });
            if (Math.abs(e.x - me.x) < 40 && Math.abs(e.z - me.z) < 40) A.play('coin', 0.6);
            break;
          case 'kebal': { // another card was queued: immunity renewed to 3s
            const kb = $('#kebal');
            kb.classList.remove('renew'); void kb.offsetWidth; kb.classList.add('renew');
            this.kebalRenewT = 1.6;
            A.play('heal', 0.7);
            break;
          }
          case 'loot': {
            // spell out the buff: "+7% Move Speed" and your stat before -> after
            const it = D.ITEMS[e.id], st = (this.meS && this.meS.st) || {};
            const fmt = (k, x) => { const ty = (D.STAT_INFO[k] || [k, 'flat'])[1]; return ty === 'pct' || ty === 'pctm' ? Math.round(x * 100) + '%' : ty === 'flat1' ? x.toFixed(1) : String(Math.round(x * 10) / 10); };
            const buffs = Object.entries(it.mods || {}).map(([k, v]) => [D.fmtInc(k, v), st[k] !== undefined ? fmt(k, st[k]) + ' → ' + fmt(k, st[k] + v) : '']);
            UI.loot(e.id, e.r, e.n || 1, e.src, () => { A.play('chest'); if (e.r >= 3) A.play('lvl'); }, buffs);
            break;
          }
          case 'got':
            if (e.pid !== this.pid && this.partner) {
              const it = D.ITEMS[e.id], R = D.RARITIES[e.r];
              UI.toast(this.partner.name + (e.src === 'buy' ? ' membeli ' : ' dapat ') + it.name + ' (' + R.name + ')', R.color);
            }
            break;
          case 'lvl':
            this.fx.push({ k: 'lvl', x: me.x, y: me.y, z: me.z, r: 3, c: [0.4, 0.8, 1], t: 0, tt: FXDUR.lvl, follow: true });
            $('#lvl').classList.remove('pop'); void $('#lvl').offsetWidth; $('#lvl').classList.add('pop');
            break;
          case 'hurt':
            if (e.pid === this.pid) { A.play('hurt'); this.redFlash = 0.35; this.cam.shake = Math.max(this.cam.shake, 0.25); this.dn.push({ x: me.x, y: me.y + 2.4, z: me.z, v: e.v, c: 0, t: 0, col: '#ff4040' }); }
            else if (this.partner) this.dn.push({ x: this.partner.x, y: this.partner.y + 2.4, z: this.partner.z, v: e.v, c: 0, t: 0, col: '#ff4040' });
            break;
          case 'heal': {
            const p = e.pid === this.pid ? me : this.partner;
            if (p) this.dn.push({ x: p.x, y: p.y + 2.5, z: p.z, v: '+' + e.v, c: 0, t: 0, col: '#60ff80' });
            break;
          }
          case 'dodge': {
            const p = e.pid === this.pid ? me : this.partner;
            if (p) this.dn.push({ x: p.x, y: p.y + 2.5, z: p.z, v: e.t, c: 0, t: 0, col: e.t === 'BLOCK' ? '#ffd040' : '#a0e0ff' });
            if (e.pid === this.pid) A.play('dodge');
            break;
          }
          case 'down': if (e.pid === this.pid) { A.play('down'); this.cam.shake = 0.5; } break;
          case 'revive': if (e.pid === this.pid) { A.play('heal'); $('#downed').classList.remove('on'); } break;
          case 'stun': if (e.pid === this.pid) { this.me.stunT = e.t; UI.toast('Disumpah jadi batu! (Petrified)', '#c0c0c0'); } break;
          case 'kb': this.me.vx += e.x; this.me.vz += e.z; this.me.vy = Math.max(this.me.vy, e.vy || 0); this.me.grounded = false; this.me.slideT = 0; break;
          case 'skill': {
            A.play('skill');
            const p = e.pid === this.pid ? me : this.partner;
            const col = { hang_tuah: [1, 0.85, 0.3], hang_jebat: [1, 0.2, 0.2], puteri: [0.6, 0.9, 1], badang: [0.8, 0.6, 0.3], kancil: [1, 0.7, 0.3], mahsuri: [1, 1, 1] }[e.c];
            if (p) this.fx.push({ k: 'skillring', x: p.x, y: p.y, z: p.z, r: 5, c: col, t: 0, tt: FXDUR.skillring });
            break;
          }
          case 'boss':
            UI.banner(e.name.toUpperCase(), e.sub, e.mini ? '#ffb040' : '#ff3030');
            A.play('gong');
            if (!e.mini) A.setMode('boss');
            this.cam.shake = 0.6;
            break;
          case 'swarm':
            UI.banner('GERHANA!', 'The eclipse has come — the ghosts will never stop.', '#ff2050');
            this.envName = 'eclipse'; this.env = ENV.eclipse; A.setMode('swarm'); A.play('gong'); $('#vig').classList.add('eclipse');
            break;
          case 'sfx':
            if (e.x === undefined || Math.hypot(e.x - me.x, e.z - me.z) < 45) A.play(e.s);
            break;
          case 'end': this.end(e); break;
        }
      }
    }

    addFx(e) {
      const c = e.c ? HB.Models.hex(e.c) : [1, 1, 1];
      const f = { k: e.k, x: e.x, y: e.y, z: e.z, a: e.a || 0, r: e.r || 1, c, t: 0, tt: FXDUR[e.k] || 0.4 };
      const A = this.app.audio;
      const near = Math.hypot(e.x - this.me.x, e.z - this.me.z) < 40;
      switch (e.k) {
        case 'chest': f.c = HB.Models.hex(D.RARITIES[e.r || 0].color); break;
        case 'pot': if (near) A.play('pot'); for (let k = 0; k < 5; k++) this.puffs.push({ x: e.x + (Math.random() - 0.5), y: e.y + 0.5, z: e.z + (Math.random() - 0.5), s: 0.4, t: 0, tt: 0.4, c: 3 }); break;
        case 'slam': case 'stomp': if (near) { A.play('thud'); this.cam.shake = Math.max(this.cam.shake, 0.35); } f.c = e.k === 'stomp' ? [1, 0.3, 0.2] : [0.85, 0.7, 0.45]; break;
        case 'rockfall': if (near) A.play('thud', 0.6); f.c = [0.6, 0.58, 0.55]; break;
        case 'nuke': this.redFlash = -0.6; this.cam.shake = 0.6; break;
        case 'boom': if (near && e.r > 4) this.cam.shake = Math.max(this.cam.shake, 0.15); break;
        case 'nova': if (near) A.play('skill'); break;
      }
      this.fx.push(f);
      if (this.fx.length > 220) this.fx.shift();
    }

    end(e) {
      if (this.ended) return;
      this.ended = true;
      this.app.closeModal(); UI.hideChoice();
      $('#downed').classList.remove('on');
      this.app.audio.play(e.won ? 'win' : 'lose');
      this.app.audio.setMode('menu');
      const t = e.time, mm = String(Math.floor(t / 60)).padStart(2, '0'), ss = String(t % 60).padStart(2, '0');
      const sc = e.score || { total: 0, rows: [] };
      const key = 'hikayat-amuk-best-' + (this.solo ? 'solo' : 'coop');
      let best = 0;
      try { best = +localStorage.getItem(key) || 0; if (sc.total > best) localStorage.setItem(key, String(sc.total)); } catch (er) { /* storage unavailable */ }
      const record = sc.total > best && sc.total > 0;
      let srows = sc.rows.filter((r) => r[2] > 0).map((r) => `<span>${UI.esc(r[0])} <i>${UI.esc(r[1])}</i></span><b>+${r[2].toLocaleString()}</b>`).join('');
      if (!e.won) srows += `<span class="miss">Kemenangan \u00d7${D.SCORE.winMult} <i>Tumbang · no bonus</i></span><b class="miss">+0</b>`;
      const rows = e.players.map((p) => `<tr><td><b>${UI.esc(p.name)}</b><br><small>${UI.esc(D.CHARS[p.char].name)}</small></td><td>${(p.score || 0).toLocaleString()}</td><td>${p.kills}</td><td>${p.dmg.toLocaleString()}</td><td>${p.gold}</td>
        <td class="ew">${p.weapons.map(([id, l]) => `<span title="${UI.esc(D.WEAPONS[id].name)}">${UI.icon(D.WEAPONS[id].icon, D.WEAPONS[id].color, 24)}<i>${l}</i></span>`).join('')}</td></tr>`).join('');
      $('#endscr').innerHTML = `<div class="endbox ${e.won ? 'won' : 'lost'}">
        <div class="etitle">${e.won ? 'MENANG!' : 'TEWAS...'}</div>
        <div class="esub">${e.won ? 'Sang Kelembai is defeated and the Pintu Kayangan carried you home.' : 'The hantu of the jungle have claimed another hero.'}</div>
        <div class="escore"><div class="esl">SKOR${this.solo ? '' : ' PASUKAN'}</div><div class="esv" id="esv">0</div><div class="erank" id="erank"></div>
          <div class="esb">${record ? '<em>REKOD BARU!</em> · ' : ''}Rekod terbaik · Best: ${Math.max(best, sc.total).toLocaleString()}</div>
          <div class="erows">${srows}</div></div>
        <div class="estats"><div><b>${mm}:${ss}</b><span>Time</span></div><div><b>${e.level}</b><span>Level</span></div><div><b>${e.kills}</b><span>Kills</span></div><div><b>${e.boss ? 'Yes' : 'No'}</b><span>Boss slain</span></div></div>
        <table class="etable"><tr><th>Wira</th><th>Skor</th><th>Kills</th><th>Damage</th><th>Gold</th><th>Weapons</th></tr>${rows}</table>
        <div class="ebtns"><button class="btn big" id="eback">${this.solo ? 'Main Lagi · Play again' : 'Kembali ke Lobi · Back to lobby'}</button><button class="btn" id="emenu">Menu Utama</button></div></div>`;
      setTimeout(() => {
        $('#banner').classList.remove('on'); $('#loot').classList.remove('on'); $('#toasts').innerHTML = '';
        $('#endscr').classList.add('on');
        const el = $('#esv'), t0 = performance.now(), total = sc.total;
        const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1400); el.textContent = Math.round(total * (1 - Math.pow(1 - k, 3))).toLocaleString(); if (k < 1 && $('#endscr').classList.contains('on')) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        $('#eback').onclick = () => { this.app.audio.play('select'); this.app.send({ t: 'back' }); };
        $('#emenu').onclick = () => { this.app.audio.play('select'); this.app.leave(); };
        if (document.pointerLockElement) document.exitPointerLock();
      }, 900);
    }

    /* ---------------- input actions ---------------- */
    trySkill() {
      const S = this.meS, m = this.me;
      if (!S || S.sk > 0.05 || S.dn || m.stunT > 0 || S.stun > 0 || (this.latest && this.latest.pz)) return;
      if (S.ch === 'kancil') {
        this.app.send({ t: 'act', a: { a: 'skill', x: m.x, z: m.z } });
        let dx = Math.sin(m.yaw), dz = Math.cos(m.yaw);
        const ix = (this.app.keys.d ? 1 : 0) - (this.app.keys.a ? 1 : 0), iz = (this.app.keys.w ? 1 : 0) - (this.app.keys.s ? 1 : 0);
        if (ix || iz) { const cy = this.cam.yaw; dx = Math.sin(cy) * iz - Math.cos(cy) * ix; dz = Math.cos(cy) * iz + Math.sin(cy) * ix; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
        m.dashT = 0.24; m.vx = dx * 34; m.vz = dz * 34; m.slideT = 0;
      } else if (S.ch === 'badang') {
        this.app.send({ t: 'act', a: { a: 'skill' } });
        m.vy = 17; m.grounded = false; m.slam = true; m.slideT = 0;
      } else {
        this.app.send({ t: 'act', a: { a: 'skill' } });
      }
    }

    nearestInter() {
      const m = this.me;
      let best = null, bd = 3.8;
      for (const o of this.inter.values()) {
        if (o.used || o.gone || o.k === 'pot' || o.k === 'shrine' || o.k === 'exit') continue;
        const d = Math.hypot(o.x - m.x, o.z - m.z);
        if (d < bd + (o.k === 'portal' ? 2.5 : o.k === 'challenge' ? 1.5 : 0)) { bd = d; best = o; }
      }
      return best;
    }
    interact() {
      const o = this.nearestInter();
      if (o) this.app.send({ t: 'act', a: { a: 'interact', id: o.id } });
    }

    /* ---------------- local physics ---------------- */
    updateMe(dt) {
      const m = this.me, S = this.meS, W = this.W, K = this.app.keys;
      if (!S) return;
      const st = S.st || { moveSpeed: 1, jump: 1, extraJumps: 0 };
      const paused = this.latest && this.latest.pz;
      if (m.stunT > 0) m.stunT -= dt;
      if (paused || S.dn || S.esc || this.ended) { m.moving = false; m.vx = m.vz = 0; K.jumpPressed = K.slidePressed = false; return; }
      const stunned = m.stunT > 0 || S.stun > 0;
      let ix = (K.d ? 1 : 0) - (K.a ? 1 : 0), iz = (K.w ? 1 : 0) - (K.s ? 1 : 0);
      if (stunned || this.app.modal) ix = iz = 0;
      const cy = this.cam.yaw;
      let dx = Math.sin(cy) * iz - Math.cos(cy) * ix, dz = Math.cos(cy) * iz + Math.sin(cy) * ix;
      const il = Math.hypot(dx, dz);
      if (il > 0) { dx /= il; dz /= il; }
      const inWater = W.height(m.x, m.z) < W.waterY - 0.35;
      const RUN = 9.2 * st.moveSpeed * (inWater ? 0.72 : 1);
      m.coyote -= dt; m.jumpBuf -= dt; m.landT += dt;
      if (K.jumpPressed) { m.jumpBuf = 0.15; K.jumpPressed = false; }
      if (K.slidePressed) { K.slidePressed = false; if (m.grounded && m.slideT <= 0 && !stunned) {
        let sx = m.vx, sz = m.vz, sp = Math.hypot(sx, sz);
        if (sp < 1) { sx = il ? dx : Math.sin(m.yaw); sz = il ? dz : Math.cos(m.yaw); sp = 1; }
        m.sdx = sx / sp; m.sdz = sz / sp; m.sspd = Math.max(Math.hypot(m.vx, m.vz), RUN) * 1.55; m.slideT = 0.6;
        this.app.audio.play('slide');
      } }

      if (m.dashT > 0) {
        m.dashT -= dt;
        if (m.dashT <= 0) { m.vx *= 0.35; m.vz *= 0.35; }
      } else if (m.slideT > 0 && m.grounded) {
        m.slideT -= dt;
        const h0 = W.height(m.x, m.z), h1 = W.height(m.x + m.sdx * 0.6, m.z + m.sdz * 0.6);
        const slope = (h0 - h1) / 0.6;
        m.sspd = Math.max(RUN * 0.7, Math.min(RUN * 3, m.sspd + (slope * 26 - 7) * dt));
        if (slope > 0.22) m.slideT = Math.max(m.slideT, 0.12);
        if (il > 0) { const a = Math.atan2(m.sdx, m.sdz), na = lerpAng(a, Math.atan2(dx, dz), Math.min(1, dt * 2.5)); m.sdx = Math.sin(na); m.sdz = Math.cos(na); }
        m.vx = m.sdx * m.sspd; m.vz = m.sdz * m.sspd;
        if (m.slideT <= 0 && this.puffs.length < 300) this.puffs.push({ x: m.x, y: m.y + 0.2, z: m.z, s: 0.5, t: 0, tt: 0.3, c: 3 });
      } else if (m.grounded && m.landT > 0.09) {
        const sp = Math.hypot(m.vx, m.vz);
        const acc = sp > RUN * 1.05 ? 20 : 75;
        m.vx = approach(m.vx, dx * RUN, acc * dt); m.vz = approach(m.vz, dz * RUN, acc * dt);
      } else if (!m.grounded) {
        const sp = Math.hypot(m.vx, m.vz);
        if (il > 0 && sp > RUN) {
          const a = Math.atan2(m.vx, m.vz), na = lerpAng(a, Math.atan2(dx, dz), Math.min(1, dt * 3));
          const ns = sp * (1 - 0.08 * dt);
          m.vx = Math.sin(na) * ns; m.vz = Math.cos(na) * ns;
        } else {
          m.vx = approach(m.vx, dx * RUN, 30 * dt); m.vz = approach(m.vz, dz * RUN, 30 * dt);
        }
      }

      // jumping (with coyote time, buffering, bunny-hop and extra jumps)
      if (m.jumpBuf > 0 && !stunned) {
        if (m.grounded || m.coyote > 0) {
          m.vy = 12.5 * Math.sqrt(st.jump); m.grounded = false; m.coyote = 0; m.jumpBuf = 0; m.jumps = st.extraJumps;
          if (m.slideT > 0) { m.slideT = 0; m.vx = m.sdx * m.sspd * 1.05; m.vz = m.sdz * m.sspd * 1.05; }
          else if (m.landT < 0.15) { const sp = Math.hypot(m.vx, m.vz); if (sp > 1 && sp < RUN * 2.3) { m.vx *= 1.05; m.vz *= 1.05; } }
          this.app.audio.play('jump');
          this.puffs.push({ x: m.x, y: m.y + 0.1, z: m.z, s: 0.5, t: 0, tt: 0.3, c: 3 });
        } else if (m.jumps > 0) {
          m.jumps--; m.vy = 11.5 * Math.sqrt(st.jump); m.jumpBuf = 0;
          if (il > 0) { const sp = Math.max(Math.hypot(m.vx, m.vz), RUN); m.vx = dx * sp; m.vz = dz * sp; }
          this.app.audio.play('jump');
          for (let k = 0; k < 4; k++) this.puffs.push({ x: m.x + Math.cos(k * 1.57) * 0.5, y: m.y, z: m.z + Math.sin(k * 1.57) * 0.5, s: 0.35, t: 0, tt: 0.3, c: 3 });
        }
      }
      m.vy -= 34 * dt;
      m.glide = false;
      if (S.ch === 'puteri' && K.space && !m.grounded && m.vy < -2.2) { m.vy = -2.2; m.glide = true; }
      if (m.slam && m.vy < 0) m.vy -= 50 * dt;

      // soft push away from nearby enemies (you can get surrounded!)
      const ep = this.epos;
      for (let i = 0; i < ep.length; i += 4) {
        const ox = m.x - ep[i], oz = m.z - ep[i + 2], rr = ep[i + 3] + 0.45;
        if (Math.abs(ox) > rr || Math.abs(oz) > rr || Math.abs(m.y - ep[i + 1]) > 2) continue;
        const d = Math.hypot(ox, oz);
        if (d < rr && d > 0.001) { const f = (rr - d) * 6 * dt; m.x += (ox / d) * f; m.z += (oz / d) * f; }
      }

      m.x += m.vx * dt; m.z += m.vz * dt;
      [m.x, m.z] = W.collide(m.x, m.z, m.y, 0.45);
      [m.x, m.z] = W.clampToMap(m.x, m.z, 7);
      m.y += m.vy * dt;
      const g = W.groundAt(m.x, m.z, m.y, 0.7);
      if (m.y <= g) {
        if (!m.grounded) {
          m.landT = 0;
          if (m.vy < -18) { this.cam.shake = Math.max(this.cam.shake, 0.15); for (let k = 0; k < 4; k++) this.puffs.push({ x: m.x + Math.cos(k * 1.57) * 0.6, y: g + 0.2, z: m.z + Math.sin(k * 1.57) * 0.6, s: 0.5, t: 0, tt: 0.35, c: 3 }); }
          if (m.slam) { m.slam = false; this.app.send({ t: 'act', a: { a: 'skill', ph: 'land', x: m.x, z: m.z } }); this.cam.shake = 0.5; }
        }
        m.y = g; m.vy = 0; m.grounded = true; m.jumps = st.extraJumps;
      } else if (m.grounded && m.vy <= 0 && m.y - g < 0.9) {
        m.y = g; m.vy = 0;
      } else {
        if (m.grounded) m.coyote = 0.12;
        m.grounded = false;
      }
      m.hspd = Math.hypot(m.vx, m.vz);
      m.moving = m.hspd > 1;
      if (m.hspd > 0.6) m.yaw = lerpAng(m.yaw, Math.atan2(m.vx, m.vz), Math.min(1, dt * 14));

      this.sendT -= dt;
      if (this.sendT <= 0) {
        this.sendT = 1 / 30;
        const fl = (m.moving ? 1 : 0) | (m.grounded ? 2 : 0) | (m.slideT > 0 ? 4 : 0) | (m.glide ? 8 : 0);
        const r = (v) => Math.round(v * 100) / 100;
        this.app.send({ t: 'st', s: [r(m.x), r(m.y), r(m.z), r(m.yaw), fl] });
      }
    }

    /* ---------------- camera ---------------- */
    camera() {
      const c = this.cam, m = this.me;
      const tx = m.x, ty = m.y + 1.7, tz = m.z;
      const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      let ex = tx - Math.sin(c.yaw) * c.dist * cp, ey = ty + c.dist * sp, ez = tz - Math.cos(c.yaw) * c.dist * cp;
      const gh = Math.max(this.W.height(ex, ez) + 0.7, this.W.waterY + 0.6);
      if (ey < gh) ey = gh;
      if (c.shake > 0) { const s = c.shake * 0.6; ex += (Math.random() - 0.5) * s; ey += (Math.random() - 0.5) * s; ez += (Math.random() - 0.5) * s; }
      return { eye: [ex, ey, ez], at: [tx, ty, tz], fov: 1.2 };
    }

    /* ---------------- interpolation helpers ---------------- */
    bracket() {
      const S = this.snaps;
      if (!S.length) return null;
      const iv = Math.min(0.12, this.snapIv || 0.034);
      const rt = performance.now() / 1000 + (this.off || 0) - Math.min(0.3, Math.max(0.05, iv * 1.5 + 0.015 + (this.jit || 0) * 1.5));
      for (let i = S.length - 1; i >= 0; i--) {
        if (S[i].nt <= rt) {
          const s0 = S[i], s1 = S[i + 1];
          if (!s1) return { s0, s1: s0, a: 0 };
          return { s0, s1, a: clamp((rt - s0.nt) / Math.max(0.001, s1.nt - s0.nt), 0, 1) };
        }
      }
      return { s0: S[0], s1: S[0], a: 0 };
    }
    mapOf(s, key, stride) {
      const k = '_' + key;
      if (!s[k]) { const m = new Map(), A = s[key]; for (let i = 0; i < A.length; i += stride) m.set(A[i], i); s[k] = m; }
      return s[k];
    }
    pool(key, n) {
      let p = this.pools[key];
      if (!p || p.arr.length < n * 8) { p = this.pools[key] = { arr: new Float32Array(Math.max(64, n * 2) * 8), n: 0 }; }
      return p;
    }

    /* ---------------- per-frame ---------------- */
    update(dt) {
      this.time += dt;
      if (this.cam.shake > 0) this.cam.shake = Math.max(0, this.cam.shake - dt * 1.5);
      this.updateMe(dt);
      // magnetised pickups fly to their collector
      for (const p of this.pk.values()) {
        if (!p.mag) continue;
        const tgt = p.mag === this.pid ? this.me : this.partner;
        if (!tgt) continue;
        p.ms += dt * 45;
        const dx = tgt.x - p.x, dy = tgt.y + 1 - p.y, dz = tgt.z - p.z, d = Math.hypot(dx, dy, dz);
        if (d < 0.5) continue;
        const s = Math.min(d - 0.4, p.ms * dt);
        p.x += (dx / d) * s; p.y += (dy / d) * s; p.z += (dz / d) * s;
      }
    }

    render(dt) {
      const R = this.R, MD = this.MD, W = this.W, WM = this.WM;
      const cam = this.camera();
      R.time = this.time;
      R.begin(cam, Object.assign({}, this.env, { lights: this.lights(cam) }));
      // sky (follows camera)
      R.draw(MD.sky, cam.eye[0], 0, cam.eye[2], 0, 1, { unlit: 1, tint: this.env.sky, nofog: 1 });
      R.gl.clear(R.gl.DEPTH_BUFFER_BIT);
      R.draw(WM.terrain, 0, 0, 0, 0, 1);
      R.draw(WM.props, 0, 0, 0, 0, 1);

      const B = this.bracket();
      const s1 = B ? B.s1 : null, s0 = B ? B.s0 : null, a = B ? B.a : 0;
      const shadow = this.pool('shadow', 600); shadow.n = 0;
      const addShadow = (x, z, r, y) => { if (shadow.n * 8 >= shadow.arr.length) return; const o = shadow.n++ * 8, A = shadow.arr; A[o] = x; A[o + 1] = (y === undefined ? W.groundAt(x, z, 999, 0) : y) + 0.07; A[o + 2] = z; A[o + 3] = 0; A[o + 4] = r; A[o + 5] = 0; A[o + 6] = 0; A[o + 7] = 0; };

      // ---- enemies ----
      this.epos.length = 0;
      let bossPos = null;
      if (s1) {
        const E = s1.E, m0 = s0 !== s1 ? this.mapOf(s0, 'E', 7) : null, E0 = s0.E;
        const n = E.length / 7;
        const byType = {};
        for (let i = 0; i < E.length; i += 7) {
          const id = E[i], ti = E[i + 1];
          let x = E[i + 2], y = E[i + 3], z = E[i + 4], yaw = E[i + 5];
          const f = E[i + 6];
          if (m0) { const j = m0.get(id); if (j !== undefined) { x = lerp(E0[j + 2], x, a); y = lerp(E0[j + 3], y, a); z = lerp(E0[j + 4], z, a); yaw = lerpAng(E0[j + 5], yaw, a); } }
          const type = D.ENEMY_TYPES[ti], d = D.ENEMIES[type];
          const p = byType[ti] || (byType[ti] = this.pool('e' + ti, n));
          if (p.n === undefined || p._frame !== this.frameNo) { p.n = 0; p._frame = this.frameNo; }
          const o = p.n++ * 8, A = p.arr;
          const elite = f & 1;
          let flash = 0;
          if (f & 2) flash = 1; else if (f & 4) flash = 2; else if (f & 16) flash = (Math.floor(this.time * 12) % 2) ? 1 : 0; else if (f & 32) flash = 3; else if (f & 64) flash = 5;
          A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = yaw; A[o + 4] = elite ? 1.35 : 1; A[o + 5] = flash; A[o + 6] = (id * 0.37) % 7; A[o + 7] = elite;
          const r = d.r * (elite ? 1.35 : 1);
          this.epos.push(x, y, z, r);
          addShadow(x, z, r * 1.1, d.fly ? undefined : y);
          if (d.boss) bossPos = [x, y, z, d.h, type];
        }
        for (const ti in byType) {
          const p = byType[ti], type = D.ENEMY_TYPES[ti];
          R.drawInst(MD.enemies[type], p.arr, p.n, { anim: MD.enemyAnim[type] || 1 });
        }
      }
      this.frameNo = (this.frameNo || 0) + 1;

      // ---- players ----
      const meS = this.meS;
      if (meS) {
        const m = this.me;
        const st = { moving: m.moving, grounded: m.grounded, slide: m.slideT > 0 || m.dashT > 0, glide: m.glide, down: !!meS.dn, spd: m.hspd / 9 };
        let flash = meS.hurt && Math.floor(this.time * 20) % 2 ? 1 : 0;
        if (m.stunT > 0 || meS.stun > 0 || meS.dn) flash = 4;
        if (!meS.esc) this.drawHero(meS.ch, m.x, m.y, m.z, m.yaw, st, this.time, flash, meS.inv);
        addShadow(m.x, m.z, 0.7);
        if (meS.aura) R.draw(MD.fx.ring, m.x, W.groundAt(m.x, m.z, m.y + 0.5, 0.5) + 0.12, m.z, this.time * 0.8, meS.aura, { unlit: 1, alpha: 0.3, tint: [0.95, 0.95, 1] });
        if (meS.inv) R.draw(MD.fx.ball, m.x, m.y + 1.1, m.z, 0, 1.4, { unlit: 1, alpha: 0.18, tint: [1, 0.85, 0.3] });
        if (meS.kebal > 0) R.draw(MD.fx.ball, m.x, m.y + 1.1, m.z, this.time, 1.5 + Math.sin(this.time * 8) * 0.05, { unlit: 1, alpha: 0.22, tint: [0.35, 0.95, 0.85] });
        (meS.bf || []).forEach(([k]) => { if (k === 'amuk') R.draw(MD.fx.ring, m.x, m.y + 0.15, m.z, -this.time * 3, 1.6, { unlit: 1, alpha: 0.6, tint: [1, 0.2, 0.15] }); });
      }
      if (s1) {
        const P0 = s0.pl, P1 = s1.pl;
        for (const p of P1) {
          if (p.pid === this.pid || p.esc) continue;
          const q = P0.find((z) => z.pid === p.pid) || p;
          const x = lerp(q.x, p.x, a), y = lerp(q.y, p.y, a), z = lerp(q.z, p.z, a), yaw = lerpAng(q.yaw, p.yaw, a);
          const sp = Math.hypot(p.x - q.x, p.z - q.z) / Math.max(0.01, s1.nt - s0.nt);
          const st = { moving: !!(p.fl & 1), grounded: !!(p.fl & 2), slide: !!(p.fl & 4), glide: !!(p.fl & 8), down: !!p.dn, spd: sp / 9 };
          this.drawHero(p.ch, x, y, z, yaw, st, this.time + 0.3, p.dn || p.stun > 0 ? 4 : p.hurt && Math.floor(this.time * 20) % 2 ? 1 : 0, p.inv);
          addShadow(x, z, 0.7);
          if (p.kebal > 0) R.draw(MD.fx.ball, x, y + 1.1, z, this.time, 1.5 + Math.sin(this.time * 8) * 0.05, { unlit: 1, alpha: 0.22, tint: [0.35, 0.95, 0.85] });
          if (p.aura) R.draw(MD.fx.ring, x, W.groundAt(x, z, y + 0.5, 0.5) + 0.12, z, this.time * 0.8, p.aura, { unlit: 1, alpha: 0.3, tint: [0.95, 0.95, 1] });
          this.partnerPos = [x, y, z];
        }
      }

      // ---- interactables ----
      for (const o of this.inter.values()) {
        const dxc = o.x - cam.eye[0], dzc = o.z - cam.eye[2];
        if (dxc * dxc + dzc * dzc > 190 * 190) continue;
        switch (o.k) {
          case 'chest': R.draw(o.used ? MD.inter.chest_open : MD.inter.chest, o.x, o.y, o.z, o.yaw, 1, null, 0, 0, !o.used && !o.price ? 1 : 0); break;
          case 'pot': R.draw(o.used ? MD.inter.pot_broken : MD.inter.pot, o.x, o.y, o.z, o.yaw, 1); break;
          case 'shrine': R.draw(MD.inter.shrine, o.x, o.y, o.z, o.yaw, 1, o.used ? { tint: [0.6, 0.6, 0.6] } : null); break;
          case 'merchant': if (!o.used && !o.gone) R.draw(MD.inter.merchant, o.x, o.y, o.z, o.yaw, 1); break;
          case 'statue': R.draw(MD.inter.statue, o.x, o.y, o.z, o.yaw, 1, o.used ? { tint: [0.7, 0.7, 0.7] } : null); break;
          case 'challenge': R.draw(MD.inter.challenge, o.x, o.y, o.z, o.yaw, 1, o.used ? { tint: [0.7, 0.7, 0.7] } : null); break;
          case 'portal': R.draw(MD.inter.portal, o.x, o.y, o.z, o.yaw, 1); break;
          case 'exit': R.draw(MD.inter.exit, o.x, o.y, o.z, o.yaw, 1); break;
        }
      }
      // decoys
      if (s1 && s1.DC) for (let i = 0; i < s1.DC.length; i += 5) R.draw(MD.inter.decoy, s1.DC[i + 1], s1.DC[i + 2], s1.DC[i + 3], this.time * 2, 1, null, s1.DC[i + 4] < 1 && Math.floor(this.time * 10) % 2 ? 1 : 0);

      // ---- pickups ----
      const pkKinds = {};
      for (const p of this.pk.values()) {
        const k = p.k === 'xp' ? (p.v >= 20 ? 'xp3' : p.v >= 5 ? 'xp2' : 'xp1') : p.k;
        (pkKinds[k] || (pkKinds[k] = [])).push(p);
      }
      for (const k in pkKinds) {
        const L = pkKinds[k], pl = this.pool('pk' + k, L.length); pl.n = 0;
        for (const p of L) {
          const o = pl.n++ * 8, A = pl.arr;
          A[o] = p.x; A[o + 1] = p.y + 0.15; A[o + 2] = p.z; A[o + 3] = 0; A[o + 4] = k === 'gold' ? 0.9 + Math.min(1, p.v / 30) : 1; A[o + 5] = 0; A[o + 6] = (p.id * 0.71) % 6.28; A[o + 7] = 0;
        }
        R.drawInst(MD.pick[k], pl.arr, pl.n, { anim: 4, unlit: 1 });
      }

      // ---- projectiles ----
      if (s1) {
        const P = s1.P, m0 = s0 !== s1 ? this.mapOf(s0, 'P', 7) : null, P0 = s0.P;
        const byK = {};
        for (let i = 0; i < P.length; i += 7) {
          const id = P[i], k = P[i + 1];
          let x = P[i + 2], y = P[i + 3], z = P[i + 4], yaw = P[i + 5];
          if (m0) { const j = m0.get(id); if (j !== undefined) { x = lerp(P0[j + 2], x, a); y = lerp(P0[j + 3], y, a); z = lerp(P0[j + 4], z, a); yaw = lerpAng(P0[j + 5], yaw, a); } }
          const L = byK[k] || (byK[k] = []);
          L.push(x, y, z, yaw, id, P[i + 6] || 1);
        }
        for (const k in byK) {
          const name = D.PROJ_KINDS[k], L = byK[k], n = L.length / 6, pl = this.pool('p' + k, n); pl.n = 0;
          for (let i = 0; i < L.length; i += 6) {
            const o = pl.n++ * 8, A = pl.arr;
            A[o] = L[i]; A[o + 1] = L[i + 1]; A[o + 2] = L[i + 2]; A[o + 3] = L[i + 3]; A[o + 4] = (name === 'boulder' ? 1.1 : name === 'orbit' ? 1.3 : 1) * L[i + 5]; A[o + 5] = 0; A[o + 6] = L[i + 4] * 0.3; A[o + 7] = 0;
          }
          const unlit = name === 'blood' || name === 'curse' || name === 'tuahblade' || name === 'orbit';
          const anim = name === 'boulder' || name === 'pebble' || name === 'cannon' ? 5 : 0;
          R.drawInst(MD.proj[name], pl.arr, pl.n, { anim, unlit });
        }
      }

      // ---- shadows ----
      R.drawInst(MD.fx.shadow, shadow.arr, shadow.n, { unlit: 1, alpha: 0.28, tint: [0, 0, 0] });

      // ---- water ----
      R.draw(WM.water, 0, Math.sin(this.time * 1.3) * 0.05, 0, 0, 1, { alpha: 0.62, unlit: 0 });

      // ---- zones & telegraphs ----
      if (s1) {
        const Z = s1.Z;
        for (let i = 0; i < Z.length; i += 6) {
          const k = D.ZONE_KINDS[Z[i + 1]], x = Z[i + 2], z = Z[i + 3], r = Z[i + 4], fr = Z[i + 5] / 100;
          const gy = W.groundAt(x, z, 999, 0) + 0.1;
          if (k === 'tele' || k === 'rock') {
            R.draw(MD.fx.disc, x, gy, z, 0, r, { unlit: 1, alpha: 0.22, tint: [1, 0.1, 0.1] });
            R.draw(MD.fx.disc, x, gy + 0.02, z, 0, r * fr, { unlit: 1, alpha: 0.35, tint: [1, 0.2, 0.1] });
            R.draw(MD.fx.ringThin, x, gy + 0.03, z, 0, r, { unlit: 1, alpha: 0.9, tint: [1, 0.15, 0.1] });
            if (k === 'rock' && fr > 0.55) R.draw(MD.proj.boulder, x, gy + (1 - fr) * 30, z, this.time * 5, 1.4, null);
          } else if (k === 'fire') {
            R.draw(MD.fx.disc, x, gy, z, 0, r, { unlit: 1, alpha: 0.4 * (1 - fr * 0.7), tint: [1, 0.45, 0.08] });
            const fl = 0.5 + 0.3 * Math.sin(this.time * 20 + x);
            R.draw(MD.fx.puff, x, gy + 0.3, z, 0, fl * (1 - fr * 0.6), { unlit: 1, alpha: 0.7, tint: [1, 0.75, 0.2] });
          } else if (k === 'revive') {
            R.draw(MD.fx.ringThin, x, gy, z, 0, r, { unlit: 1, alpha: 0.8, tint: [0.4, 1, 0.5] });
            R.draw(MD.fx.disc, x, gy, z, 0, r * fr, { unlit: 1, alpha: 0.35, tint: [0.4, 1, 0.5] });
          }
        }
      }
      // shrine charge rings, portal cores
      for (const o of this.inter.values()) {
        if (o.k === 'shrine' && !o.used) {
          const gy = o.y + 0.12;
          R.draw(MD.fx.ringThin, o.x, gy, o.z, this.time * 0.5, 4.2, { unlit: 1, alpha: 0.7, tint: [0.3, 1, 0.85] });
          if (o.ch > 0) R.draw(MD.fx.disc, o.x, gy, o.z, 0, 4.2 * o.ch, { unlit: 1, alpha: 0.3, tint: [0.3, 1, 0.85] });
        } else if (o.k === 'portal') {
          const s = o.used ? 0.6 : 1 + Math.sin(this.time * 4) * 0.03;
          R.draw(MD.inter.portal_core, o.x, o.y, o.z, o.yaw, s, { unlit: 1, alpha: o.used ? 0.35 : 0.85 });
          if (!o.used) R.draw(MD.fx.beam, o.x, o.y, o.z, 0, 1, { unlit: 1, alpha: 0.18, tint: [1, 0.15, 0.15], model: M.trs(o.x, o.y, o.z, 0, 0, 0, 3, 60, 3) });
        } else if (o.k === 'exit') {
          R.draw(MD.inter.exit_core, o.x, o.y, o.z, o.yaw, 1 + Math.sin(this.time * 5) * 0.04, { unlit: 1, alpha: 0.85 });
          R.draw(MD.fx.beam, 0, 0, 0, 0, 1, { unlit: 1, alpha: 0.25, tint: [0.6, 0.95, 1], model: M.trs(o.x, o.y, o.z, 0, 0, 0, 3, 80, 3) });
        } else if (o.k === 'chest' && !o.used && !o.price) {
          R.draw(MD.fx.beam, 0, 0, 0, 0, 1, { unlit: 1, alpha: 0.15, tint: [1, 0.85, 0.3], model: M.trs(o.x, o.y, o.z, 0, 0, 0, 0.8, 6, 0.8) });
        }
      }

      // ---- transient FX ----
      this.drawFx(dt);
      this.drawFlies(dt);
      this.bossPos = bossPos;
    }

    // light rig: the hero carries a warm glow; torches, shrines and portals light their surroundings
    lights(cam) {
      const t = this.time, m = this.me, out = [];
      const fl = (i) => 0.86 + 0.14 * Math.sin(Math.floor(t * 14 + i * 7) * 1.7);
      out.push({ x: m.x, y: m.y + 2.6, z: m.z, r: 19, c: [1.3 * fl(0), 0.82 * fl(0), 0.46] });
      if (this.partnerPos) out.push({ x: this.partnerPos[0], y: this.partnerPos[1] + 2.6, z: this.partnerPos[2], r: 16, c: [1.15, 0.74, 0.42] });
      const cand = [];
      const d2 = (x, z) => (x - m.x) * (x - m.x) + (z - m.z) * (z - m.z);
      for (const o of this.inter.values()) {
        if (o.k === 'portal') cand.push({ x: o.x, y: o.y + 3, z: o.z, r: 22, c: o.used ? [0.5, 0.06, 0.05] : [1.3, 0.16, 0.12], d: d2(o.x, o.z) * 0.4 });
        else if (o.k === 'exit') cand.push({ x: o.x, y: o.y + 3, z: o.z, r: 24, c: [0.5, 1.1, 1.3], d: 0 });
        else if (o.k === 'shrine' && !o.used) cand.push({ x: o.x, y: o.y + 3, z: o.z, r: 10, c: [0.2, 0.95, 0.8], d: d2(o.x, o.z) });
        else if (o.k === 'chest' && !o.used && !o.price) cand.push({ x: o.x, y: o.y + 2, z: o.z, r: 7, c: [1, 0.8, 0.3], d: d2(o.x, o.z) * 1.2 });
      }
      this.statLights.forEach((s, i) => cand.push({ x: s.x, y: s.y, z: s.z, r: s.k === 'house' ? 11 : 9, c: [1.0 * fl(i + 2), 0.55 * fl(i + 2), 0.22], d: d2(s.x, s.z) }));
      if (this.bossPos) cand.push({ x: this.bossPos[0], y: this.bossPos[1] + this.bossPos[3] * 0.8, z: this.bossPos[2], r: 14, c: [0.9, 0.7, 0.2], d: d2(this.bossPos[0], this.bossPos[2]) * 0.5 });
      cand.sort((a, b) => a.d - b.d);
      for (const c of cand) { if (out.length >= 6) break; if (c.d < 70 * 70) out.push(c); }
      return out;
    }

    // kunang-kunang (fireflies) drift around you; in the eclipse they turn to embers
    drawFlies(dt) {
      const m = this.me, F = this.flies, W = this.W, ecl = this.envName === 'eclipse';
      while (F.length < 70) F.push({ x: m.x + (Math.random() - 0.5) * 50, z: m.z + (Math.random() - 0.5) * 50, h: 0.6 + Math.random() * 3.5, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.8 });
      const pl = this.pool('flies', F.length); pl.n = 0;
      for (const f of F) {
        f.ph += dt * f.sp;
        f.x += Math.cos(f.ph * 0.7) * dt * 0.8; f.z += Math.sin(f.ph * 0.9) * dt * 0.8;
        if (ecl) f.h += dt * 0.9;
        if (Math.abs(f.x - m.x) > 28 || Math.abs(f.z - m.z) > 28 || f.h > 9) { f.x = m.x + (Math.random() - 0.5) * 50; f.z = m.z + (Math.random() - 0.5) * 50; f.h = 0.4 + Math.random() * (ecl ? 1 : 3.5); }
        const blink = Math.max(0, Math.sin(f.ph * 2.3));
        const o = pl.n++ * 8, A = pl.arr;
        A[o] = f.x; A[o + 1] = W.height(f.x, f.z) + f.h + Math.sin(f.ph * 1.7) * 0.3; A[o + 2] = f.z; A[o + 3] = 0; A[o + 4] = 0.04 + blink * 0.07; A[o + 5] = 0; A[o + 6] = 0; A[o + 7] = 0;
      }
      this.R.drawInst(this.MD.fx.puff, pl.arr, pl.n, { unlit: 1, tint: ecl ? [1, 0.35, 0.15] : [0.72, 1, 0.42] });
    }

    drawHero(ch, x, y, z, yaw, st, t, flash, inv) {
      const R = this.R, H = this.MD.heroes[ch];
      if (!H) return;
      const s = H.scale, tq = Math.floor(t * 12) / 12;
      let legL = 0, legR = 0, armL = 0, armR = 0, armZ = 0, bodyY = 0, rootRX = 0, lift = 0, headRX = 0;
      if (st.down) { rootRX = -1.45; lift = 0.3; }
      else if (st.slide) { rootRX = -0.45; legL = legR = -1.1; armL = armR = -0.9; }
      else if (!st.grounded) { legL = -0.8; legR = 0.35; armL = armR = -2.4; if (st.glide) { armL = armR = -0.2; armZ = 1.35; } }
      else if (st.moving) {
        const ph = tq * 10 * clamp(0.6 + st.spd * 0.6, 0.7, 1.8);
        legL = Math.sin(ph) * 0.9; legR = -legL; armL = -legL * 0.8; armR = legL * 0.8; bodyY = Math.abs(Math.cos(ph)) * 0.08; headRX = 0.06;
      } else { bodyY = Math.sin(tq * 2.5) * 0.025; armL = Math.sin(tq * 2.5) * 0.06; armR = -armL; }
      const root = M.trs(x, y + lift, z, yaw, rootRX, 0, s, s, s);
      const aw = ch === 'badang' ? 0.56 : ch === 'kancil' ? 0.33 : 0.46, lw = ch === 'kancil' ? 0.13 : 0.18;
      const draw = (mesh, px, py, rx, rz) => R.draw(mesh, 0, 0, 0, 0, 1, { model: M.mul(root, M.trs(px, py, 0, 0, rx, rz, 1, 1, 1)) }, flash, 0, inv ? 1 : 0);
      draw(H.legL, -lw, 0.9 + bodyY, legL, 0);
      draw(H.legR, lw, 0.9 + bodyY, legR, 0);
      draw(H.body, 0, 0.9 + bodyY, 0, 0);
      draw(H.armL, -aw, 1.52 + bodyY, armL, -armZ);
      draw(H.armR, aw, 1.52 + bodyY, armR, armZ);
      draw(H.head, 0, 1.56 + bodyY, headRX, 0);
    }

    drawFx(dt) {
      const R = this.R, MD = this.MD;
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i];
        f.t += dt;
        const p = f.t / f.tt;
        if (p >= 1) { this.fx.splice(i, 1); continue; }
        const al = 1 - p;
        if (f.follow) { f.x = this.me.x; f.y = this.me.y; f.z = this.me.z; }
        switch (f.k) {
          case 'slash': R.draw(MD.fx.slash, f.x, f.y - 0.2, f.z, f.a, f.r * (0.85 + 0.2 * p), { unlit: 1, alpha: 0.85 * al, tint: f.c }); break;
          case 'thrust': R.draw(MD.fx.thrust, 0, 0, 0, 0, 1, { unlit: 1, alpha: 0.85 * al, tint: f.c, model: M.trs(f.x, f.y, f.z, f.a, 0, 0, 0.7, 0.7, f.r * (0.6 + 0.4 * easeOut(p))) }); break;
          case 'pulse': R.draw(MD.fx.ring, f.x, f.y + 0.3, f.z, 0, f.r * (0.2 + 0.8 * easeOut(p)), { unlit: 1, alpha: 0.8 * al, tint: f.c }); break;
          case 'nova': case 'skillring': case 'lvl':
            R.draw(MD.fx.ring, f.x, f.y + 0.3, f.z, 0, f.r * easeOut(p), { unlit: 1, alpha: 0.9 * al, tint: f.c });
            R.draw(MD.fx.ball, f.x, f.y + 0.5, f.z, 0, f.r * 0.6 * easeOut(p), { unlit: 1, alpha: 0.25 * al, tint: f.c });
            break;
          case 'boom':
            R.draw(MD.fx.ball, f.x, f.y + 0.4, f.z, 0, f.r * (0.35 + 0.65 * easeOut(p)), { unlit: 1, alpha: 0.65 * al, tint: f.c });
            R.draw(MD.fx.ring, f.x, f.y + 0.15, f.z, 0, f.r * (0.5 + 0.7 * p), { unlit: 1, alpha: 0.6 * al, tint: [1, 0.9, 0.6] });
            break;
          case 'bolt':
            R.draw(MD.fx.bolt, f.x, f.y, f.z, Math.random() * 6, 1, { unlit: 1, alpha: al, tint: [0.75, 0.95, 1] });
            R.draw(MD.fx.ring, f.x, f.y + 0.15, f.z, 0, f.r * (0.6 + p), { unlit: 1, alpha: 0.8 * al, tint: [0.6, 0.9, 1] });
            break;
          case 'slam': case 'stomp': case 'rockfall':
            R.draw(MD.fx.ring, f.x, f.y + 0.2, f.z, 0, f.r * easeOut(p), { unlit: 1, alpha: 0.85 * al, tint: f.c });
            R.draw(MD.fx.disc, f.x, f.y + 0.12, f.z, 0, f.r * easeOut(p) * 0.9, { unlit: 1, alpha: 0.3 * al, tint: f.c });
            if (f.t < dt * 1.5) for (let k = 0; k < 8; k++) { const ang = (k / 8) * TAU; this.puffs.push({ x: f.x + Math.cos(ang) * f.r * 0.6, y: f.y + 0.4, z: f.z + Math.sin(ang) * f.r * 0.6, s: 0.8, t: 0, tt: 0.45, c: 3 }); }
            break;
          case 'chest':
            R.draw(MD.fx.beam, 0, 0, 0, 0, 1, { unlit: 1, alpha: 0.55 * al, tint: f.c, model: M.trs(f.x, f.y, f.z, 0, 0, 0, 0.9 * al + 0.1, 10, 0.9 * al + 0.1) });
            break;
          case 'nuke':
            R.draw(MD.fx.ball, f.x, f.y, f.z, 0, f.r * easeOut(p), { unlit: 1, alpha: 0.4 * al, tint: [1, 0.95, 0.8] });
            break;
        }
      }
      // puffs (dust, deaths) — instanced per colour
      const cols = [[0.95, 0.95, 0.95], [0.55, 0.35, 0.8], [1, 0.82, 0.3], [0.8, 0.72, 0.6]];
      const groups = [this.pool('pf0', 300), this.pool('pf1', 300), this.pool('pf2', 300), this.pool('pf3', 300)];
      for (const g of groups) g.n = 0;
      for (let i = this.puffs.length - 1; i >= 0; i--) {
        const f = this.puffs[i];
        f.t += dt;
        const p = f.t / f.tt;
        if (p >= 1) { this.puffs.splice(i, 1); continue; }
        const g = groups[f.c], o = g.n++ * 8, A = g.arr;
        if (o + 8 > A.length) { g.n--; continue; }
        A[o] = f.x; A[o + 1] = f.y + p * 0.8; A[o + 2] = f.z; A[o + 3] = i; A[o + 4] = f.s * Math.sin(Math.PI * Math.min(1, p * 1.3)) + 0.05; A[o + 5] = 0; A[o + 6] = 0; A[o + 7] = 0;
      }
      groups.forEach((g, i) => R.drawInst(MD.fx.puff, g.arr, g.n, { unlit: 1, alpha: 0.85, tint: cols[i] }));
    }

    /* ---------------- 2D overlay ---------------- */
    overlay(ctx, dt) {
      if (this.ended) return;
      const R = this.R, W2 = window.innerWidth, H2 = window.innerHeight;
      ctx.lineJoin = 'round';
      // damage numbers
      for (let i = this.dn.length - 1; i >= 0; i--) {
        const d = this.dn[i];
        d.t += dt;
        const life = d.life || 0.8; // speech lines stay longer than damage numbers
        if (d.t > life) { this.dn.splice(i, 1); continue; }
        const p = R.project(d.x, d.y + d.t * (d.life ? 0.5 : 1.6), d.z);
        if (!p || p[3] > 70) continue;
        const pop = d.t < 0.1 ? 0.6 + d.t * 6 : 1.2 - Math.min(0.25, (d.t - 0.1) * 0.5);
        const sz = Math.round((d.c ? 24 + d.c * 4 : d.col ? 20 : 16) * pop * clamp(16 / p[3], 0.65, 1.5));
        ctx.globalAlpha = d.t > life - 0.25 ? (life - d.t) * 4 : 1;
        ctx.font = `900 ${sz}px "Arial Black", Impact, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(3, sz / 5);
        ctx.strokeStyle = '#120a10';
        const txt = typeof d.v === 'number' ? String(d.v) : d.v;
        ctx.strokeText(txt, p[0], p[1]);
        ctx.fillStyle = d.col || (d.c >= 2 ? '#ff7a1a' : d.c ? '#ffe040' : '#ffffff');
        ctx.fillText(txt, p[0], p[1]);
      }
      ctx.globalAlpha = 1;
      // partner name tag & hp
      const pt = this.partner;
      if (pt && this.partnerPos && !pt.esc) {
        const p = R.project(this.partnerPos[0], this.partnerPos[1] + 2.7, this.partnerPos[2]);
        if (p) {
          ctx.font = '900 14px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#120a10';
          ctx.strokeText(pt.name, p[0], p[1] - 8); ctx.fillStyle = '#7fd4ff'; ctx.fillText(pt.name, p[0], p[1] - 8);
          ctx.fillStyle = '#120a10'; ctx.fillRect(p[0] - 31, p[1] - 3, 62, 9);
          ctx.fillStyle = pt.dn ? '#888' : '#ff3a4a'; ctx.fillRect(p[0] - 29, p[1] - 1, 58 * clamp(pt.hp / pt.mhp, 0, 1), 5);
          if (pt.dn) {
            const pulse = 0.75 + 0.25 * Math.sin(this.time * 8);
            const txt = 'TOLONG! ' + Math.round(pt.rv * 100) + '%';
            ctx.font = '900 16px "Arial Black", Impact, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#120a10';
            ctx.globalAlpha = pulse; ctx.strokeText(txt, p[0], p[1] - 26); ctx.fillStyle = '#7dff8a'; ctx.fillText(txt, p[0], p[1] - 26); ctx.globalAlpha = 1;
          }
          if (pt.pick) {
            const safe = pt.kebal > 0;
            const txt = safe ? 'MEMILIH · KEBAL ' + Math.ceil(pt.kebal) + 's' : 'MEMILIH · TIDAK KEBAL';
            ctx.font = '900 13px "Arial Black", Impact, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#120a10';
            ctx.strokeText(txt, p[0], p[1] - 26); ctx.fillStyle = safe ? '#5fd6c4' : '#ff6060'; ctx.fillText(txt, p[0], p[1] - 26);
            ctx.fillStyle = '#120a10'; ctx.fillRect(p[0] - 31, p[1] - 22, 62, 6);
            ctx.fillStyle = '#5fd6c4'; ctx.fillRect(p[0] - 30, p[1] - 21, 60 * clamp(pt.kebal / D.KEBAL, 0, 1), 4);
          }
        } else this.edgeArrow(ctx, this.partnerPos, pt.dn ? '#7dff8a' : '#7fd4ff', pt.dn ? pt.name + ' TUMBANG' : pt.name);
      }
      // price labels on chests near me
      ctx.textAlign = 'center';
      for (const o of this.inter.values()) {
        if (o.used || o.gone || (o.k !== 'chest' && o.k !== 'merchant' && o.k !== 'statue' && o.k !== 'challenge' && o.k !== 'portal')) continue;
        const d = Math.hypot(o.x - this.me.x, o.z - this.me.z);
        if (d > 16) continue;
        const p = R.project(o.x, o.y + (o.k === 'chest' ? 1.6 : o.k === 'portal' ? 7.4 : o.k === 'statue' ? 5 : 3), o.z);
        if (!p) continue;
        let label = o.k === 'chest' ? (o.price ? (this.meS ? this.meS.chp : '?') + ' emas' : 'PERCUMA!') : D.INTER[o.k].name;
        ctx.font = '900 15px "Arial Black", Impact, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#120a10';
        ctx.strokeText(label, p[0], p[1]);
        ctx.fillStyle = o.k === 'chest' ? (o.price ? (this.meS && this.meS.gold >= this.meS.chp ? '#ffd040' : '#ff8080') : '#80ff90') : o.k === 'portal' ? '#ff5050' : '#ffffff';
        ctx.fillText(label, p[0], p[1]);
      }
      // guide arrow to the boss gate late in the run, and to the exit
      const lt = this.latest;
      if (lt) {
        for (const o of this.inter.values()) {
          if ((o.k === 'portal' && !o.used && lt.st > 420) || o.k === 'exit') {
            const p = R.project(o.x, o.y + 3, o.z);
            if (!p || p[0] < 0 || p[0] > W2 || p[1] < 0 || p[1] > H2) this.edgeArrow(ctx, [o.x, o.y + 3, o.z], o.k === 'exit' ? '#a0f0ff' : '#ff4040', o.k === 'exit' ? 'Pintu Kayangan' : 'Gerbang Kelembai');
          }
        }
      }
      // red / white screen flash
      if (this.redFlash > 0) { ctx.fillStyle = `rgba(255,20,40,${this.redFlash * 0.5})`; ctx.fillRect(0, 0, W2, H2); this.redFlash -= dt; }
      else if (this.redFlash < 0) { ctx.fillStyle = `rgba(255,255,240,${-this.redFlash})`; ctx.fillRect(0, 0, W2, H2); this.redFlash = Math.min(0, this.redFlash + dt); }
      if (this.meS && this.meS.hp / this.meS.mhp < 0.3 && !this.meS.dn) {
        const g = ctx.createRadialGradient(W2 / 2, H2 / 2, Math.min(W2, H2) * 0.3, W2 / 2, H2 / 2, Math.max(W2, H2) * 0.7);
        g.addColorStop(0, 'rgba(180,0,20,0)'); g.addColorStop(1, `rgba(180,0,20,${0.35 + 0.15 * Math.sin(this.time * 6)})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W2, H2);
      }
    }

    edgeArrow(ctx, pos, color, label) {
      const R = this.R, W2 = window.innerWidth, H2 = window.innerHeight;
      // direction relative to camera yaw
      const dx = pos[0] - this.me.x, dz = pos[2] - this.me.z;
      const ang = Math.atan2(dx, dz) - this.cam.yaw;
      const sx = -Math.sin(ang), sy = -Math.cos(ang);
      const r = Math.min(W2, H2) * 0.42;
      const x = W2 / 2 + sx * r, y = H2 / 2 + sy * r;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(sy, sx));
      ctx.fillStyle = color; ctx.strokeStyle = '#120a10'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -11); ctx.lineTo(-5, 0); ctx.lineTo(-10, 11); ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.restore();
      ctx.font = '900 12px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#120a10';
      const m = Math.round(Math.hypot(dx, dz)) + 'm';
      ctx.strokeText(label + ' ' + m, x, y + 26); ctx.fillStyle = color; ctx.fillText(label + ' ' + m, x, y + 26);
    }

    /* ---------------- minimap ---------------- */
    buildMinimap() {
      const W = this.W, n = 120, c = document.createElement('canvas');
      c.width = n; c.height = n;
      const g = c.getContext('2d'), img = g.createImageData(n, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = -W.half + (i / n) * W.half * 2, z = -W.half + (j / n) * W.half * 2, h = W.height(x, z);
        let col = h < -0.3 ? [24, 72, 90] : h < 0.6 ? [90, 80, 62] : h > 14 ? [70, 70, 80] : [34 + h * 3, 62 + h * 3, 44 + h * 2];
        const o = (j * n + i) * 4; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      for (const p of W.props) if (p.t === 'house') { g.fillStyle = '#c08040'; g.fillRect(((p.x + W.half) / (W.half * 2)) * n - 1.5, ((p.z + W.half) / (W.half * 2)) * n - 1.5, 3, 3); }
      this.mmBg = c;
    }
    drawMinimap() {
      const cv = $('#minimap'), g = cv.getContext('2d'), S = cv.width, W = this.W;
      const tx = (x) => ((x + W.half) / (W.half * 2)) * S, tz = (z) => ((z + W.half) / (W.half * 2)) * S;
      g.imageSmoothingEnabled = false;
      g.drawImage(this.mmBg, 0, 0, S, S);
      const t = this.time;
      const order = { chest: 0, shrine: 1, merchant: 2, statue: 2, challenge: 2, portal: 3, exit: 3 };
      const list = [...this.inter.values()].filter((o) => (!o.used || o.k === 'exit') && !o.gone && order[o.k] !== undefined).sort((a, b) => order[a.k] - order[b.k]);
      for (const o of list) {
        const kind = o.k === 'chest' && !o.price ? 'freechest' : o.k;
        const big = o.k === 'portal' || o.k === 'exit';
        const pulse = big ? 1 + 0.15 * Math.sin(t * 5) : 1;
        HB.MapIcons.draw(g, kind, tx(o.x), tz(o.z), (big ? 17 : o.k === 'chest' ? 11 : 13) * pulse);
      }
      if (this.bossPos) HB.MapIcons.draw(g, 'boss', tx(this.bossPos[0]), tz(this.bossPos[2]), 16 + Math.sin(t * 6) * 2);
      if (this.partner && this.partner.dn && this.partnerPos) HB.MapIcons.draw(g, 'revive', tx(this.partnerPos[0]), tz(this.partnerPos[2]) - 10, 12);
      const arrow = (x, z, yaw, col) => {
        g.save(); g.translate(tx(x), tz(z)); g.rotate(-yaw + Math.PI);
        g.fillStyle = col; g.strokeStyle = '#120a10'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.stroke(); g.fill(); g.restore();
      };
      if (this.partnerPos && this.partner) arrow(this.partnerPos[0], this.partnerPos[2], this.partner.yaw, '#7fd4ff');
      // camera view cone
      g.save(); g.translate(tx(this.me.x), tz(this.me.z)); g.rotate(-this.cam.yaw + Math.PI);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(-18, -30); g.lineTo(18, -30); g.closePath(); g.fill(); g.restore();
      arrow(this.me.x, this.me.z, this.me.yaw, '#ffffff');
    }

    /* ---------------- HUD ---------------- */
    hud(dt) {
      const s = this.latest, me = this.meS;
      if (!s || !me) return;
      const hc = this.hc;
      const set = (id, k, v, fn) => { if (hc[k] !== v) { hc[k] = v; fn($(id), v); } };
      set('#hpfill', 'hp', me.hp + '/' + me.mhp, (el) => { el.style.width = clamp((me.hp / me.mhp) * 100, 0, 100) + '%'; $('#hptext').textContent = Math.max(0, me.hp) + ' / ' + me.mhp; });
      set('#xpfill', 'xp', s.xp + '/' + s.xn, (el) => { el.style.width = clamp((s.xp / s.xn) * 100, 0, 100) + '%'; });
      set('#lvl', 'lv', s.lv, (el, v) => { el.textContent = 'LV ' + v; });
      const T = Math.floor(s.st), rem = D.RUN_TIME - T;
      const tstr = rem > 0 ? String(Math.floor(rem / 60)).padStart(2, '0') + ':' + String(rem % 60).padStart(2, '0') : '+' + String(Math.floor(-rem / 60)).padStart(2, '0') + ':' + String(-rem % 60).padStart(2, '0');
      set('#timer', 'tm', tstr, (el, v) => { el.textContent = v; el.classList.toggle('late', rem <= 60); });
      set('#gold', 'gd', me.gold, (el, v) => { el.textContent = v; });
      set('#kills', 'kl', s.kills, (el, v) => { el.textContent = v; });
      set('#scoreval', 'scv', s.sc || 0, (el, v) => {
        el.textContent = Math.round(v).toLocaleString();
        if (v - (this.lastSc || 0) >= 1000) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
        this.lastSc = v;
      });
      const helpRevive = !!(this.partner && this.partner.dn && !me.dn && !this.ended);
      $('#revtip').classList.toggle('on', helpRevive);
      if (helpRevive) {
        set('#revtiptxt', 'rvt', this.partner.name, (el, v) => { el.textContent = 'Stand in the green ring to revive ' + v + '. If you fall too, the run ends.'; });
        $('#revtipfill').style.width = Math.round(this.partner.rv * 100) + '%';
      }
      const sig = JSON.stringify(me.w) + JSON.stringify(me.tm);
      set('#slots', 'sl', sig, (el) => { el.innerHTML = UI.slots(me); });
      const isig = JSON.stringify(me.it);
      set('#items', 'it', isig, (el) => {
        const before = this.itemCounts || {};
        el.innerHTML = UI.items(me);
        const now = {};
        for (const [id, n] of me.it || []) { now[id] = n; if (this.itemCounts && (before[id] || 0) < n) { const d = el.querySelector('[data-id="' + id + '"]'); if (d) d.classList.add('new'); } }
        this.itemCounts = now;
      });
      const C = D.CHARS[me.ch];
      set('#skname', 'skn', C.skill.name, (el, v) => { el.textContent = v; });
      const cdf = me.sk > 0 ? me.sk / me.skm : 0;
      set('#skcd', 'skc', Math.round(cdf * 50), (el) => { el.style.height = cdf * 100 + '%'; $('#skill').classList.toggle('ready', cdf <= 0); $('#sktime').textContent = me.sk > 0 ? Math.ceil(me.sk) : ''; });
      const bsig = (me.bf || []).map((b) => b[0] + Math.ceil(b[1])).join(',');
      set('#buffs', 'bf', bsig, (el) => { el.innerHTML = (me.bf || []).map(([k, v]) => `<span class="buff b-${k}">${{ shield: 'AZIMAT', rage: 'KOPI KAW', amuk: 'AMUK!' }[k] || k} ${Math.ceil(v)}s</span>`).join(''); });
      // partner
      const pt = this.partner;
      $('#partner').classList.toggle('on', !!pt);
      if (pt) {
        // unit frame: diamond portrait, name, red HP bar (+ damage trail), blue skill-charge bar, level badge
        const pf = $('#partner');
        set('#pf-name', 'pfn', pt.name, (el, v) => { el.textContent = v; });
        set('#pf-hero', 'pfh', pt.ch, (el, v) => { el.textContent = D.CHARS[v].name; const u = HB.Portraits.url(v); const img = $('#pf-img'); if (u) img.src = u; pf.classList.toggle('noimg', !u); });
        const frac = pt.dn ? clamp(pt.rv, 0, 1) : clamp(pt.hp / pt.mhp, 0, 1);
        set('#pf-fill', 'pfhp', pt.dn + ':' + (pt.dn ? Math.round(pt.rv * 100) : pt.hp + '/' + pt.mhp), (el) => {
          el.style.width = frac * 100 + '%';
          if (pt.dn) { $('#pf-ghost').style.width = '0%'; $('#pf-hptxt').textContent = 'TOLONG! ' + Math.round(pt.rv * 100) + '%'; }
          else {
            $('#pf-ghost').style.width = frac * 100 + '%';
            $('#pf-hptxt').textContent = Math.max(0, pt.hp) + '/' + pt.mhp;
            if (this.pfLast !== undefined && frac < this.pfLast - 0.001) { pf.classList.remove('hit'); void pf.offsetWidth; pf.classList.add('hit'); }
          }
          this.pfLast = pt.dn ? 0 : frac;
        });
        const skf = pt.sk > 0 ? clamp(1 - pt.sk / pt.skm, 0, 1) : 1;
        set('#pf-skfill', 'pfsk', Math.round(skf * 60), (el) => { el.style.width = skf * 100 + '%'; pf.classList.toggle('skready', skf >= 1); });
        set('#pf-lv', 'pflv', s.lv, (el, v) => { el.textContent = v; });
        set('#pf-xp', 'pfxp', Math.round((s.xp / s.xn) * 60), (el) => { el.style.width = clamp((s.xp / s.xn) * 100, 0, 100) + '%'; });
        const state = pt.away ? 'TERPUTUS' : pt.dn ? 'TUMBANG' : pt.esc ? 'KELUAR' : pt.pick ? (pt.kebal > 0 ? 'MEMILIH · KEBAL ' + Math.ceil(pt.kebal) + 's' : 'MEMILIH · TIDAK KEBAL') : '';
        set('#pf-state', 'pfst', state, (el, v) => { el.textContent = v; });
        pf.classList.toggle('down', !!pt.dn);
        pf.classList.toggle('low', !pt.dn && pt.hp / pt.mhp < 0.3);
        pf.classList.toggle('pick', !!pt.pick && !pt.dn);
      }
      // boss
      const b = s.boss;
      $('#bossbar').classList.toggle('on', !!b);
      if (b) set('#bossfill', 'boss', b.name + b.hp, (el) => { el.style.width = clamp((b.hp / b.mhp) * 100, 0, 100) + '%'; $('#bossname').textContent = b.name; });
      // interaction prompt
      const o = this.nearestInter();
      let pr = '';
      if (o && !this.ended && !this.choiceCid) { // no prompt while a card screen is open
        if (o.k === 'chest') pr = o.price ? `Buka Peti Harta — ${me.chp} emas` : 'Buka Peti Harta — PERCUMA';
        else if (o.k === 'merchant') pr = 'Berniaga dengan Pak Saudagar';
        else if (o.k === 'statue') pr = 'Sembah Patung Gergasi (free upgrade)';
        else if (o.k === 'challenge') pr = 'Mulakan Gelanggang Silat (elite fight → free chest)';
        else if (o.k === 'portal') pr = 'Seru SANG KELEMBAI (start the boss fight)';
      }
      set('#prompt', 'pr', pr, (el, v) => { el.innerHTML = v ? `<kbd>F</kbd> ${UI.esc(v)}` : ''; el.classList.toggle('on', !!v); });
      // Kebal countdown (co-op: the world keeps moving while you pick a card)
      const kb = $('#kebal');
      const showK = !!(me.pick && me.choice && this.choiceCid > 0 && !this.solo);
      kb.classList.toggle('on', showK);
      $('#choice').classList.toggle('coop', !this.solo);
      if (showK) {
        const left = Math.max(0, me.kebal - (performance.now() / 1000 - (this.snapRT || 0)));
        const safe = left > 0.05;
        kb.classList.toggle('gone', !safe);
        set('#kebaltxt', 'kbt', safe ? 'KEBAL ' + left.toFixed(1) + 's' : 'TIDAK KEBAL!', (el, v) => { el.textContent = v; });
        $('#kebalfill').style.width = (left / D.KEBAL) * 100 + '%';
        if (this.kebalRenewT > 0) this.kebalRenewT -= dt;
        const sub = !safe ? 2 : this.kebalRenewT > 0 ? 1 : 0;
        set('#kebalsub', 'kbs', sub, (el, v) => { el.textContent = v === 1 ? 'Kad seterusnya — Kebal diperbaharui +' + D.KEBAL_STACK + 's · next card, immunity renewed' : v === 0 ? "The fight goes on — you can't be hurt while you choose." : 'Your immunity ran out — pick fast, enemies can hit you!'; });
      }
      this.hudT -= dt;
      if (this.hudT <= 0) { this.hudT = 0.1; this.drawMinimap(); if ($('#statspanel').classList.contains('on')) $('#statspanel').innerHTML = UI.statsPanel(me); }
    }
  }

  HB.ClientGame = ClientGame;
})();
