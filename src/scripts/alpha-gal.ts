import {
  ALPHA_GAL_MEDS,
  CATEGORY_LABELS,
  RISK_LABELS,
  dailymedSearchUrl,
  type AlphaGalCategory,
  type AlphaGalMed,
  type AlphaGalRisk,
} from "../data/alphaGalMeds";
import { searchAlphaGalMeds } from "../lib/alphaGalSearch";

const EXAMPLES = ["Advil Liqui-Gels", "Heparin", "Armour Thyroid", "Benadryl", "Tylenol"] as const;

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
  return `<li>
    <article class="alpha-gal-card" data-risk="${med.risk}">
      <p class="alpha-gal-badge alpha-gal-badge--${med.risk}">${escapeHtml(RISK_LABELS[med.risk])}</p>
      <h2>${escapeHtml(med.name)}</h2>
      <p class="alpha-gal-meta">${escapeHtml(med.genericName)} · ${escapeHtml(CATEGORY_LABELS[med.category])}</p>
      <p class="alpha-gal-meta">Brands: ${escapeHtml(brands)}</p>
      <p>${escapeHtml(med.explanation)}</p>
      ${concern}
      ${alternatives}
      <p><a class="alpha-gal-dailymed" href="${dailymedSearchUrl(med.dailymedQuery)}" target="_blank" rel="noopener noreferrer">Check this product on FDA DailyMed</a></p>
    </article>
  </li>`;
}

function emptyHtml(query: string): string {
  const lookup = query.trim() || "medication";
  return `<div class="alpha-gal-empty">
    <p>No match in this starter database yet for “${escapeHtml(lookup)}”.</p>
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
  if (!input || !results || !status || !empty) return;

  let risk: AlphaGalRisk | "" = "";
  let category: AlphaGalCategory | "" = "";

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
      status.textContent = `${ALPHA_GAL_MEDS.length} medications in this starter list. Type a name or tap an example.`;
      results.innerHTML = "";
      empty.hidden = true;
      empty.innerHTML = "";
      return;
    }

    if (matches.length === 0) {
      status.textContent = "No matches in this starter list.";
      results.innerHTML = "";
      empty.hidden = false;
      empty.innerHTML = emptyHtml(query);
      return;
    }

    status.textContent =
      matches.length === 1 ? "1 matching medication." : `${matches.length} matching medications.`;
    empty.hidden = true;
    empty.innerHTML = "";
    results.innerHTML = matches.map(cardHtml).join("");
  };

  const revealResults = () => {
    const target = results.querySelector("article") ?? empty;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  input.addEventListener("input", () => {
    render();
    if (input.value.trim().length >= 3) revealResults();
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-example]").forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.dataset.agExample ?? "";
      input.focus();
      render();
      revealResults();
    });
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-risk]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = (button.dataset.agRisk ?? "") as AlphaGalRisk | "";
      risk = risk === next ? "" : next;
      render();
      revealResults();
    });
  });

  root.querySelectorAll<HTMLButtonElement>("[data-ag-category]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = (button.dataset.agCategory ?? "") as AlphaGalCategory | "";
      category = category === next ? "" : next;
      render();
      revealResults();
    });
  });

  render();
}

export { EXAMPLES };
