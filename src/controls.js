import { formatYear, escapeHtml } from "./util.js";
import { view } from "./state.js";

// Label a marker year in BC/AD (there is no year zero — treat it as 1 AD).
function markerLabel(year) {
  if (year < 0) return `${-year} BC`;
  if (year === 0) return "1 AD";
  return `${year} AD`;
}

// Find the art movement covering a given year. If several overlap, pick the
// narrowest range as the most specific era. Returns "" in gaps.
function eraFor(year, movements) {
  const matches = movements.filter((m) => m.start <= year && year <= m.end);
  if (matches.length === 0) return null;
  matches.sort((a, b) => a.end - a.start - (b.end - b.start));
  return matches[0];
}

// Year slider + category toggles. A portrait shows only when its type is
// enabled AND the person was alive (born <= year <= died) in the chosen year.
export function setupControls(people, portraits, movements) {
  const minYear = Math.min(...people.map((p) => p.born));
  const maxYear = Math.max(...people.map((p) => p.died));

  // Default to the year with the most people alive, so the initial view is
  // populated (mid-range years in this dataset can be empty).
  let startYear = minYear;
  let bestCount = -1;
  for (let y = minYear; y <= maxYear; y++) {
    const count = people.filter((p) => p.born <= y && y <= p.died).length;
    if (count > bestCount) {
      bestCount = count;
      startYear = y;
    }
  }

  const slider = document.querySelector("#year-slider");
  const label = document.querySelector("#year-label");
  const eraLabel = document.querySelector("#era-label");
  const controls = document.querySelector("#controls");
  const eraToggle = document.querySelector("#era-toggle");
  const eraButtons = eraToggle.querySelectorAll(".filter-btn");

  // Default view: "All Eras" (year filter off) so everyone shows at once. When
  // allEras is false the year filter applies. setEras updates the toggle's
  // active option and the dimmed-slider state (but not visibility — the caller
  // runs update() for that, once the slider is ready).
  let allEras = true;
  function setEras(all) {
    allEras = all;
    controls.classList.toggle("all-eras", allEras);
    eraButtons.forEach((b) =>
      b.classList.toggle("is-active", (b.dataset.eras === "all") === allEras)
    );
  }
  setEras(true);
  slider.min = minYear;
  slider.max = maxYear;
  slider.value = startYear;

  // Place a dot on the track at every century boundary within the range.
  const ticks = document.querySelector("#ticks");
  const firstCentury = Math.ceil(minYear / 100) * 100;
  for (let y = firstCentury; y <= maxYear; y += 100) {
    const dot = document.createElement("div");
    dot.className = "tick";
    dot.style.left = `${((y - minYear) / (maxYear - minYear)) * 100}%`;
    ticks.appendChild(dot);
  }

  // Labeled BC/AD markers every 500 years, so the range reads at a glance.
  const marks = document.querySelector("#year-marks");
  const firstMark = Math.ceil(minYear / 500) * 500;
  for (let y = firstMark; y <= maxYear; y += 500) {
    const mark = document.createElement("div");
    mark.className = "year-mark";
    mark.style.left = `${((y - minYear) / (maxYear - minYear)) * 100}%`;
    mark.textContent = markerLabel(y);
    marks.appendChild(mark);
  }

  // Which person types are currently shown. Buttons start active in the HTML.
  const activeTypes = new Set(["artist", "author", "philosopher"]);
  const filterButtons = document.querySelectorAll("#filters .filter-btn[data-type]");

  // A portrait is visible when its type is enabled and the person was alive
  // in the selected year. Also refreshes the year and era labels.
  function update() {
    const year = +slider.value;
    // Artworks view: show every artist (the year/type filters don't apply).
    if (view.mode === "artworks") {
      label.textContent = "Artworks";
      eraLabel.textContent = "";
      const isArt = (d) => d.type === "artist";
      portraits.classed("is-alive", isArt);
      portraits.classed("is-hidden", (d) => !isArt(d));
      return;
    }
    // The year now sits beside the movement name, so the label below is blank.
    label.textContent = "";
    // Current year (smaller) stacked above the movement name, when on a timeline.
    const era = allEras ? null : eraFor(year, movements);
    if (allEras) {
      eraLabel.textContent = "";
    } else {
      // Always render the name line (blank in year gaps) so the year above it
      // keeps a fixed position instead of dropping toward the slider.
      const name = era ? escapeHtml(era.name) : "";
      eraLabel.innerHTML =
        `<span class="era-year">${formatYear(year)}</span>` +
        `<span class="era-name">${name}</span>`;
    }
    const isVisible = (d) =>
      activeTypes.has(d.type) && (allEras || (d.born <= year && year <= d.died));
    portraits.classed("is-alive", isVisible);
    portraits.classed("is-hidden", (d) => !isVisible(d));
  }

  slider.addEventListener("input", update);

  // Era toggle: "All Eras" shows everyone, "View Timeline" filters by year.
  eraButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      const all = btn.dataset.eras === "all";
      if (all === allEras) return; // already in this mode
      setEras(all);
      update();
    })
  );

  // Toggle a type on/off when its button is clicked.
  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.type;
      if (activeTypes.has(type)) activeTypes.delete(type);
      else activeTypes.add(type);
      btn.classList.toggle("is-active");
      update();
    });
  });

  update();

  // Exposed so the view toggle can re-apply visibility when the mode changes.
  return { update };
}
