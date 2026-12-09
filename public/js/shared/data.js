/* HIKAYAT AMUK — shared game data (runs in browser and in Node) */
(function () {
  'use strict';
  const HB = (globalThis.HB = globalThis.HB || {});
  const D = (HB.Data = {});

  D.VERSION = '1.0.0';
  D.MAP_HALF = 118;          // map spans -118..118 on X and Z
  D.RUN_TIME = 600;          // 10 minutes, then Gerhana (final swarm)
  D.TICK = 1 / 30;
  D.MAX_WEAPONS = 4;
  D.MAX_TOMES = 4;
  D.MAX_PLAYERS = 2;
  D.KEBAL = 5;        // co-op: immunity when a card screen opens
  D.KEBAL_STACK = 3;
  D.MERCHANT_AWAY = 8; // seconds Pak Saudagar is gone after you leave without buying, before he sets up shop elsewhere  // ...renewed to at least this when another card is queued right after
  // Skor (score)
  D.SCORE = { perSecond: 5, perLevel: 100, perGold: 2, eliteMult: 5, winMult: 1.5, fastWinPerSec: 15 }; // win: whole score x1.5; tumbang (lost): no bonus

  D.RARITIES = [
    { key: 'common', name: 'Biasa', en: 'Common', color: '#e8e8e8', mult: 1.0 },
    { key: 'uncommon', name: 'Luar Biasa', en: 'Uncommon', color: '#5fe36f', mult: 1.35 },
    { key: 'rare', name: 'Jarang', en: 'Rare', color: '#4aa8ff', mult: 1.75 },
    { key: 'epic', name: 'Epik', en: 'Epic', color: '#c96bff', mult: 2.25 },
    { key: 'legendary', name: 'Lagenda', en: 'Legendary', color: '#ffc23a', mult: 3.0 },
  ];

  D.BASE_STATS = {
    maxHp: 100, regen: 0, armor: 0, evasion: 0, lifesteal: 0, block: 0, thorns: 0,
    damage: 1, crit: 0.05, critDmg: 2, atkSpeed: 1, projCount: 0, size: 1, duration: 1,
    projSpeed: 1, moveSpeed: 1, jump: 1, extraJumps: 0, luck: 0, xpGain: 1, goldGain: 1,
    pickup: 1, knockback: 1, eliteDmg: 1,
  };

  // how to print a stat value
  D.STAT_INFO = {
    maxHp: ['Max HP', 'flat'], regen: ['HP Regen', 'flat1'], armor: ['Armor', 'flat'],
    evasion: ['Evasion', 'pct'], lifesteal: ['Lifesteal', 'pct'], block: ['Block', 'pct'],
    thorns: ['Thorns', 'flat'], damage: ['Damage', 'pctm'], crit: ['Crit Chance', 'pct'],
    critDmg: ['Crit Damage', 'pctm'], atkSpeed: ['Attack Speed', 'pctm'], projCount: ['Projectiles', 'flat'],
    size: ['Size', 'pctm'], duration: ['Duration', 'pctm'], projSpeed: ['Projectile Speed', 'pctm'],
    moveSpeed: ['Move Speed', 'pctm'], jump: ['Jump Height', 'pctm'], extraJumps: ['Extra Jumps', 'flat'],
    luck: ['Luck', 'pct'], xpGain: ['XP Gain', 'pctm'], goldGain: ['Gold Gain', 'pctm'],
    pickup: ['Pickup Range', 'pctm'], knockback: ['Knockback', 'pctm'], eliteDmg: ['Elite Damage', 'pctm'],
  };

  // Format "+12%" / "+15" for an increase of a stat.
  D.fmtInc = function (stat, v) {
    const info = D.STAT_INFO[stat] || [stat, 'flat'];
    const sign = v >= 0 ? '+' : '';
    if (info[1] === 'pct' || info[1] === 'pctm') return sign + Math.round(v * 100) + '% ' + info[0];
    if (info[1] === 'flat1') return sign + (Math.round(v * 10) / 10) + ' ' + info[0];
    return sign + Math.round(v * 10) / 10 + ' ' + info[0];
  };

  /* ---------------- KITAB (tomes): stat upgrades taken on level-up ---------------- */
  D.TOMES = {
    kuasa:   { name: 'Kitab Kuasa',    en: 'Tome of Power',    stat: 'damage',   amt: 0.08, color: '#ff5a3c' },
    pantas:  { name: 'Kitab Pantas',   en: 'Tome of Haste',    stat: 'atkSpeed', amt: 0.08, color: '#ffd23c' },
    angin:   { name: 'Kitab Angin',    en: 'Tome of Wind',     stat: 'moveSpeed', amt: 0.06, color: '#8ef0ff' },
    nyawa:   { name: 'Kitab Nyawa',    en: 'Tome of Life',     stat: 'maxHp',    amt: 16, color: '#ff4d6d' },
    perisai: { name: 'Kitab Perisai',  en: 'Tome of Armor',    stat: 'armor',    amt: 3, color: '#a9b2c4' },
    tuah:    { name: 'Kitab Tuah',     en: 'Tome of Luck',     stat: 'luck',     amt: 0.08, color: '#5bff8a' },
    ilmu:    { name: 'Kitab Ilmu',     en: 'Tome of Wisdom',   stat: 'xpGain',   amt: 0.10, color: '#6aa8ff' },
    tarikan: { name: 'Kitab Tarikan',  en: 'Tome of Attraction', stat: 'pickup', amt: 0.22, color: '#d06bff' },
    ganda:   { name: 'Kitab Ganda',    en: 'Tome of Quantity', stat: 'projCount', amt: 1, int: true, color: '#ff9a3c' },
    saiz:    { name: 'Kitab Saiz',     en: 'Tome of Size',     stat: 'size',     amt: 0.08, color: '#ffa0d0' },
    maut:    { name: 'Kitab Maut',     en: 'Tome of Precision', stat: 'crit',    amt: 0.05, color: '#ff3c8a' },
    darah:   { name: 'Kitab Darah',    en: 'Tome of Blood',    stat: 'regen',    amt: 0.6, color: '#ff7070' },
    duri:    { name: 'Kitab Duri',     en: 'Tome of Thorns',   stat: 'thorns',   amt: 7, color: '#9ad04a' },
    masa:    { name: 'Kitab Masa',     en: 'Tome of Time',     stat: 'duration', amt: 0.10, color: '#c0a0ff' },
    lompat:  { name: 'Kitab Lompat',   en: 'Tome of Leaping',  stat: 'jump',     amt: 0.10, color: '#a0ffd8' },
  };
  D.TOME_IDS = Object.keys(D.TOMES);
  D.TOME_MAX = 15;

  /* ---------------- SENJATA (weapons): auto-firing ---------------- */
  // kind decides behaviour in sim.js. ups = which stats a level-up can roll.
  D.WEAPONS = {
    keris_tuah: { name: 'Keris Taming Sari', kind: 'slash', dmg: 17, cd: 1.0, count: 1, size: 4.6, kb: 7,
      ups: ['dmg', 'cd', 'count', 'size', 'kb'], icon: 'keris', color: '#ffd34d',
      desc: 'Sweeping golden keris slashes in front of you.' },
    keris_jebat: { name: 'Keris Jebat', kind: 'thrust', dmg: 10, cd: 0.42, count: 1, size: 6.2, kb: 3,
      ups: ['dmg', 'cd', 'count', 'size'], icon: 'dagger', color: '#ff4a4a',
      desc: 'Lightning-fast stabs that pierce everything in a line.' },
    bunga_tujuh: { name: 'Bunga Tujuh Syarat', kind: 'orbit', dmg: 10, count: 2, size: 3.6, speed: 2.6, hitcd: 0.45, kb: 3,
      ups: ['dmg', 'count', 'size', 'speed'], icon: 'flower', color: '#ff9ee0',
      desc: 'Enchanted flowers circle you, cutting through foes.' },
    batu_badang: { name: 'Batu Badang', kind: 'lob', dmg: 36, cd: 1.7, count: 1, size: 3.4, kb: 14, range: 20,
      ups: ['dmg', 'cd', 'count', 'size'], icon: 'rock', color: '#b99a72',
      desc: 'Hurl boulders that crash down with a shockwave.' },
    lastik: { name: 'Lastik Kancil', kind: 'bullet', dmg: 11, cd: 0.55, count: 1, speed: 34, bounce: 1, size: 0.45, range: 26, kb: 2,
      proj: 'pebble', ups: ['dmg', 'cd', 'count', 'bounce'], icon: 'sling', color: '#c08850',
      desc: 'Rapid slingshot pebbles that ricochet between enemies.' },
    sumpahan: { name: 'Sumpahan Mahsuri', kind: 'aura', dmg: 7, cd: 0.5, size: 4.2, slow: 0.3,
      ups: ['dmg', 'cd', 'size'], icon: 'aura', color: '#f4f4ff',
      desc: 'A white cursed mist that hurts and slows everything near you.' },
    sumpit: { name: 'Sumpit Beracun', kind: 'bullet', dmg: 7, cd: 0.8, count: 1, speed: 40, pierce: 2, poison: 6, size: 0.3, range: 30, kb: 1,
      proj: 'dart', ups: ['dmg', 'cd', 'count', 'pierce', 'poison'], icon: 'dart', color: '#7ad04a',
      desc: 'Blowpipe darts that pierce and poison.' },
    meriam: { name: 'Meriam Lela', kind: 'cannon', dmg: 30, cd: 2.1, count: 1, speed: 26, size: 3.2, kb: 10, range: 30,
      ups: ['dmg', 'cd', 'count', 'size'], icon: 'cannon', color: '#606a78',
      desc: 'A brass swivel cannon that fires exploding shot.' },
    gasing: { name: 'Gasing Pangkah', kind: 'top', dmg: 10, cd: 2.4, count: 2, speed: 14, dur: 3.2, size: 1, hitcd: 0.35, kb: 4,
      ups: ['dmg', 'cd', 'count', 'dur', 'size'], icon: 'top', color: '#e04040',
      desc: 'Spinning tops that bounce around the battlefield.' },
    wau: { name: 'Wau Bulan', kind: 'boomerang', dmg: 16, cd: 1.8, count: 1, speed: 22, range: 15, size: 1.4, hitcd: 0.5, kb: 4,
      ups: ['dmg', 'cd', 'count', 'size', 'speed'], icon: 'kite', color: '#40a0ff',
      desc: 'A moon kite that sails out and swoops back to you.' },
    rebana: { name: 'Rebana Ubi', kind: 'pulse', dmg: 14, cd: 2.8, size: 7.5, kb: 16,
      ups: ['dmg', 'cd', 'size', 'kb'], icon: 'drum', color: '#d0a060',
      desc: 'Drum beats send out a shockwave that blasts enemies away.' },
    petir: { name: 'Petir Langit', kind: 'strike', dmg: 22, cd: 1.4, count: 2, size: 1.9, range: 22, kb: 2,
      ups: ['dmg', 'cd', 'count', 'size'], icon: 'bolt', color: '#80e0ff',
      desc: 'Lightning strikes random enemies around you.' },
    tombak: { name: 'Tombak Benderang', kind: 'bullet', dmg: 24, cd: 1.5, count: 1, speed: 42, pierce: 99, size: 0.6, range: 32, kb: 5,
      proj: 'spear', ups: ['dmg', 'cd', 'count', 'speed'], icon: 'spear', color: '#e0e0f0',
      desc: 'A thrown spear that pierces through every enemy.' },
    pelita: { name: 'Api Pelita', kind: 'trail', dmg: 6, cd: 0.4, dur: 2.6, size: 1.7,
      ups: ['dmg', 'dur', 'size'], icon: 'flame', color: '#ff8a20',
      desc: 'Leave a trail of burning oil-lamp fire behind you.' },
  };
  D.WEAPON_IDS = Object.keys(D.WEAPONS);
  D.WEAPON_MAX = 20;

  D.WUP = {
    dmg:    { name: 'Damage', amt: 0.18, pct: true },
    cd:     { name: 'Cooldown', amt: -0.07, pct: true },
    count:  { name: 'Projectiles', amt: 1, int: true },
    size:   { name: 'Size', amt: 0.12, pct: true },
    kb:     { name: 'Knockback', amt: 0.25, pct: true },
    speed:  { name: 'Speed', amt: 0.12, pct: true },
    bounce: { name: 'Bounces', amt: 1, int: true },
    pierce: { name: 'Pierce', amt: 1, int: true },
    poison: { name: 'Poison', amt: 0.25, pct: true },
    dur:    { name: 'Duration', amt: 0.15, pct: true },
  };

  /* ---------------- BARANG (items) from Peti Harta (chests) & Saudagar ---------------- */
  D.ITEMS = {
    capal:         { name: 'Capal Kulit',      r: 0, desc: '+7% Move Speed', mods: { moveSpeed: 0.07 }, icon: 'boot', color: '#a0703c' },
    ubat_akar:     { name: 'Ubat Akar',        r: 0, desc: '+0.6 HP Regen', mods: { regen: 0.6 }, icon: 'potion', color: '#7ac04a' },
    songkok:       { name: 'Songkok Hitam',    r: 0, desc: '+10% XP Gain', mods: { xpGain: 0.10 }, icon: 'hat', color: '#33323a' },
    teh_tarik:     { name: 'Teh Tarik',        r: 0, desc: '+6% Attack Speed', mods: { atkSpeed: 0.06 }, icon: 'cup', color: '#c08a50' },
    pisang_goreng: { name: 'Pisang Goreng',    r: 0, desc: '+15 Max HP', mods: { maxHp: 15 }, icon: 'food', color: '#e0a030' },
    kain_pelikat:  { name: 'Kain Pelikat',     r: 0, desc: '+4% Evasion', mods: { evasion: 0.04 }, icon: 'cloth', color: '#3c60c0' },
    tangkal:       { name: 'Tangkal Azimat',   r: 1, desc: '+4 Armor', mods: { armor: 4 }, icon: 'amulet', color: '#d0c070' },
    sambal:        { name: 'Sambal Belacan',   r: 1, desc: '+30% Crit Damage', mods: { critDmg: 0.3 }, icon: 'chili', color: '#e02020' },
    cincin_delima: { name: 'Cincin Delima',    r: 1, desc: '+6% Crit Chance', mods: { crit: 0.06 }, icon: 'ring', color: '#ff2050' },
    pending:       { name: 'Pending Emas',     r: 1, desc: '+25% Gold Gain', mods: { goldGain: 0.25 }, icon: 'coin', color: '#ffd040' },
    besi_berani:   { name: 'Besi Berani',      r: 1, desc: '+35% Pickup Range', mods: { pickup: 0.35 }, icon: 'magnet', color: '#d03030' },
    kemenyan:      { name: 'Kemenyan',         r: 1, desc: 'Incense smoke burns nearby enemies (5 dmg/s per stack)', mods: {}, icon: 'smoke', color: '#b0a0c0' },
    durian:        { name: 'Durian Runtuh',    r: 2, desc: 'Getting hit fires 8 durian thorns (25 dmg each)', mods: {}, icon: 'durian', color: '#9ac030' },
    batu_geliga:   { name: 'Batu Geliga',      r: 2, desc: '+4% Lifesteal', mods: { lifesteal: 0.04 }, icon: 'gem', color: '#40e0c0' },
    kain_songket:  { name: 'Kain Songket',     r: 2, desc: '+14% Damage', mods: { damage: 0.14 }, icon: 'cloth', color: '#c02060' },
    pelita_minyak: { name: 'Pelita Minyak',    r: 2, desc: '10% chance on hit to set enemies ablaze', mods: {}, icon: 'lamp', color: '#ff8020' },
    keris_pusaka:  { name: 'Keris Pusaka',     r: 2, desc: '+30% Damage to elites & bosses', mods: { eliteDmg: 0.3 }, icon: 'keris', color: '#c0a040' },
    tengkolok:     { name: 'Tengkolok Diraja', r: 3, desc: '+1 Projectile', mods: { projCount: 1 }, icon: 'hat', color: '#ffd700' },
    ketupat_ajaib: { name: 'Ketupat Ajaib',    r: 3, desc: '+30 Max HP, +1.2 HP Regen', mods: { maxHp: 30, regen: 1.2 }, icon: 'ketupat', color: '#80c040' },
    bulu_jentayu:  { name: 'Bulu Jentayu',     r: 3, desc: '+1 Extra Jump, +10% Move Speed', mods: { extraJumps: 1, moveSpeed: 0.1 }, icon: 'feather', color: '#40c0ff' },
    nasi_lemak:    { name: 'Nasi Lemak Bungkus', r: 4, desc: '+15% Damage, Attack Speed & Move Speed, +25 Max HP', mods: { damage: 0.15, atkSpeed: 0.15, moveSpeed: 0.15, maxHp: 25 }, icon: 'food', color: '#40a040' },
    mestika_naga:  { name: 'Mestika Naga',     r: 4, desc: '+15% Crit Chance, +60% Crit Damage', mods: { crit: 0.15, critDmg: 0.6 }, icon: 'gem', color: '#ff3cff' },
  };
  D.ITEM_IDS = Object.keys(D.ITEMS);

  // Batu Keramat (charge shrine) stat rewards — scaled by rolled rarity
  D.SHRINE_STATS = [
    ['damage', 0.06], ['atkSpeed', 0.06], ['maxHp', 12], ['moveSpeed', 0.05], ['crit', 0.04],
    ['armor', 2], ['luck', 0.06], ['xpGain', 0.08], ['size', 0.06], ['regen', 0.5],
    ['pickup', 0.15], ['critDmg', 0.15], ['evasion', 0.03], ['projSpeed', 0.08],
  ];

  /* ---------------- HANTU (enemies) ---------------- */
  // r = body radius, h = height, fly = hover height, xp = gem value
  D.ENEMIES = {
    toyol:         { name: 'Toyol', hp: 9, spd: 5.0, dmg: 6, r: 0.55, h: 1.1, xp: 1, pts: 10 },
    pocong:        { name: 'Pocong', hp: 24, spd: 3.7, dmg: 9, r: 0.6, h: 2.5, xp: 2, hop: true, pts: 20 },
    pontianak:     { name: 'Pontianak', hp: 20, spd: 5.6, dmg: 9, r: 0.65, h: 2.2, xp: 2, fly: 1.6, pts: 20 },
    orang_minyak:  { name: 'Orang Minyak', hp: 62, spd: 4.5, dmg: 13, r: 0.8, h: 2.1, xp: 4, kbRes: 0.5, pts: 40 },
    penanggal:     { name: 'Penanggal', hp: 26, spd: 3.6, dmg: 8, r: 0.6, h: 1.0, xp: 3, fly: 2.6, ranged: true, pts: 30 },
    jerangkung:    { name: 'Jerangkung', hp: 100, spd: 3.2, dmg: 16, r: 0.8, h: 2.2, xp: 5, kbRes: 0.6, pts: 50 },
    harimau:       { name: 'Harimau Jadian', hp: 78, spd: 4.3, dmg: 17, r: 0.95, h: 1.6, xp: 6, charge: true, kbRes: 0.3, pts: 60 },
    anak_batu:     { name: 'Anak Batu', hp: 45, spd: 3.9, dmg: 12, r: 0.75, h: 1.3, xp: 2, kbRes: 0.4, pts: 25 },
    hantu:         { name: 'Hantu Gerhana', hp: 420, spd: 9.2, dmg: 30, r: 0.8, h: 2.2, xp: 1, fly: 1.2, kbRes: 0.9, pts: 50 },
    hantu_raya:    { name: 'Hantu Raya', hp: 1700, spd: 3.9, dmg: 22, r: 2.0, h: 5.0, xp: 60, boss: 'mini', kbRes: 1, pts: 2500 },
    harimau_agung: { name: 'Harimau Jadian Agung', hp: 2800, spd: 4.6, dmg: 26, r: 2.0, h: 3.4, xp: 80, boss: 'mini', charge: true, kbRes: 1, pts: 3500 },
    kelembai:      { name: 'Sang Kelembai', hp: 15000, spd: 3.4, dmg: 30, r: 3.2, h: 9.5, xp: 0, boss: 'final', kbRes: 1, pts: 10000 },
  };
  D.ENEMY_TYPES = Object.keys(D.ENEMIES);
  // [time unlocked (s), type, spawn weight]
  D.SPAWN_TABLE = [
    [0, 'toyol', 10], [35, 'pocong', 6], [100, 'pontianak', 6], [190, 'orang_minyak', 4],
    [250, 'penanggal', 3], [320, 'jerangkung', 4], [400, 'harimau', 4],
  ];

  D.PROJ_KINDS = ['orbit', 'pebble', 'dart', 'boulder', 'cannon', 'top', 'wau', 'spear', 'blood', 'curse', 'tuahblade', 'thorn'];
  D.ZONE_KINDS = ['tele', 'fire', 'rock', 'shrine', 'revive', 'chal'];
  D.PICKUP_KINDS = ['xp', 'gold', 'heal', 'magnet', 'nuke', 'shield', 'rage'];
  D.POWERUPS = {
    heal:   { name: 'Ketupat Palas', desc: 'Heal 35% HP' },
    magnet: { name: 'Batu Magnet', desc: 'Pull in all XP on the map' },
    nuke:   { name: 'Mercun Bola', desc: 'Kaboom! Blast every enemy nearby' },
    shield: { name: 'Azimat Pelindung', desc: 'Invulnerable for 8s' },
    rage:   { name: 'Kopi Kaw', desc: '+50% Attack & Move Speed for 10s' },
  };

  D.INTER = {
    chest:     { name: 'Peti Harta', en: 'Treasure Chest' },
    pot:       { name: 'Labu Sayong', en: 'Clay Pot' },
    shrine:    { name: 'Batu Keramat', en: 'Charge Shrine' },
    merchant:  { name: 'Pak Saudagar', en: 'Shady Merchant' },
    statue:    { name: 'Patung Gergasi', en: 'Giant Statue' },
    challenge: { name: 'Gelanggang Silat', en: 'Challenge Ring' },
    portal:    { name: 'Gerbang Kelembai', en: 'Boss Gate' },
    exit:      { name: 'Pintu Kayangan', en: 'Exit Portal' },
  };

  /* ---------------- WIRA (playable heroes) ---------------- */
  D.CHARS = {
    hang_tuah: {
      name: 'Hang Tuah', title: 'Laksamana Melaka', weapon: 'keris_tuah', hp: 110, spd: 1.0, color: '#e8c228',
      lore: 'The legendary admiral of Melaka and bearer of the keris Taming Sari.',
      passive: { name: 'Taming Sari', desc: '8% chance to block any hit completely. +1% per level (max 35%).' },
      skill: { name: 'Tuah Berdaulat', cd: 20, desc: 'Become invulnerable for 4s while 8 phantom keris whirl around you.' },
    },
    hang_jebat: {
      name: 'Hang Jebat', title: 'Pahlawan Amuk', weapon: 'keris_jebat', hp: 100, spd: 1.05, color: '#c8202c',
      lore: 'Tuah\'s blood-brother who ran amok for justice.',
      passive: { name: 'Darah Pendekar', desc: 'Up to +60% damage the lower your HP. +3% lifesteal.' },
      skill: { name: 'Amuk!', cd: 24, desc: '6s frenzy: +60% attack speed, +35% move speed, +12% lifesteal.' },
    },
    puteri: {
      name: 'Puteri Gunung Ledang', title: 'Puteri Kayangan', weapon: 'bunga_tujuh', hp: 85, spd: 1.0, color: '#d070c0',
      lore: 'The mystic princess of Mount Ledang, who asked for seven impossible gifts.',
      passive: { name: 'Kabus Ledang', desc: 'Hold Jump in the air to glide. +10% evasion, +30% pickup range. +0.5% evasion per level.' },
      skill: { name: 'Tujuh Syarat', cd: 22, desc: 'Freeze every enemy within 15m for 3s and deal heavy damage.' },
    },
    badang: {
      name: 'Badang', title: 'Si Gagah Perkasa', weapon: 'batu_badang', hp: 150, spd: 0.92, color: '#2a8a4a',
      lore: 'A humble fisherman granted monstrous strength by a river spirit.',
      passive: { name: 'Kekuatan Ghaib', desc: '+40% knockback, +3 armor. +3 max HP per level.' },
      skill: { name: 'Hentakan Bumi', cd: 14, desc: 'Leap high and slam down: huge damage and stun in a wide ring.' },
    },
    kancil: {
      name: 'Sang Kancil', title: 'Si Cerdik', weapon: 'lastik', hp: 80, spd: 1.2, color: '#c07a3a',
      lore: 'The clever mouse-deer who outwits crocodiles, tigers and kings.',
      passive: { name: 'Akal Kancil', desc: '+20% move speed, +1 extra jump, +15% luck. +1% luck per level.' },
      skill: { name: 'Tipu Helah', cd: 14, desc: 'Dash forward and leave a decoy that lures enemies, then explodes.' },
    },
    mahsuri: {
      name: 'Mahsuri', title: 'Darah Putih', weapon: 'sumpahan', hp: 95, spd: 1.0, color: '#f0f0f0',
      lore: 'The wronged maiden of Langkawi, whose white blood proved her innocence.',
      passive: { name: 'Kasih Mahsuri', desc: '+1.5 HP regen, shared with an ally within 12m. +0.1 regen per level.' },
      skill: { name: 'Sumpah Tujuh Keturunan', cd: 28, desc: 'Heal the team 35%, revive a fallen ally nearby, and curse enemies (+30% damage taken).' },
    },
  };
  D.CHAR_IDS = Object.keys(D.CHARS);

  D.xpForLevel = function (L, np) {
    const base = 6 + (L - 1) * 5 + Math.pow(L - 1, 2) * 0.35;
    return Math.floor(base * (1 + 0.35 * ((np || 1) - 1)));
  };
})();
