const $ = (id) => document.getElementById(id);
const { githubRepo, githubBranch = "main" } = document.body.dataset;
const repo = "https://github.com/" + githubRepo;
const initial = new URLSearchParams(location.search);
const taskButtons = [...document.querySelectorAll("[data-task]")];
const pageSize = 6;
const tasks = new Set(taskButtons.map((button) => button.dataset.task));

let mods = [];
let task = tasks.has(initial.get("task")) ? initial.get("task") : "";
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
  const link = el("a", label, "button instructions");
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
    hardware,
    companions,
    fit_source: fitSource,
  } = mod.details ?? {};
  $("detail-title").textContent = mod.name;
  $("by").textContent =
    "By " + author(mod) + (category ? " · " + category : "");
  $("summary").textContent = mod.summary ?? "";
  $("fit").textContent = fit ?? "";
  $("warning").textContent = caution ?? "";
  $("hardware").textContent = hardware ? "Hardware · " + hardware : "";
  $("formats").textContent = mod.formats?.length
    ? "File formats · " + mod.formats.join(", ")
    : "";
  $("instructions").href = source("blob", mod.readme);
  $("files").href = source("tree", mod.path);
  $("fit-source").hidden = !fitSource;
  if (fitSource) $("fit-source").href = source("blob", fitSource);
  const preview = $("detail-photo");
  const image = modPhoto(mod, {
    large: true,
    onError: () => (preview.hidden = true),
  });
  preview.replaceChildren(...(image ? [image] : []));
  preview.hidden = !image;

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

function modPhoto(mod, { large = false, onError }) {
  const original = (mod.images ?? [])[0];
  if (!mod.thumbnail && !original) return null;
  const image = el("img");
  image.alt = large ? "Preview of " + mod.name : "";
  image.loading = large ? "eager" : "lazy";
  image.decoding = "async";
  image.width = 68;
  image.height = 54;
  const originals = original ? photoUrls(original) : [];
  const candidates = (
    large ? [...originals, mod.thumbnail] : [mod.thumbnail, ...originals]
  ).filter(Boolean);
  image.addEventListener("error", () => {
    if (candidates.length) {
      image.src = candidates.shift();
      return;
    }
    if (image.isConnected) onError();
    image.remove();
  });
  image.src = candidates.shift();
  return image;
}

function comparisonFacts({ fit, hardware, caution }) {
  const list = el("dl", "", "comparison-facts");
  for (const [label, fact] of [
    ["Drive", fit],
    ["Hardware", hardware],
    ["Trade-off", caution],
  ]) {
    const group = el("div");
    group.append(el("dt", label), el("dd", fact));
    list.append(group);
  }
  return list;
}

function modRow(mod, comparing) {
  const { category, fit, caution, hardware } = mod.details ?? {};
  const row = el("li");
  const photo = modPhoto(mod, { onError: () => row.classList.add("no-photo") });
  if (comparing) {
    const preview = el("div", "", "comparison-photo");
    if (photo) preview.append(photo);
    row.append(preview);
  } else if (photo) row.append(photo);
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
  if (!comparing) {
    if (fit || mod.summary) copy.append(el("p", fit || mod.summary));
    if (caution) copy.append(el("p", caution, "warning"));
  }

  const actions = el("div", "", "row-actions");
  const details = el("button", "Parts & files", "button");
  details.type = "button";
  details.setAttribute("aria-label", "Parts & files for " + mod.name);
  details.addEventListener("click", () => showDetails(mod, details));
  actions.append(modLink(mod), details);
  row.append(copy);
  if (comparing) row.append(comparisonFacts({ fit, hardware, caution }));
  row.append(actions);
  return row;
}

function filterMods(query, category) {
  const terms = words(query);
  return mods.filter((mod) => {
    const info = mod.details ?? {};
    if (
      (task && !info.tasks?.includes(task)) ||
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
        info.hardware,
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
}

function syncUrl(query, category) {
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

function render() {
  const query = $("query").value.trim();
  const category = $("system").value;
  const matching = filterMods(query, category);
  const comparing = task === "z" && matching.length > 0;

  $("mods").replaceChildren(
    ...matching.slice(0, limit).map((mod) => modRow(mod, comparing)),
  );
  $("count").textContent =
    matching.length + (matching.length === 1 ? " mod" : " mods");
  $("empty").hidden = matching.length > 0;
  $("clear-query").hidden = !query;
  $("clear-subsystem").hidden = !category;
  $("clear-task").hidden = !task;
  $("more").hidden = matching.length <= limit;
  $("comparison").hidden = !comparing;
  $("mods").classList.toggle("compare-grid", comparing);
  if (comparing) $("mods").setAttribute("aria-labelledby", "comparison");
  else $("mods").removeAttribute("aria-labelledby");
  for (const button of taskButtons)
    button.setAttribute("aria-pressed", button.dataset.task === task);

  syncUrl(query, category);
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
    resetPage();
  });
$("clear-query").addEventListener("click", () => {
  $("query").value = "";
  resetPage();
  $("query").focus();
});
$("clear-subsystem").addEventListener("click", () => {
  $("system").value = "";
  resetPage();
  $("system").focus();
});
$("clear-task").addEventListener("click", () => {
  const preset = taskButtons.find((button) => button.dataset.task === task);
  task = "";
  resetPage();
  preset?.focus();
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
