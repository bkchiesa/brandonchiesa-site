/* Roots family stats. Pure helpers: dates, names, ages, and privacy-safe aggregates.
   Browser: window.RootsStats. Node tests: module.exports. No tree data is hardcoded. */
(function (root, factory) {
  const api = factory();
  root.RootsStats = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MONTHS = {
    jan: 1, january: 1, gennaio: 1,
    feb: 2, february: 2, febbraio: 2,
    mar: 3, march: 3, marzo: 3,
    apr: 4, april: 4, aprile: 4,
    may: 5, maggio: 5,
    jun: 6, june: 6, giugno: 6,
    jul: 7, july: 7, luglio: 7,
    aug: 8, august: 8, agosto: 8,
    sep: 9, sept: 9, september: 9, settembre: 9,
    oct: 10, october: 10, ottobre: 10,
    nov: 11, november: 11, novembre: 11,
    dec: 12, december: 12, dicembre: 12,
  };
  const MONTH_NAMES = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MONTH_SHORT = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const YEAR_RE = /\b(1[4-9]\d\d|20[0-2]\d)\b/;
  const TITLE_RE = /^(rev|dr|mr|mrs|miss|ms|sir|lady|capt|col|gen)\.?$/i;
  const SUFFIX_RE = /^(jr|sr|ii|iii|iv|2nd|3rd)\.?$/i;
  const SKIP_NAME_RE = /^(infant|child|unknown|unnamed|baby|son|daughter)\b/i;

  function monthNum(token) {
    if (!token) return null;
    const k = String(token).toLowerCase().replace(/\./g, "");
    return MONTHS[k] || null;
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year || 2000, month, 0)).getUTCDate();
  }

  function primaryDateText(text) {
    const parts = String(text || "").split(/\s*[;(]\s*/);
    for (const part of parts) {
      if (YEAR_RE.test(part) || /\b\d{4}-\d{2}-\d{2}\b/.test(part)) return part.trim();
    }
    return String(text || "").trim();
  }

  function parseGenealogyDate(raw) {
    const text = String(raw == null ? "" : raw).trim();
    const empty = {
      raw: text, year: null, yearEnd: null, month: null, day: null,
      exactDay: false, exactMonth: false, yearOnly: false,
      approx: false, range: false, uncertain: false,
    };
    if (!text) return empty;

    const core = primaryDateText(text);
    const lower = core.toLowerCase();
    const approx = /\b(c\.?|ca\.?|circa|about|abt\.?|around|say)\b/.test(lower) || /\bc\.\s*\d/.test(lower);
    const span = core.match(/\b(1[4-9]\d\d|20[0-2]\d)\s*(?:to|[–-])\s*(1[4-9]\d\d|20[0-2]\d)\b/);
    const range = /\b(after|before|between|from|until|by)\b/.test(lower) || !!span;
    const uncertain = /\[(?:unclear|day unclear|day probable|month unclear)[^\]]*\]/i.test(core)
      || /\?/.test(core)
      || /\bhypothesis\b/i.test(core)
      || /\bprobable\b/i.test(core) && /\[/.test(core);
    const dualDay = /\b\d{1,2}\s*\/\s*\d{1,2}\b/.test(core);

    let year = null, month = null, day = null;

    const iso = core.match(/\b(1[4-9]\d\d|20[0-2]\d)-(\d{2})-(\d{2})\b/);
    if (iso) {
      year = +iso[1]; month = +iso[2]; day = +iso[3];
    } else {
      const dmy = core.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(1[4-9]\d\d|20[0-2]\d)\b/);
      const mdy = core.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(1[4-9]\d\d|20[0-2]\d)\b/);
      const my = core.match(/\b([A-Za-z]{3,9})\.?\s+(1[4-9]\d\d|20[0-2]\d)\b/);
      const ym = core.match(/\b(1[4-9]\d\d|20[0-2]\d)\s+([A-Za-z]{3,9})\b/);
      if (dmy && monthNum(dmy[2])) {
        day = +dmy[1]; month = monthNum(dmy[2]); year = +dmy[3];
      } else if (mdy && monthNum(mdy[1])) {
        month = monthNum(mdy[1]); day = +mdy[2]; year = +mdy[3];
      } else if (my && monthNum(my[1])) {
        month = monthNum(my[1]); year = +my[2];
      } else if (ym && monthNum(ym[2])) {
        year = +ym[1]; month = monthNum(ym[2]);
      } else {
        const y = core.match(YEAR_RE);
        if (y) year = +y[1];
      }
    }

    if (month && (month < 1 || month > 12)) month = null;
    if (day && month && year && (day < 1 || day > daysInMonth(year, month))) day = null;
    if (day && (day < 1 || day > 31)) day = null;

    const blocked = approx || range || uncertain || dualDay;
    const exactMonth = !!(year && month && !approx && !range && !/\?/.test(core) && !/\bhypothesis\b/i.test(core));
    const exactDay = !!(exactMonth && day && !blocked);
    return {
      raw: text, year, yearEnd: span ? +span[2] : null, month, day,
      exactDay, exactMonth,
      yearOnly: !!(year && !month),
      approx, range, uncertain: uncertain || dualDay,
    };
  }

  function dateValue(parsed) {
    if (!parsed || !parsed.year) return null;
    const m = parsed.month || 7;
    const d = parsed.day || 1;
    return parsed.year * 10000 + m * 100 + d;
  }

  function ageYears(birth, death) {
    if (!birth || !death || !birth.year || !death.year) return null;
    const birthYear = birth.yearEnd || birth.year;
    const deathYear = death.year;
    if (deathYear < birthYear) return null;
    let age = deathYear - birthYear;
    if (birth.month && death.month && !birth.yearEnd) {
      if (death.month < birth.month || (death.month === birth.month && birth.day && death.day && death.day < birth.day)) age -= 1;
    }
    if (age < 0 || age > 120) return null;
    return age;
  }

  function cleanName(raw) {
    return String(raw == null ? "" : raw)
      .replace(/"[^"]*"/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/[“”]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function nameTokens(raw) {
    const cleaned = cleanName(raw);
    if (!cleaned || SKIP_NAME_RE.test(cleaned) || /\bof\b/i.test(cleaned)) return [];
    return cleaned.split(" ").map((t) => t.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ.'’-]+$/g, "")).filter(Boolean)
      .filter((t) => !TITLE_RE.test(t));
  }

  function titleCase(s) {
    const t = String(s || "");
    if (!t) return "";
    if (/^[A-Z]\.?$/.test(t)) return t.replace(".", "").toUpperCase() + (t.endsWith(".") ? "." : "");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function parsePersonName(raw) {
    const tokens = nameTokens(raw);
    if (!tokens.length) return { first: "", middle: [], last: "", tokens: [] };
    let end = tokens.length;
    while (end > 1 && SUFFIX_RE.test(tokens[end - 1])) end -= 1;
    const core = tokens.slice(0, end);
    const first = core[0] || "";
    const last = core.length > 1 ? core[core.length - 1] : "";
    const middle = core.length > 2 ? core.slice(1, -1).filter((t) => !SUFFIX_RE.test(t)) : [];
    return { first, middle, last, tokens: core };
  }

  function extractMiddleNames(raw) {
    return parsePersonName(raw).middle;
  }

  function canUsePrivate(person) {
    return !!(person && (!person.liv || person.unlocked));
  }

  function personBirth(person) {
    if (!canUsePrivate(person)) return parseGenealogyDate("");
    return parseGenealogyDate(person.b && person.b.d);
  }
  function personDeath(person) {
    if (!canUsePrivate(person)) return parseGenealogyDate("");
    return parseGenealogyDate(person.d && person.d.d);
  }

  function looksLikeSomeoneElsesMarriage(text) {
    const t = String(text || "");
    if (/\b(father|mother|parents?) of the (bride|groom)\b/i.test(t)) return true;
    if (/\bnamed as (?:["'][^"']+["'], )?(father|mother)\b/i.test(t)) return true;
    if (/\b(son|daughter|child)(?:'s|’s)?\b.{0,40}\bmarriage\b/i.test(t)) return true;
    if (/\bmarriage certificate\b/i.test(t) && /\b(son|daughter)\b/i.test(t)) return true;
    if (/\b(older sister|younger sister|brother|sister)\b.{0,40}\bmarried\b/i.test(t)) return true;
    if (/\bwife .{0,40}married \d+ years\b/i.test(t)) return true;
    return false;
  }

  function marriageDatesFromPerson(person) {
    if (!canUsePrivate(person)) return [];
    const found = [];
    const consider = (text, yearHint, rating, forceOwn) => {
      if (!text || looksLikeSomeoneElsesMarriage(text)) return;
      const own = forceOwn
        || /^(married|first married|second married|remarried)\b/i.test(text.trim())
        || /\bmarried\b/i.test(text)
        || /\bmarriage (?:to|register|bond|license|licence)\b/i.test(text)
        || /\bbride\b.{0,40}\bmarriage register\b/i.test(text)
        || /\bgroom\b.{0,40}\bmarriage register\b/i.test(text)
        || /\bin the .{0,20}marriage register\b/i.test(text);
      if (!own) return;
      const parsed = parseGenealogyDate(text);
      if (!parsed.year && yearHint) parsed.year = yearHint;
      if (!parsed.year) return;
      found.push({ parsed, rating: rating || null, text });
    };
    for (const e of person.ev || []) {
      if (e && (e.k === "Married" || e.k === "married")) consider(e.t || String(e.y || ""), e.y || null, e.r, true);
      else if (e && e.t) consider(e.t, e.y || null, e.r);
    }
    for (const f of person.facts || []) if (f && f.t) consider(f.t, null, f.r);
    for (const s of person.pl || []) {
      if (s && s.k === "married" && s.y) found.push({ parsed: parseGenealogyDate(String(s.y)), rating: null, text: String(s.y) });
    }
    found.sort((a, b) => (a.parsed.year - b.parsed.year) || ((a.parsed.month || 0) - (b.parsed.month || 0)) || ((a.parsed.day || 0) - (b.parsed.day || 0)));
    const uniq = [];
    const seen = new Set();
    for (const row of found) {
      const key = row.parsed.year + "-" + (row.parsed.month || 0) + "-" + (row.parsed.day || 0);
      if (seen.has(key)) continue;
      seen.add(key);
      uniq.push(row);
    }
    return uniq;
  }

  function firstMarriage(person) {
    const all = marriageDatesFromPerson(person);
    return all.length ? all[0] : null;
  }

  function mean(nums) {
    if (!nums.length) return null;
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  }

  function round1(n) {
    return n == null ? null : Math.round(n * 10) / 10;
  }

  function topCounts(map, limit) {
    return [...map.entries()]
      .map(([key, v]) => ({ key, count: v.count, ids: v.ids, label: v.label || key }))
      .sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label)))
      .slice(0, limit);
  }

  function bump(map, key, id, label) {
    if (!key) return;
    const cur = map.get(key) || { count: 0, ids: [], label: label || key };
    cur.count += 1;
    if (id && !cur.ids.includes(id)) cur.ids.push(id);
    map.set(key, cur);
  }

  function sexKey(sex) {
    if (sex === "M" || sex === "F") return sex;
    return "U";
  }

  function birthRegion(place) {
    const t = String(place || "").trim();
    if (!t) return "";
    const lower = t.toLowerCase();
    if (/italy|valmozzola|parma|liguria|genoa|genova|san siro|san martino/.test(lower)) return "Italy";
    if (/new york|brooklyn|manhattan|bronx|queens|n\.y\./.test(lower)) return "New York";
    if (/north carolina|\bnc\b|n\.c\./.test(lower)) return "North Carolina";
    if (/virginia|\bva\b/.test(lower)) return "Virginia";
    if (/west virginia|\bwv\b|w\.va/.test(lower)) return "West Virginia";
    if (/pennsylvania|\bpa\b/.test(lower)) return "Pennsylvania";
    if (/england|london|great britain/.test(lower)) return "England";
    const parts = t.split(",").map((s) => s.trim()).filter(Boolean);
    return parts[parts.length - 1] || t;
  }

  function centuryOf(year) {
    if (!year) return null;
    return Math.floor(year / 100) * 100;
  }

  function centuryLabel(c) {
    if (c == null) return "";
    const n = c / 100 + 1;
    const suf = n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th";
    return n + suf + " century";
  }

  function resolvePeople(people, getPerson) {
    return (people || []).map((p) => {
      const v = getPerson ? getPerson(p.id) : p;
      return v || p;
    });
  }

  function computeFamilyStats(people, opts) {
    const options = opts || {};
    const kidsOf = options.kidsOf || function (id) {
      return (people || []).filter((p) => (p.par || []).includes(id)).map((p) => p.id);
    };
    const resolved = resolvePeople(people, options.getPerson);
    const byId = {};
    for (const p of resolved) byId[p.id] = p;

    const living = resolved.filter((p) => p.liv);
    const livingLocked = living.filter((p) => !p.unlocked);
    const deceased = resolved.filter((p) => !p.liv);
    const dated = resolved.filter(canUsePrivate);

    const sex = { M: 0, F: 0, U: 0, n: resolved.length };
    for (const p of resolved) sex[sexKey(p.sex)] += 1;

    const firstNames = new Map(), middleNames = new Map(), surnames = new Map();
    const firstFreq = new Map(), lastFreq = new Map();
    const parsedNames = resolved.map((p) => ({ p, parts: parsePersonName(p.n) }));
    for (const { parts } of parsedNames) {
      if (parts.first) firstFreq.set(parts.first.toLowerCase(), (firstFreq.get(parts.first.toLowerCase()) || 0) + 1);
      if (parts.last) lastFreq.set(parts.last.toLowerCase(), (lastFreq.get(parts.last.toLowerCase()) || 0) + 1);
    }
    const maidenMiddle = (token) => {
      const key = token.toLowerCase().replace(/\.$/, "");
      const asLast = lastFreq.get(key) || 0;
      const asFirst = firstFreq.get(key) || 0;
      return asLast >= 2 && asLast > asFirst;
    };
    for (const { p, parts } of parsedNames) {
      if (parts.first) bump(firstNames, parts.first.toLowerCase(), p.id, titleCase(parts.first));
      if (parts.last) bump(surnames, parts.last.toLowerCase(), p.id, titleCase(parts.last));
      for (const m of parts.middle) {
        if (maidenMiddle(m)) continue;
        bump(middleNames, m.toLowerCase().replace(/\.$/, ""), p.id, titleCase(m));
      }
    }

    const birthDays = new Map(), deathDays = new Map();
    const birthMonths = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, label: MONTH_SHORT[i + 1], count: 0 }));
    const deathMonths = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, label: MONTH_SHORT[i + 1], count: 0 }));
    let birthExactN = 0, deathExactN = 0, birthMonthN = 0, deathMonthN = 0;
    const sharedMap = new Map();

    for (const p of dated) {
      const b = personBirth(p);
      if (b.exactMonth) { birthMonths[b.month - 1].count += 1; birthMonthN += 1; }
      if (b.exactDay) {
        birthExactN += 1;
        const key = b.month + "-" + b.day;
        const label = MONTH_NAMES[b.month] + " " + b.day;
        bump(birthDays, key, p.id, label);
        const g = sharedMap.get(key) || { key, label, month: b.month, day: b.day, ids: [] };
        g.ids.push(p.id);
        sharedMap.set(key, g);
      }
      const d = personDeath(p);
      if (d.exactMonth) { deathMonths[d.month - 1].count += 1; deathMonthN += 1; }
      if (d.exactDay) {
        deathExactN += 1;
        bump(deathDays, d.month + "-" + d.day, p.id, MONTH_NAMES[d.month] + " " + d.day);
      }
    }

    const ages = [];
    const agesM = [], agesF = [], agesAdult = [];
    const longevity = [];
    for (const p of dated) {
      if (p.liv) continue;
      const b = personBirth(p), d = personDeath(p);
      const age = ageYears(b, d);
      if (age == null) continue;
      const row = { id: p.id, name: p.n, age, birthYear: b.year, deathYear: d.year, sex: sexKey(p.sex), exact: !!(b.exactDay && d.exactDay), yrs: p.yrs || "" };
      ages.push(row);
      if (row.sex === "M") agesM.push(age);
      if (row.sex === "F") agesF.push(age);
      if (age >= 18) agesAdult.push(age);
      longevity.push(row);
    }
    longevity.sort((a, b) => b.age - a.age || (a.birthYear || 0) - (b.birthYear || 0) || a.name.localeCompare(b.name));

    const marriageAges = [];
    const marriageM = [], marriageF = [];
    for (const p of dated) {
      const b = personBirth(p);
      const m = firstMarriage(p);
      if (!b.year || !m || !m.parsed.year) continue;
      const age = ageYears(b, m.parsed);
      if (age == null || age < 12 || age > 80) continue;
      marriageAges.push(age);
      if (sexKey(p.sex) === "M") marriageM.push(age);
      if (sexKey(p.sex) === "F") marriageF.push(age);
    }

    const mothers = [];
    for (const p of resolved) {
      if (sexKey(p.sex) !== "F") continue;
      const kids = kidsOf(p.id) || [];
      if (!kids.length) continue;
      mothers.push({ id: p.id, name: p.n, children: kids.length, living: !!p.liv });
    }
    mothers.sort((a, b) => b.children - a.children || a.name.localeCompare(b.name));
    const childCounts = mothers.map((m) => m.children);

    const centuryMap = new Map();
    for (const row of ages) {
      const c = centuryOf(row.birthYear);
      if (c == null) continue;
      const cur = centuryMap.get(c) || { century: c, label: centuryLabel(c), ages: [], n: 0 };
      cur.ages.push(row.age); cur.n += 1;
      centuryMap.set(c, cur);
    }
    const lifespanByCentury = [...centuryMap.values()]
      .sort((a, b) => a.century - b.century)
      .map((c) => ({ century: c.century, label: c.label, n: c.n, average: round1(mean(c.ages)) }));

    const places = new Map();
    let immigrantN = 0, immigrantCompiledN = 0;
    const birthplaceN = { n: 0 };
    for (const p of dated) {
      if (p.imm) immigrantN += 1;
      if (p.immC && !p.imm) immigrantCompiledN += 1;
      const place = (p.b && p.b.p) || "";
      if (!place) continue;
      birthplaceN.n += 1;
      const region = birthRegion(place);
      bump(places, region.toLowerCase(), p.id, region);
    }

    const certainty = { proven: 0, probable: 0, compiled: 0, hypothesis: 0, family: 0, other: 0, n: 0 };
    for (const p of deceased) {
      certainty.n += 1;
      if (certainty[p.st] != null) certainty[p.st] += 1;
      else certainty.other += 1;
    }

    const military = [];
    const warCounts = {};
    for (const p of dated) {
      const wars = p.wars || [];
      const hasMil = !!(p.mil && ((p.mil.lines && p.mil.lines.length) || (p.mil.src && p.mil.src.length)));
      if (!wars.length && !hasMil) continue;
      military.push({ id: p.id, name: p.n, wars, rating: p.st || null });
      for (const w of wars) warCounts[w] = (warCounts[w] || 0) + 1;
    }

    let earliest = null;
    const considerEarliest = (p, y, approx) => {
      if (!y) return;
      if (!earliest || y < earliest.year || (y === earliest.year && p.n < earliest.name)) {
        earliest = { id: p.id, name: p.n, year: y, approx: !!approx, yrs: p.yrs || "" };
      }
    };
    for (const p of dated) {
      const b = personBirth(p);
      if (b.year && !b.range) considerEarliest(p, b.year, b.approx);
    }
    if (!earliest) {
      for (const p of dated) {
        const b = personBirth(p);
        if (b.year) considerEarliest(p, b.year, true);
      }
    }
    let latestYear = null;
    for (const p of dated) {
      const d = personDeath(p), b = personBirth(p);
      const y = d.year || b.year;
      if (y && (latestYear == null || y > latestYear)) latestYear = y;
    }
    const span = earliest && latestYear ? {
      from: earliest.year,
      to: latestYear,
      years: latestYear - earliest.year,
      centuries: Math.max(1, Math.ceil((latestYear - earliest.year) / 100) || 1),
    } : null;

    const sharedBirthdays = [...sharedMap.values()]
      .filter((g) => g.ids.length >= 2)
      .sort((a, b) => b.ids.length - a.ids.length || a.month - b.month || a.day - b.day);

    return {
      totals: {
        people: resolved.length,
        living: living.length,
        livingLocked: livingLocked.length,
        deceased: deceased.length,
        dated: dated.length,
        unlocked: resolved.some((p) => p.unlocked),
      },
      sex: {
        male: sex.M, female: sex.F, unknown: sex.U, n: sex.n,
        malePct: sex.n ? round1((sex.M / sex.n) * 100) : 0,
        femalePct: sex.n ? round1((sex.F / sex.n) * 100) : 0,
        unknownPct: sex.n ? round1((sex.U / sex.n) * 100) : 0,
      },
      firstNames: topCounts(firstNames, 12),
      middleNames: topCounts(middleNames, 12),
      surnames: topCounts(surnames, 12),
      birthdays: { top: topCounts(birthDays, 8), n: birthExactN, months: birthMonths, monthN: birthMonthN },
      deathDays: { top: topCounts(deathDays, 8), n: deathExactN, months: deathMonths, monthN: deathMonthN },
      sharedBirthdays: sharedBirthdays.slice(0, 12),
      childrenPerMother: {
        average: round1(mean(childCounts)),
        n: mothers.length,
        largest: mothers.slice(0, 8),
      },
      longevity: longevity.slice(0, 10),
      ageAtDeath: {
        average: round1(mean(ages.map((a) => a.age))),
        n: ages.length,
        male: { average: round1(mean(agesM)), n: agesM.length },
        female: { average: round1(mean(agesF)), n: agesF.length },
        adults: { average: round1(mean(agesAdult)), n: agesAdult.length },
      },
      ageAtMarriage: {
        average: round1(mean(marriageAges)),
        n: marriageAges.length,
        male: { average: round1(mean(marriageM)), n: marriageM.length },
        female: { average: round1(mean(marriageF)), n: marriageF.length },
      },
      lifespanByCentury,
      birthplaces: { top: topCounts(places, 8), n: birthplaceN.n },
      immigrants: { n: immigrantN, compiled: immigrantCompiledN },
      certainty,
      military: { n: military.length, people: military.slice(0, 12), wars: warCounts },
      earliest,
      span,
      monthNames: MONTH_NAMES,
    };
  }

  return {
    MONTH_NAMES, MONTH_SHORT,
    parseGenealogyDate, ageYears, dateValue,
    cleanName, parsePersonName, extractMiddleNames,
    canUsePrivate, personBirth, personDeath,
    marriageDatesFromPerson, firstMarriage,
    birthRegion, centuryLabel,
    computeFamilyStats,
  };
});
