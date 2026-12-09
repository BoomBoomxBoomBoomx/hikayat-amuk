/* HIKAYAT AMUK — app shell: menus, lobby, input, main loop */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = HB.Data, UI = HB.UI, M = HB.M;
  const $ = (s) => document.querySelector(s);

  const DEFAULTS = { pixel: 3, wobble: true, dither: true, sens: 1, invertY: false, master: 0.7, music: 0.45, sfx: 0.8, name: '', host: '' };
  function loadSettings() { try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('hikayat-amuk') || '{}')); } catch (e) { return Object.assign({}, DEFAULTS); } }
  function saveSettings(s) { try { localStorage.setItem('hikayat-amuk', JSON.stringify(s)); } catch (e) { /* storage unavailable */ } }

  const App = {
    init() {
      HB.app = this;
      this.canvas = $('#gl'); this.ov = $('#ov'); this.ctx = this.ov.getContext('2d');
      try { this.R = new HB.Renderer(this.canvas); }
      catch (e) { $('#nogl').classList.add('on'); $('#nogl p').textContent = String(e.message || e); return; }
      this.S = loadSettings();
      this.audio = new HB.Audio();
      this.applySettings();
      this.models = HB.Models.build(this.R);
      try { HB.Portraits.make(); } catch (e) { console.warn('portraits', e); }
      this.worlds = new Map();
      this.keys = {};
      this.conn = null; this.game = null; this.lobby = null; this.pid = 0; this.modal = false; this.paused = false;
      this.menuSeed = (Math.random() * 1e9) | 0;
      this.menuWorld = this.getWorld(this.menuSeed);
      this.menuT = 0;
      this.bindInput();
      this.bindMenus();
      $('#pname-in').value = this.S.name || '';
      UI.show('title');
      this.detectHost();
      this.last = performance.now();
      requestAnimationFrame((t) => this.loop(t));
      $('#loading').classList.add('gone');
    },

    applySettings() {
      const S = this.S;
      this.R.pixel = S.pixel; this.R.snap = S.wobble; this.R.dither = S.dither;
      this.audio.vol.master = S.master; this.audio.vol.music = S.music; this.audio.vol.sfx = S.sfx; this.audio.applyVol();
    },

    getWorld(seed) {
      if (this.worlds.has(seed)) return this.worlds.get(seed);
      const world = new HB.World(seed);
      const w = { world, terrain: this.R.mesh(HB.Models.terrainGeo(world)), props: this.R.mesh(HB.Models.propsGeo(world)), water: this.R.mesh(HB.Models.waterGeo(world)) };
      this.worlds.set(seed, w);
      // keep at most 2 worlds in memory (menu + current)
      for (const k of this.worlds.keys()) {
        if (this.worlds.size <= 2) break;
        if (k !== seed && k !== this.menuSeed) {
          const old = this.worlds.get(k), gl = this.R.gl;
          for (const m of [old.terrain, old.props, old.water]) gl.deleteVertexArray(m.vao);
          this.worlds.delete(k);
        }
      }
      return w;
    },

    async detectHost() {
      this.hosted = false; this.online = false; this.lb = null; this.lbTab = this.lbTab || 'solo';
      if (location.protocol === 'http:' || location.protocol === 'https:') {
        try {
          const r = await fetch('/api/info', { cache: 'no-store' });
          const j = await r.json();
          if (j && j.game === 'hikayat-amuk') { this.hosted = true; this.info = j; this.online = !!j.online; }
        } catch (e) { /* not served by a game server */ }
      }
      this.region = this.online ? (this.info.regionLabel || 'Online') : 'LAN';
      const b = $('#b-lan');
      b.innerHTML = this.online ? 'Main Online <small>co-op · 2 pemain</small>'
        : this.hosted ? 'Main LAN <small>co-op · 2 pemain</small>' : 'Main Bersama <small>online / LAN · 2 pemain</small>';
      $('#lanhint').textContent = this.online ? 'Pelayan ' + this.region + ' · menyemak ping…'
        : this.hosted ? 'Host found on this network — up to 2 players per lobby.' : 'Offline copy — co-op and the leaderboard need the game server.';
      this.renderLB();
      if (this.hosted) { this.loadLB(); this.httpPing(); }
    },
    // rough ping from the title screen (best of 3 tiny requests)
    async httpPing() {
      let best = 1e9;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        try { await fetch('/healthz?' + Math.random(), { cache: 'no-store' }); best = Math.min(best, performance.now() - t0); } catch (e) { return; }
      }
      this.titlePing = Math.round(best);
      if (this.online) $('#lanhint').innerHTML = '<span class="pingdot ' + this.pingClass(best) + '"></span>Pelayan ' + UI.esc(this.region) + ' · ping ' + this.titlePing + ' ms';
      this.renderLB();
    },
    pingClass(ms) { return ms < 70 ? 'good' : ms < 140 ? 'ok' : 'bad'; },
    async loadLB() {
      if (!this.hosted) return;
      try { const r = await fetch('/api/leaderboard', { cache: 'no-store' }); this.lb = await r.json(); } catch (e) { /* keep old */ }
      this.renderLB();
    },
    renderLB() {
      const list = $('#lblist'), srv = $('#lbsrv'), mine = $('#lbme');
      if (!list) return;
      document.querySelectorAll('.lbtab').forEach((t) => { t.classList.toggle('on', t.dataset.m === this.lbTab); t.setAttribute('aria-selected', t.dataset.m === this.lbTab); });
      let best = 0;
      try { best = +localStorage.getItem('hikayat-amuk-best-' + (this.lbTab === 'solo' ? 'solo' : 'coop')) || 0; } catch (e) { /* storage unavailable */ }
      mine.innerHTML = 'Rekod anda · Your best: <b>' + best.toLocaleString() + '</b>';
      $('#lbpanel').classList.toggle('offline', !this.hosted);
      if (!this.hosted) {
        srv.innerHTML = '<span class="pingdot off"></span>Offline';
        list.innerHTML = '<li class="lbempty">Papan juara memerlukan pelayan permainan.<small>Open the online server link to compete for a spot.</small></li>';
        return;
      }
      srv.innerHTML = this.online
        ? '<span class="pingdot ' + (this.titlePing ? this.pingClass(this.titlePing) : 'ok') + '"></span>Pelayan ' + UI.esc(this.region) + (this.titlePing ? ' · ' + this.titlePing + ' ms' : '')
        : '<span class="pingdot good"></span>Pelayan LAN ini · this host';
      const rows = (this.lb && this.lb[this.lbTab]) || [];
      if (!rows.length) { list.innerHTML = '<li class="lbempty">' + (this.lb ? 'Belum ada rekod — jadilah yang pertama!<small>No runs yet — be the first.</small>' : 'Memuatkan…') + '</li>'; return; }
      const fmtT = (t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
      list.innerHTML = rows.slice(0, 10).map((e, i) => {
        const pors = e.p.map((p) => `<img src="${HB.Portraits.url(p.c) || ''}" alt="" title="${UI.esc(D.CHARS[p.c] ? D.CHARS[p.c].name : '')}">`).join('');
        const names = e.p.map((p) => UI.esc(p.n)).join(' &amp; ');
        return `<li class="${i < 3 ? 'top r' + (i + 1) : ''}"><span class="rk">${i + 1}</span><span class="pp n${e.p.length}">${pors}</span>
          <span class="nm"><b>${names}</b><small class="${e.w ? 'won' : ''}">${e.w ? 'MENANG' : 'TUMBANG'} · ${fmtT(e.t)} · LV ${e.lv}</small></span><span class="sc">${e.s.toLocaleString()}</span></li>`;
      }).join('');
    },

    /* ---------------- connections ---------------- */
    send(o) { if (this.conn) this.conn.send(o); },
    name() { const n = ($('#pname-in').value || '').trim().slice(0, 16) || 'Wira' + Math.floor(Math.random() * 90 + 10); this.S.name = n; saveSettings(this.S); return n; },

    // On a game server, solo runs on the server too, so the score can go on the leaderboard.
    startSolo() {
      this.audio.init(); this.audio.startMusic('menu');
      this.closeConn();
      if (this.hosted) {
        this.pendingSolo = true;
        this.connect(location.host, true);
        clearTimeout(this.soloFallT);
        this.soloFallT = setTimeout(() => { if (this.pendingSolo) this.localSolo(true); }, 5000);
        return;
      }
      this.localSolo(false);
    },
    localSolo(fallback) {
      this.pendingSolo = false; clearTimeout(this.soloFallT);
      this.closeConn();
      this.conn = new HB.Net.LocalHost((m) => this.onMsg(m));
      this.send({ t: 'hello', name: this.name() });
      if (fallback) UI.toast('Server unreachable — playing offline (score won\'t reach the leaderboard)', '#ffb070');
    },
    isSolo() { return !!((this.conn && this.conn.solo) || (this.lobby && this.lobby.solo)); },

    openLan() {
      this.audio.init(); this.audio.startMusic('menu');
      UI.show('lan');
      this.renderRooms([]);
      $('#lantitle').innerHTML = (this.online ? 'Main Online' : this.hosted ? 'Main LAN' : 'Main Bersama') + ' <small>Co-op · maksimum 2 pemain setiap lobi · kata laluan pilihan</small>';
      if (this.conn && !this.conn.solo && this.conn.open && !(this.lobby && this.lobby.solo)) { this.send({ t: 'list' }); return; }
      this.closeConn();
      if (this.hosted) this.connect(location.host);
      else { $('#lanaddr').classList.add('on'); $('#hostin').value = this.S.host || ''; $('#lanstatus').textContent = 'Enter the game server address (online server or LAN host).'; }
    },
    // "game.example.com" → wss://game.example.com/ws ; "192.168.1.5" → ws://192.168.1.5:7777/ws
    wsURL(addr, same) {
      if (same) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
      let a = String(addr || '').trim(), sec = null;
      const sm = a.match(/^(https?|wss?):\/\//i);
      if (sm) { sec = /^(https|wss)$/i.test(sm[1]); a = a.slice(sm[0].length); }
      a = a.replace(/\/.*$/, '');
      if (!a) return '';
      const hasPort = /:\d+$/.test(a), host = a.replace(/:\d+$/, '');
      const isIP = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === 'localhost' || !host.includes('.');
      if (sec === null) sec = !isIP && !hasPort; // a domain name → secure online server
      if (!hasPort && !sec) a += ':7777';
      return (sec ? 'wss://' : 'ws://') + a + '/ws';
    },

    connect(addr, quiet) {
      const same = this.hosted && addr === location.host;
      const url = this.wsURL(addr, same);
      if (!url) return;
      if (!same) { this.S.host = String(addr).trim(); saveSettings(this.S); }
      const label = same ? (this.online ? 'pelayan ' + this.region : location.host) : url.replace(/^wss?:\/\//, '').replace(/\/ws$/, '');
      if (!quiet) $('#lanstatus').textContent = 'Menyambung ke ' + label + ' …';
      let ws;
      try {
        ws = new HB.Net.WSConn(url, (m) => { if (this.conn === ws) this.onMsg(m); }, () => this.onClose(ws), () => {
          if (this.conn !== ws) return;
          this.send({ t: 'hello', name: this.name() });
          this.connLabel = label;
          if (!quiet) { $('#lanstatus').innerHTML = '<span class="pingdot good"></span>Disambung · Connected to ' + UI.esc(label); $('#lanaddr').classList.remove('on'); }
        });
      } catch (e) { $('#lanstatus').textContent = 'Could not connect: ' + e.message; if (this.pendingSolo) this.localSolo(true); return; }
      this.conn = ws;
    },

    /* ---------------- reconnect after a dropped connection (mid-run) ---------------- */
    startReconnect(url) {
      this.reconn = { url, t0: performance.now(), tries: 0 };
      this.modal = true; // blocks game input and keeps the pause menu from popping up behind the overlay
      if (document.pointerLockElement) document.exitPointerLock();
      $('#pause').classList.remove('on'); this.paused = false;
      $('#clickplay').classList.remove('on');
      $('#reconn').classList.add('on');
      this.reconnTick();
      this.reconnAttempt();
    },
    reconnTick() {
      const R = this.reconn;
      if (!R) return;
      const left = Math.max(0, 40 - (performance.now() - R.t0) / 1000);
      $('#reconnfill').style.width = (left / 40) * 100 + '%';
      $('#reconntxt').textContent = 'Cubaan ' + (R.tries || 1) + ' · attempt ' + (R.tries || 1) + ' · ' + Math.ceil(left) + 's';
      clearTimeout(R.tickT); R.tickT = setTimeout(() => this.reconnTick(), 250);
    },
    reconnAttempt() {
      const R = this.reconn;
      if (!R) return;
      if (performance.now() - R.t0 > 40000) { this.reconnFail('Could not reconnect to the server.'); return; }
      R.tries++;
      let ws;
      try {
        ws = new HB.Net.WSConn(R.url, (m) => { if (this.conn === ws) this.onMsg(m); }, () => this.onClose(ws), () => {
          if (this.conn === ws) ws.send({ t: 'resume', token: this.resumeToken });
        });
      } catch (e) { this.reconnRetry(); return; }
      this.conn = ws;
    },
    reconnRetry() {
      const R = this.reconn;
      if (!R) return;
      clearTimeout(R.retryT); R.retryT = setTimeout(() => this.reconnAttempt(), 1500);
    },
    reconnDone() {
      const R = this.reconn;
      if (R) { clearTimeout(R.tickT); clearTimeout(R.retryT); }
      this.reconn = null;
      $('#reconn').classList.remove('on');
    },
    reconnFail(msg) {
      this.reconnDone();
      const c = this.conn; this.conn = null;
      if (c) try { c.close(); } catch (e) { /* ignore */ }
      const solo = this.isSolo();
      this.endGame(); this.lobby = null; $('#endscr').classList.remove('on');
      if (solo) { UI.show('title'); this.loadLB(); } else { UI.show('lan'); $('#lanaddr').classList.toggle('on', !this.hosted); $('#lanstatus').textContent = 'Disconnected from the server.'; }
      UI.toast(msg || 'Lost connection to the server', '#ff8080');
    },

    closeConn() {
      if (this.conn) { const c = this.conn; this.conn = null; c.onclose = null; try { c.close(); } catch (e) { /* ignore */ } }
    },

    onClose(c) {
      if (!this.conn || this.conn.solo || (c && c !== this.conn)) return; // an old connection we already replaced
      if (this.reconn) { this.reconnRetry(); return; }
      // dropped in the middle of a run: try to rejoin it instead of ending the game
      if (this.game && !this.game.ended && this.resumeToken && this.conn.everOpen) { this.startReconnect(this.conn.url); return; }
      const neverOpened = !this.conn.everOpen;
      const wasSolo = this.isSolo() || this.pendingSolo;
      this.conn = null;
      if (this.pendingSolo) { this.localSolo(true); return; }
      if (wasSolo) {
        const wasGame = !!this.game;
        this.endGame(); this.lobby = null; $('#endscr').classList.remove('on');
        UI.show('title'); this.loadLB();
        if (wasGame) UI.toast('Lost connection to the server', '#ff8080');
        return;
      }
      if (neverOpened) {
        UI.show('lan'); $('#lanaddr').classList.add('on');
        $('#lanstatus').textContent = 'Could not reach the server. Check the address (an online server like your-app.fly.dev, or a LAN host like 192.168.1.5:7777) and that it is running. Pages opened inside the Claude app cannot connect — open the server address in a normal browser.';
        return;
      }
      const wasGame = !!this.game;
      this.endGame();
      UI.show('lan');
      $('#lanaddr').classList.toggle('on', !this.hosted);
      $('#lanstatus').textContent = 'Disconnected from the server.';
      if (wasGame) UI.toast('Lost connection to the server', '#ff8080');
    },

    onMsg(m) {
      switch (m.t) {
        case 'welcome':
          this.pid = m.pid;
          if (m.token) this.resumeToken = m.token;
          if (m.resumed) { this.reconnDone(); UI.toast('Disambung semula! · Back in the game', '#9fffb0'); break; }
          this.ips = m.ips || []; this.port = m.port;
          if (this.conn && this.conn.solo) this.send({ t: 'create', name: 'Solo' });
          else if (this.pendingSolo) { this.pendingSolo = false; clearTimeout(this.soloFallT); this.send({ t: 'create', solo: true }); }
          break;
        case 'rooms': this.renderRooms(m.l || []); break;
        case 'lb': this.lb = m.lb; this.renderLB(); break;
        case 'rank': {
          const el = $('#erank');
          if (el && m.rank) { el.innerHTML = '<b>#' + m.rank + '</b> di papan juara ' + (m.mode === 'duo' ? 'Duo' : 'Solo') + ' · leaderboard rank'; el.classList.add('on', m.rank <= 3 ? 'top' : 'x'); }
          break;
        }
        case 'lobby':
          this.lobby = m.room;
          this.closePw();
          if (this.game) this.endGame();
          $('#endscr').classList.remove('on');
          this.audio.setMode('menu');
          UI.show('lobby');
          this.renderLobby();
          break;
        case 'err':
          if (m.code === 'resume') { this.reconnFail(m.msg === 'That game has ended.' ? 'Lost connection — that game has ended.' : m.msg); break; }
          if (m.code === 'pw' && $('#pwdlg').classList.contains('on')) { this.pwError(m.msg); break; }
          if (m.code === 'pw' && m.id) { this.askPassword(m.id, '', m.msg); break; }
          UI.toast(m.msg, '#ff9090'); this.audio.play('hurt'); break;
        case 'start':
          if (this.game) this.endGame();
          UI.hideAll();
          this.game = new HB.ClientGame(this, m);
          this.audio.startMusic('calm'); this.audio.setMode('calm');
          this.paused = false; this.modal = false;
          if (m.resumed && m.solo) { this.togglePause(true); break; } // solo run comes back paused
          this.lockPointer();
          setTimeout(() => { if (this.game && !document.pointerLockElement && !this.modal && !this.paused) $('#clickplay').classList.add('on'); }, 400);
          break;
        case 'snap': if (this.game) this.game.onSnap(m); break;
        case 'ev': if (this.game) this.game.onEv(m.l); break;
      }
    },

    endGame() {
      if (this.game) { this.game.destroy(); this.game = null; }
      this.paused = false; this.modal = false;
      $('#pause').classList.remove('on'); $('#clickplay').classList.remove('on'); $('#waitpartner').classList.remove('on');
      this.ctx.clearRect(0, 0, this.ov.width, this.ov.height);
      if (document.pointerLockElement) document.exitPointerLock();
    },

    leave() {
      this.audio.play('select');
      if (this.reconn) this.reconnDone();
      $('#endscr').classList.remove('on');
      this.endGame();
      if (this.isSolo()) { this.closeConn(); this.lobby = null; UI.show('title'); this.audio.setMode('menu'); this.loadLB(); return; }
      if (this.conn) { this.send({ t: 'leave' }); UI.show('lan'); this.lobby = null; this.audio.setMode('menu'); return; }
      UI.show('title');
    },

    /* ---------------- lobby UI ---------------- */
    renderRooms(list) {
      const el = $('#roomlist');
      if (!list.length) { el.innerHTML = '<div class="empty">No lobbies yet — create one and tell your friend to join.</div>'; return; }
      const LOCK = '<svg class="lock" viewBox="0 0 24 24" width="16" height="16" aria-label="Password"><rect x="4" y="10" width="16" height="12" rx="2" fill="#c9a24a" stroke="#000" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#c9a24a" stroke-width="3"/><circle cx="12" cy="16" r="2" fill="#000"/></svg>';
      el.innerHTML = list.map((r) => `<div class="room ${r.lock ? 'locked' : ''}"><div><b>${r.lock ? LOCK : ''}${UI.esc(r.name)}</b><small>Host: ${UI.esc(r.host)} · ${r.state === 'lobby' ? 'menunggu · waiting' : 'sedang main · in game'}${r.lock ? ' · berkata laluan' : ''}</small></div>
        <span class="cnt ${r.n >= r.max ? 'full' : ''}">${r.n}/${r.max}</span>
        <button class="btn" data-id="${r.id}" data-lock="${r.lock ? 1 : 0}" data-name="${UI.esc(r.name)}" ${r.n >= r.max || r.state !== 'lobby' ? 'disabled' : ''}>${r.n >= r.max ? 'PENUH' : 'SERTAI'}</button></div>`).join('');
      el.querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => {
        this.audio.play('select');
        if (b.dataset.lock === '1') this.askPassword(+b.dataset.id, b.dataset.name);
        else this.send({ t: 'join', id: +b.dataset.id });
      }));
    },
    askPassword(id, name, err) {
      this.pwRoom = id;
      if (name) $('#pwname').textContent = name;
      $('#pwin').value = '';
      $('#pwerr').textContent = err && err !== 'This lobby needs a password.' ? err : '';
      $('#pwdlg').classList.add('on');
      setTimeout(() => $('#pwin').focus(), 30);
    },
    submitPw() {
      const pw = $('#pwin').value;
      if (!pw) { this.pwError('Masukkan kata laluan · enter the password'); return; }
      $('#pwerr').textContent = '';
      this.send({ t: 'join', id: this.pwRoom, pw });
    },
    pwError(msg) {
      const e = $('#pwerr'); e.textContent = msg === 'Wrong password.' ? 'Kata laluan salah · Wrong password' : msg;
      const box = $('#pwdlg .panel'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      this.audio.play('hurt'); $('#pwin').select();
    },
    closePw() { $('#pwdlg').classList.remove('on'); this.pwRoom = 0; },

    renderLobby() {
      const L = this.lobby;
      if (!L) return;
      const solo = this.isSolo();
      const me = L.members.find((x) => x.pid === this.pid) || L.members[0];
      const other = L.members.find((x) => x.pid !== this.pid);
      this.myChar = me ? me.char : 'hang_tuah';
      this.otherChar = other ? other.char : null;
      $('#lobbytitle').textContent = solo ? 'Pilih Wira · Choose your hero' : L.name;
      const isHostMe = L.host === this.pid;
      $('#lobbysub').innerHTML = solo ? 'Solo run · 10 minutes · find and slay Sang Kelembai' + (this.conn && !this.conn.solo ? ' · <span class="lbok">skor dikira untuk papan juara</span>' : '')
        : (this.online ? 'Online co-op · pelayan ' + UI.esc(this.region) : 'LAN co-op') + ' · max 2 players'
          + (L.lock ? ' · <span class="lockpill">berkunci' + (isHostMe && this.myPw ? ' · kata laluan: <b>' + UI.esc(this.myPw) + '</b>' : '') + '</span>' : '')
          + (!this.online && this.ips && this.ips.length ? ' · friend joins at http://' + this.ips[0] + ':' + this.port : '');
      const isHost = L.host === this.pid;
      $('#slots-lobby').innerHTML = solo ? '' : [0, 1].map((i) => {
        const x = L.members[i];
        if (!x) return '<div class="pslot empty">Menunggu rakan…<small>Waiting for a friend to join</small></div>';
        return `<div class="pslot ${x.ready || x.pid === L.host ? 'rdy' : ''}"><b>${UI.esc(x.name)}${x.pid === this.pid ? ' (kamu)' : ''}</b><small>${UI.esc(D.CHARS[x.char].name)}</small>
          <span class="badge">${x.pid === L.host ? 'HOST' : x.ready ? 'SEDIA ✓' : 'BELUM SEDIA'}</span></div>`;
      }).join('');
      const taken = {}; if (other) taken[other.char] = other.name;
      UI.charCards($('#cards'), this.myChar, (id) => { this.audio.play('select'); this.send({ t: 'char', c: id }); }, taken);
      UI.charDetail($('#detail'), this.myChar);
      const sb = $('#startbtn');
      if (solo || isHost) {
        sb.textContent = 'MULA! · START';
        const ok = solo || !other || other.ready;
        sb.disabled = !ok;
        sb.title = ok ? '' : 'Your partner must press READY';
        sb.onclick = () => { this.audio.init(); this.audio.play('select'); this.send({ t: 'start' }); };
      } else {
        sb.textContent = me && me.ready ? 'BATAL SEDIA · Unready' : 'SEDIA! · READY';
        sb.disabled = false;
        sb.onclick = () => { this.audio.play('select'); this.send({ t: 'ready', v: !(me && me.ready) }); };
      }
      $('#leavebtn').textContent = solo ? 'Kembali · Back' : 'Keluar Lobi · Leave';
    },

    /* ---------------- input ---------------- */
    bindInput() {
      const K = this.keys;
      const map = { KeyW: 'w', ArrowUp: 'w', KeyS: 's', ArrowDown: 's', KeyA: 'a', ArrowLeft: 'a', KeyD: 'd', ArrowRight: 'd', Space: 'space' };
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
        const g = this.game;
        if (map[e.code]) {
          if (e.code === 'Space') { if (!K.space) K.jumpPressed = true; e.preventDefault(); }
          K[map[e.code]] = true;
        }
        if (!g || this.modal) return; // cards are picked with the mouse only
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') { if (!e.repeat) K.slidePressed = true; }
        if (e.code === 'KeyE' && !e.repeat) g.trySkill();
        if (e.code === 'KeyF' && !e.repeat) g.interact();
        if (e.code === 'Tab') { e.preventDefault(); $('#statspanel').classList.add('on'); }
        if (e.code === 'KeyM' && !e.repeat) $('#mmlegend').classList.toggle('off');
        if (e.code === 'Escape' && !document.pointerLockElement && !this.modal && !g.ended) this.togglePause(!this.paused);
      });
      window.addEventListener('keyup', (e) => {
        if (map[e.code]) K[map[e.code]] = false;
        if (e.code === 'Tab') $('#statspanel').classList.remove('on');
      });
      window.addEventListener('blur', () => { for (const k in K) K[k] = false; });
      const c = this.canvas;
      const onDown = (e) => {
        $('#clickplay').classList.remove('on');
        if (!this.game || this.modal || this.game.ended) return;
        if (this.paused) return;
        if (!document.pointerLockElement) { this.lockPointer(); $('#clickplay').classList.remove('on'); }
        if (e.button === 2) this.game.trySkill();
        this.dragging = true;
      };
      c.addEventListener('mousedown', onDown);
      $('#clickplay').addEventListener('mousedown', (e) => { onDown(e); });
      window.addEventListener('mouseup', () => { this.dragging = false; });
      window.addEventListener('contextmenu', (e) => { if (this.game) e.preventDefault(); });
      window.addEventListener('mousemove', (e) => {
        const g = this.game;
        if (!g || this.modal) return;
        if (document.pointerLockElement || this.dragging) {
          const s = 0.0024 * this.S.sens;
          g.cam.yaw -= e.movementX * s;
          g.cam.pitch = Math.max(-0.25, Math.min(1.25, g.cam.pitch + e.movementY * s * (this.S.invertY ? -1 : 1)));
        }
      });
      window.addEventListener('wheel', (e) => { if (this.game && !this.modal) this.game.cam.dist = Math.max(5, Math.min(16, this.game.cam.dist + Math.sign(e.deltaY) * 0.8)); }, { passive: true });
      document.addEventListener('pointerlockchange', () => {
        // a lock that lands after we left the game (or while a menu is open) is released at once
        if (document.pointerLockElement && (!this.game || this.game.ended || this.paused || this.modal)) { document.exitPointerLock(); return; }
        if (!this.game || this.game.ended) return;
        if (!document.pointerLockElement && !this.modal && !this.paused) this.togglePause(true);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.game && this.isSolo() && !this.paused && !this.game.ended) this.togglePause(true);
      });
      window.addEventListener('resize', () => { this.ov.width = window.innerWidth; this.ov.height = window.innerHeight; });
      this.ov.width = window.innerWidth; this.ov.height = window.innerHeight;
    },

    lockPointer() {
      try {
        const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* pointer lock refused: drag the mouse to look around */ }
    },
    // Choice screens free the cursor so you can click a card; picking one returns to camera mode at once
    openModal() {
      this.modal = true; this.modalAt = performance.now(); $('#clickplay').classList.remove('on');
      if (document.pointerLockElement) document.exitPointerLock();
    },
    closeModal(relock) {
      this.modal = false;
      if (!relock || !this.game || this.paused) return;
      if (!document.pointerLockElement) this.lockPointer(); // runs inside the click/key press, so the browser allows it
      // backup: if the browser refused, one click anywhere brings camera mode back
      setTimeout(() => { if (this.game && !this.modal && !this.paused && !this.game.ended && !document.pointerLockElement) $('#clickplay').classList.add('on'); }, 350);
    },

    togglePause(on) {
      if (!this.game) return;
      this.paused = on;
      $('#pause').classList.toggle('on', on);
      $('#pausenote').textContent = this.isSolo() ? 'Game paused.' : 'Co-op game keeps running while this menu is open!';
      if (this.isSolo()) this.send({ t: 'pause', v: on });
      if (!on) { this.lockPointer(); }
      else if (document.pointerLockElement) document.exitPointerLock();
    },

    /* ---------------- menus ---------------- */
    bindMenus() {
      const click = (sel, fn) => $(sel).addEventListener('click', (e) => { this.audio.init(); this.audio.play('select'); fn(e); });
      click('#b-solo', () => this.startSolo());
      click('#b-lan', () => this.openLan());
      click('#b-how', () => UI.show('howto'));
      click('#b-set', () => { this.setReturn = this.game ? 'pause' : 'title'; this.fillSettings(); UI.show('settings'); });
      click('#how-back', () => UI.show('title'));
      click('#lan-back', () => { this.closeConn(); this.lobby = null; UI.show('title'); this.loadLB(); });
      click('#b-connect', () => this.connect($('#hostin').value));
      click('#b-create', () => {
        if (!this.conn || this.conn.solo || !this.conn.open) { UI.toast('Not connected to a server yet', '#ff9090'); return; }
        this.myPw = ($('#roompw').value || '').trim().slice(0, 32);
        this.send({ t: 'create', name: ($('#roomname').value || '').trim() || this.name() + "'s Kampung", pw: this.myPw });
      });
      click('#b-refresh', () => this.send({ t: 'list' }));
      click('#leavebtn', () => {
        if (this.isSolo()) { this.closeConn(); this.lobby = null; UI.show('title'); this.loadLB(); }
        else { this.send({ t: 'leave' }); this.lobby = null; UI.show('lan'); }
      });
      click('#pw-ok', () => this.submitPw());
      click('#reconn-quit', () => this.reconnFail('Left the game'));
      click('#pw-cancel', () => this.closePw());
      $('#pwin').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.submitPw(); if (e.key === 'Escape') this.closePw(); });
      $('#pw-eye').addEventListener('click', () => { const i = $('#roompw'); i.type = i.type === 'password' ? 'text' : 'password'; $('#pw-eye').classList.toggle('on', i.type === 'text'); });
      document.querySelectorAll('.lbtab').forEach((t) => t.addEventListener('click', () => { this.audio.init(); this.audio.play('select'); this.lbTab = t.dataset.m; this.renderLB(); }));
      click('#p-resume', () => this.togglePause(false));
      click('#p-settings', () => { this.setReturn = 'pause'; this.fillSettings(); $('#pause').classList.remove('on'); UI.show('settings'); });
      click('#p-quit', () => { this.paused = false; $('#pause').classList.remove('on'); if (this.isSolo()) this.send({ t: 'pause', v: false }); this.leave(); });
      click('#set-back', () => {
        this.readSettings();
        if (this.setReturn === 'pause' && this.game) { UI.hideAll(); $('#pause').classList.add('on'); } else UI.show('title');
      });
      $('#hostin').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.connect($('#hostin').value); });
      document.querySelectorAll('.btn').forEach((b) => b.addEventListener('mouseenter', () => this.audio.play('hover')));
    },
    fillSettings() {
      const S = this.S;
      $('#s-pixel').value = S.pixel; $('#s-wobble').checked = S.wobble; $('#s-dither').checked = S.dither;
      $('#s-sens').value = S.sens; $('#s-inv').checked = S.invertY;
      $('#s-master').value = S.master; $('#s-music').value = S.music; $('#s-sfx').value = S.sfx;
    },
    readSettings() {
      const S = this.S;
      S.pixel = +$('#s-pixel').value; S.wobble = $('#s-wobble').checked; S.dither = $('#s-dither').checked;
      S.sens = +$('#s-sens').value; S.invertY = $('#s-inv').checked;
      S.master = +$('#s-master').value; S.music = +$('#s-music').value; S.sfx = +$('#s-sfx').value;
      saveSettings(S); this.applySettings();
    },

    /* ---------------- main loop ---------------- */
    loop(t) {
      const dt = Math.min(0.05, Math.max(0, (t - this.last) / 1000));
      this.last = t;
      try {
        if (this.ov.width !== window.innerWidth) { this.ov.width = window.innerWidth; this.ov.height = window.innerHeight; }
        this.ctx.clearRect(0, 0, this.ov.width, this.ov.height);
        this.pingT = (this.pingT || 0) - dt;
        if (this.pingT <= 0) {
          this.pingT = 0.5;
          const c = this.conn, el = $('#ping');
          const show = !!(this.game && c && !c.solo && c.rttN);
          el.classList.toggle('on', show);
          if (show) { const ms = Math.round(c.rtt); el.className = 'on ' + this.pingClass(ms); el.textContent = ms + ' ms'; el.title = 'Ping to ' + (this.connLabel || 'server'); }
        }
        if (this.game) {
          this.game.update(dt);
          this.game.render(dt);
          this.game.overlay(this.ctx, dt);
          this.game.hud(dt);
        } else this.renderMenu(dt);
        this.audio.update(dt);
      } catch (e) { console.error(e); }
      requestAnimationFrame((tt) => this.loop(tt));
    },

    renderMenu(dt) {
      this.menuT += dt;
      const R = this.R, WM = this.menuWorld, W = WM.world, MD = this.models;
      const sp = W.spawn, t = this.menuT;
      const inLobby = $('#lobby').classList.contains('on');
      let cam;
      if (inLobby) {
        const a = 0.35 + Math.sin(t * 0.25) * 0.15;
        const hx = sp.x, hz = sp.z, hy = W.height(hx, hz);
        const fx = Math.sin(a), fz = Math.cos(a), rx = -Math.cos(a), rz = Math.sin(a);
        const eye = [hx + fx * 6.2 - rx * 1.8, hy + 2.4, hz + fz * 6.2 - rz * 1.8];
        cam = { eye, at: [hx - rx * 1.8 + (this.otherChar ? -rx * 0.9 : 0), hy + 1.3, hz - rz * 1.8], fov: 0.9 };
      } else {
        const a = t * 0.05, r = 21, hy = W.height(sp.x, sp.z);
        const ex = sp.x + Math.cos(a) * r, ez = sp.z + Math.sin(a) * r;
        cam = { eye: [ex, Math.max(W.height(ex, ez) + 4, hy + 11), ez], at: [sp.x, hy + 1.5, sp.z], fov: 1.1 };
      }
      R.time = t;
      const hy0 = W.height(sp.x, sp.z), fl = 0.88 + 0.12 * Math.sin(Math.floor(t * 14) * 1.7);
      const lights = W.props.filter((p) => p.t === 'torch' && Math.hypot(p.x - sp.x, p.z - sp.z) < 12).map((p) => ({ x: p.x, y: p.y + 2.2, z: p.z, r: 11, c: [1.0 * fl, 0.55 * fl, 0.22] }));
      lights.unshift({ x: sp.x, y: hy0 + 2.6, z: sp.z, r: inLobby ? 9 : 16, c: [1.0 * fl, 0.66 * fl, 0.36] });
      R.begin(cam, Object.assign({}, HB.ENV.day, { lights }));
      R.draw(MD.sky, cam.eye[0], 0, cam.eye[2], 0, 1, { unlit: 1, nofog: 1 });
      R.gl.clear(R.gl.DEPTH_BUFFER_BIT);
      R.draw(WM.terrain, 0, 0, 0, 0, 1);
      R.draw(WM.props, 0, 0, 0, 0, 1);
      if (inLobby && this.myChar) {
        const hy = W.height(sp.x, sp.z);
        const a = 0.35 + Math.sin(t * 0.25) * 0.15;
        const yaw = a - 0.45;
        const gfake = { MD, R, time: t };
        HB.ClientGame.prototype.drawHero.call(gfake, this.myChar, sp.x, hy, sp.z, yaw, { grounded: true }, t, 0, 0);
        if (this.otherChar) HB.ClientGame.prototype.drawHero.call(gfake, this.otherChar, sp.x + Math.cos(a) * 2.2, hy, sp.z - Math.sin(a) * 2.2, yaw, { grounded: true }, t + 0.5, 0, 0);
        R.draw(MD.fx.ringThin, sp.x, hy + 0.08, sp.z, t, 1.2, { unlit: 1, alpha: 0.8, tint: HB.Models.hex(D.CHARS[this.myChar].color) });
      } else {
        // a few enemies wander the title screen
        for (let i = 0; i < 9; i++) {
          const type = ['toyol', 'pocong', 'pontianak', 'toyol', 'orang_minyak', 'toyol', 'penanggal', 'jerangkung', 'harimau'][i];
          const ang = t * 0.2 + i * 0.7, r = 9 + (i % 3) * 3;
          const x = sp.x + Math.cos(ang) * r, z = sp.z + Math.sin(ang) * r;
          const d = D.ENEMIES[type];
          R.draw(MD.enemies[type], x, W.groundAt(x, z, 999, 0) + (d.fly || 0), z, -ang, 1, { anim: MD.enemyAnim[type] }, 0, i * 0.7, i === 4 ? 1 : 0);
        }
      }
      R.draw(WM.water, 0, Math.sin(t * 1.3) * 0.05, 0, 0, 1, { alpha: 0.62 });
    },
  };

  window.addEventListener('DOMContentLoaded', () => App.init());
})();
