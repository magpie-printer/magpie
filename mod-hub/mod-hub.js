const $ = (id) => document.getElementById(id);
const { githubRepo, githubBranch = "main" } = document.body.dataset;
const repo = "https://github.com/" + githubRepo;
const initial = new URLSearchParams(location.search);
const taskButtons = [...document.querySelectorAll("[data-task]")];
const pageSize = 6;
const taskMatches = {
  ender: (mod) => mod.details?.ender3,
  belt: (mod) => mod.details?.keywords?.includes("belt rubbing"),
  z: (mod) => mod.details?.z_option,
};

let mods = [];
let task = Object.hasOwn(taskMatches, initial.get("task"))
  ? initial.get("task")
  : "";
let limit = pageSize;
let detailTrigger;

const pathUrl = (path) => path.split("/").map(encodeURIComponent).join("/");
const source = (kind, path) =>
  repo + "/" + kind + "/" + githubBranch + "/" + pathUrl(path);
const author = (mod) => mod.author || "Community contribution";

function photoUrls(photo) {
  if (/^https?:\/\//i.test(photo)) return [photo];
  const path = githubRepo + "/" + githubBranch + "/" + pathUrl(photo);
  const raw = "https://raw.githubusercontent.com/" + path;
  const media = "https://media.githubusercontent.com/media/" + path;
  const hosted = /\.(png|jpe?g)$/.test(photo) ? [media, raw] : [raw, media];
  if (
    location.protocol === "file:" ||
    ["localhost", "127.0.0.1"].includes(location.hostname)
  ) {
    return [new URL("../" + pathUrl(photo), location.href).href, ...hosted];
  }
  return hosted;
}

function words(text) {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/bl[\s-]*touch/g, "bltouch")
    .replace(/end[\s-]*stop/g, "endstop")
    .replace(/lead[\s-]*screw/g, "leadscrew")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function modLink(mod, label = "Instructions") {
  const link = el("a", label, "button");
  link.href = source("blob", mod.readme);
  link.rel = "noopener";
  link.target = "_blank";
  link.setAttribute(
    "aria-label",
    "Creator instructions for " + mod.name + " (opens in a new tab)",
  );
  return link;
}

function showDetails(mod, trigger) {
  const {
    category,
    fit,
    caution,
    companions,
    fit_source: fitSource,
  } = mod.details ?? {};
  $("detail-title").textContent = mod.name;
  $("by").textContent =
    "By " + author(mod) + (category ? " · " + category : "");
  $("summary").textContent = mod.summary ?? "";
  $("fit").textContent = fit ?? "";
  $("warning").textContent = caution ?? "";
  $("formats").textContent = mod.formats?.length
    ? "File formats · " + mod.formats.join(", ")
    : "";
  $("instructions").href = source("blob", mod.readme);
  $("files").href = source("tree", mod.path);
  $("fit-source").hidden = !fitSource;
  if (fitSource) $("fit-source").href = source("blob", fitSource);

  const files = mod.files ?? [];
  $("downloads").hidden = !files.length;
  $("downloads")
    .querySelector("ul")
    .replaceChildren(
      ...files.map((file) => {
        const item = el("li");
        const name = file.path.slice(mod.path.length + 1);
        const link = el("a", name);
        link.href = source("raw/refs/heads", file.path);
        item.append(link);
        return item;
      }),
    );

  const pairings = (companions ?? [])
    .map((id) => mods.find((candidate) => candidate.id === id))
    .filter(Boolean);
  $("companions").hidden = !pairings.length;
  $("companions")
    .querySelector("ul")
    .replaceChildren(
      ...pairings.map((companion) => {
        const item = el("li");
        const link = el("a", companion.name);
        link.href = source("blob", companion.readme);
        item.append(link);
        return item;
      }),
    );

  detailTrigger = trigger;
  $("detail").showModal();
}

function modPhoto(mod, row) {
  const original = (mod.images ?? [])[0];
  if (!mod.thumbnail && !original) return null;
  const image = el("img");
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.width = 68;
  image.height = 54;
  const candidates = [
    mod.thumbnail,
    ...(original ? photoUrls(original) : []),
  ].filter(Boolean);
  image.src = candidates.shift();
  image.addEventListener("error", () => {
    if (candidates.length) {
      image.src = candidates.shift();
      return;
    }
    image.remove();
    row.classList.add("no-photo");
  });
  return image;
}

function modRow(mod) {
  const { category, fit, caution } = mod.details ?? {};
  const row = el("li");
  const photo = modPhoto(mod, row);
  if (photo) row.append(photo);
  else row.classList.add("no-photo");

  const copy = el("div");
  const title = el("h3", mod.name);
  title.tabIndex = -1;
  copy.append(
    title,
    el(
      "p",
      [category, author(mod), mod.formats?.join(", ")]
        .filter(Boolean)
        .join(" · "),
      "meta",
    ),
  );
  if (fit || mod.summary) copy.append(el("p", fit || mod.summary));
  if (caution) copy.append(el("p", caution, "warning"));

  const actions = el("div", "", "row-actions");
  const details = el("button", "Details", "button");
  details.type = "button";
  details.setAttribute("aria-label", "Details for " + mod.name);
  details.addEventListener("click", () => showDetails(mod, details));
  actions.append(modLink(mod), details);
  row.append(copy, actions);
  return row;
}

function compare(matching) {
  const section = $("comparison");
  section.hidden = task !== "z" || matching.length < 2;
  section.querySelector("dl").replaceChildren(
    ...(section.hidden
      ? []
      : matching.flatMap((mod) => {
          const term = el("dt", mod.name);
          const definition = el(
            "dd",
            [mod.details.fit, mod.details.caution].filter(Boolean).join(" "),
          );
          return [term, definition];
        })),
  );
}

function render() {
  const query = $("query").value.trim();
  const category = $("system").value;
  const terms = words(query);
  const matching = mods.filter((mod) => {
    const info = mod.details ?? {};
    if (
      (task && !taskMatches[task](mod)) ||
      (category && category !== info.category)
    )
      return false;
    const vocabulary = words(
      [
        mod.name,
        mod.path,
        mod.author,
        mod.summary,
        info.category,
        info.fit,
        info.caution,
        ...(info.keywords ?? []),
      ]
        .filter(Boolean)
        .join(" "),
    );
    return terms.every((term) =>
      vocabulary.some(
        (word) => word === term || (term.length > 2 && word.startsWith(term)),
      ),
    );
  });

  $("mods").replaceChildren(...matching.slice(0, limit).map(modRow));
  $("count").textContent =
    matching.length + (matching.length === 1 ? " mod" : " mods");
  $("empty").hidden = matching.length > 0;
  $("clear-query").hidden = !query;
  $("clear-scope").hidden = !category && !task;
  $("more").hidden = matching.length <= limit;
  compare(matching);
  for (const button of taskButtons)
    button.setAttribute("aria-pressed", button.dataset.task === task);

  const url = new URL(location.href);
  for (const [key, value] of Object.entries({
    q: query,
    system: category,
    task,
  })) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  history.replaceState(history.state, "", url);
}

function resetPage() {
  limit = pageSize;
  render();
}

async function loadMods() {
  $("retry").hidden = true;
  $("count").textContent = "Loading mods…";
  try {
    const response = await fetch("mods.json");
    if (!response.ok)
      throw new Error("Mod catalog returned HTTP " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload.mods))
      throw new Error("Mod catalog is missing its mod list");
    mods = payload.mods;

    const categories = [
      ...new Set(mods.map((mod) => mod.details?.category).filter(Boolean)),
    ].sort();
    for (const category of categories)
      $("system").add(new Option(category, category));
    $("query").value = initial.get("q") ?? "";
    const initialCategory = initial.get("system");
    if (categories.includes(initialCategory))
      $("system").value = initialCategory;
    for (const input of [$("query"), $("system"), ...taskButtons])
      input.disabled = false;
    render();
  } catch (error) {
    console.error(error);
    $("count").textContent = "Could not load the Magpie mod catalog.";
    $("retry").hidden = false;
  }
}

$("submit").href = repo + "/issues/new?template=mod_submission.yml";
$("repository").href = repo;
$("contributing").href = source("blob", "Mods/README.md");
$("retry").addEventListener("click", loadMods);
$("query").addEventListener("input", resetPage);
$("system").addEventListener("change", resetPage);

for (const button of taskButtons)
  button.addEventListener("click", () => {
    task = task === button.dataset.task ? "" : button.dataset.task;
    $("system").value = "";
    $("query").value = "";
    resetPage();
  });
$("clear-query").addEventListener("click", () => {
  $("query").value = "";
  resetPage();
  $("query").focus();
});
$("clear-scope").addEventListener("click", () => {
  task = "";
  $("system").value = "";
  resetPage();
  $("mods").focus();
});
$("more").addEventListener("click", () => {
  const previous = limit;
  limit += pageSize;
  render();
  $("mods").children[previous]?.querySelector("h3").focus();
});
$("close").addEventListener("click", () => $("detail").close());
$("detail").addEventListener("close", () => detailTrigger?.focus());

loadMods();
