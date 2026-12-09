# Putting Hikayat Amuk online (Singapore server)

The game server is `server.js`. It needs Node.js 18+ and nothing else (no `npm install`).
Put it in a **Singapore** data centre and players in Malaysia and Singapore get a low ping.
Once it's online, players just open your link. Solo, password lobbies, co-op and the leaderboard all run from that link.

Pick one of the options below.

| | Cost per month | Credit card | Sleeps when idle? | Leaderboard |
|---|---|---|---|---|
| **Render + Upstash** (free) | $0 | Usually not needed | Yes: after 15 min, the next visitor waits about a minute | Permanent (in Upstash) |
| **Fly.io** (lowest cost, always quick) | About US$2.34 of usage, inside Fly's $5 monthly Free plan allowance | Required | No, always on | Permanent (Fly volume) |

Both run in **Singapore** and handle about 3–4 games at once.

---

## FREE: Render (Singapore) + Upstash (leaderboard)

Costs nothing. Normally neither service asks for a credit card (Render sometimes asks for a card to verify an account, but the free plan isn't charged). You need three free accounts: GitHub, Render and Upstash. It takes about 15 minutes, all in the browser.

**1. Put the game on GitHub**

1. Sign up at https://github.com and click **New repository**. Name it `hikayat-amuk`. Public or Private both work. Click **Create repository**.
2. Click **uploading an existing file**. Open the unzipped `hikayat-amuk` folder, select **everything inside it** (`server.js`, `render.yaml`, the `public` folder and the rest) and drag it all onto the page. `server.js` must end up at the top level, not inside another folder.
3. Click **Commit changes**.

**2. Make the free leaderboard database (Upstash)**

Render's free plan wipes its disk whenever the server restarts or goes to sleep, so the scores are stored here instead.

1. Sign up at https://upstash.com and choose **Create Database** under Redis.
2. Name it `hikayat`. Pick the region closest to Singapore that's offered, and the **Free** plan.
3. Open the database and find the **REST API** section. Copy **UPSTASH_REDIS_REST_URL** and **UPSTASH_REDIS_REST_TOKEN**. You'll paste them in the next step.

**3. Start the server (Render)**

1. Sign up at https://render.com with your GitHub account.
2. Click **New → Blueprint**, pick your `hikayat-amuk` repository, and click **Apply/Deploy**. It reads `render.yaml`: free plan, **Singapore** region.
3. When it asks for `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, paste the two values from Upstash.
4. Wait for the deploy to finish, then open the address it shows: `https://hikayat-amuk-xxxx.onrender.com`. Send that link to your friends.

If Blueprint isn't offered, use **New → Web Service** instead and pick the repository:
- Region **Singapore**, Instance type **Free**
- Build command `node --version`, Start command `node server.js`
- Under **Environment**, add `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `MAX_GAMES` = `4`

**What "free" means here**

- **Sleeping:** with nobody on it for 15 minutes, the server goes to sleep. The next person to open the link waits about a minute while it wakes up. While anyone is playing it stays awake.
- **Small CPU:** the free server is enough for **about 4 games at once** (solo or duo). With more, a "Server is busy" message asks the next host to wait. Change `MAX_GAMES` to adjust this.
- **Restarts:** Render may restart a free server at any time. Games in progress at that moment end, but the leaderboard is safe in Upstash.
- **Updating:** upload changed files to GitHub. Render redeploys by itself.

**Optional: keep it awake.** A free pinging service (for example cron-job.org or UptimeRobot) can open `https://<your-app>.onrender.com/healthz` every 10 minutes so the server never sleeps. Render gives each account 750 free hours a month. One server running all month uses about 744, so then don't run a second free Render service.

**Quick check:** open `https://<your-app>.onrender.com/api/info`. It should show `"regionLabel":"Singapura"` and `"storage":"upstash"`.

---

## Option B: Fly.io, region `sin` (lowest cost, no long wake-up)

The leaderboard is saved on a small volume, so it survives restarts and redeploys. `fly.toml` and the `Dockerfile` are already set up for Singapore.

**1. Install the Fly command line tool**

- Windows (PowerShell): `pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"` (if `pwsh` isn't found, use `powershell` instead)
- macOS: `brew install flyctl`
- macOS / Linux: `curl -L https://fly.io/install.sh | sh`

**2. Sign up or log in**

```
fly auth signup      (or: fly auth login)
```

**3. Pick a name**

Open `fly.toml` and change `app = "hikayat-amuk-CHANGE-ME"` to a unique name, for example `hikayat-amuk-ali`. Your game will live at `https://<that-name>.fly.dev`.

**4. Create the app and volume, then deploy** (run these in the game folder, the one with `server.js`):

```
fly apps create hikayat-amuk-ali
fly volumes create hikayat_data --region sin --size 1
fly deploy
fly scale count 1
```

If the volume command warns that one volume has no redundancy, answer **y**. Lobbies live in one machine's memory, so the game is meant to run on exactly one machine.

**5. Play**

Open `https://hikayat-amuk-ali.fly.dev`. The title screen should say **Pelayan Singapura** with your ping.

**Updating later:** change the files and run `fly deploy` again. The leaderboard stays.
**Logs:** `fly logs`. **Stop it:** `fly scale count 0`.

**Always on:** `fly.toml` keeps the machine running (`auto_stop_machines = "off"`). A machine that sleeps starts with almost no spare CPU after it wakes, which made games stutter and drop.

**Cost:** the setup is the cheapest Fly machine (`shared-cpu-1x`, 256 MB, about $2.19 a month if it runs all month) plus a 1 GB volume ($0.15 a month), and game traffic to Asia is $0.04 per GB. That fits inside the Free plan's $5 of monthly usage, so the bill is normally $0. The Free plan needs a credit card, and anything over $5 is charged as pay-as-you-go. Check https://fly.io/pricing before you deploy.

---

## Option C: Any VPS in Singapore or Malaysia

On any Linux server with Node.js 18+:

```
ONLINE=1 PORT=8080 DATA_DIR=/var/lib/hikayat node server.js
```

Put an HTTPS reverse proxy in front of it. For example, with Caddy (it gets the certificate automatically), the whole `Caddyfile` is:

```
game.your-domain.com {
    reverse_proxy localhost:8080
}
```

WebSockets pass through Caddy without extra settings. Keep the server running with `systemd` or `pm2`.

---

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `7777` (cloud hosts set it) | Port the server listens on |
| `ONLINE` | off (on automatically on Fly / Render / Koyeb / Railway) | Online mode: hides LAN addresses, doesn't open a browser |
| `DATA_DIR` | `./data` | Folder for `leaderboard.json` |
| `REGION_LABEL` | `Singapura` on Fly `sin` | Server name shown to players |
| `MAX_PER_IP` | `10` | Max simultaneous connections from one IP address |
| `MAX_GAMES` | no limit (`4` in render.yaml) | Max games running at once. Extra hosts see "Server is busy" |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | not set | Keep the leaderboard in an Upstash Redis database, so it survives a wiped disk |

## What the server does to stay healthy online

- Compresses all game traffic (WebSocket permessage-deflate) and sends 15 snapshots a second instead of 30, which is about 8 KB/s per player early in a run.
- Sends keep-alive pings so cloud proxies don't drop idle lobbies, and closes dead connections.
- Keeps a player's seat for 45 seconds if their connection drops mid-run. The game reconnects by itself and puts them back in the same run. In co-op the partner keeps playing; solo runs pause.
- Lets bursts of messages through: a busy server that falls behind reads a backlog all at once, and that no longer gets players kicked.
- Limits connections per IP, message rate per player, and the number of lobbies.
- Stores lobby passwords only as salted hashes in memory, and blocks a player for 15 seconds after 5 wrong passwords in a row.
- Records a run on the leaderboard only when it lasted 30 seconds or more. Scores are computed on the server, not sent by players.
