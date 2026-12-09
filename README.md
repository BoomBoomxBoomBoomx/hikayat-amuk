# HIKAYAT AMUK

A 3D low-poly survivor roguelike, a "bonk-'em-up", built on Megabonk's loop and set in Malay legend.
Your weapons attack on their own. Your job is to run, jump, slide and bunny-hop through a cursed, moonlit PS1-style jungle full of *hantu*, collect XP crystals, and stack upgrades. You have 10 minutes to find the boss gate and slay the giantess **Sang Kelembai**.

Play solo in any modern browser, or **co-op with one friend online or over LAN (2 players per lobby)**. Lobbies can have a password, and the title screen shows a **Solo / Duo leaderboard**.

---

## Quick start

| I want to… | Do this |
|---|---|
| **Play solo right now** | Open `PLAY-SOLO-offline.html` in Chrome, Edge or Firefox. No install needed. Scores stay on your computer. |
| **Put the game online (Singapore server)** | Follow **DEPLOY.md**. The **free** route is Render plus Upstash, about 15 minutes in the browser. The **lowest-cost always-quick** route is Fly.io, usually covered by Fly's free monthly allowance. Players then just open your link. |
| **Play with a friend (LAN)** | Follow the LAN steps below. |

### Online play

Once the server is deployed (see DEPLOY.md), everyone opens the server's link in Chrome, Edge or Firefox:

- **Main Solo** runs on the server, so the score can go on the leaderboard.
- **Main Online → Cipta Lobi** creates a lobby. Type a **kata laluan** (password) to keep it private, or leave it empty so anyone can join. Locked lobbies show a padlock, and joining asks for the password. Five wrong guesses in a row lock that player out for 15 seconds.
- The host sees the password on the lobby screen so they can send it to their friend.
- **Papan Juara** (leaderboard) on the title screen lists the top Solo and Duo scores. A run counts once it lasts 30 seconds or more. The end screen tells you your rank.
- Your ping to the server shows on the title screen and in the corner of the minimap during a game.

### LAN co-op (2 players)

1. Install **Node.js 18 or newer** on *one* computer, the host. Get the LTS version from <https://nodejs.org>.
2. Start the host:
   - **Windows:** double-click `START-HOST-Windows.bat`
   - **macOS:** double-click `start-host-mac.command`. The first time, you may need to right-click it and choose Open.
   - **Linux:** run `./start-host.sh`
3. A window opens and prints something like:
   ```
   You (this computer):   http://localhost:7777
   Your friend on the same Wi-Fi/LAN opens:
        http://192.168.1.5:7777
   ```
   Your browser opens automatically. Your friend opens the `192.168…` address in their browser.
4. One player clicks **Main LAN → Cipta Lobi** (create lobby), with an optional password. The other clicks **SERTAI** (join).
   A lobby holds **2 players maximum**. A third player sees it as **PENUH** (full).
5. Pick heroes. The guest presses **SEDIA** (ready) and the host presses **MULA!** (start).

Keep the host window open while you play. To use another port, run `node server.js 8080`.

**Friend can't connect?** Check that both computers are on the same network. When Windows asks about the firewall, allow Node.js on **Private networks**. You can also add that rule later in Windows Defender Firewall → Allow an app.
Pages opened inside the Claude app can't reach your LAN. Use a normal browser tab.

---

## Controls

| Key | Action |
|---|---|
| `W A S D` | Move (relative to the camera) |
| Mouse / wheel | Look around / zoom |
| `Space` | Jump. Press again in the air for extra jumps. Jump right as you land to bunny-hop and keep your speed. |
| `Shift` or `C` | Slide. It gets faster downhill, and jumping out of a slide keeps the speed. |
| `E` or right-click | Hero skill |
| `F` | Open a chest, talk to the merchant, start a challenge, or summon the boss |
| Click a card | Take an upgrade card. The cursor shows while you choose, and camera mode comes back as soon as you pick. |
| `Tab` | Show stats and items |
| `M` | Show or hide the map legend |
| `Esc` | Menu. Pauses solo games only; a co-op game keeps running. |

## The run

- **Level up** by collecting XP crystals. Each level offers three cards: new weapons (4 slots), weapon upgrades, or **Kitab** tomes (4 slots of stat boosts). Each card rolls a rarity: *Biasa, Luar Biasa, Jarang, Epik, Lagenda*. Rarer cards give bigger boosts.
- **Peti Harta** (chests) cost gold, and each one costs more than the last. They give items. Some chests are free.
- **Labu sayong** pots break when you walk into them and drop gold, sometimes a power-up.
- **Batu Keramat:** stand inside the ring to charge it, then pick a blessing.
- **Pak Saudagar** sells items. Leave without buying and he says "Adios, kawan!", vanishes, and opens shop somewhere else on the map 8 seconds later (check the minimap). Buy something and he packs up for good. **Patung Gergasi** gives a free rare-or-better upgrade.
- **Gelanggang Silat** spawns elite champions. Beat them all to earn a free chest.
- **Minibosses** arrive at 3:00 (*Hantu Raya*) and 6:30 (*Harimau Jadian Agung*).
- **Gerbang Kelembai** is the red boss gate. Press `F` there to summon **Sang Kelembai**. Watch for red warning circles: stomps and falling rocks land there. Her grey curse orbs turn you to stone for a moment. When she dies, step into the **Pintu Kayangan** to win.
- **Gerhana:** at 10:00 the eclipse starts and ghosts pour in without end. Don't wait that long.
- **Co-op:** XP is shared, and the fight never pauses. While you pick a card (level-up, shrine, merchant or statue) you are **Kebal**, immune to damage for 5 seconds. A countdown bar shows at the top of your screen, and your partner sees "MEMILIH · KEBAL 3s" above your head. When it runs out you can be hit, so choose quickly. If several cards are stacked (say, two level-ups at once), each card after the first renews Kebal to **3 seconds**. If your partner falls, stand next to them to revive them.

## Skor (score)

Your score shows under the timer. In co-op it's a shared team score.

| Source | Points |
|---|---|
| Each hantu defeated | 10 to 60, depending on the type |
| Elites | ×5 |
| Hantu Raya / Harimau Jadian Agung / Sang Kelembai | 2,500 / 3,500 / 10,000 |
| Every second survived | 5 |
| Each level gained | 100 |
| Each gold coin | 2 |
| Speed bonus (win only) | 15 per second left before 10:00 |
| **Menang** (win) | your whole score **×1.5**. **Tumbang** (lose) gets no bonus. |

The end screen breaks the score down, counts it up, shows each player's share, and keeps your best score (solo and co-op are tracked separately).

## Heroes

| Hero | Starting weapon | Passive | Skill (`E`) |
|---|---|---|---|
| **Hang Tuah**, Laksamana Melaka | Keris Taming Sari: sweeping slashes | *Taming Sari*: chance to block any hit (up to 35%) | *Tuah Berdaulat*: 4s invulnerable, phantom keris whirl around you |
| **Hang Jebat**, Pahlawan Amuk | Keris Jebat: piercing stabs | *Darah Pendekar*: more damage the lower your HP, plus lifesteal | *Amuk!*: 6s frenzy with attack speed, move speed and lifesteal |
| **Puteri Gunung Ledang**, Puteri Kayangan | Bunga Tujuh Syarat: orbiting flowers | *Kabus Ledang*: glide (hold Jump), evasion, pickup range | *Tujuh Syarat*: freeze every enemy within 15m |
| **Badang**, Si Gagah Perkasa | Batu Badang: lobbed boulders | *Kekuatan Ghaib*: huge HP, armor, knockback | *Hentakan Bumi*: leap and slam a shockwave |
| **Sang Kancil**, Si Cerdik | Lastik Kancil: ricocheting slingshot | *Akal Kancil*: fast, double jump, lucky | *Tipu Helah*: dash and leave an exploding decoy |
| **Mahsuri**, Darah Putih | Sumpahan Mahsuri: slowing curse aura | *Kasih Mahsuri*: strong regen, shared with a nearby ally | *Sumpah Tujuh Keturunan*: heal the team, revive a fallen ally, curse enemies |

**Hantu you'll meet:** Toyol, Pocong, Pontianak, Orang Minyak, Penanggal, Jerangkung, Harimau Jadian and Anak Batu, plus the eclipse ghosts.

---

## Tech notes

- No dependencies. `server.js` uses only Node's built-in modules: HTTP, a small WebSocket implementation with permessage-deflate compression, password lobbies and the leaderboard.
- The server runs the game simulation (`public/js/shared/sim.js`) at 30 Hz and streams compressed snapshots 15 times a second (about 8 KB/s per player early in a run). Each client moves its own hero locally and renders slightly behind the server, so movement feels instant and enemies move smoothly even online.
- Lobby passwords are stored only as salted hashes in the server's memory. The leaderboard is saved to `DATA_DIR/leaderboard.json` (default `./data`).
- The renderer is a custom WebGL2 engine with a dark fantasy PS1 look: a moonlit night, torchlight carried by each hero, glowing eyes, fireflies and a blood-moon eclipse, plus low-resolution pixels, vertex wobble, dithering and stop-motion animation. You can change the retro effects under **Tetapan** (settings).
- Models, music (a gamelan-style loop) and sound effects are all made in code. The game has no image or audio files.
- `npm run build-solo` rebuilds `dist/hikayat-amuk-solo.html` from `public/`.

Megabonk inspired the gameplay. This is an original fan-made game with its own code, models and characters, drawn from Malay folklore, and it is not affiliated with Megabonk or its developer.
