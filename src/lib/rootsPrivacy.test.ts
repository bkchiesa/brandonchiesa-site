import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const LIVING_PUBLIC_KEYS = new Set(["id", "n", "sex", "par", "sp", "liv", "rel"]);

function load(tree: "brandon" | "holly") {
  return JSON.parse(readFileSync(new URL(`../../public/roots/data/${tree}.json`, import.meta.url), "utf8"));
}

describe("Roots public data privacy", () => {
  for (const tree of ["brandon", "holly"] as const) {
    it(`${tree} living people expose only opaque ids, names, and family links`, () => {
      const data = load(tree);
      const living = data.people.filter((p: { liv?: boolean }) => p.liv);
      expect(living.length).toBeGreaterThan(20);
      for (const person of living) {
        expect(person.id).toMatch(/^living-\d+$/);
        for (const key of Object.keys(person)) expect(LIVING_PUBLIC_KEYS.has(key)).toBe(true);
        expect(person).not.toHaveProperty("b");
        expect(person).not.toHaveProperty("d");
        expect(person).not.toHaveProperty("pl");
        expect(person).not.toHaveProperty("yrs");
      }
      expect(data.private.alg).toBe("AES-GCM-256");
      expect(data.private.kdf).toBe("PBKDF2-SHA256");
      expect(data.private.ct).toBeTruthy();
    });
  }

  it("visualization assets stay decoupled from hardcoded people", () => {
    const views = readFileSync(new URL("../../public/roots/assets/views.js", import.meta.url), "utf8");
    const stats = readFileSync(new URL("../../public/roots/assets/stats.js", import.meta.url), "utf8");
    const html = readFileSync(new URL("../../public/roots/index.html", import.meta.url), "utf8");
    const holly = readFileSync(new URL("../../public/roots/holly/index.html", import.meta.url), "utf8");
    const app = readFileSync(new URL("../../public/roots/assets/app.js", import.meta.url), "utf8");
    expect(html).toContain("/roots/assets/views.js");
    expect(html).toContain("/roots/assets/stats.js");
    expect(holly).toContain("/roots/assets/stats.js");
    expect(html).toContain("/roots/assets/vendor/three.min.js");
    expect(views).toContain("window.Roots");
    expect(views).toContain('viz === "stats"');
    expect(views).not.toMatch(/pietro-chiesa|living-5/);
    expect(stats).not.toMatch(/pietro-chiesa|living-5/);
    expect(app).toContain('const DEFAULT_VIZ = "fan"');
    expect(app).toContain('viz: DEFAULT_VIZ');
    expect(app).toContain('{ id: "stats", label: "Stats"');
  });
});
