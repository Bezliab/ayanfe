# ÀYÀNFẸ́ — Birthday Memory Website for Esther

A soft pink, cream, and gold romantic birthday memory archive built for **Esther** (_Àyànfẹ́ mí_, _Powers That Be_).

---

## 1. Quick Start (Run Locally)

```bash
npm install
npm start
```

Then open **http://localhost:3000** in your browser (or on your phone over the same Wi-Fi using your computer's local IP).

---

## 2. Login (Upload Page)

Both you and Esther sign in on the **Upload** page (`/upload`) to add photos, videos, wins, and yearly letters. Choose your name in the dropdown (`Your Sweet Man` or `Esther (Àyànfẹ́ mí)`) and enter your passcode.

Passcodes are **not stored in the code**. They come from environment variables (see `.env.example`):

| Variable          | What it is                                       |
| ----------------- | ------------------------------------------------ |
| `PASSCODE_ISAAC`  | Passcode for **Your Sweet Man**                  |
| `PASSCODE_ESTHER` | Passcode for **Esther (Àyànfẹ́ mí)**              |
| `SESSION_SECRET`  | Long random string that signs the login cookies  |
| `NODE_ENV`        | Set to `production` when hosting                 |
| `SITE_URL`        | _(optional)_ final address, for share previews   |

- **Locally:** if the passcodes are not set, `npm start` falls back to development-only defaults (`MINE` / `ayanfe`) and prints a warning.
- **When hosting:** set `NODE_ENV=production`. The server then **refuses to start** unless both passcodes are set, so the weak defaults can never go live by accident.
- After 8 wrong attempts from the same address the login is locked for 15 minutes.
- Never upload or commit your real `.env` file.

---

## 3. Where To Put JSON Letter Files

All birthday letters live inside the **`letters/`** folder as `<year>.json` files:

- Starter letter: `letters/2026.json`
- Next year's letter: `letters/2027.json` (and so on)

You have **two ways** to add or update a letter:

1. **Drop a `.json` file directly into `letters/`** (e.g., `letters/2027.json`). The Love Letter page automatically scans `letters/`, shows every year in the dropdown, and opens the **latest year** by default.
2. **Upload from the website:** Go to **Upload → Upload New Year Letter**, choose a `.json` file (or paste the JSON), and click **Save Birthday Letter**.

Required JSON format:

```json
{
  "year": 2026,
  "title": "My Dearest Esther, My Àyànfẹ́ Mí",
  "date": "Happy Birthday, my love.",
  "paragraphs": ["Paragraph 1 text...", "Paragraph 2 text..."],
  "closing": "Forever yours,",
  "signature": "Your Sweet Man"
}
```

---

## 4. Where To Put Photos & Videos

1. **Esther's Smiling Hero Photo (Home Page):**
   - A pre-optimised portrait is already bundled at `public/assets/hero-esther.jpg` (1200px wide, ~100 KB) and is used until you upload a different one.
   - **Easiest way to change it:** Sign in on `/upload` → click the **Hero Portrait** tab → upload her photo.
   - **Manual folder drop:** Put an image file inside **`uploads/hero/`** (it takes priority over the bundled one).
2. **Timeline Photos & Videos:**
   - Sign in on `/upload` → **Upload Photo / Video** → pick the file, choose **Date Taken** (required), add a caption and optional location.
   - Dates before `2026-04-06` automatically select **Her Memory**; dates from `2026-04-06` onwards automatically select **Our Memory** (you can still change it manually).
   - Media files are saved in **`uploads/memories/`**, and metadata is saved in **`data/memories.json`** sorted chronologically by Date Taken.
3. **Her Wins Photos:**
   - Add achievements on **`/wins`** (`+ Add A New Win`) or **`/upload`** (`Add Her Win` tab).
   - Optional win photos are saved in **`uploads/wins/`**, and win records are saved in **`data/wins.json`**.

### Automatic image optimisation

Every photo you upload is **auto-rotated, resized (max 1800px; hero 1600px) and recompressed**, and the timeline gets a small 640px thumbnail so pages load fast on mobile data. Location/EXIF data is stripped from the saved copy. Animated GIFs are left untouched.

- **Supported photos:** JPG, PNG, WebP, AVIF, GIF. **HEIC/HEIF (iPhone) is rejected with a clear message** — export as JPG first (iPhone: _Settings → Camera → Formats → Most Compatible_).
- **Videos are not re-encoded.** Use **MP4 (H.264)** so they play on every phone; `.mov` from iPhones and HEVC videos may not play in some browsers. Keep each file under your host's upload limit (the app allows 250 MB; hosts/proxies such as Cloudflare often cap it at 100 MB).
- One Date Taken / caption / location applies to every file chosen in the same upload, so upload in batches that share a date.

### Yearly birthday count & anniversary banner (home page)

The small line above "Happy Birthday, Esther" updates itself every year, with no editing needed:

- **Birthday count:** from **9 December 2026** it reads "First Birthday As My Girl". Every 9 December it moves up one (Second on 9 Dec 2027, Third on 9 Dec 2028, ...) and stays until the next 9 December. Before 9 Dec 2026 it shows "First".
- **Anniversary:** on **6 April** it switches to "Happy First Anniversary, My Love" (**2027** is the first, 2028 the Second, ...). Change `showForDays` in `public/js/common.js` (default `1`) to keep it up for more days.
- On the anniversary the **heading** ("Happy Anniversary, Esther"), the **quote under it**, the **final note** at the bottom and the browser tab title switch to anniversary wording too. Edit that wording in `ANNIVERSARY_COPY` in `public/js/home.js`.
- It uses the visitor's own date. To preview any day, open the home page with `?previewDate=YYYY-MM-DD`, e.g. `/?previewDate=2027-04-06` or `/?previewDate=2028-12-09`.
- The rules live in `getEyebrowText()` in `public/js/home.js`; the dates are in `public/js/common.js`.

### Privacy & search engines

The site tells search engines **not** to index it (`noindex` meta tags, `X-Robots-Tag` header and `robots.txt`). Anyone who has the exact link can still open the pages and photo URLs, so share the link only with Esther.

---

## 5. Easy Hosting Guide

Because uploads and JSON records are saved to disk (`data/`, `letters/`, `uploads/`), host on a Node.js host with **persistent storage** (a persistent disk/volume):

- **Railway / Render (with Persistent Disk) / Fly.io (with Volume) / Any VPS (DigitalOcean, Hetzner, etc.):**
  - Build command: `npm install`
  - Start command: `npm start`
  - Mount persistent storage for **`data/`**, **`letters/`** and **`uploads/`** (or run on a VPS with `pm2 start server.js --name ayanfe` behind Nginx/Caddy HTTPS).
  - Set these environment variables in the host dashboard: `NODE_ENV=production`, `PASSCODE_ISAAC`, `PASSCODE_ESTHER`, `SESSION_SECRET` (and optionally `SITE_URL`).
  - `data/` and `uploads/` are in `.gitignore` on purpose: they are your live content and must stay on the persistent disk, not in git. Without a persistent disk they are wiped on every redeploy.
  - If you mount a disk over `letters/`, copy `letters/2026.json` onto it once.
  - Behind Nginx, raise the upload limit (`client_max_body_size 250M;`).
  - `sharp` (the image library) installs a prebuilt binary during `npm install`; no extra system packages are needed on common hosts.
