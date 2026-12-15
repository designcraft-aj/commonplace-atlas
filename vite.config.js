import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";

// Paths and per-type data files.
const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "public", "data");
const SRC_DIR = path.join(ROOT, "src");
const FILES = {
  artist: "artists.json",
  author: "authors.json",
  philosopher: "philosophers.json",
};
const COORD_FILES = { country: "country-coords.js", museum: "museum-coords.js" };

// Read a request body to a string.
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => resolve(d));
    req.on("error", reject);
  });
}

// Append a person to its type's JSON file, ensuring a unique kebab id.
function addPerson({ person }) {
  const file = FILES[person?.type];
  if (!file) throw new Error(`Unknown type: ${person?.type}`);
  const p = path.join(DATA_DIR, file);
  const arr = JSON.parse(fs.readFileSync(p, "utf8"));
  const ids = new Set(arr.map((x) => x.id));
  const base = person.id || "entry";
  let id = base,
    n = 2;
  while (ids.has(id)) id = `${base}-${n++}`;
  person.id = id; // client puts id first, so key order is preserved
  arr.push(person);
  fs.writeFileSync(p, JSON.stringify(arr, null, 2) + "\n");
  return { ok: true, id, file };
}

// Insert a "Name": [lon, lat] entry into a coords module (before its closing }).
function addCoord({ target, key, lon, lat }) {
  const file = COORD_FILES[target];
  if (!file) throw new Error(`Unknown coord target: ${target}`);
  if (!key || typeof lon !== "number" || typeof lat !== "number") {
    throw new Error("key, lon and lat are required");
  }
  const p = path.join(SRC_DIR, file);
  let text = fs.readFileSync(p, "utf8");
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`(^|[{\\s,])"?${esc}"?\\s*:`, "m").test(text)) {
    return { ok: true, existed: true };
  }
  const idx = text.lastIndexOf("};");
  if (idx === -1) throw new Error(`Malformed ${file}`);
  const line = `  ${JSON.stringify(key)}: [${lon}, ${lat}],\n`;
  fs.writeFileSync(p, text.slice(0, idx) + line + text.slice(idx));
  return { ok: true, added: true };
}

// Dev-only middleware serving the local editor's POST endpoints.
function editorApi() {
  return {
    name: "atlas-editor-api",
    apply: "serve", // never part of a production build
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== "POST" || !req.url?.startsWith("/api/")) return next();
        const send = (code, obj) => {
          res.statusCode = code;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(obj));
        };
        try {
          const data = JSON.parse((await readBody(req)) || "{}");
          if (req.url === "/api/people") return send(200, addPerson(data));
          if (req.url === "/api/coords") return send(200, addCoord(data));
          return next();
        } catch (e) {
          return send(400, { ok: false, error: String(e?.message || e) });
        }
      });
    },
  };
}

export default defineConfig({ plugins: [editorApi()] });
