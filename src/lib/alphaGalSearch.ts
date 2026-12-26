import {
  ALPHA_GAL_MEDS,
  type AlphaGalCategory,
  type AlphaGalMed,
  type AlphaGalRisk,
} from "../data/alphaGalMeds";

export interface AlphaGalSearchFilters {
  risk?: AlphaGalRisk | "";
  category?: AlphaGalCategory | "";
}

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function medicationHaystack(med: AlphaGalMed): string {
  return normalizeSearchText(
    [med.name, med.genericName, med.drugClass, ...med.brandNames, ...med.aliases].join(" "),
  );
}

function tokensOf(value: string): string[] {
  return normalizeSearchText(value).split(" ").filter(Boolean);
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) grid[i][0] = i;
  for (let j = 0; j < cols; j += 1) grid[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost);
    }
  }
  return grid[a.length][b.length];
}

function scoreMatch(med: AlphaGalMed, query: string): number {
  const q = normalizeSearchText(query);
  if (!q) return 0;

  const name = normalizeSearchText(med.name);
  const generic = normalizeSearchText(med.genericName);
  const brands = med.brandNames.map(normalizeSearchText);
  const aliases = med.aliases.map(normalizeSearchText);
  const haystack = medicationHaystack(med);
  const queryTokens = tokensOf(q);

  if (name === q || generic === q || brands.includes(q) || aliases.includes(q)) return 100;
  if (name.startsWith(q) || generic.startsWith(q) || brands.some((brand) => brand.startsWith(q))) {
    return 80;
  }
  if (q.length >= 2 && haystack.includes(q)) return 60;

  const hayTokens = tokensOf(haystack);
  if (
    queryTokens.length > 0 &&
    queryTokens.every(
      (token) =>
        token.length >= 2 &&
        (haystack.includes(token) || hayTokens.some((hay) => hay.startsWith(token))),
    )
  ) {
    return 40;
  }

  if (
    queryTokens.length === 1 &&
    queryTokens[0].length >= 5 &&
    hayTokens.some((hay) => hay.length >= 5 && editDistance(queryTokens[0], hay) === 1)
  ) {
    return 20;
  }

  return 0;
}

export function searchAlphaGalMeds(
  query: string,
  filters: AlphaGalSearchFilters = {},
  meds: readonly AlphaGalMed[] = ALPHA_GAL_MEDS,
): AlphaGalMed[] {
  const risk = filters.risk || "";
  const category = filters.category || "";
  const pool = meds.filter((med) => {
    if (risk && med.risk !== risk) return false;
    if (category && med.category !== category) return false;
    return true;
  });

  const q = normalizeSearchText(query);
  if (!q) return [...pool];

  return pool
    .map((med) => ({ med, score: scoreMatch(med, q) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aClose = Math.min(
        editDistance(q, normalizeSearchText(a.med.name)),
        editDistance(q, normalizeSearchText(a.med.genericName)),
      );
      const bClose = Math.min(
        editDistance(q, normalizeSearchText(b.med.name)),
        editDistance(q, normalizeSearchText(b.med.genericName)),
      );
      return aClose - bClose || a.med.name.localeCompare(b.med.name);
    })
    .map((row) => row.med);
}

export function findAlphaGalMedById(
  id: string,
  meds: readonly AlphaGalMed[] = ALPHA_GAL_MEDS,
): AlphaGalMed | undefined {
  return meds.find((med) => med.id === id);
}
