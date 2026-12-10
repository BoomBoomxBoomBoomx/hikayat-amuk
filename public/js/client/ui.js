/* HIKAYAT AMUK — DOM UI: icons, menus, HUD, choice cards, toasts */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = HB.Data;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- chunky SVG icons ---------------- */
  const O = 'stroke="#1a1020" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke"';
  const ICONS = {
    keris: (c) => `<path ${O} fill="${c}" d="M24 3 L27 9 L22 14 L27 19 L22 24 L27 29 L24 33 L21 29 L19 24 L24 19 L19 14 L24 9 Z"/><rect ${O} x="15" y="33" width="18" height="4" fill="#d4a017"/><rect ${O} x="21" y="37" width="6" height="9" fill="#6a3a1a"/>`,
    dagger: (c) => `<path ${O} fill="${c}" d="M24 3 L29 30 L19 30 Z"/><rect ${O} x="14" y="30" width="20" height="4" fill="#ddd"/><rect ${O} x="21" y="34" width="6" height="11" fill="#3a2010"/>`,
    flower: (c) => [0, 72, 144, 216, 288].map((a) => `<circle ${O} cx="${24 + Math.sin((a * Math.PI) / 180) * 11}" cy="${24 - Math.cos((a * Math.PI) / 180) * 11}" r="8" fill="${c}"/>`).join('') + `<circle ${O} cx="24" cy="24" r="6" fill="#ffe040"/>`,
    rock: (c) => `<path ${O} fill="${c}" d="M8 34 L12 18 L22 10 L36 13 L42 26 L38 38 L20 41 Z"/><path fill="#00000030" d="M22 10 L36 13 L30 24 L18 22 Z"/>`,
    sling: (c) => `<path ${O} fill="none" stroke-width="5" d="M24 44 L24 26 L13 10 M24 26 L35 10"/><path stroke="${c}" stroke-width="5" fill="none" d="M24 44 L24 26 L13 10 M24 26 L35 10"/><path stroke="#d02828" stroke-width="3" fill="none" d="M13 10 Q24 22 35 10"/>`,
    aura: (c) => `<circle ${O} cx="24" cy="24" r="19" fill="none" stroke-width="3"/><circle cx="24" cy="24" r="19" fill="none" stroke="${c}" stroke-width="4"/><circle cx="24" cy="24" r="12" fill="none" stroke="${c}" stroke-width="3" opacity=".7"/><circle ${O} cx="24" cy="24" r="5" fill="${c}"/>`,
    dart: (c) => `<path ${O} stroke-width="5" d="M8 40 L36 12"/><path stroke="${c}" stroke-width="4" d="M8 40 L36 12"/><path ${O} fill="#e8e8e8" d="M36 12 L44 4 L40 16 Z"/><path ${O} fill="#e8e0c0" d="M6 36 L12 42 L4 44 Z"/>`,
    cannon: (c) => `<rect ${O} x="10" y="14" width="30" height="12" rx="3" fill="${c}" transform="rotate(-20 24 20)"/><circle ${O} cx="20" cy="34" r="8" fill="#8a5a30"/><circle cx="20" cy="34" r="3" fill="#3a2010"/>`,
    top: (c) => `<path ${O} fill="${c}" d="M8 20 L40 20 L24 44 Z"/><rect ${O} x="8" y="15" width="32" height="6" fill="#ffd030"/><rect ${O} x="21" y="5" width="6" height="11" fill="#6a4020"/>`,
    kite: (c) => `<path ${O} fill="${c}" d="M24 6 L42 20 L24 26 L6 20 Z"/><path ${O} fill="#ffd040" d="M24 26 L36 30 L24 44 L12 30 Z"/><path stroke="#5a3a20" stroke-width="2" d="M24 6 L24 44"/>`,
    drum: (c) => `<ellipse ${O} cx="24" cy="18" rx="17" ry="7" fill="#f0e0c0"/><path ${O} fill="${c}" d="M7 18 L7 30 Q24 40 41 30 L41 18 Q24 28 7 18 Z"/>`,
    bolt: (c) => `<path ${O} fill="${c}" d="M28 3 L10 27 L22 27 L17 45 L38 18 L25 18 Z"/>`,
    spear: (c) => `<path ${O} stroke-width="5" d="M8 42 L34 16"/><path stroke="#8a5a30" stroke-width="4" d="M8 42 L34 16"/><path ${O} fill="${c}" d="M34 16 L44 4 L30 12 Z M30 12 L36 20 L44 4 Z"/>`,
    flame: (c) => `<path ${O} fill="${c}" d="M24 4 C34 16 40 24 36 34 C33 42 15 43 12 34 C9 26 16 20 18 12 C21 18 24 20 24 4 Z"/><path fill="#ffe080" d="M24 22 C29 28 30 33 27 37 C24 40 20 39 19 35 C18 30 22 28 24 22 Z"/>`,
    book: (c) => `<rect ${O} x="9" y="6" width="30" height="36" rx="2" fill="${c}"/><rect x="9" y="6" width="6" height="36" fill="#00000040"/><rect ${O} x="18" y="14" width="16" height="6" fill="#fff6d0"/><rect x="18" y="34" width="20" height="4" fill="#f4e8c0"/>`,
    boot: (c) => `<path ${O} fill="${c}" d="M14 6 L26 6 L26 28 L40 34 L40 42 L10 42 L10 30 Z"/>`,
    potion: (c) => `<path ${O} fill="${c}" d="M19 4 L29 4 L29 16 L38 30 Q40 44 24 44 Q8 44 10 30 L19 16 Z"/><rect ${O} x="18" y="2" width="12" height="5" fill="#a07040"/>`,
    hat: (c) => `<path ${O} fill="${c}" d="M8 34 L10 14 Q24 8 38 14 L40 34 Z"/><rect x="9" y="28" width="30" height="3" fill="#ffd84a" opacity=".8"/>`,
    cup: (c) => `<path ${O} fill="#f4f0e8" d="M10 12 L34 12 L31 42 L13 42 Z"/><path ${O} fill="none" d="M34 18 Q44 22 33 32"/><rect x="11" y="13" width="22" height="9" fill="${c}"/>`,
    food: (c) => `<path ${O} fill="${c}" d="M24 6 L42 30 Q24 46 6 30 Z"/><path stroke="#00000040" stroke-width="2" fill="none" d="M24 6 L24 40 M15 18 L33 18"/>`,
    cloth: (c) => `<rect ${O} x="7" y="10" width="34" height="28" rx="2" fill="${c}"/><path stroke="#ffd84a" stroke-width="3" d="M7 18 L41 18 M7 30 L41 30"/><path stroke="#ffffff60" stroke-width="2" d="M16 10 L16 38 M32 10 L32 38"/>`,
    amulet: (c) => `<path ${O} fill="none" d="M12 4 Q24 22 36 4"/><circle ${O} cx="24" cy="30" r="13" fill="${c}"/><circle ${O} cx="24" cy="30" r="5" fill="#d02040"/>`,
    chili: (c) => `<path ${O} fill="${c}" d="M30 10 Q42 18 34 32 Q26 44 8 42 Q24 36 26 22 Q26 14 30 10 Z"/><path ${O} fill="#3a8a2a" d="M28 4 L32 12 L26 12 Z"/>`,
    ring: (c) => `<circle ${O} cx="24" cy="28" r="14" fill="none" stroke-width="3"/><circle cx="24" cy="28" r="14" fill="none" stroke="#e8c040" stroke-width="5"/><path ${O} fill="${c}" d="M24 4 L32 12 L24 20 L16 12 Z"/>`,
    coin: (c) => `<circle ${O} cx="24" cy="24" r="18" fill="${c}"/><circle cx="24" cy="24" r="11" fill="none" stroke="#a07010" stroke-width="3"/>`,
    magnet: (c) => `<path ${O} fill="none" stroke-width="12" d="M13 8 L13 26 Q13 40 24 40 Q35 40 35 26 L35 8"/><path fill="none" stroke="${c}" stroke-width="8" d="M13 14 L13 26 Q13 40 24 40 Q35 40 35 26 L35 14"/><path stroke="#e8e8e8" stroke-width="8" d="M13 6 L13 14 M35 6 L35 14"/>`,
    smoke: (c) => `<path ${O} fill="none" stroke-width="5" d="M14 42 Q8 32 16 26 Q24 20 16 10 M30 42 Q24 32 32 26 Q40 20 32 8"/><path stroke="${c}" stroke-width="4" fill="none" d="M14 42 Q8 32 16 26 Q24 20 16 10 M30 42 Q24 32 32 26 Q40 20 32 8"/>`,
    durian: (c) => `<path ${O} fill="${c}" d="${Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 14 : 20; return (i ? 'L' : 'M') + (24 + Math.sin(a) * r).toFixed(1) + ' ' + (26 - Math.cos(a) * r).toFixed(1); }).join(' ')} Z"/><rect ${O} x="22" y="2" width="4" height="8" fill="#6a4020"/>`,
    gem: (c) => `<path ${O} fill="${c}" d="M12 16 L18 8 L30 8 L36 16 L24 42 Z"/><path fill="#ffffff60" d="M12 16 L36 16 L24 42 Z" opacity=".35"/><path stroke="#ffffff90" stroke-width="2" d="M18 8 L24 16 L30 8"/>`,
    lamp: (c) => `<path ${O} fill="#c8a040" d="M8 30 Q24 44 40 30 L36 26 L12 26 Z"/><path ${O} fill="${c}" d="M24 4 Q32 14 28 22 Q24 26 20 22 Q16 14 24 4 Z"/>`,
    ketupat: (c) => `<path ${O} fill="${c}" d="M24 4 L42 24 L24 44 L6 24 Z"/><path stroke="#c8e870" stroke-width="3" d="M15 14 L33 34 M33 14 L15 34 M24 4 L24 44"/>`,
    feather: (c) => `<path ${O} fill="${c}" d="M38 4 Q44 22 26 34 L12 44 L18 30 Q20 12 38 4 Z"/><path stroke="#ffffff90" stroke-width="2" fill="none" d="M38 4 L14 42"/>`,
    star: (c) => `<path ${O} fill="${c}" d="M24 3 L30 17 L45 18 L33 28 L37 43 L24 35 L11 43 L15 28 L3 18 L18 17 Z"/>`,
  };
  function icon(name, color, size) {
    const f = ICONS[name] || ICONS.star;
    return `<svg viewBox="0 0 48 48" width="${size || 48}" height="${size || 48}" aria-hidden="true">${f(color || '#fff')}</svg>`;
  }

  const UI = {
    esc, icon,
    show(id) {
      for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === id);
    },
    hideAll() { for (const el of document.querySelectorAll('.screen')) el.classList.remove('on'); },
    toast(msg, color) {
      const box = $('#toasts');
      const el = document.createElement('div');
      el.className = 'toast'; el.textContent = msg; el.style.color = color || '#fff';
      box.appendChild(el);
      while (box.children.length > 4) box.removeChild(box.firstChild);
      setTimeout(() => el.classList.add('out'), 3200);
      setTimeout(() => el.remove(), 3800);
    },
    banner(title, sub, color) {
      const b = $('#banner');
      b.innerHTML = `<div class="bt" style="color:${color || '#ff4a4a'}">${esc(title)}</div><div class="bs">${esc(sub || '')}</div>`;
      b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
      clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), 3600);
    },
    // Chest / merchant reveal: a short slot-machine spin, then the item, its rarity and exactly what it does
    loot(id, r, n, src, onReveal, buffs) {
      const it = D.ITEMS[id], R = D.RARITIES[r];
      const el = $('#loot');
      clearInterval(this._ls); clearTimeout(this._lt);
      el.className = '';
      el.innerHTML = `<div class="lootcard" id="lootcard">
        <div class="lsrc">${src === 'buy' ? 'DIBELI DARI PAK SAUDAGAR · BOUGHT' : 'PETI HARTA DIBUKA · CHEST OPENED'}</div>
        <div class="li" id="lootico"></div>
        <div class="lr" id="lootrar">&nbsp;</div>
        <div class="ln" id="lootname">…</div>
        <div class="lbuff" id="lootbuff">&nbsp;</div>
        <div class="ld" id="lootdesc">&nbsp;</div>
        <div class="lc" id="lootcnt">&nbsp;</div></div>`;
      void el.offsetWidth; el.classList.add('on', 'spin');
      const ico = $('#lootico'), card = $('#lootcard');
      let k = 0;
      this._ls = setInterval(() => {
        const rid = D.ITEM_IDS[Math.floor(Math.random() * D.ITEM_IDS.length)], ri = D.ITEMS[rid];
        ico.innerHTML = icon(ri.icon, ri.color, 46);
        card.style.setProperty('--rc', D.RARITIES[k % 5].color);
        if (HB.app) HB.app.audio.play('hover');
        if (++k >= 11) {
          clearInterval(this._ls);
          card.style.setProperty('--rc', R.color);
          ico.innerHTML = icon(it.icon, it.color, 46);
          $('#lootrar').textContent = R.name.toUpperCase() + ' · ' + R.en.toUpperCase();
          $('#lootname').textContent = it.name;
          const bl = buffs && buffs.length ? buffs : null;
          $('#lootbuff').innerHTML = bl ? bl.map((b) => `<div><b>${esc(b[0])}</b>${b[1] ? `<span>${esc(b[1])}</span>` : ''}</div>`).join('') : `<div><b>${esc(it.desc)}</b></div>`;
          $('#lootdesc').textContent = bl ? '' : 'Special effect — always active while you carry it';
          $('#lootcnt').textContent = n > 1 ? 'Kini x' + n + ' dalam beg · stacks: now x' + n : 'Barang baru! · New item — see it with Tab';
          el.classList.remove('spin'); el.classList.add('reveal', 'r' + r);
          if (onReveal) onReveal();
          this._lt = setTimeout(() => el.classList.add('out'), 4300);
          this._lt2 = setTimeout(() => { el.className = ''; }, 4900);
        }
      }, 65);
    },

    /* ---------- character cards ---------- */
    charCards(container, selected, onPick, taken) {
      container.innerHTML = D.CHAR_IDS.map((id) => {
        const c = D.CHARS[id], W = D.WEAPONS[c.weapon];
        return `<button class="ccard${id === selected ? ' sel' : ''}" data-id="${id}" style="--cc:${c.color}">
          <span class="cic">${icon(W.icon, W.color, 34)}</span>
          <span class="cn">${esc(c.name)}</span><span class="ct">${esc(c.title)}</span>
          ${taken && taken[id] ? `<span class="ctag">${esc(taken[id])}</span>` : ''}
        </button>`;
      }).join('');
      container.querySelectorAll('.ccard').forEach((b) => b.addEventListener('click', () => onPick(b.dataset.id)));
    },
    charDetail(el, id) {
      const c = D.CHARS[id], W = D.WEAPONS[c.weapon];
      el.innerHTML = `<h2>${esc(c.name)}</h2><div class="dsub">${esc(c.title)} · ${c.hp} HP${c.spd !== 1 ? ' · ' + Math.round(c.spd * 100) + '% speed' : ''}</div>
        <p class="lore">${esc(c.lore)}</p>
        <div class="drow"><span class="dic">${icon(W.icon, W.color, 40)}</span><div><b>${esc(W.name)}</b><span class="dtag">Starting weapon</span><br>${esc(W.desc)}</div></div>
        <div class="drow"><span class="dic">${icon('star', '#ffd84a', 40)}</span><div><b>${esc(c.passive.name)}</b><span class="dtag">Passive</span><br>${esc(c.passive.desc)}</div></div>
        <div class="drow"><span class="dic">${icon('bolt', '#80e0ff', 40)}</span><div><b>${esc(c.skill.name)}</b><span class="dtag">Skill [E] · ${c.skill.cd}s</span><br>${esc(c.skill.desc)}</div></div>`;
    },

    /* ---------- choice modal ---------- */
    showChoice(ch, onPick, gold) {
      const m = $('#choice');
      m.classList.add('on');
      const shop = ch.opts.some((o) => o.cost);
      m.innerHTML = `<div class="chead"><div class="ctitle">${esc(ch.title)}</div><div class="csub">${esc(ch.sub || '')}</div>${shop ? `<div class="cgold">${icon('coin', '#ffd24a', 18)} Emas anda · Your gold: <b id="cgoldv">0</b></div>` : ''}</div>
        <div class="cards">${ch.opts.map((o, i) => {
          const R = D.RARITIES[o.r] || D.RARITIES[0];
          const isNew = o.lvl === 'NEW';
          return `<button class="card r${o.r}" data-i="${i}" style="--rc:${R.color}">
            <span class="crar">${isNew ? 'BARU · NEW' : R.name.toUpperCase() + ' · ' + R.en.toUpperCase()}</span>
            <span class="cicon">${icon(o.icon, o.color, 64)}</span>
            <span class="cname">${esc(o.name)}</span>
            <span class="clvl">${esc(o.lvl || '')}</span>
            <span class="clines">${o.lines.map((l) => `<span>${esc(l)}</span>`).join('')}</span>
            ${o.cost ? `<span class="ccost">${o.cost} emas</span><span class="cpoor">Emas tidak cukup · not enough gold</span>` : ''}
          </button>`;
        }).join('')}</div>
        <button class="skip" data-i="-1">${esc(ch.skip || 'Skip')}</button>
        <div class="chint">Klik kad untuk ambil · kamera kembali sebaik sahaja anda pilih</div>`;
      m.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => onPick(+b.dataset.i, b)));
      if (shop) this.choiceGold(ch, gold);
      m.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('mouseenter', () => { if (HB.app) HB.app.audio.play('hover'); }));
    },
    hideChoice() { $('#choice').classList.remove('on'); $('#choice').innerHTML = ''; },
    // shop cards: grey out what you can't afford (updated live while the menu is open)
    choiceGold(ch, gold) {
      const v = $('#cgoldv');
      if (v) v.textContent = Math.floor(gold || 0);
      $('#choice').querySelectorAll('.card[data-i]').forEach((b) => {
        const o = ch.opts[+b.dataset.i];
        b.classList.toggle('poor', !!(o && o.cost && o.cost > (gold || 0)));
      });
    },
    nope(el) { // little shake on a card you can't take
      if (!el) return;
      el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
    },

    /* ---------- HUD slots ---------- */
    slots(me) {
      const ws = (me.w || []).map(([id, l]) => { const W = D.WEAPONS[id]; return `<div class="slot" title="${esc(W.name)}">${icon(W.icon, W.color, 34)}<span>${l}</span></div>`; });
      while (ws.length < D.MAX_WEAPONS) ws.push('<div class="slot empty"></div>');
      const ts = (me.tm || []).map(([id, l]) => { const T = D.TOMES[id]; return `<div class="slot tome" title="${esc(T.name)}">${icon('book', T.color, 30)}<span>${l}</span></div>`; });
      while (ts.length < D.MAX_TOMES) ts.push('<div class="slot tome empty"></div>');
      return `<div class="srow">${ws.join('')}</div><div class="srow">${ts.join('')}</div>`;
    },
    items(me) {
      return (me.it || []).map(([id, n]) => { const it = D.ITEMS[id], R = D.RARITIES[it.r]; return `<div class="itm" data-id="${id}" style="--rc:${R.color}" title="${esc(it.name)}: ${esc(it.desc)}">${icon(it.icon, it.color, 26)}${n > 1 ? `<span>${n}</span>` : ''}</div>`; }).join('');
    },
    itemList(me) {
      return (me.it || []).map(([id, n]) => { const it = D.ITEMS[id], R = D.RARITIES[it.r];
        return `<div class="irow" style="--rc:${R.color}"><span class="itm">${icon(it.icon, it.color, 26)}</span><div><b>${esc(it.name)}${n > 1 ? ' x' + n : ''}</b> <i>${R.name}</i><br><small>${esc(it.desc)}</small></div></div>`; }).join('');
    },
    statsPanel(me) {
      const st = me.st || {};
      const rows = [['Max HP', st.maxHp], ['HP Regen', (st.regen || 0).toFixed(1) + '/s'], ['Armor', Math.round(st.armor)], ['Evasion', Math.round(st.evasion * 100) + '%'],
        ['Block', Math.round(st.block * 100) + '%'], ['Lifesteal', Math.round(st.lifesteal * 100) + '%'], ['Damage', Math.round(st.damage * 100) + '%'], ['Crit', Math.round(st.crit * 100) + '%'],
        ['Crit Damage', Math.round(st.critDmg * 100) + '%'], ['Attack Speed', Math.round(st.atkSpeed * 100) + '%'], ['Projectiles', '+' + st.projCount], ['Size', Math.round(st.size * 100) + '%'],
        ['Duration', Math.round(st.duration * 100) + '%'], ['Move Speed', Math.round(st.moveSpeed * 100) + '%'], ['Luck', Math.round(st.luck * 100) + '%'], ['XP Gain', Math.round(st.xpGain * 100) + '%'],
        ['Gold Gain', Math.round(st.goldGain * 100) + '%'], ['Pickup Range', Math.round(st.pickup * 100) + '%'], ['Thorns', Math.round(st.thorns)], ['Extra Jumps', st.extraJumps]];
      return `<h3>${esc(D.CHARS[me.ch].name)} — Statistik</h3><div class="sgrid">${rows.map((r) => `<span>${r[0]}</span><b>${r[1]}</b>`).join('')}</div>
        <h3>Barang</h3><div class="ilist">${this.itemList(me) || '<i>No items yet — open Peti Harta chests.</i>'}</div>`;
    },
  };
  HB.UI = UI;
})();

/* Minimap icons: small picture markers so players can tell chests, shrines, merchants, etc. apart */
(function () {
  'use strict';
  const HB = globalThis.HB;
  const INK = '#0b0708';
  const shape = (g, fill, path, lw) => { g.beginPath(); path(); if (fill) { g.fillStyle = fill; g.fill(); } g.lineWidth = lw || 2.2; g.strokeStyle = INK; g.stroke(); };
  const rect = (g, x, y, w, h) => () => g.rect(x, y, w, h);
  const glow = (g, c, r, y) => { g.beginPath(); g.arc(0, y || 0, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); };
  const arrowP = (g, col) => shape(g, col, () => { g.moveTo(0, -7.5); g.lineTo(5.5, 6); g.lineTo(0, 2.5); g.lineTo(-5.5, 6); g.closePath(); });
  const arch = (g, stone, core) => {
    shape(g, core, rect(g, -4, -4.5, 8, 11.5), 1.5);
    shape(g, stone, rect(g, -7.5, -5, 3.5, 12.5)); shape(g, stone, rect(g, 4, -5, 3.5, 12.5));
    shape(g, stone, rect(g, -8.5, -8.5, 17, 3.8));
  };
  const P = {
    chest(g, body, lid, band) {
      shape(g, body || '#8b5a2b', rect(g, -6.5, -1.5, 13, 7.5));
      shape(g, lid || '#b07838', rect(g, -6.5, -5.5, 13, 4.2));
      shape(g, band || '#ffd040', rect(g, -1.3, -5.5, 2.6, 11.5), 1.6);
    },
    // free chests: bright green with a white band, so they stand out from the brown paid ones
    freechest(g) { glow(g, 'rgba(90,255,130,0.45)', 9.5, 0); P.chest(g, '#22a84a', '#5ee07a', '#f4fff0'); },
    shrine(g) {
      glow(g, 'rgba(95,255,224,0.4)', 7, -4);
      shape(g, '#6a665e', rect(g, -5.5, 5, 11, 3));
      shape(g, '#9a968c', rect(g, -3, -1.5, 6, 7));
      shape(g, '#5fffe0', () => { g.moveTo(0, -8.5); g.lineTo(4, -4.5); g.lineTo(0, -0.5); g.lineTo(-4, -4.5); g.closePath(); }, 1.8);
    },
    merchant(g) {
      g.lineWidth = 4; g.strokeStyle = INK; g.beginPath(); g.moveTo(0, -1); g.lineTo(0, 8); g.stroke();
      g.lineWidth = 2; g.strokeStyle = '#a07040'; g.beginPath(); g.moveTo(0, -1); g.lineTo(0, 8); g.stroke();
      shape(g, '#d02828', () => { g.arc(0, 0, 8, Math.PI, 0); g.closePath(); });
      g.fillStyle = '#f4ecdc'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 7, Math.PI * 1.2, Math.PI * 1.4); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 7, Math.PI * 1.6, Math.PI * 1.8); g.closePath(); g.fill();
      shape(g, '#ffd040', () => g.arc(5, 5.5, 2.8, 0, Math.PI * 2), 1.6);
    },
    statue(g) {
      shape(g, '#9a968a', rect(g, -5, -7.5, 10, 14.5));
      shape(g, '#6e6a60', rect(g, -6, -5, 12, 2.2), 1.4);
      g.fillStyle = '#30e0c8'; g.fillRect(-3.8, -2.4, 2.6, 2.2); g.fillRect(1.2, -2.4, 2.6, 2.2);
      shape(g, '#8a867a', rect(g, -1, -1, 2, 4.5), 1.2);
    },
    challenge(g) {
      shape(g, '#b8401c', () => g.arc(0, 0, 8, 0, Math.PI * 2));
      for (const s of [1, -1]) {
        g.lineCap = 'round';
        g.lineWidth = 4.2; g.strokeStyle = INK; g.beginPath(); g.moveTo(-5 * s, 5); g.lineTo(5 * s, -5); g.stroke();
        g.lineWidth = 2.2; g.strokeStyle = '#e8e8f0'; g.beginPath(); g.moveTo(-5 * s, 5); g.lineTo(5 * s, -5); g.stroke();
        g.lineWidth = 2.2; g.strokeStyle = '#ffd040'; g.beginPath(); g.moveTo(-5.5 * s + 2 * s, 2.2); g.lineTo(-2.2 * s, 5.5); g.stroke();
      }
    },
    portal(g) { glow(g, 'rgba(255,30,40,0.45)', 10, 0); arch(g, '#5a5258', '#ff2030'); },
    exit(g) { glow(g, 'rgba(160,240,255,0.5)', 10, 0); arch(g, '#e8c040', '#c8faff'); },
    boss(g) {
      glow(g, 'rgba(255,30,30,0.55)', 9.5, 0);
      shape(g, '#f0e6d8', () => g.arc(0, -1.5, 6, 0, Math.PI * 2));
      shape(g, '#f0e6d8', rect(g, -3.5, 3, 7, 3.5), 1.6);
      g.fillStyle = INK; g.beginPath(); g.arc(-2.3, -1.5, 1.6, 0, 7); g.arc(2.3, -1.5, 1.6, 0, 7); g.fill();
    },
    revive(g) { shape(g, '#7dff8a', () => { g.rect(-1.8, -6, 3.6, 12); g.rect(-6, -1.8, 12, 3.6); }); },
    me(g) { arrowP(g, '#ffffff'); },
    ally(g) { arrowP(g, '#7fd4ff'); },
  };
  const cache = {};
  HB.MapIcons = {
    draw(g, kind, x, y, s) {
      const f = P[kind];
      if (!f) return;
      g.save(); g.translate(Math.round(x), Math.round(y)); g.scale(s / 16, s / 16); g.lineJoin = 'round'; f(g); g.restore();
    },
    url(kind) {
      if (cache[kind]) return cache[kind];
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); this.draw(g, kind, 16, 16, 28);
      return (cache[kind] = c.toDataURL());
    },
    legend: [['chest', 'Peti Harta'], ['freechest', 'Peti Percuma'], ['shrine', 'Keramat'], ['merchant', 'Saudagar'],
      ['statue', 'Patung'], ['challenge', 'Gelanggang'], ['portal', 'Gerbang Bos'], ['exit', 'Pintu Keluar'], ['boss', 'Bos'], ['ally', 'Rakan']],
  };
})();
