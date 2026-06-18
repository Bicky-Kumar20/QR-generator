import express from "express";
import multer from "multer";
import cors from "cors";
import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import os from "os";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "uploads");
const metaPath = path.join(uploadsDir, "meta.json");

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

const extToMime = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const addresses of Object.values(interfaces)) {
    for (const addr of addresses ?? []) {
      if (addr.family === "IPv4" && !addr.internal) {
        return addr.address;
      }
    }
  }
  return "localhost";
}

function loadMeta() {
  if (!fs.existsSync(metaPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(metaPath, "utf8"));
  } catch {
    return {};
  }
}

function saveFileMeta(filename, data) {
  const meta = loadMeta();
  meta[filename] = data;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
}

function getFileMeta(filename) {
  return loadMeta()[filename] ?? null;
}

const PORT = 3001;
const VITE_PORT = process.env.VITE_PORT || "5173";

function buildPublicUrl(req, pathname) {
  const forwardedHost = req.get("x-forwarded-host");
  const hostHeader = forwardedHost || req.get("host") || `localhost:${VITE_PORT}`;
  let [hostname, port] = hostHeader.split(":");

  if (!port || port === String(PORT)) {
    port = VITE_PORT;
  }

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    hostname = getLocalIp();
  }

  return `http://${hostname}:${port}${pathname}`;
}

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (allowedMimeTypes.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only images, PDF, Word, and text files are allowed."));
    }
  },
});

const app = express();
app.use(cors());

app.get("/api/config", (req, res) => {
  const forwardedHost = req.get("x-forwarded-host");
  const hostHeader = forwardedHost || req.get("host") || `localhost:${VITE_PORT}`;
  const [, portFromHost] = hostHeader.split(":");
  const port = !portFromHost || portFromHost === String(PORT) ? VITE_PORT : portFromHost;
  const ip = getLocalIp();

  res.json({
    localIp: ip,
    port,
    publicBaseUrl: buildPublicUrl(req, ""),
  });
});

app.post("/api/upload", upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded." });
  }

  const filename = req.file.filename;
  const viewPath = `/view/${filename}`;

  saveFileMeta(filename, {
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
  });

  res.json({
    filename,
    name: req.file.originalname,
    size: req.file.size,
    viewPath,
    filePath: `/files/${filename}`,
    fullUrl: buildPublicUrl(req, viewPath),
  });
});

app.get("/files/:filename", (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(uploadsDir, filename);

  if (!fs.existsSync(filePath) || filename === "meta.json") {
    return res.status(404).send("File not found.");
  }

  const meta = getFileMeta(filename);
  const ext = path.extname(filename).toLowerCase();
  const mimeType = meta?.mimeType || extToMime[ext] || "application/octet-stream";
  const originalName = meta?.originalName || filename;

  const viewable = mimeType === "application/pdf" || mimeType.startsWith("image/") || mimeType === "text/plain";
  const disposition = viewable ? "inline" : "attachment";

  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `${disposition}; filename="${originalName}"`);
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.sendFile(filePath);
});

app.get("/view/:filename", (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(uploadsDir, filename);

  if (!fs.existsSync(filePath) || filename === "meta.json") {
    return res.status(404).send("File not found.");
  }

  const meta = getFileMeta(filename);
  const mimeType = meta?.mimeType || extToMime[path.extname(filename).toLowerCase()] || "application/octet-stream";
  const originalName = meta?.originalName || filename;
  const fileUrl = `/files/${filename}`;

  let body = "";

  if (mimeType === "application/pdf") {
    body = `<iframe src="${fileUrl}" title="${originalName}"></iframe>`;
  } else if (mimeType.startsWith("image/")) {
    body = `<img src="${fileUrl}" alt="${originalName}" />`;
  } else if (mimeType === "text/plain") {
    const text = fs.readFileSync(filePath, "utf8");
    body = `<pre>${text.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>`;
  } else {
    body = `
      <div class="fallback">
        <p>Preview is not available for this file type.</p>
        <a class="btn" href="${fileUrl}" download="${originalName}">Download ${originalName}</a>
      </div>`;
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${originalName}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; background: #1a1a2e; color: #fff; min-height: 100vh; display: flex; flex-direction: column; }
    header { padding: 1rem 1.5rem; background: #16213e; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    header h1 { font-size: 1rem; font-weight: 600; word-break: break-all; }
    .actions { display: flex; gap: 0.5rem; }
    .btn { background: #7c3aed; color: #fff; text-decoration: none; padding: 0.5rem 1rem; border-radius: 8px; font-size: 0.875rem; white-space: nowrap; }
    .btn.secondary { background: rgba(255,255,255,0.1); }
    main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 1rem; min-height: 0; }
    iframe { width: 100%; height: calc(100vh - 72px); border: none; background: #fff; border-radius: 8px; }
    img { max-width: 100%; max-height: calc(100vh - 72px); border-radius: 8px; box-shadow: 0 8px 32px rgba(0,0,0,0.4); }
    pre { width: 100%; max-width: 900px; max-height: calc(100vh - 72px); overflow: auto; background: #0f172a; padding: 1.5rem; border-radius: 8px; font-size: 0.9rem; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
    .fallback { text-align: center; }
    .fallback p { margin-bottom: 1rem; color: #94a3b8; }
  </style>
</head>
<body>
  <header>
    <h1>${originalName}</h1>
    <div class="actions">
      <a class="btn secondary" href="${fileUrl}" target="_blank" rel="noreferrer">Open raw file</a>
      <a class="btn" href="${fileUrl}" download="${originalName}">Download</a>
    </div>
  </header>
  <main>${body}</main>
</body>
</html>`);
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File too large. Maximum size is 5 MB." });
  }

  res.status(400).json({ error: err.message || "Upload failed." });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Upload server running on http://localhost:${PORT}`);
  console.log(`Network IP: http://${getLocalIp()}:${PORT}`);
});
