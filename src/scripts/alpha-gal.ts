import {
  ALPHA_GAL_MEDS,
  CATEGORY_LABELS,
  RISK_LABELS,
  dailymedSearchUrl,
  type AlphaGalCategory,
  type AlphaGalMed,
  type AlphaGalRisk,
} from "../data/alphaGalMeds";
import { sourcesForMedication } from "../data/alphaGalSources";
import { searchAlphaGalMeds } from "../lib/alphaGalSearch";

const EXAMPLES = ["Advil Liqui-Gels", "Heparin", "Armour Thyroid", "Benadryl", "Tylenol"] as const;
const RESULT_PAGE_SIZE = 10;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function listHtml(items: readonly string[]): string {
  if (items.length === 0) return "";
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function cardHtml(med: AlphaGalMed): string {
  const brands = med.brandNames.length > 0 ? med.brandNames.join(", ") : "No common US brand listed";
  const concern =
    med.ingredientsOfConcern.length > 0
      ? `<h3>Ingredients of concern</h3>${listHtml(med.ingredientsOfConcern)}`
      : "";
  const alternatives =
    med.alternatives.length > 0
      ? `<h3>Suggested alternatives and formulation swaps</h3>${listHtml(med.alternatives)}`
      : "";
  const sources = sourcesForMedication(med)
    .map(
      (source) =>
        `<li><a class="alpha-gal-dailymed" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)}</a></li>`,
    )
    .join("");
  return `<li>
    <article class="alpha-gal-card" data-risk="${med.risk}">
      <p class="alpha-gal-badge alpha-gal-badge--${med.risk}">${escapeHtml(RISK_LABELS[med.risk])}</p>
      <h2>${escapeHtml(med.name)}</h2>
      <p class="alpha-gal-meta">${escapeHtml(med.genericName)} · ${escapeHtml(CATEGORY_LABELS[med.category])}</p>
      <p class="alpha-gal-meta">Brands: ${escapeHtml(brands)}</p>
      <p>${escapeHtml(med.explanation)}</p>
      ${concern}
      ${alternatives}
      <h3>Sources</h3>
      <ul class="alpha-gal-sources">${sources}</ul>
    </article>
  </li>`;
}

function emptyHtml(query: string): string {
  const lookup = query.trim() || "medication";
  return `<div class="alpha-gal-empty">
    <p>No match in this reference list yet for “${escapeHtml(lookup)}”.</p>
    <p>Inactive ingredients still need a label check. Search FDA DailyMed for the exact manufacturer and NDC.</p>
    <p><a class="alpha-gal-dailymed" href="${dailymedSearchUrl(lookup)}" target="_blank" rel="noopener noreferrer">Look up “${escapeHtml(lookup)}” on FDA DailyMed</a></p>
  </div>`;
}

export function bindAlphaGalLookup(root: HTMLElement | null): void {
  if (!root) return;

  const input = root.querySelector<HTMLInputElement>("[data-ag-search]");
  const results = root.querySelector<HTMLElement>("[data-ag-results]");
  const status = root.querySelector<HTMLElement>("[data-ag-status]");
  const empty = root.querySelector<HTMLElement>("[data-ag-empty]");
  const moreWrap = root.querySelector<HTMLElement>("[data-ag-more-wrap]");
  const moreButton = root.querySelector<HTMLButtonElement>("[data-ag-more]");
  if (!input || !results || !status || !empty) return;

  let risk: AlphaGalRisk | "" = "";
  let category: AlphaGalCategory | "" = "";
  let visibleCount = RESULT_PAGE_SIZE;

  const render = () => {
    const query = input.value;
    const hasQuery = query.trim().length > 0;
    const hasFilter = Boolean(risk || category);
    const matches = searchAlphaGalMeds(query, { risk, category });

    root.querySelectorAll<HTMLButtonElement>("[data-ag-risk]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.agRisk === risk ? "true" : "false");
    });
    root.querySelectorAll<HTMLButtonElement>("[data-ag-category]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.agCategory === category ? "true" : "false");
    });

    if (!hasQuery && !hasFilter) {
      status.textContent = `${ALPHA_GAL_MEDS.length} medications in this reference list. Type a name or tap an example.`;
      results.innerHTML = "";
      empty.hidden = true;
      empty.innerHTML = "";
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    if (matches.length === 0) {
      status.textContent = "No matches in this reference list.";
      results.innerHTML = "";
      empty.hidden = false;
      empty.innerHTML = emptyHtml(query);
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    const shown = matches.slice(0, visibleCount);
    status.textContent =
      matches.length === 1
        ? "1 matching medication."
        : shown.length < matches.length
          ? `Showing ${shown.length} of ${matches.length} matching medications.`
          : `${matches.length} matching medications.`;
    empty.hidden = true;
    empty.innerHTML = "";
    results.innerHTML = shown.map(cardHtml).join("");
    if (moreWrap) moreWrap.hidden = shown.length >= matches.length;
  };

  const revealResults = () => {
    const target = results.querySelector("article") ?? empty;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  input.addEventListener("input", () => {
    visibleCount = RESULT_PAGE_SIZE;
    render();
    if (input.value.trim().length >= 3) revealResults();
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-example]").forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.dataset.agExample ?? "";
      visibleCount = RESULT_PAGE_SIZE;
      input.focus();
      render();
      revealResults();
    });
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-risk]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = (button.dataset.agRisk ?? "") as AlphaGalRisk | "";
      risk = risk === next ? "" : next;
      visibleCount = RESULT_PAGE_SIZE;
      render();
      revealResults();
    });
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-category]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = (button.dataset.agCategory ?? "") as AlphaGalCategory | "";
      category = category === next ? "" : next;
      visibleCount = RESULT_PAGE_SIZE;
      render();
      revealResults();
    });
  });

  moreButton?.addEventListener("click", () => {
    const previousCount = results.querySelectorAll("article").length;
    visibleCount += RESULT_PAGE_SIZE;
    render();
    const cards = results.querySelectorAll("article");
    cards[previousCount]?.scrollIntoView({ block: "start", behavior: "smooth" });
  });

  render();
}

export { EXAMPLES };
