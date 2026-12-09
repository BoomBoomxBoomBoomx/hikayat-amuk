/* HIKAYAT AMUK — connections: WebSocket to a LAN host, or an in-browser solo host */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});

  class WSConn {
    constructor(url, onmsg, onclose, onopen) {
      this.url = url; this.rtt = 0; this.rttN = 0;
      this.ws = new WebSocket(url);
      this.ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (er) { return; }
        if (m.t === 'pong') { // round-trip time to the server, smoothed
          const r = performance.now() - m.c;
          if (r >= 0 && r < 5000) { this.rtt = this.rttN ? this.rtt * 0.7 + r * 0.3 : r; this.rttN++; }
          return;
        }
        onmsg(m);
      };
      this.ws.onclose = () => { this.open = false; clearInterval(this.pingT); onclose && onclose(); };
      this.ws.onerror = () => {};
      this.ws.onopen = () => {
        this.open = true; this.everOpen = true;
        this.ping(); this.pingT = setInterval(() => this.ping(), 2000);
        onopen && onopen();
      };
      this.solo = false;
    }
    ping() { this.send({ t: 'ping', c: performance.now() }); }
    send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
    close() { clearInterval(this.pingT); try { this.ws.close(); } catch (e) { /* ignore */ } }
  }

  // Runs a Room + Sim inside this tab (no network) — used for solo play
  class LocalHost {
    constructor(onmsg) {
      this.onmsg = onmsg; this.q = []; this.solo = true; this.open = true; this.name = 'Pemain';
      this.room = new HB.Room(1, 'Solo', (pid, o) => this.push(o), (o) => this.push(o));
      this.room.solo = true;
      this.last = performance.now();
      this.timer = setInterval(() => this.tick(), 1000 / 30);
    }
    push(o) {
      this.q.push(o);
      if (!this.sched) {
        this.sched = true;
        Promise.resolve().then(() => {
          this.sched = false;
          const q = this.q; this.q = [];
          for (const m of q) this.onmsg(m);
        });
      }
    }
    send(m) {
      if (!m) return;
      if (m.t === 'hello') { this.name = m.name || 'Pemain'; this.push({ t: 'welcome', pid: 1, solo: true }); return; }
      if (m.t === 'create') { if (!this.room.members.length) this.room.add(1, this.name); else this.room.sendLobby(); return; }
      if (m.t === 'leave') { this.close(); return; }
      this.room.handle(1, m);
    }
    tick() {
      const n = performance.now();
      const dt = Math.min(0.1, (n - this.last) / 1000);
      this.last = n;
      try { this.room.tick(dt, n / 1000); } catch (e) { console.error(e); }
    }
    close() { clearInterval(this.timer); this.open = false; }
  }

  HB.Net = { WSConn, LocalHost };
})();
