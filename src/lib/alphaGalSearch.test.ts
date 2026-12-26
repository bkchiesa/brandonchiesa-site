import { describe, expect, it } from "vitest";
import {
  ALPHA_GAL_CATEGORIES,
  ALPHA_GAL_MEDS,
  ALPHA_GAL_RISKS,
  RISK_LABELS,
  dailymedSearchUrl,
} from "../data/alphaGalMeds";
import { ALPHA_GAL_REFERENCE_SOURCES, sourcesForMedication } from "../data/alphaGalSources";
import { existsSync, readFileSync } from "node:fs";
import { findAlphaGalMedById, normalizeSearchText, searchAlphaGalMeds } from "./alphaGalSearch";

const DASH = /[\u2013\u2014]/;

describe("alpha-gal dataset integrity", () => {
  it("has a thorough reference list with unique ids", () => {
    expect(ALPHA_GAL_MEDS.length).toBeGreaterThanOrEqual(350);
    const ids = ALPHA_GAL_MEDS.map((med) => med.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it("labels the caution tier as Medium Risk", () => {
    expect(RISK_LABELS.high).toMatch(/^High Risk/);
    expect(RISK_LABELS.caution).toMatch(/^Medium Risk/);
    expect(RISK_LABELS.low).toMatch(/^Low Risk/);
  });

  it("gives every medication labeled source links, with multiple sources for high and medium risk", () => {
    const referenceUrls = new Set(Object.values(ALPHA_GAL_REFERENCE_SOURCES).map((source) => source.url));
    for (const med of ALPHA_GAL_MEDS) {
      const sources = sourcesForMedication(med);
      expect(sources.length, med.id).toBeGreaterThanOrEqual(1);
      if (med.risk === "high" || med.risk === "caution") {
        expect(sources.length, med.id).toBeGreaterThanOrEqual(3);
      }
      const urls = sources.map((source) => source.url);
      expect(new Set(urls).size).toBe(urls.length);
      for (const source of sources) {
        expect(source.label.trim().length).toBeGreaterThan(8);
        expect(source.url.startsWith("https://")).toBe(true);
        if (!source.url.startsWith("https://dailymed.nlm.nih.gov/dailymed/search.cfm?query=")) {
          expect(referenceUrls.has(source.url), `${med.id} ${source.url}`).toBe(true);
        }
      }
      expect(sources.some((source) => source.url.includes("dailymed.nlm.nih.gov"))).toBe(true);
    }
  });

  it("uses only the three clinical risk tiers and known categories", () => {
    for (const med of ALPHA_GAL_MEDS) {
      expect(ALPHA_GAL_RISKS).toContain(med.risk);
      expect(ALPHA_GAL_CATEGORIES).toContain(med.category);
      expect(RISK_LABELS[med.risk].length).toBeGreaterThan(0);
    }
    for (const category of ALPHA_GAL_CATEGORIES) {
      expect(ALPHA_GAL_MEDS.some((med) => med.category === category), category).toBe(true);
    }
    for (const risk of ALPHA_GAL_RISKS) {
      expect(ALPHA_GAL_MEDS.some((med) => med.risk === risk), risk).toBe(true);
    }
  });

  it("gives every entry a non-empty explanation and DailyMed query", () => {
    for (const med of ALPHA_GAL_MEDS) {
      expect(med.name.trim().length).toBeGreaterThan(0);
      expect(med.genericName.trim().length).toBeGreaterThan(0);
      expect(med.explanation.trim().length).toBeGreaterThan(40);
      expect(med.dailymedQuery.trim().length).toBeGreaterThan(0);
      expect(med.drugClass.trim().length).toBeGreaterThan(0);
    }
  });

  it("lists alternatives for every high-risk and caution entry", () => {
    for (const med of ALPHA_GAL_MEDS) {
      if (med.risk === "high" || med.risk === "caution") {
        expect(med.alternatives.length, med.id).toBeGreaterThan(0);
        for (const alternative of med.alternatives) {
          expect(alternative.trim().length).toBeGreaterThan(10);
        }
      }
    }
  });

  it("covers the requested example searches", () => {
    expect(searchAlphaGalMeds("Advil Liqui-Gels")[0]?.id).toBe("advil-liqui-gels");
    expect(searchAlphaGalMeds("Heparin")[0]?.id).toBe("heparin");
    expect(searchAlphaGalMeds("Armour Thyroid")[0]?.id).toBe("armour-thyroid");
    expect(searchAlphaGalMeds("Benadryl")[0]?.risk).toBe("caution");
    expect(searchAlphaGalMeds("Tylenol").some((med) => med.id === "acetaminophen-tablet")).toBe(true);
  });

  it("keeps visitor-facing dataset copy free of em dashes", () => {
    const blob = JSON.stringify(ALPHA_GAL_MEDS) + JSON.stringify(RISK_LABELS);
    expect(blob).not.toMatch(DASH);
  });
});

describe("alpha-gal public route", () => {
  it("publishes the lookup at /mb/ and no longer keeps /alpha-gal/", () => {
    expect(existsSync("src/pages/mb.astro")).toBe(true);
    expect(existsSync("src/pages/alpha-gal.astro")).toBe(false);
    expect(existsSync("public/mb.html")).toBe(true);
    expect(readFileSync("public/mb.html", "utf8")).toContain('url=/mb/');
    const page = readFileSync("src/pages/mb.astro", "utf8");
    const coding = readFileSync("src/pages/coding.astro", "utf8");
    expect(page).toContain('path: "/mb/"');
    expect(page).not.toContain("/alpha-gal/");
    expect(coding).toContain('withBase("mb/")');
    expect(coding).not.toContain("alpha-gal/");
  });
});

describe("alpha-gal search", () => {
  it("is case-insensitive and punctuation-forgiving", () => {
    expect(normalizeSearchText("Advil Liqui-Gels")).toBe("advil liqui gels");
    const upper = searchAlphaGalMeds("LOVENOX");
    expect(upper[0]?.id).toBe("enoxaparin");
    const dashed = searchAlphaGalMeds("tirosint sol");
    expect(dashed[0]?.id).toBe("tirosint-sol");
  });

  it("matches generic names, brand names, aliases, and drug class", () => {
    expect(searchAlphaGalMeds("pancrelipase").some((med) => med.id === "creon")).toBe(true);
    expect(searchAlphaGalMeds("Erbitux")[0]?.id).toBe("cetuximab");
    expect(searchAlphaGalMeds("Z-Pak")[0]?.id).toBe("azithromycin");
    expect(searchAlphaGalMeds("SSRI").some((med) => med.drugClass.includes("SSRI"))).toBe(true);
    expect(searchAlphaGalMeds("Ozempic")[0]?.id).toBe("semaglutide-injection");
    expect(searchAlphaGalMeds("Humira")[0]?.id).toBe("adalimumab");
    expect(searchAlphaGalMeds("Floseal")[0]?.risk).toBe("high");
  });

  it("returns partial matches while typing", () => {
    const hits = searchAlphaGalMeds("levo");
    expect(hits.some((med) => med.id === "levothyroxine-tablet")).toBe(true);
  });

  it("filters by risk and category", () => {
    const high = searchAlphaGalMeds("", { risk: "high" });
    expect(high.length).toBeGreaterThan(5);
    expect(high.every((med) => med.risk === "high")).toBe(true);

    const thyroid = searchAlphaGalMeds("thyroid", { category: "thyroid-endocrine" });
    expect(thyroid.every((med) => med.category === "thyroid-endocrine")).toBe(true);
    expect(thyroid.some((med) => med.id === "armour-thyroid")).toBe(true);
  });

  it("returns an empty list for unknown names", () => {
    expect(searchAlphaGalMeds("not-a-real-medicine-xyz")).toEqual([]);
    expect(searchAlphaGalMeds("zzzxnotadrug")).toEqual([]);
    expect(searchAlphaGalMeds("asdfgh")).toEqual([]);
  });

  it("forgives a one-letter typo on longer names", () => {
    expect(searchAlphaGalMeds("heparn")[0]?.id).toBe("heparin");
    expect(searchAlphaGalMeds("tylenl").some((med) => med.brandNames.includes("Tylenol"))).toBe(true);
  });

  it("does not treat short alias tokens as wildcards", () => {
    const advil = searchAlphaGalMeds("Advil");
    expect(advil.some((med) => med.id === "ibuprofen-tablet" || med.id === "advil-liqui-gels")).toBe(true);
    expect(advil.some((med) => med.id === "loperamide")).toBe(false);

    const benadryl = searchAlphaGalMeds("Benadryl");
    expect(benadryl.every((med) => med.genericName === "diphenhydramine")).toBe(true);

    const fondaparinux = searchAlphaGalMeds("fondaparinux");
    expect(fondaparinux[0]?.id).toBe("fondaparinux");
    expect(fondaparinux.some((med) => med.id === "anavip")).toBe(false);
  });

  it("finds entries by id", () => {
    expect(findAlphaGalMedById("heparin")?.genericName).toBe("heparin");
    expect(findAlphaGalMedById("missing")).toBeUndefined();
  });

  it("builds a DailyMed search URL", () => {
    expect(dailymedSearchUrl("Armour Thyroid")).toBe(
      "https://dailymed.nlm.nih.gov/dailymed/search.cfm?query=Armour%20Thyroid",
    );
  });
});
