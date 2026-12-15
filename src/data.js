// Load the per-type people files and movements, merged for the map.
// Fetches each source in parallel, verifies the responses, parses them as
// JSON, and returns a single people array plus the movements list.
export async function loadData() {
  // One file per category, merged into a single people array so the map shows
  // everyone together. Order here defines the merge order below. Movements are
  // loaded alongside but kept separate from the people array.
  const peopleSources = {
    artists: "/data/artists.json",
    authors: "/data/authors.json",
    philosophers: "/data/philosophers.json",
  };
  try {
    const entries = Object.entries(peopleSources);
    const [peopleResponses, movementsRes] = await Promise.all([
      Promise.all(entries.map(([, url]) => fetch(url))),
      fetch("/data/movements.json"),
    ]);
    peopleResponses.forEach((res, i) => {
      if (!res.ok) throw new Error(`${entries[i][0]}.json: HTTP ${res.status}`);
    });
    if (!movementsRes.ok) {
      throw new Error(`movements.json: HTTP ${movementsRes.status}`);
    }

    const peopleArrays = await Promise.all(
      peopleResponses.map((res) => res.json())
    );
    const movements = await movementsRes.json();
    const people = peopleArrays.flat();

    console.log("✅ Data loaded");
    console.log(`people (${people.length}):`, people);
    console.log(`movements (${movements.length}):`, movements);

    return { people, movements };
  } catch (err) {
    console.error("❌ Failed to load data:", err);
  }
}
