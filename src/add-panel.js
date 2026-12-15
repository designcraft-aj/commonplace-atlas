// "Add new resource" sidebar (dev only; wired from main.js behind
// import.meta.env.DEV). Lets me add an artist — optionally with their artwork —
// from inside the atlas. Populates country/museum pickers from the coord lookups
// and POSTs to the dev API in vite.config.js, which writes the JSON (and coords)
// files. Publish by committing and pushing. Never part of the production build.
import "./add-panel.css";
import { COUNTRY_COORDS } from "./country-coords.js";
import { MUSEUM_COORDS } from "./museum-coords.js";

const $ = (id) => document.getElementById(id);
const ADD_NEW = "__new__";

export function setupAddPanel() {
  const btn = $("add-btn");
  const panel = $("add-panel");
  const backdrop = $("add-backdrop");
  const form = $("entry-form");
  if (!btn || !panel || !backdrop || !form) return;

  // Reveal the dev-only trigger (hidden by default in the markup).
  btn.hidden = false;

  // --- open / close the sidebar ---------------------------------------------
  // Unhide first, then add .is-open on the next frame so the slide transition
  // runs; on close, reverse it and re-hide once the transition finishes.
  function open() {
    panel.hidden = false;
    backdrop.hidden = false;
    requestAnimationFrame(() => {
      panel.classList.add("is-open");
      backdrop.classList.add("is-open");
    });
  }
  function close() {
    panel.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    const done = () => {
      panel.hidden = true;
      backdrop.hidden = true;
      panel.removeEventListener("transitionend", done);
    };
    panel.addEventListener("transitionend", done);
  }
  btn.addEventListener("click", open);
  backdrop.addEventListener("click", close);
  panel.querySelector(".add-close").addEventListener("click", close);

  // --- pickers ---------------------------------------------------------------
  // Country: known countries + "add new".
  $("f-country").innerHTML =
    Object.keys(COUNTRY_COORDS)
      .sort()
      .map((c) => `<option>${c}</option>`)
      .join("") + `<option value="${ADD_NEW}">➕ Add new country…</option>`;

  // Museum: none (origin) + known museums + "add new".
  $("f-location").innerHTML =
    `<option value="">— none (use origin) —</option>` +
    Object.keys(MUSEUM_COORDS)
      .sort()
      .map((m) => `<option>${m}</option>`)
      .join("") +
    `<option value="${ADD_NEW}">➕ Add new museum…</option>`;

  // Reveal the lat/lon block only when "add new" is chosen.
  $("f-country").addEventListener("change", (e) => {
    $("new-country").hidden = e.target.value !== ADD_NEW;
  });
  $("f-location").addEventListener("change", (e) => {
    $("new-museum").hidden = e.target.value !== ADD_NEW;
  });

  // --- Artist | Artwork toggle ----------------------------------------------
  // Both write a type:"artist" entry. Artist mode hides the artwork fieldset;
  // Artwork mode shows it (first in the DOM, so it leads) and makes the work
  // title required.
  const segButtons = panel.querySelectorAll(".seg-btn");
  const artworkFields = panel.querySelector(".artwork-fields");
  const artistLegend = panel.querySelector(".artist-fields legend");
  let resource = "artist";

  function setResource(r) {
    resource = r;
    const art = r === "artwork";
    segButtons.forEach((b) =>
      b.classList.toggle("is-active", b.dataset.resource === r)
    );
    artworkFields.hidden = !art;
    $("f-painting").required = art;
    artistLegend.textContent = art ? "Artist (who made it)" : "Artist";
  }
  segButtons.forEach((b) =>
    b.addEventListener("click", () => setResource(b.dataset.resource))
  );
  setResource("artist");

  // --- helpers ---------------------------------------------------------------
  // name → kebab-case id (diacritics stripped), e.g. "Élisabeth" → "elisabeth".
  function kebab(s) {
    return s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  async function postJSON(url, obj) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(obj),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  const status = $("status");
  const setStatus = (msg, ok) => {
    status.textContent = msg;
    status.className = "status " + (ok ? "ok" : "err");
  };

  // If a "new" place was chosen, validate + register its coordinate, and return
  // the place name to store on the entry.
  async function resolvePlace(sel, nameId, lonId, latId, target) {
    if (sel.value !== ADD_NEW) return sel.value;
    const key = $(nameId).value.trim();
    const lon = parseFloat($(lonId).value);
    const lat = parseFloat($(latId).value);
    if (!key || Number.isNaN(lon) || Number.isNaN(lat)) {
      throw new Error(`New ${target} needs a name, longitude and latitude`);
    }
    await postJSON("/api/coords", { target, key, lon, lat });
    return key;
  }

  // --- submit ----------------------------------------------------------------
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const name = $("f-name").value.trim();
      if (!name) throw new Error("Name is required");
      const born = parseInt($("f-born").value, 10);
      const died = parseInt($("f-died").value, 10);
      if (Number.isNaN(born) || Number.isNaN(died)) {
        throw new Error("Born and died are required");
      }

      const country = await resolvePlace(
        $("f-country"),
        "f-country-new",
        "f-country-lon",
        "f-country-lat",
        "country"
      );
      if (!country) throw new Error("Country is required");

      // Build with the same field order as existing entries (id first).
      const person = { id: kebab(name), name, type: "artist", born, died, country };
      const wiki = $("f-wikipedia").value.trim().replace(/\s+/g, "_");
      if (wiki) person.wikipedia = wiki;
      const movement = $("f-movement").value.trim();
      if (movement) person.movement = movement;

      // Artwork details: required in Artwork mode, optional in Artist mode.
      const painting = $("f-painting").value.trim();
      if (resource === "artwork" && !painting) {
        throw new Error("Notable work is required for an artwork");
      }
      if (painting) person.favourite_painting = painting;
      const img = $("f-painting-image").value.trim();
      if (img) person.painting_image = img;
      const loc = await resolvePlace(
        $("f-location"),
        "f-museum-new",
        "f-museum-lon",
        "f-museum-lat",
        "museum"
      );
      if (loc) person.location = loc;
      const yr = $("f-painting-year").value.trim();
      if (yr) person.painting_year = yr;

      const notes = $("f-notes").value.trim();
      if (notes) person.notes = notes;

      const res = await postJSON("/api/people", { person });
      setStatus(
        `✓ Added “${name}” as ${res.id} → ${res.file}. Reload the map to see it, then commit & push to publish.`,
        true
      );
      form.reset();
      setResource(resource);
      $("new-country").hidden = true;
      $("new-museum").hidden = true;
    } catch (err) {
      setStatus("✕ " + (err.message || err), false);
    }
  });
}
