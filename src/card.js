import * as d3 from "d3";
import { escapeHtml, lifespan } from "./util.js";
import { view } from "./state.js";

// The dim meta line under the name: country · movement (lifespan now sits up
// beside the name).
function metaLine(d) {
  return [d.country, d.movement].filter(Boolean).join("  ·  ");
}

// One labelled field. Shows a faint placeholder when you haven't filled it in.
function cardField(label, value, isQuote = false, placeholder = "— add later —") {
  const has = value && String(value).trim();
  const body = has
    ? escapeHtml(value)
    : `<span class="card-empty">${escapeHtml(placeholder)}</span>`;
  return `<div class="card-field${isQuote ? " card-quote" : ""}">
      <span class="card-label">${label}</span>
      <span class="card-value">${body}</span>
    </div>`;
}

// The fetched artwork <img> markup (or "" when there's no image).
function paintingImg(d) {
  return d.paintingImage
    ? `<img class="card-painting" src="${escapeHtml(d.paintingImage)}" alt="${escapeHtml(
        d.favourite_painting || ""
      )}" referrerpolicy="no-referrer" onerror="this.remove()">`
    : "";
}

// One artwork section: title, "year · location" sub-line, and the image.
// `showEmpty` renders a placeholder when there's no title (used for the primary
// "Notable work"); the optional extra works simply render nothing when absent.
function artworkField(label, title, year, location, image, showEmpty = false) {
  const has = title && String(title).trim();
  if (!has && !showEmpty) return "";
  const titleHtml = has
    ? `<span class="card-worktitle">${escapeHtml(title)}</span>`
    : `<span class="card-empty">— add later —</span>`;
  // Year sits inline after the title; the location drops to the next line.
  const yearHtml =
    has && year ? ` <span class="card-workmeta">· ${escapeHtml(year)}</span>` : "";
  const locationHtml =
    has && location ? `<span class="card-subvalue">${escapeHtml(location)}</span>` : "";
  const img =
    has && image
      ? `<img class="card-painting" src="${escapeHtml(image)}" alt="${escapeHtml(
          title
        )}" referrerpolicy="no-referrer" onerror="this.remove()">`
      : "";
  return `<div class="card-field card-artwork">
      <span class="card-label">${label}</span>
      <span class="card-value card-workline">${titleHtml}${yearHtml}</span>
      ${locationHtml}
      ${img}
    </div>`;
}

// A book title (as a work title), with its Essay/Novel tag when the entry is
// {title, type}.
function formatBook(b) {
  const title = b && typeof b === "object" ? b.title : b;
  const type = b && typeof b === "object" ? b.type : "";
  const titleHtml = `<span class="card-worktitle">${escapeHtml(title)}</span>`;
  return type
    ? `${titleHtml} <span class="book-tag">(${escapeHtml(type)})</span>`
    : titleHtml;
}

// A labelled field whose value is already HTML (not escaped here).
function cardFieldHtml(label, html, placeholder = "— add later —") {
  const body = html || `<span class="card-empty">${escapeHtml(placeholder)}</span>`;
  return `<div class="card-field">
      <span class="card-label">${label}</span>
      <span class="card-value">${body}</span>
    </div>`;
}

// Type-specific body: artworks for artists, books + quote for authors,
// quote + school of thought for philosophers.
function cardBody(d) {
  let body = "";
  if (d.type === "artist") {
    body =
      artworkField(
        "Notable work",
        d.favourite_painting,
        d.painting_year,
        d.location,
        d.paintingImage,
        true
      ) +
      artworkField(
        "Work I've seen",
        d.work_seen,
        d.work_seen_year,
        d.work_seen_location,
        d.workSeenImage
      ) +
      artworkField(
        "Favourite work",
        d.favourite_work,
        d.favourite_work_year,
        d.favourite_work_location,
        d.favouriteWorkImage
      );
  } else if (d.type === "author") {
    const list = Array.isArray(d.books_read)
      ? d.books_read
      : d.books_read
      ? [d.books_read]
      : [];
    const booksHtml = list.filter(Boolean).map(formatBook).join("<br>");
    body =
      cardFieldHtml("Books I've read", booksHtml, "to be read") +
      cardField("A quote that stayed with me", d.quote, true);
  } else if (d.type === "philosopher") {
    body =
      cardField("A quote that stayed with me", d.quote, true) +
      cardField("School of thought", d.school || d.movement);
  }
  // Personal notes on any person — placeholder until a `notes` field is added.
  body += cardField("My notes", d.notes, false, "...");
  return body;
}

// Artworks view: the painting is the subject. Meta = painter · year.
function artMeta(d) {
  return [d.name, d.painting_year].filter(Boolean).join("  ·  ");
}

// Artworks view card body: the painting, then painter, movement, year, and
// where it currently lives.
function artBody(d) {
  return (
    paintingImg(d) +
    cardField("Painter", d.name) +
    cardField("Movement", d.movement) +
    cardField("Year made", d.painting_year, false, "unknown") +
    cardField("Current location", d.location, false, "unknown")
  );
}

// True when this node should render as an artwork (Artworks view + an artist).
function isArtCard(d) {
  return view.mode === "artworks" && d.type === "artist";
}

// Wire hover (with a small close delay) + click-to-pin onto the portraits.
// Hovering shows the card; moving onto the card keeps it open; clicking a
// portrait pins it until you close it, click it again, or click away.
export function setupDetailCard(portraits) {
  const card = document.querySelector("#detail-card");
  const closeBtn = card.querySelector(".card-close");
  let hideTimer = null;
  let pinned = false;
  let current = null;

  // A dim veil over the map, plus a top layer that holds the active portrait
  // above the veil so only it (and the card) stay bright. Both live inside the
  // SVG so the on-map portrait can sit above the veil.
  const svg = document.querySelector("#map");
  const zoomLayer = document.querySelector("#map .zoom-layer");
  const portraitsGroup = zoomLayer.querySelector(".portraits");
  const SVGNS = "http://www.w3.org/2000/svg";
  const overlay = document.createElementNS(SVGNS, "rect");
  overlay.setAttribute("class", "dim-overlay is-hidden");
  // Oversized so it still covers the viewport at any zoom/pan level.
  overlay.setAttribute("x", "-100000");
  overlay.setAttribute("y", "-100000");
  overlay.setAttribute("width", "200000");
  overlay.setAttribute("height", "200000");
  zoomLayer.appendChild(overlay);
  const topLayer = document.createElementNS(SVGNS, "g");
  topLayer.setAttribute("class", "portrait-top-layer");
  zoomLayer.appendChild(topLayer);

  // Move a portrait above the veil (returning any previous one first).
  function raisePortrait(d) {
    clearRaise();
    const node = portraits.filter((n) => n === d).node();
    if (node) topLayer.appendChild(node);
  }
  function clearRaise() {
    while (topLayer.firstChild) portraitsGroup.appendChild(topLayer.firstChild);
  }

  // Place the card beside the circle, flipping left near the right edge and
  // clamping vertically so it never spills off-screen.
  function positionCard(d) {
    const pad = 16;
    const rect = card.getBoundingClientRect();
    const t = d3.zoomTransform(svg); // current map zoom/pan
    const cx = t.applyX(d.x); // live portrait center (updated by the sim)
    const cy = t.applyY(d.y);
    const fr = (d.focusRadius ?? d.r) * t.k; // on-screen radius when focused
    let left = cx + fr + 16;
    let top = cy - fr; // align the card's top with the zoomed portrait's top
    if (left + rect.width > window.innerWidth - pad) {
      left = cx - fr - 16 - rect.width;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - rect.width - pad));
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function show(d) {
    current = d;
    const art = isArtCard(d);
    // Tag the card with its type so names colour/size per type in CSS.
    card.classList.remove(
      "card-type-artist",
      "card-type-author",
      "card-type-philosopher"
    );
    card.classList.add(`card-type-${d.type}`);
    const nameEl = card.querySelector(".card-name");
    if (art) {
      nameEl.textContent = d.favourite_painting;
    } else {
      // Name with the lifespan beside it (smaller/dim via .card-dates).
      const dates = lifespan(d);
      nameEl.innerHTML =
        escapeHtml(d.name) +
        (dates ? ` <span class="card-dates">${escapeHtml(dates)}</span>` : "");
    }
    card.querySelector(".card-meta").textContent = art ? artMeta(d) : metaLine(d);
    card.querySelector(".card-body").innerHTML = art ? artBody(d) : cardBody(d);
    card.classList.toggle("is-pinned", pinned);
    portraits.classed("is-focused", (n) => n === d); // glow the active circle
    raisePortrait(d); // lift it above the dim veil
    overlay.classList.remove("is-hidden");
    // A painting image loads without known dimensions — re-place once it's in.
    // Wrap each work title to the width of its artwork image once it loads.
    card.querySelectorAll(".card-artwork").forEach((field) => {
      const pic = field.querySelector(".card-painting");
      const line = field.querySelector(".card-workline");
      if (!pic || !line) return;
      const sync = () => {
        line.style.maxWidth = `${pic.offsetWidth}px`;
        if (current === d) positionCard(d);
      };
      if (pic.complete && pic.naturalWidth) sync();
      else pic.addEventListener("load", sync, { once: true });
    });
    positionCard(d);
    card.classList.remove("is-hidden");
  }

  function hide() {
    pinned = false;
    current = null;
    card.classList.add("is-hidden");
    card.classList.remove("is-pinned");
    portraits.classed("is-focused", false);
    overlay.classList.add("is-hidden");
    clearRaise();
  }

  function scheduleHide() {
    if (pinned) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, 220);
  }
  function cancelHide() {
    clearTimeout(hideTimer);
  }

  portraits
    .style("cursor", "pointer")
    .on("mouseenter", (event, d) => {
      if (pinned) return; // a pinned card stays put until dismissed
      cancelHide();
      show(d);
    })
    .on("mouseleave", scheduleHide)
    .on("click", (event, d) => {
      event.stopPropagation(); // don't let the document handler dismiss it
      if (pinned && current === d) return hide(); // click the same one to close
      pinned = true;
      cancelHide();
      show(d);
    });

  card.addEventListener("mouseenter", cancelHide);
  card.addEventListener("mouseleave", scheduleHide);
  closeBtn.addEventListener("click", hide);
  // A click on empty space dismisses the card — whether pinned or just
  // hovering. Portrait clicks stopPropagation above, so they pin instead.
  document.addEventListener("click", (e) => {
    if (!card.contains(e.target)) hide();
  });

  // Exposed so the view toggle can dismiss an open card when switching modes.
  return { hide };
}
