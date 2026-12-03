const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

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
const DATA_DIR = path.join(ROOT_DIR, "data");
const LETTERS_DIR = path.join(ROOT_DIR, "letters");
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");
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
const USERS = {
  isaac: {
    username: "your sweet man",
    displayName: "Your Sweet Man",
    passcode: process.env.PASSCODE_ISAAC || "MINE",
  },
  esther: {
    username: "esther",
    displayName: "Esther",
    passcode: process.env.PASSCODE_ESTHER || "ayanfe",
  },
};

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

// Helper to resolve hero photo (supports config.json OR manual drop into uploads/hero/)
function resolveHeroPhoto() {
  const config = readJson(CONFIG_FILE, {});
  if (config.heroPhoto) {
    const rel = config.heroPhoto.replace(/^\/+/, "");
    const full = path.join(ROOT_DIR, rel);
    if (fs.existsSync(full)) return config.heroPhoto;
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

  return "/assets/hero-placeholder.svg";
}

// ---------------- AUTH ROUTES ----------------
app.get("/api/auth/me", (req, res) => {
  const user = getAuthenticatedUser(req);
  res.json({ authenticated: Boolean(user), user });
});

app.post("/api/auth/login", (req, res) => {
  const { username, passcode } = req.body || {};
  const key = resolveUsername(username);
  if (!key || !USERS[key]) {
    return res
      .status(401)
      .json({ error: "Unknown user. Choose Esther or Your Sweet Man." });
  }
  if (String(passcode || "") !== USERS[key].passcode) {
    return res
      .status(401)
      .json({ error: "Incorrect passcode. Please try again." });
  }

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

app.post("/api/hero", requireAuth, heroUpload.single("photo"), (req, res) => {
  if (!req.file) {
    return res
      .status(400)
      .json({ error: "Please select an image file for Esther’s photo." });
  }
  const heroPhoto = `/uploads/hero/${req.file.filename}`;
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
  (req, res) => {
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

      const newMemory = {
        id: crypto.randomUUID(),
        mediaUrl: `/uploads/memories/${req.file.filename}`,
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
      res.status(500).json({ error: err.message || "Failed to save memory." });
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

  if (removed.mediaUrl && removed.mediaUrl.startsWith("/uploads/")) {
    const filePath = path.join(ROOT_DIR, removed.mediaUrl.replace(/^\/+/, ""));
    if (filePath.startsWith(UPLOADS_DIR) && fs.existsSync(filePath)) {
      fs.unlink(filePath, () => {});
    }
  }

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

app.post("/api/wins", requireAuth, winUpload.single("image"), (req, res) => {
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

  const newWin = {
    id: crypto.randomUUID(),
    date,
    title: String(title).trim(),
    description: String(description).trim(),
    imageUrl: req.file ? `/uploads/wins/${req.file.filename}` : null,
    mediaType: req.file ? (isVideoFile(req.file) ? "video" : "image") : null,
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

  if (removed.imageUrl && removed.imageUrl.startsWith("/uploads/")) {
    const filePath = path.join(ROOT_DIR, removed.imageUrl.replace(/^\/+/, ""));
    if (filePath.startsWith(UPLOADS_DIR) && fs.existsSync(filePath)) {
      fs.unlink(filePath, () => {});
    }
  }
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
app.use("/uploads", express.static(UPLOADS_DIR));
app.use(express.static(PUBLIC_DIR));

app.get("/timeline", (_req, res) =>
  res.sendFile("timeline.html", { root: PUBLIC_DIR }),
);
app.get("/letter", (_req, res) =>
  res.sendFile("letter.html", { root: PUBLIC_DIR }),
);
app.get("/wins", (_req, res) =>
  res.sendFile("wins.html", { root: PUBLIC_DIR }),
);
app.get("/upload", (_req, res) =>
  res.sendFile("upload.html", { root: PUBLIC_DIR }),
);

// Global error handler (including Multer file size/type errors)
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Something went wrong." });
});

app.listen(PORT, () => {
  console.log(
    `ÀYÀNFẸ́ birthday memory site running at http://localhost:${PORT}`,
  );
});
