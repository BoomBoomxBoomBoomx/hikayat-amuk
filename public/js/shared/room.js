/* HIKAYAT AMUK — a lobby room (max 2 players). Used by the LAN server and by the in-browser solo host. */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = HB.Data;

  class Room {
    // out(pid, msgObj) sends to one member; outAll(msgObj) sends to every member
    constructor(id, name, out, outAll) {
      this.id = id; this.name = String(name || 'Lobby').slice(0, 24);
      this.out = out; this.outAll = outAll;
      this.members = []; // {pid, name, char, ready}
      this.host = 0;
      this.state = 'lobby'; // lobby | game | ended
      this.sim = null; this.nt = 0;
      this.solo = false;
      this.locked = false;   // lobby has a password (checked by the server)
      this.snapEvery = 1;    // send a snapshot every N ticks (online server uses 2 → 15 Hz)
      this.tickN = 0; this.evAll = []; this.evPriv = new Map();
      this.onEnd = null;     // callback(room, sim) when a run finishes (leaderboard)
      this.reported = false;
    }
    get max() { return this.solo ? 1 : D.MAX_PLAYERS; }
    get full() { return this.members.length >= this.max; }
    info() { return { id: this.id, name: this.name, n: this.members.length, max: this.max, state: this.state, lock: this.locked, host: (this.members.find((m) => m.pid === this.host) || {}).name || '' }; }

    add(pid, name) {
      if (this.full) return 'Lobby is full (' + this.max + '/' + this.max + ')';
      if (this.state !== 'lobby') return 'Game already in progress';
      const used = new Set(this.members.map((m) => m.char));
      const char = D.CHAR_IDS.find((c) => !used.has(c)) || D.CHAR_IDS[0];
      this.members.push({ pid, name: String(name || 'Pemain').slice(0, 16), char, ready: false });
      if (!this.host) this.host = pid;
      this.sendLobby();
      return null;
    }

    remove(pid) {
      this.members = this.members.filter((m) => m.pid !== pid);
      if (this.host === pid) this.host = this.members.length ? this.members[0].pid : 0;
      if (this.sim) this.sim.removePlayer(pid);
      if (!this.members.length) { this.sim = null; this.state = 'lobby'; return; }
      if (this.state === 'game' && this.sim && !this.sim.plist.length) { this.sim = null; this.state = 'lobby'; }
      if (this.state !== 'game') this.sendLobby();
    }

    // A member's connection dropped during a run: keep their seat so they can come back.
    away(pid) {
      const me = this.members.find((m) => m.pid === pid);
      if (!me || this.state !== 'game' || !this.sim || this.sim.phase === 'won' || this.sim.phase === 'lost') return false;
      me.away = true;
      if (this.members.some((m) => !m.away)) this.sim.suspendPlayer(pid); // partner keeps playing
      else this.sim.userPause = true; // nobody left connected: freeze the run until someone returns
      return true;
    }
    back(pid) {
      const me = this.members.find((m) => m.pid === pid);
      if (!me || !me.away || this.state !== 'game' || !this.sim) return false;
      me.away = false;
      this.sim.resumePlayer(pid);
      this.sim.userPause = this.solo; // solo comes back paused; the player resumes from the menu
      for (const m of this.members) if (m.away) this.sim.suspendPlayer(m.pid);
      this.out(pid, { t: 'start', you: pid, init: this.sim.initData(), solo: this.solo, resumed: true });
      return true;
    }

    sendLobby() {
      this.outAll({ t: 'lobby', room: { id: this.id, name: this.name, host: this.host, state: this.state, solo: this.solo, lock: this.locked, members: this.members.map((m) => Object.assign({}, m)) } });
    }

    handle(pid, m) {
      const me = this.members.find((x) => x.pid === pid);
      if (!me) return;
      switch (m.t) {
        case 'char':
          if (this.state === 'lobby' && D.CHARS[m.c]) { me.char = m.c; me.ready = false; this.sendLobby(); }
          break;
        case 'ready':
          if (this.state === 'lobby') { me.ready = !!m.v; this.sendLobby(); }
          break;
        case 'start':
          if (this.state !== 'lobby' || pid !== this.host) return;
          if (this.members.some((x) => x.pid !== this.host && !x.ready)) { this.out(pid, { t: 'err', msg: 'Waiting for your partner to press READY.' }); return; }
          this.startGame();
          break;
        case 'st':
          if (this.sim && this.state === 'game') this.sim.setState(pid, m.s);
          break;
        case 'act':
          if (this.sim && this.state === 'game') this.sim.action(pid, m.a);
          break;
        case 'pause':
          if (this.sim && this.solo) this.sim.userPause = !!m.v;
          break;
        case 'back':
          if (this.state === 'ended' || (this.state === 'game' && this.sim && (this.sim.phase === 'won' || this.sim.phase === 'lost'))) {
            this.state = 'lobby'; this.sim = null;
            for (const x of this.members) x.ready = false;
            this.sendLobby();
          } else if (this.solo) {
            this.state = 'lobby'; this.sim = null; this.sendLobby();
          }
          break;
      }
    }

    startGame() {
      const seed = (Math.random() * 1e9) | 0;
      this.sim = new HB.Sim(seed, this.members.length);
      for (const x of this.members) this.sim.addPlayer(x.pid, x.name, x.char);
      this.state = 'game';
      this.reported = false; this.tickN = 0; this.evAll = []; this.evPriv = new Map();
      const init = this.sim.initData();
      for (const x of this.members) this.out(x.pid, { t: 'start', you: x.pid, init, solo: this.solo });
    }

    // called by the host loop; nt = host wall clock in seconds
    tick(dt, nt) {
      if (this.state !== 'game' || !this.sim) return;
      const sim = this.sim;
      sim.tick(dt);
      // batch events between snapshots so each update is one compact burst
      const ev = sim.drain();
      for (const e of ev.all) this.evAll.push(e);
      for (const [pid, l] of ev.priv) { if (!this.evPriv.has(pid)) this.evPriv.set(pid, []); for (const e of l) this.evPriv.get(pid).push(e); }
      const over = sim.phase === 'won' || sim.phase === 'lost';
      if (++this.tickN % this.snapEvery === 0 || over) {
        if (this.evAll.length) this.outAll({ t: 'ev', l: this.evAll });
        for (const [pid, l] of this.evPriv) this.out(pid, { t: 'ev', l });
        this.evAll = []; this.evPriv = new Map();
        this.outAll(sim.snapshot(nt));
      }
      if (over) {
        this.state = 'ended';
        if (!this.reported) { this.reported = true; if (this.onEnd) { try { this.onEnd(this, sim); } catch (e) { console.error(e); } } }
      }
    }
  }

  HB.Room = Room;
})();
