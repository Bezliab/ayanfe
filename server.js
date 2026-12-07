const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const sharp = require("sharp");

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.join(__dirname, ".env"));

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;

// Where the site keeps everything that changes while it is running.
// Default: next to the code (data/, letters/, uploads/).
// On a host that gives you ONE persistent volume, set STORAGE_DIR to that volume's
// mount path (e.g. /data) and all three folders are kept inside it.
const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(ROOT_DIR, process.env.STORAGE_DIR)
  : null;
const STORE_ROOT = STORAGE_DIR || ROOT_DIR;
const DATA_DIR = path.join(STORE_ROOT, "data");
const LETTERS_DIR = path.join(STORE_ROOT, "letters");
const UPLOADS_DIR = path.join(STORE_ROOT, "uploads");
const BUNDLED_LETTERS_DIR = path.join(ROOT_DIR, "letters"); // starter letters shipped with the code
const MEMORIES_UPLOAD_DIR = path.join(UPLOADS_DIR, "memories");
const WINS_UPLOAD_DIR = path.join(UPLOADS_DIR, "wins");
const HERO_UPLOAD_DIR = path.join(UPLOADS_DIR, "hero");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");

const ANNIVERSARY_DATE = "2026-04-06";

// Ensure required directories exist
[
  DATA_DIR,
  LETTERS_DIR,
  UPLOADS_DIR,
  MEMORIES_UPLOAD_DIR,
  WINS_UPLOAD_DIR,
  HERO_UPLOAD_DIR,
].forEach((dir) => {
  fs.mkdirSync(dir, { recursive: true });
});

// First run on a fresh storage volume: copy the bundled starter letter(s) across.
// Existing files are never overwritten, so letters you upload later are safe.
if (path.resolve(LETTERS_DIR) !== path.resolve(BUNDLED_LETTERS_DIR)) {
  for (const file of fs.readdirSync(BUNDLED_LETTERS_DIR)) {
    const target = path.join(LETTERS_DIR, file);
    if (/^\d{4}\.json$/.test(file) && !fs.existsSync(target)) {
      fs.copyFileSync(path.join(BUNDLED_LETTERS_DIR, file), target);
    }
  }
}

if (process.env.NODE_ENV === "production" && !STORAGE_DIR) {
  console.warn(
    "Note: STORAGE_DIR is not set, so photos, records and letters are stored inside the project folder.\n" +
      "      Make sure that folder is on a persistent disk, or they will be lost on redeploy.",
  );
}

const MEMORIES_FILE = path.join(DATA_DIR, "memories.json");
const WINS_FILE = path.join(DATA_DIR, "wins.json");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const SECRET_FILE = path.join(DATA_DIR, ".secret");

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, "utf8").trim();
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_FILE, secret, "utf8");
  return secret;
}

const SESSION_SECRET = getSessionSecret();

// Simple two-user credential configuration (Isaac & Esther)
// Passcodes come from environment variables (PASSCODE_ISAAC / PASSCODE_ESTHER).
// The fallbacks below exist ONLY so `npm start` works on your own computer.
// In production (NODE_ENV=production) the server refuses to start without them.
const DEV_PASSCODES = { isaac: "MINE", esther: "ayanfe" };
const missingPasscodes = [];
if (!process.env.PASSCODE_ISAAC) missingPasscodes.push("PASSCODE_ISAAC");
if (!process.env.PASSCODE_ESTHER) missingPasscodes.push("PASSCODE_ESTHER");

if (missingPasscodes.length > 0) {
  if (process.env.NODE_ENV === "production") {
    console.error(
      `Refusing to start: set ${missingPasscodes.join(" and ")} in the environment before hosting publicly.`,
    );
    process.exit(1);
  }
  console.warn(
    `\n⚠️  ${missingPasscodes.join(" and ")} not set — using the local-development defaults.\n` +
      "   Set your own passcodes (see .env.example) BEFORE hosting this site publicly.\n",
  );
}

const USERS = {
  isaac: {
    username: "your sweet man",
    displayName: "Your Sweet Man",
    passcode: process.env.PASSCODE_ISAAC || DEV_PASSCODES.isaac,
  },
  esther: {
    username: "esther",
    displayName: "Esther",
    passcode: process.env.PASSCODE_ESTHER || DEV_PASSCODES.esther,
  },
};

function passcodeMatches(input, expected) {
  const a = crypto.createHash("sha256").update(String(input ?? "")).digest();
  const b = crypto.createHash("sha256").update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

// Simple in-memory brute-force protection for the login route
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map(); // ip -> { count, resetAt }

function loginLockedFor(ip) {
  const entry = loginFailures.get(ip);
  if (!entry) return 0;
  if (Date.now() > entry.resetAt) {
    loginFailures.delete(ip);
    return 0;
  }
  return entry.count >= LOGIN_MAX_FAILURES ? entry.resetAt - Date.now() : 0;
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginFailures.get(ip);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of loginFailures) {
    if (now > entry.resetAt) loginFailures.delete(ip);
  }
}, 10 * 60 * 1000).unref();

function resolveUsername(input) {
  const normalized = String(input || "")
    .trim()
    .toLowerCase();
  if (
    ["isaac", "boy", "man", "your boy", "your sweet man", "admin"].includes(
      normalized,
    )
  ) {
    return "isaac";
  }
  if (
    [
      "esther",
      "ayanfe",
      "àyànfẹ́",
      "àyànfẹ́ mí",
      "powers that be",
      "powersthatbe",
    ].includes(normalized)
  ) {
    return "esther";
  }
  return null;
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(data)
    .digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig)))
    return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  header.split(";").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx > -1) {
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      cookies[key] = decodeURIComponent(val);
    }
  });
  return cookies;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const payload = verifyToken(cookies.ayanfe_session);
  if (!payload || !USERS[payload.username]) return null;
  return {
    username: USERS[payload.username].username,
    displayName: USERS[payload.username].displayName,
  };
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res
      .status(401)
      .json({ error: "Please log in first to upload or edit memories." });
  }
  req.user = user;
  next();
}

// Keep this private gift out of search engines
app.use((_req, res, next) => {
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  next();
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// Multer storage builders
const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".heic",
  ".heif",
]);

const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv",
  ".avi",
  ".3gp",
  ".ogv",
]);

function isVideoFile(file) {
  const mime = String(file?.mimetype || "").toLowerCase();
  const ext = path.extname(file?.originalname || "").toLowerCase();
  return mime.startsWith("video/") || VIDEO_EXTENSIONS.has(ext);
}

function isImageFile(file) {
  const mime = String(file?.mimetype || "").toLowerCase();
  const ext = path.extname(file?.originalname || "").toLowerCase();
  return mime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext);
}

function isAllowedMedia(file, allowedPrefixes) {
  if (allowedPrefixes.includes("image/") && isImageFile(file)) return true;
  if (allowedPrefixes.includes("video/") && isVideoFile(file)) return true;
  return false;
}

function createUpload(destDir, allowedPrefixes) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeBase = path
        .basename(file.originalname || "file", ext)
        .replace(/[^a-zA-Z0-9_-]/g, "-")
        .slice(0, 40);
      const unique = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      cb(null, `${unique}-${safeBase || "upload"}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: 250 * 1024 * 1024 }, // 250MB for videos/photos
    fileFilter: (_req, file, cb) => {
      if (!isAllowedMedia(file, allowedPrefixes)) {
        return cb(new Error("Unsupported file type. Please upload an image or video."));
      }
      cb(null, true);
    },
  });
}

const memoryUpload = createUpload(MEMORIES_UPLOAD_DIR, ["image/", "video/"]);
const winUpload = createUpload(WINS_UPLOAD_DIR, ["image/", "video/"]);
const heroUpload = createUpload(HERO_UPLOAD_DIR, ["image/"]);
const letterFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
});

// ---------------- IMAGE OPTIMISATION ----------------
// Phone photos are often 4-8 MB. Every uploaded image is auto-rotated, resized and
// re-compressed so the site stays fast on mobile data. Videos are stored as-is.
const IMAGE_MAX_DIMENSION = 1800; // longest side of the full-size image
const HERO_MAX_DIMENSION = 1600;
const THUMB_MAX_DIMENSION = 640; // used for timeline grid + home teaser

async function optimiseImage(file, { maxDimension = IMAGE_MAX_DIMENSION, thumbnail = false } = {}) {
  const srcPath = file.path;
  const dir = path.dirname(srcPath);
  const ext = path.extname(srcPath).toLowerCase();
  const stem = path.basename(srcPath, path.extname(srcPath));

  try {
    // Animated GIFs are left untouched (resizing would flatten the animation)
    if (ext === ".gif") return { filename: path.basename(srcPath), thumbFilename: null };

    const meta = await sharp(srcPath).metadata();
    const keepPng = ext === ".png" && meta.hasAlpha;
    const outExt = keepPng ? ".png" : ".jpg";
    const outName = `${stem}${outExt}`;
    const outPath = path.join(dir, outName);

    const base = () =>
      sharp(srcPath).rotate().resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      });

    // Write to a temp name first so we never clobber the source when extensions match
    const tmpPath = path.join(dir, `${stem}.optimised${outExt}`);
    await (keepPng
      ? base().png({ compressionLevel: 9 })
      : base().jpeg({ quality: 82, mozjpeg: true })
    ).toFile(tmpPath);

    let thumbFilename = null;
    if (thumbnail) {
      thumbFilename = `${stem}-thumb.jpg`;
      await sharp(srcPath)
        .rotate()
        .resize({
          width: THUMB_MAX_DIMENSION,
          height: THUMB_MAX_DIMENSION,
          fit: "inside",
          withoutEnlargement: true,
        })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 76, mozjpeg: true })
        .toFile(path.join(dir, thumbFilename));
    }

    await fs.promises.unlink(srcPath);
    await fs.promises.rename(tmpPath, outPath);
    return { filename: outName, thumbFilename };
  } catch (err) {
    fs.promises.unlink(srcPath).catch(() => {});
    const isHeic = [".heic", ".heif"].includes(ext);
    const e = new Error(
      isHeic
        ? "HEIC/HEIF photos can't be processed here. Please export it as a JPG (iPhone: Settings → Camera → Formats → Most Compatible) and upload again."
        : "That image could not be read. Please try a different file (JPG, PNG or WebP).",
    );
    e.status = 400;
    throw e;
  }
}

// Turns a public "/uploads/..." URL into a real file path inside UPLOADS_DIR (or null)
function uploadUrlToPath(urlPath) {
  if (!urlPath || !urlPath.startsWith("/uploads/")) return null;
  const filePath = path.join(UPLOADS_DIR, urlPath.slice("/uploads/".length));
  return filePath.startsWith(UPLOADS_DIR + path.sep) ? filePath : null;
}

function removeUploadedFile(urlPath) {
  const filePath = uploadUrlToPath(urlPath);
  if (filePath && fs.existsSync(filePath)) {
    fs.unlink(filePath, () => {});
  }
}

// Helper to resolve hero photo (supports config.json OR manual drop into uploads/hero/)
function resolveHeroPhoto() {
  const config = readJson(CONFIG_FILE, {});
  if (config.heroPhoto) {
    const full = uploadUrlToPath(config.heroPhoto);
    if (full && fs.existsSync(full)) return config.heroPhoto;
  }

  // Check uploads/hero/ for any image file dropped manually
  if (fs.existsSync(HERO_UPLOAD_DIR)) {
    const files = fs
      .readdirSync(HERO_UPLOAD_DIR)
      .filter((f) => /\.(jpe?g|png|webp|gif|avif)$/i.test(f))
      .sort()
      .reverse();
    if (files.length > 0) {
      return `/uploads/hero/${files[0]}`;
    }
  }

  // Bundled, pre-optimised portrait (lives in public/ so it survives persistent-disk mounts)
  if (fs.existsSync(path.join(PUBLIC_DIR, "assets", "hero-esther.jpg"))) {
    return "/assets/hero-esther.jpg";
  }

  return "/assets/hero-placeholder.svg";
}

// ---------------- AUTH ROUTES ----------------
app.get("/api/auth/me", (req, res) => {
  const user = getAuthenticatedUser(req);
  res.json({ authenticated: Boolean(user), user });
});

app.post("/api/auth/login", (req, res) => {
  const lockedMs = loginLockedFor(req.ip);
  if (lockedMs > 0) {
    return res.status(429).json({
      error: `Too many wrong attempts. Please try again in ${Math.ceil(lockedMs / 60000)} minute(s).`,
    });
  }

  const { username, passcode } = req.body || {};
  const key = resolveUsername(username);
  if (!key || !USERS[key]) {
    return res
      .status(401)
      .json({ error: "Unknown user. Choose Esther or Your Sweet Man." });
  }
  if (!passcodeMatches(passcode, USERS[key].passcode)) {
    recordLoginFailure(req.ip);
    return res
      .status(401)
      .json({ error: "Incorrect passcode. Please try again." });
  }

  loginFailures.delete(req.ip);
  const token = signToken({
    username: key,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
  });

  const secureFlag = req.secure ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `ayanfe_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${secureFlag}`,
  );
  res.json({
    authenticated: true,
    user: {
      username: USERS[key].username,
      displayName: USERS[key].displayName,
    },
  });
});

app.post("/api/auth/logout", (req, res) => {
  const secureFlag = req.secure ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `ayanfe_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`,
  );
  res.json({ ok: true });
});

// ---------------- CONFIG & HERO ROUTE ----------------
app.get("/api/config", (_req, res) => {
  const config = readJson(CONFIG_FILE, {});
  res.json({
    siteName: "ÀYÀNFẸ́",
    anniversaryDate: ANNIVERSARY_DATE,
    heroPhoto: resolveHeroPhoto(),
    updatedAt: config.updatedAt || null,
  });
});

app.post("/api/hero", requireAuth, heroUpload.single("photo"), async (req, res) => {
  if (!req.file) {
    return res
      .status(400)
      .json({ error: "Please select an image file for Esther’s photo." });
  }
  const { filename } = await optimiseImage(req.file, {
    maxDimension: HERO_MAX_DIMENSION,
  });
  const heroPhoto = `/uploads/hero/${filename}`;
  const config = readJson(CONFIG_FILE, {});
  config.heroPhoto = heroPhoto;
  config.updatedAt = new Date().toISOString();
  config.updatedBy = req.user.displayName;
  writeJson(CONFIG_FILE, config);
  res.json({ heroPhoto });
});

// ---------------- MEMORIES ROUTES ----------------
function sortMemoriesChronological(list) {
  return [...list].sort((a, b) => {
    const dateCmp = String(a.dateTaken || "").localeCompare(
      String(b.dateTaken || ""),
    );
    if (dateCmp !== 0) return dateCmp;
    return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
  });
}

function getMemoryCounts(memories) {
  const her = memories.filter((m) => m.type === "her").length;
  const our = memories.filter((m) => m.type === "our").length;
  return { her, our, total: memories.length };
}

app.get("/api/memories", (_req, res) => {
  const memories = sortMemoriesChronological(readJson(MEMORIES_FILE, []));
  res.json({ memories, counts: getMemoryCounts(memories) });
});

app.post(
  "/api/memories",
  requireAuth,
  memoryUpload.single("media"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ error: "Please choose a photo or video to upload." });
      }
      const { dateTaken, caption = "", location = "", type } = req.body || {};
      if (!dateTaken || !/^\d{4}-\d{2}-\d{2}$/.test(dateTaken)) {
        fs.unlink(req.file.path, () => {});
        return res
          .status(400)
          .json({ error: "Please provide a valid Date Taken (YYYY-MM-DD)." });
      }

      const detectedType = dateTaken < ANNIVERSARY_DATE ? "her" : "our";
      const finalType = type === "her" || type === "our" ? type : detectedType;
      const mediaType = isVideoFile(req.file) ? "video" : "image";

      let storedName = req.file.filename;
      let thumbName = null;
      if (mediaType === "image") {
        const processed = await optimiseImage(req.file, { thumbnail: true });
        storedName = processed.filename;
        thumbName = processed.thumbFilename;
      }

      const newMemory = {
        id: crypto.randomUUID(),
        mediaUrl: `/uploads/memories/${storedName}`,
        thumbUrl: thumbName ? `/uploads/memories/${thumbName}` : null,
        mediaType,
        dateTaken,
        caption: String(caption).trim(),
        location: String(location).trim(),
        type: finalType,
        uploadedBy: req.user.displayName,
        createdAt: new Date().toISOString(),
      };

      const memories = readJson(MEMORIES_FILE, []);
      memories.push(newMemory);
      const sorted = sortMemoriesChronological(memories);
      writeJson(MEMORIES_FILE, sorted);

      res.status(201).json({ memory: newMemory, counts: getMemoryCounts(sorted) });
    } catch (err) {
      res
        .status(err.status || 500)
        .json({ error: err.message || "Failed to save memory." });
    }
  },
);

app.delete("/api/memories/:id", requireAuth, (req, res) => {
  const memories = readJson(MEMORIES_FILE, []);
  const idx = memories.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: "Memory not found." });
  }
  const [removed] = memories.splice(idx, 1);
  writeJson(MEMORIES_FILE, memories);

  removeUploadedFile(removed.mediaUrl);
  removeUploadedFile(removed.thumbUrl);

  res.json({ ok: true, counts: getMemoryCounts(memories) });
});

// ---------------- HER WINS ROUTES ----------------
function sortWins(list) {
  return [...list].sort((a, b) => {
    const cmp = String(b.date || "").localeCompare(String(a.date || ""));
    if (cmp !== 0) return cmp;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
}

app.get("/api/wins", (_req, res) => {
  const wins = readJson(WINS_FILE, []);
  res.json({ wins: sortWins(wins) });
});

app.post("/api/wins", requireAuth, winUpload.single("image"), async (req, res) => {
  const { date, title, description } = req.body || {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: "Please select a valid date." });
  }
  if (!title || !String(title).trim()) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: "Please enter a title for her win." });
  }
  if (!description || !String(description).trim()) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: "Please enter a description." });
  }

  let winFilename = req.file ? req.file.filename : null;
  const winIsVideo = req.file ? isVideoFile(req.file) : false;
  if (req.file && !winIsVideo) {
    winFilename = (await optimiseImage(req.file)).filename;
  }

  const newWin = {
    id: crypto.randomUUID(),
    date,
    title: String(title).trim(),
    description: String(description).trim(),
    imageUrl: winFilename ? `/uploads/wins/${winFilename}` : null,
    mediaType: req.file ? (winIsVideo ? "video" : "image") : null,
    uploadedBy: req.user.displayName,
    createdAt: new Date().toISOString(),
  };

  const wins = readJson(WINS_FILE, []);
  wins.push(newWin);
  writeJson(WINS_FILE, sortWins(wins));

  res.status(201).json({ win: newWin });
});

app.delete("/api/wins/:id", requireAuth, (req, res) => {
  const wins = readJson(WINS_FILE, []);
  const idx = wins.findIndex((w) => w.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Win not found." });
  const [removed] = wins.splice(idx, 1);
  writeJson(WINS_FILE, wins);

  removeUploadedFile(removed.imageUrl);
  res.json({ ok: true });
});

// ---------------- LOVE LETTERS (JSON SYSTEM) ----------------
function validateLetterJson(obj) {
  if (!obj || typeof obj !== "object") return "Letter JSON must be an object.";
  const year = Number(obj.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return 'Letter JSON must include a valid numeric "year" (e.g. 2026).';
  }
  if (!obj.title || typeof obj.title !== "string") {
    return 'Letter JSON must include a "title" string.';
  }
  if (!Array.isArray(obj.paragraphs) || obj.paragraphs.length === 0) {
    return 'Letter JSON must include a non-empty "paragraphs" array.';
  }
  return null;
}

function loadAllLetters() {
  if (!fs.existsSync(LETTERS_DIR)) return [];
  const files = fs
    .readdirSync(LETTERS_DIR)
    .filter((f) => f.toLowerCase().endsWith(".json"));
  const letters = [];
  for (const file of files) {
    const fullPath = path.join(LETTERS_DIR, file);
    const parsed = readJson(fullPath, null);
    if (parsed && !validateLetterJson(parsed)) {
      letters.push({
        year: Number(parsed.year),
        title: parsed.title,
        date: parsed.date || "",
        paragraphs: parsed.paragraphs.map((p) => String(p)),
        closing: parsed.closing || "",
        signature: parsed.signature || "",
        filename: file,
      });
    }
  }
  // Latest year first
  letters.sort((a, b) => b.year - a.year);
  return letters;
}

app.get("/api/letters", (_req, res) => {
  const letters = loadAllLetters();
  res.json({
    years: letters.map((l) => l.year),
    latestYear: letters.length > 0 ? letters[0].year : null,
    letters,
  });
});

app.get("/api/letters/:year", (req, res) => {
  const year = Number(req.params.year);
  const letters = loadAllLetters();
  const found = letters.find((l) => l.year === year);
  if (!found)
    return res
      .status(404)
      .json({ error: `No letter found for ${req.params.year}.` });
  res.json({ letter: found });
});

app.post(
  "/api/letters",
  requireAuth,
  letterFileUpload.single("letterFile"),
  (req, res) => {
    try {
      let parsed = null;
      if (req.file) {
        parsed = JSON.parse(req.file.buffer.toString("utf8"));
      } else if (req.body && req.body.jsonText) {
        parsed = JSON.parse(req.body.jsonText);
      } else if (req.body && req.body.year) {
        parsed = req.body;
      }

      const errMsg = validateLetterJson(parsed);
      if (errMsg) {
        return res.status(400).json({ error: errMsg });
      }

      const cleanLetter = {
        year: Number(parsed.year),
        title: String(parsed.title).trim(),
        date: String(parsed.date || "Happy Birthday, my love.").trim(),
        paragraphs: parsed.paragraphs
          .map((p) => String(p).trim())
          .filter(Boolean),
        closing: String(parsed.closing || "Forever yours,").trim(),
        signature: String(parsed.signature || "Your Sweet Man").trim(),
      };

      const targetFile = path.join(LETTERS_DIR, `${cleanLetter.year}.json`);
      writeJson(targetFile, cleanLetter);

      res.status(201).json({
        letter: cleanLetter,
        filename: `${cleanLetter.year}.json`,
      });
    } catch (err) {
      res
        .status(400)
        .json({ error: "Invalid JSON file or syntax: " + err.message });
    }
  },
);

// ---------------- STATIC & PAGE ROUTES ----------------
const DAY = 24 * 60 * 60 * 1000;

// Uploaded files have unique timestamped names, so they can be cached for a long time.
// (The hero folder allows manual drops with reusable names, so it gets a shorter cache.)
app.use(
  "/uploads",
  express.static(UPLOADS_DIR, {
    maxAge: 30 * DAY,
    setHeaders: (res, filePath) => {
      if (filePath.startsWith(HERO_UPLOAD_DIR)) {
        res.setHeader("Cache-Control", "public, max-age=86400");
      } else {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
      }
    },
  }),
);

// For host health checks
app.get("/healthz", (_req, res) => {
  res.type("text/plain").send("ok");
});

app.get("/robots.txt", (_req, res) => {
  res.type("text/plain").send("User-agent: *\nDisallow: /\n");
});

// HTML pages are served through a tiny template step so that share-preview tags
// (og:image etc.) get an absolute URL. Set SITE_URL, or it is read from the request.
const PAGE_FILES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/timeline": "timeline.html",
  "/timeline.html": "timeline.html",
  "/letter": "letter.html",
  "/letter.html": "letter.html",
  "/wins": "wins.html",
  "/wins.html": "wins.html",
  "/upload": "upload.html",
  "/upload.html": "upload.html",
};

app.get(Object.keys(PAGE_FILES), (req, res, next) => {
  const file = path.join(PUBLIC_DIR, PAGE_FILES[req.path]);
  fs.readFile(file, "utf8", (err, html) => {
    if (err) return next(err);
    const siteUrl = (
      process.env.SITE_URL || `${req.protocol}://${req.get("host")}`
    ).replace(/\/+$/, "");
    res
      .type("html")
      .set("Cache-Control", "no-cache")
      .send(html.replaceAll("%SITE_URL%", siteUrl));
  });
});

// CSS / JS / icons: cached for an hour, then revalidated (so edits show up quickly)
app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    maxAge: "1h",
    setHeaders: (res, filePath) => {
      if (/\.(png|jpe?g|svg|ico|webp)$/i.test(filePath)) {
        res.setHeader("Cache-Control", "public, max-age=604800");
      }
    },
  }),
);

// Global error handler (including Multer file size/type errors)
app.use((err, _req, res, _next) => {
  console.error(err);
  const status =
    err.status || (err instanceof multer.MulterError ? 400 : 500);
  res.status(status).json({
    error:
      status === 500
        ? "Something went wrong on the server. Please try again."
        : err.message || "Something went wrong.",
  });
});

app.listen(PORT, () => {
  console.log(
    `ÀYÀNFẸ́ birthday memory site running at http://localhost:${PORT}`,
  );
});
