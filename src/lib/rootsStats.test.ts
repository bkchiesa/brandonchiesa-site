import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

await import("../../public/roots/assets/stats.js");
const Stats = (globalThis as unknown as { RootsStats: {
  parseGenealogyDate: (raw: string) => {
    year: number | null;
    month: number | null;
    day: number | null;
    exactDay: boolean;
    exactMonth: boolean;
    approx: boolean;
    range: boolean;
  };
  ageYears: (birth: { year: number; month?: number | null; day?: number | null }, death: { year: number; month?: number | null; day?: number | null }) => number | null;
  extractMiddleNames: (name: string) => string[];
  parsePersonName: (name: string) => { first: string; middle: string[]; last: string };
  firstMarriage: (person: Record<string, unknown>) => { parsed: { year: number | null; month: number | null; day: number | null } } | null;
  computeFamilyStats: (people: unknown[], opts?: { kidsOf?: (id: string) => string[] }) => any;
  extractOccupations: (person: Record<string, unknown>) => Array<{ id: string; label: string }>;
  extractPropertySnapshots: (person: Record<string, unknown>) => Array<{ id: string; kind: string; fact: string }>;
  computeWorkHistory: (people: unknown[]) => any;
} }).RootsStats;

function load(tree: "brandon" | "holly") {
  return JSON.parse(readFileSync(new URL(`../../public/roots/data/${tree}.json`, import.meta.url), "utf8"));
}

describe("Roots stats date parsing", () => {
  it("reads exact day-month-year dates, including ISO and times of day", () => {
    expect(Stats.parseGenealogyDate("6 Dec 1943")).toMatchObject({ year: 1943, month: 12, day: 6, exactDay: true });
    expect(Stats.parseGenealogyDate("11 Jan 1857, 8 am")).toMatchObject({ year: 1857, month: 1, day: 11, exactDay: true });
    expect(Stats.parseGenealogyDate("2002-10-18")).toMatchObject({ year: 2002, month: 10, day: 18, exactDay: true });
    expect(Stats.parseGenealogyDate("21 Oct 1915 · Manhattan")).toMatchObject({ year: 1915, month: 10, day: 21, exactDay: true });
  });

  it("keeps month-year dates out of exact-day counts and flags approximate or ranged dates", () => {
    expect(Stats.parseGenealogyDate("Feb 1871")).toMatchObject({ year: 1871, month: 2, day: null, exactDay: false, exactMonth: true });
    expect(Stats.parseGenealogyDate("c. 1806 (age 40 in 1846)")).toMatchObject({ year: 1806, exactDay: false, approx: true });
    expect(Stats.parseGenealogyDate("after 2 May 1910")).toMatchObject({ year: 1910, month: 5, day: 2, exactDay: false, range: true });
    expect(Stats.parseGenealogyDate("18/19 Oct 1789 (bapt. 19 Oct 1789)")).toMatchObject({ year: 1789, month: 10, exactDay: false });
    expect(Stats.parseGenealogyDate("23 [unclear] Jun 1828")).toMatchObject({ year: 1828, month: 6, exactDay: false });
    expect(Stats.parseGenealogyDate("1953 (compiled)")).toMatchObject({ year: 1953, month: null, exactDay: false });
    expect(Stats.parseGenealogyDate("c. 1919 (age 86 at death Jan 2006; buried Newport News)")).toMatchObject({ year: 1919, month: null, exactDay: false, approx: true });
    expect(Stats.parseGenealogyDate("c. 1821 (aged 28 at marriage, Nov 1849)")).toMatchObject({ year: 1821, month: null, approx: true });
    expect(Stats.parseGenealogyDate("c. 1914 to 1915 (age 105 in Feb 2020)")).toMatchObject({ year: 1914, yearEnd: 1915, range: true });
    expect(Stats.ageYears(Stats.parseGenealogyDate("c. 1914 to 1915"), Stats.parseGenealogyDate("19 Feb 2020"))).toBe(105);
  });
});

describe("Roots stats names, ages, and marriage", () => {
  it("extracts middle names without maiden surnames or single-word names", () => {
    expect(Stats.extractMiddleNames("Winfrey Thomas \"Tom\" Grizzard")).toEqual(["Thomas"]);
    expect(Stats.extractMiddleNames("Giovanni Pietro (John) Chiesa")).toEqual(["Pietro"]);
    expect(Stats.extractMiddleNames("Pietro Chiesa")).toEqual([]);
    expect(Stats.extractMiddleNames("Pearl Mary (Mary Pearl) Morris (Grizzard)")).toEqual(["Mary"]);
    expect(Stats.parsePersonName("Rev. Peter Samuel Burkett")).toMatchObject({ first: "Peter", middle: ["Samuel"], last: "Burkett" });
    expect(Stats.parsePersonName("\"Maggie\" Margaret Doyle (Babb)")).toMatchObject({ first: "Margaret", last: "Doyle" });
    expect(Stats.extractMiddleNames("Louise Parsons Dakin Taft")).toEqual(["Parsons", "Dakin"]);
  });

  it("computes age at death and age at marriage from documented dates", () => {
    expect(Stats.ageYears({ year: 1905, month: 8, day: 13 }, { year: 1973, month: 10, day: 16 })).toBe(68);
    expect(Stats.ageYears({ year: 1905, month: 12, day: 6 }, { year: 1973, month: 10, day: 16 })).toBe(67);
    expect(Stats.ageYears({ year: 1885 }, { year: 1973 })).toBe(88);
    const person = {
      id: "hugh",
      liv: false,
      b: { d: "13 Aug 1905" },
      ev: [{ y: 1926, t: "County marriage register index: Hugh S. Grizzard married Pearl M. Morris 15 May 1926, Southampton Co." }],
      facts: [{ t: "Named as father on son Winfred Thomas Grizzard's 1973 marriage certificate" }],
    };
    const marr = Stats.firstMarriage(person);
    expect(marr?.parsed).toMatchObject({ year: 1926, month: 5, day: 15 });
    expect(Stats.ageYears({ year: 1905, month: 8, day: 13 }, marr!.parsed)).toBe(20);
  });
});

describe("Roots stats privacy and aggregates", () => {
  const fixture = [
    { id: "mom", n: "Ada May Chiesa", sex: "F", liv: false, par: [], b: { d: "2 Mar 1880", p: "Valmozzola, Italy" }, d: { d: "4 Mar 1960" }, st: "proven", imm: true, ev: [{ k: "Married", t: "1 Jun 1900 · San Siro", y: 1900 }] },
    { id: "dad", n: "John Pietro Chiesa", sex: "M", liv: false, par: [], b: { d: "2 Mar 1878", p: "New York" }, d: { d: "2 Mar 1950" }, st: "probable", wars: ["ww1"] },
    { id: "kid1", n: "Mary Ann Chiesa", sex: "F", liv: false, par: ["mom", "dad"], b: { d: "2 Mar 1901" }, d: { d: "5 Jan 1902" }, st: "compiled" },
    { id: "kid2", n: "Luke Ann Chiesa", sex: "M", liv: false, par: ["mom", "dad"], b: { d: "c. 1904" }, d: { d: "1970" }, st: "hypothesis" },
    { id: "living-1", n: "Helen Grace Chiesa", sex: "F", liv: true, par: ["mom", "dad"] },
    { id: "living-2", n: "Mark Chiesa", sex: "M", liv: true, par: ["living-1"], b: { d: "9 Sep 1999" }, d: { d: "1 Jan 2020" } },
  ];

  it("excludes locked living people from date, age, and marriage stats even if dates leak onto the public record", () => {
    const stats = Stats.computeFamilyStats(fixture, {
      kidsOf: (id) => fixture.filter((p) => p.par.includes(id)).map((p) => p.id),
    });
    expect(stats.birthdays.n).toBe(3);
    expect(stats.birthdays.top[0]).toMatchObject({ label: "March 2", count: 3 });
    expect(stats.sharedBirthdays[0].ids).toEqual(["mom", "dad", "kid1"]);
    expect(stats.ageAtDeath.n).toBe(4);
    expect(stats.longevity[0].id).toBe("mom");
    expect(stats.ageAtMarriage.n).toBe(1);
    expect(stats.ageAtMarriage.female.n).toBe(1);
    expect(JSON.stringify(stats)).not.toMatch(/1999|9 Sep/);
  });

  it("includes unlocked living dates only after the family password unlocks them", () => {
    const unlocked = fixture.map((p) => (p.id === "living-2" ? { ...p, unlocked: true, liv: true } : p));
    const stats = Stats.computeFamilyStats(unlocked, {
      kidsOf: (id) => unlocked.filter((p) => p.par.includes(id)).map((p) => p.id),
    });
    expect(stats.totals.unlocked).toBe(true);
    expect(stats.birthdays.top.some((row: { label: string }) => row.label === "September 9")).toBe(true);
  });

  it("counts children per mother, sex split, and middle names from the fixture", () => {
    const stats = Stats.computeFamilyStats(fixture, {
      kidsOf: (id) => fixture.filter((p) => p.par.includes(id)).map((p) => p.id),
    });
    expect(stats.childrenPerMother).toMatchObject({ n: 2, average: 2 });
    expect(stats.childrenPerMother.largest[0]).toMatchObject({ id: "mom", children: 3 });
    expect(stats.sex).toMatchObject({ male: 3, female: 3, unknown: 0, n: 6 });
    expect(stats.middleNames.find((row: { label: string }) => row.label === "Ann")?.count).toBe(2);
    expect(stats.middleNames.find((row: { label: string }) => row.label === "May")?.count).toBe(1);
    expect(stats.ageAtDeath.adults.n).toBe(3);
    expect(stats.immigrants.n).toBe(1);
    expect(stats.military.n).toBe(1);
  });
});

describe("Roots stats on the published trees", () => {
  for (const tree of ["brandon", "holly"] as const) {
    it(`${tree} stats stay privacy-safe and fully dynamic`, () => {
      const data = load(tree);
      const kids: Record<string, string[]> = {};
      for (const p of data.people) for (const q of p.par || []) (kids[q] ||= []).push(p.id);
      const stats = Stats.computeFamilyStats(data.people, { kidsOf: (id) => kids[id] || [] });
      expect(stats.totals.people).toBe(data.people.length);
      expect(stats.totals.living).toBeGreaterThan(20);
      expect(stats.sex.n).toBe(data.people.length);
      expect(stats.firstNames.length).toBeGreaterThan(3);
      expect(stats.surnames.length).toBeGreaterThan(3);
      expect(stats.childrenPerMother.n).toBeGreaterThan(20);
      expect(stats.ageAtDeath.n).toBeGreaterThan(20);
      expect(stats.birthdays.n).toBeGreaterThan(10);
      expect(stats.certainty.n).toBe(stats.totals.deceased);
      const livingIds = new Set(data.people.filter((p: { liv?: boolean }) => p.liv).map((p: { id: string }) => p.id));
      for (const row of stats.longevity) expect(livingIds.has(row.id)).toBe(false);
      for (const group of stats.sharedBirthdays) for (const id of group.ids) expect(livingIds.has(id)).toBe(false);
      expect(stats.work.occupations.n).toBeGreaterThan(5);
      for (const id of stats.work.occupations.people) expect(livingIds.has(id)).toBe(false);
      for (const group of stats.work.property.groups) for (const item of group.items) expect(livingIds.has(item.id)).toBe(false);
    });
  }
});

describe("Roots occupation and property extraction", () => {
  const deceased = {
    id: "farmer-1",
    n: "Charles Howell",
    liv: false,
    occ: [{ t: "Farmer, owns his farm", y: "1900", s: "1900 census" }],
    facts: [
      { t: "Born at San Siro; his father Domenico (56, farmer) registered the birth", s: "birth act" },
      { t: "Patent 226 acres Amherst, 22 Nov 1781", s: "land patent" },
      { t: "Farmer (real estate $2,000; personal property $12,000)", s: "1860 census" },
    ],
    ev: [{ y: 1910, t: "a farmer on an owned, mortgaged farm", k: null }],
  };
  const living = {
    id: "living-9",
    n: "Living Farmer",
    liv: true,
    occ: [{ t: "Farmer", y: "1990" }],
    facts: [{ t: "Patent 100 acres and real estate $9,000" }],
  };

  it("reads occupations and property from deceased records and ignores a parent's occupation", () => {
    const occ = Stats.extractOccupations(deceased);
    expect(occ.some((row) => row.label === "Farmer")).toBe(true);
    expect(occ.every((row) => row.id === "farmer-1")).toBe(true);
    const child = {
      id: "child-1",
      n: "Joseph Chiesa",
      liv: false,
      facts: [{ t: "Born at San Siro; registered by his father Domenico Chiesa (56, farmer)." }],
    };
    expect(Stats.extractOccupations(child)).toEqual([]);
    const snaps = Stats.extractPropertySnapshots(deceased);
    expect(snaps.some((row) => row.kind === "land" && /226 acres/.test(row.fact))).toBe(true);
    expect(snaps.some((row) => row.kind === "censusEstate")).toBe(true);
    expect(snaps.some((row) => row.kind === "mortgage")).toBe(true);
  });

  it("never counts living people in occupation or property history, even if records are present", () => {
    expect(Stats.extractOccupations(living)).toEqual([]);
    expect(Stats.extractPropertySnapshots(living)).toEqual([]);
    const work = Stats.computeWorkHistory([deceased, living]);
    expect(work.occupations.people).toEqual(["farmer-1"]);
    expect(work.property.groups.flatMap((g) => g.items.map((item) => item.id))).not.toContain("living-9");
  });
});
