/* Roots visualizations: radial fan, lifespan timeline, migration map, 3D constellation, family stats.
   Reads window.Roots (loaded from /roots/data/<tree>.json). No tree data is hardcoded here. */
(function () {
"use strict";

const VIZ_IDS = ["fan", "timeline", "map", "3d", "stats"];
let statsOpen = { kind: null, key: null };
let statsWorkTab = "occupations";
const BRANCH = ["#b0893c", "#5d6b3b", "#1e2d47", "#8a5a2b", "#7a2e24", "#4a5160", "#6a4c7a", "#2c6b6b"];
const STCOL = { proven: "#8d9a63", probable: "#dcc58f", compiled: "#9b9585", hypothesis: "#d07060", family: "#7f93b5", claim: "#b08ab8", living: "#cbbd96" };
const ORIGIN_COL = { Italy: "#c4a15a", Virginia: "#6f8a4a", "New York": "#7f93b5", England: "#b07060", Other: "#8a8474", Unknown: "#6d675c", Living: "#cbbd96" };
const ERAS = [
  { a: 1607, b: 1775, label: "Colonial America" },
  { a: 1775, b: 1783, label: "Revolutionary War" },
  { a: 1861, b: 1871, label: "Italian Unification" },
  { a: 1892, b: 1954, label: "Ellis Island wave" },
  { a: 1914, b: 1918, label: "WWI" },
  { a: 1939, b: 1945, label: "WWII" },
];

let mounted = false, current = null, tipEl = null, mapDraw = 0;
let fan = { focal: null, depth: 6, rot: 0, scale: 1, panX: 0, panY: 0 };
let tl = { sort: "birth", dir: 1 };
let mapState = { region: null };
let three = null;

const R = () => window.Roots;
const $ = (s, el) => (R() ? R().$(s, el) : document.querySelector(s));

function yearOf(p, which) {
  if (!p) return null;
  const src = which === "d" ? (p.d && p.d.d) || "" : (p.b && p.b.d) || p.yrs || "";
  const m = String(src).match(R().YR) || String(p.yrs || "").match(which === "d" ? /[–-]\s*(1[5-9]\d\d|20[0-2]\d)/ : R().YR);
  return m ? +m[1] : null;
}
function lifespan(id) {
  const p0 = R().P[id], v = R().view_(id);
  if (!p0) return null;
  if (p0.liv && !v.unlocked) return { living: true, locked: true, b: null, d: null };
  const b = yearOf(v, "b");
  let d = yearOf(v, "d");
  if (p0.liv && v.unlocked && !d) d = new Date().getFullYear();
  if (!b && !d) return { living: !!p0.liv, locked: false, b: null, d: null };
  return { living: !!p0.liv, locked: false, b: b || (d ? d - 70 : null), d: d || (p0.liv ? new Date().getFullYear() : (b ? b + 70 : null)) };
}
function originOf(id) {
  const p0 = R().P[id], v = R().view_(id);
  if (p0.liv && !v.unlocked) return "Living";
  const t = [v.b && v.b.p, v.org && v.org.p, v.d && v.d.p, v.line].filter(Boolean).join(" ").toLowerCase();
  if (/italy|valmozzola|parma|liguria|genoa|genova|san siro|san martino|branzone/.test(t)) return "Italy";
  if (/new york|brooklyn|manhattan|ellis|bronx|queens/.test(t)) return "New York";
  if (/england|london|jamestown|great britain/.test(t) && !/virginia/.test(t)) return "England";
  if (/virginia|southampton|sussex|brunswick|tazewell|essex|surry|norfolk|newport news|carolina/.test(t)) return "Virginia";
  if (t) return "Other";
  return "Unknown";
}
function branchIndex(id, focal) {
  const path = [];
  let cur = focal, guard = 0;
  const parents = (x) => R().fatherMother(x).filter(Boolean);
  // walk from id up toward focal? easier: BFS from focal through parents, record first-step side
  return branchMap(focal).get(id) ?? 0;
}
let _branchFocal = null, _branch = new Map();
function branchMap(focal) {
  if (_branchFocal === focal && _branch.size) return _branch;
  _branchFocal = focal; _branch = new Map([[focal, 0]]);
  const [f, m] = R().fatherMother(focal);
  const q = [];
  if (f) { _branch.set(f, 0); q.push(f); }
  if (m) { _branch.set(m, 1); q.push(m); }
  while (q.length) {
    const id = q.shift(), b = _branch.get(id);
    for (const p of R().parentsOf(id)) if (R().P[p] && !_branch.has(p)) { _branch.set(p, b); q.push(p); }
  }
  return _branch;
}
function matchesFilter(id) {
  const f = R().state.filter && R().FILTERS[R().state.filter];
  if (!f) return true;
  return !!f.test(R().P[id]);
}
function dimClass(id) {
  if (!R().state.filter) return "";
  return matchesFilter(id) ? " hl" : " dim";
}
function personYears(id) {
  const p = R().P[id], v = R().view_(id);
  if (p.liv && !v.unlocked) return "Living";
  return v.yrs || "";
}
function showTip(html, x, y) {
  if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "viztip"; document.body.appendChild(tipEl); }
  tipEl.innerHTML = html; tipEl.hidden = false;
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14)) + "px";
  tipEl.style.top = Math.min(window.innerHeight - h - 8, Math.max(8, y + 14)) + "px";
}
function hideTip() { if (tipEl) tipEl.hidden = true; }
function rootEl() { return $("#vizroot"); }

function attach() {
  mounted = true;
  if (R().state.viz && R().state.viz !== "tree") show(R().state.viz);
  else if (!R().state.viz) show("fan");
}
function hide() {
  current = null;
  stop3d();
  hideTip();
  const el = rootEl(); if (el) { el.innerHTML = ""; el.hidden = true; }
}
function show(viz) {
  if (!mounted || !VIZ_IDS.includes(viz)) return;
  current = viz;
  stop3d();
  hideTip();
  const el = rootEl(); if (!el) return;
  el.hidden = false;
  el.dataset.viz = viz;
  if (viz === "fan") drawFan();
  else if (viz === "timeline") drawTimeline();
  else if (viz === "map") drawMap();
  else if (viz === "3d") draw3d();
  else if (viz === "stats") drawStats();
}
function refresh() {
  if (current === "3d" && three) { paint3d(); return; }
  if (current) show(current);
}
function applyFilter() {
  if (current === "3d" && three) { paint3d(); return; }
  if (current) show(current);
}
function focus(id) {
  if (!current || !id) return;
  if (current === "fan") {
    const node = rootEl() && rootEl().querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (node) node.classList.add("sel");
  } else if (current === "timeline") {
    const row = rootEl() && rootEl().querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
  } else if (current === "3d" && three) flyTo(id);
  else if (current === "map") highlightMapPerson(id);
  else if (current === "stats") {
    const node = rootEl() && rootEl().querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (node) node.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}

// ---------- Radial fan ----------
function drawFan() {
  const el = rootEl();
  const focal = fan.focal && R().P[fan.focal] ? fan.focal : R().FOCAL;
  fan.focal = focal;
  const depth = fan.depth;
  const slots = [];
  function walk(id, g, i) {
    slots.push({ id, g, i });
    if (!id || g >= depth) return;
    const [f, m] = R().fatherMother(id);
    walk(f || null, g + 1, i * 2);
    walk(m || null, g + 1, i * 2 + 1);
  }
  walk(focal, 0, 0);
  const W = 920, H = 920, cx = W / 2, cy = H / 2;
  const r0 = 54, ring = Math.min(62, 380 / Math.max(depth, 1));
  const pF = R().view_(focal);
  let svg = `<svg class="fan-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Radial ancestor fan">`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${r0 + depth * ring + 8}" fill="#f7f0de" stroke="#e0d3b3"/>`;
  for (let g = 1; g <= depth; g++) {
    const n = 1 << g, a0 = -Math.PI / 2;
    const rin = r0 + (g - 1) * ring, rout = r0 + g * ring;
    for (let i = 0; i < n; i++) {
      const slot = slots.find((s) => s.g === g && s.i === i);
      const id = slot && slot.id;
      const a1 = a0 + (i / n) * Math.PI * 2, a2 = a0 + ((i + 1) / n) * Math.PI * 2;
      const large = a2 - a1 > Math.PI ? 1 : 0;
      const x1 = cx + Math.cos(a1) * rin, y1 = cy + Math.sin(a1) * rin;
      const x2 = cx + Math.cos(a1) * rout, y2 = cy + Math.sin(a1) * rout;
      const x3 = cx + Math.cos(a2) * rout, y3 = cy + Math.sin(a2) * rout;
      const x4 = cx + Math.cos(a2) * rin, y4 = cy + Math.sin(a2) * rin;
      const d = `M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} A${rout},${rout} 0 ${large} 1 ${x3.toFixed(1)},${y3.toFixed(1)} L${x4.toFixed(1)},${y4.toFixed(1)} A${rin},${rin} 0 ${large} 0 ${x1.toFixed(1)},${y1.toFixed(1)} Z`;
      const bi = id ? (branchMap(focal).get(id) ?? (i < n / 2 ? 0 : 1)) : 0;
      const col = BRANCH[bi % BRANCH.length];
      const miss = !id;
      const sel = id && R().state.sel === id;
      svg += `<path class="fan-arc${miss ? " miss" : ""}${sel ? " sel" : ""}${id ? dimClass(id) : ""}" data-id="${id ? R().esc(id) : ""}" d="${d}" fill="${miss ? "#efe6cf" : col}" fill-opacity="${miss ? 0.35 : 0.82}" stroke="#f7f0de" stroke-width="1.4"/>`;
      if (id && g <= 5) {
        const mid = (a1 + a2) / 2, rr = (rin + rout) / 2;
        const tx = cx + Math.cos(mid) * rr, ty = cy + Math.sin(mid) * rr;
        const name = R().P[id].n.split(" ").slice(-1)[0];
        const rot = (mid * 180) / Math.PI + (Math.cos(mid) < 0 ? 180 : 0);
        svg += `<text class="fan-lab" transform="translate(${tx.toFixed(1)},${ty.toFixed(1)}) rotate(${rot.toFixed(1)})" text-anchor="middle" dominant-baseline="middle">${R().esc(name.length > 12 ? name.slice(0, 11) + "…" : name)}</text>`;
      }
    }
  }
  svg += `<circle class="fan-core" data-id="${R().esc(focal)}" cx="${cx}" cy="${cy}" r="${r0 - 4}" fill="#1e2d47" stroke="#dcc58f" stroke-width="3"/>`;
  svg += `<text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="#f6edd5" font-family="Cormorant Garamond,serif" font-size="15" font-weight="700">${R().esc((pF.n || "").split(" ")[0])}</text>`;
  svg += `<text x="${cx}" y="${cy + 12}" text-anchor="middle" fill="#dcc58f" font-size="10">${R().esc(personYears(focal))}</text>`;
  svg += `</svg>`;
  const known = slots.filter((s) => s.id).length;
  el.innerHTML = `<div class="vizhud">
      <div class="vizhud-l"><b>Radial Fan</b><span>Ancestors of ${R().esc(R().P[focal].n)} · ${known} people · ${depth} generations</span></div>
      <div class="vizhud-r">
        <label>Depth <input id="fanDepth" type="range" min="3" max="8" value="${depth}"></label>
        <button type="button" class="chip" id="fanHome">Center on ${R().TREE === "holly" ? "Holly" : "Brandon"}</button>
        ${R().state.sel && R().state.sel !== focal ? `<button type="button" class="chip on" id="fanRecenter">Re-center on ${R().esc(R().P[R().state.sel].n.split(" ")[0])}</button>` : ""}
      </div>
    </div>
    <div class="fan-wrap" id="fanWrap">${svg}</div>
    <div class="vizlegend"><span><i style="background:${BRANCH[0]}"></i>Paternal branch</span><span><i style="background:${BRANCH[1]}"></i>Maternal branch</span><span>Hover a wedge for details · click to open the card · re-center to rebuild the fan</span></div>`;
  const wrap = $("#fanWrap");
  wrap.querySelectorAll("[data-id]").forEach((n) => {
    const id = n.getAttribute("data-id"); if (!id) return;
    n.addEventListener("pointerenter", (e) => {
      const p = R().P[id];
      showTip(`<b>${R().esc(p.n)}</b><span>${R().esc(personYears(id))}${p.liv ? "" : " · " + R().esc(R().RATING_LABEL[p.st] || "")}</span><span>${R().esc(R().relLabel(id))}</span>`, e.clientX, e.clientY);
    });
    n.addEventListener("pointermove", (e) => showTip(tipEl.innerHTML, e.clientX, e.clientY));
    n.addEventListener("pointerleave", hideTip);
    n.addEventListener("click", () => R().openPerson(id));
    n.addEventListener("dblclick", (e) => { e.preventDefault(); fan.focal = id; drawFan(); });
  });
  $("#fanDepth").addEventListener("input", (e) => { fan.depth = +e.target.value; drawFan(); });
  $("#fanHome").onclick = () => { fan.focal = R().FOCAL; drawFan(); };
  const rc = $("#fanRecenter"); if (rc) rc.onclick = () => { fan.focal = R().state.sel; drawFan(); };
}

// ---------- Timeline ----------
function drawTimeline() {
  const el = rootEl();
  const rows = [];
  for (const p0 of R().D.people) {
    const life = lifespan(p0.id);
    rows.push({ id: p0.id, p: p0, life, gen: R().DIRECT.has(p0.id) ? R().DIRECT.get(p0.id) : 99, origin: originOf(p0.id) });
  }
  const sort = tl.sort;
  rows.sort((a, b) => {
    let c = 0;
    if (sort === "name") c = a.p.n.localeCompare(b.p.n);
    else if (sort === "gen") c = a.gen - b.gen || ((a.life.b || 9999) - (b.life.b || 9999));
    else if (sort === "branch") c = a.origin.localeCompare(b.origin) || ((a.life.b || 9999) - (b.life.b || 9999));
    else c = (a.life.b || 9999) - (b.life.b || 9999) || a.p.n.localeCompare(b.p.n);
    return c * tl.dir;
  });
  const years = rows.flatMap((r) => [r.life.b, r.life.d]).filter(Boolean);
  const y0 = Math.min(1500, ...(years.length ? years : [1600])) - 10;
  const y1 = Math.max(2026, ...(years.length ? years : [2020])) + 4;
  const span = y1 - y0;
  const xOf = (y) => ((y - y0) / span) * 100;
  let eras = ERAS.map((e, i) => `<div class="tl-era${i % 2 ? " alt" : ""}" style="left:${xOf(e.a)}%;width:${Math.max(0.4, xOf(e.b) - xOf(e.a))}%"><span>${e.label}</span></div>`).join("");
  let ticks = "";
  for (let y = Math.ceil(y0 / 50) * 50; y <= y1; y += 50) ticks += `<span style="left:${xOf(y)}%">${y}</span>`;
  const body = rows.map((r) => {
    const life = r.life, locked = life.locked;
    const left = life.b ? xOf(life.b) : 0, width = life.b && life.d ? Math.max(0.6, xOf(life.d) - xOf(life.b)) : 0;
    const col = ORIGIN_COL[r.origin] || ORIGIN_COL.Unknown;
    const bar = locked || !life.b ? `<span class="tl-priv">${locked ? "Living · dates private" : "Dates unknown"}</span>`
      : `<span class="tl-bar" style="left:${left}%;width:${width}%;background:${col}" title="${life.b}–${life.d}"></span>`;
    return `<button type="button" class="tl-row${dimClass(r.id)}${R().state.sel === r.id ? " sel" : ""}" data-id="${R().esc(r.id)}"><span class="tl-name">${R().esc(r.p.n)}<small>${R().esc(personYears(r.id))}</small></span><span class="tl-track">${bar}</span></button>`;
  }).join("");
  el.innerHTML = `<div class="vizhud">
      <div class="vizhud-l"><b>Lifespan Timeline</b><span>${rows.length} people · ${y0}–${y1}</span></div>
      <div class="vizhud-r">
        <label>Sort
          <select id="tlSort">
            <option value="birth"${sort === "birth" ? " selected" : ""}>Birth year</option>
            <option value="gen"${sort === "gen" ? " selected" : ""}>Generation</option>
            <option value="branch"${sort === "branch" ? " selected" : ""}>Origin / branch</option>
            <option value="name"${sort === "name" ? " selected" : ""}>Name</option>
          </select>
        </label>
        <button type="button" class="chip" id="tlDir">${tl.dir > 0 ? "Oldest first" : "Newest first"}</button>
      </div>
    </div>
    <div class="tl-axis"><div class="tl-eras">${eras}</div><div class="tl-ticks">${ticks}</div></div>
    <div class="tl-list" id="tlList">${body}</div>
    <div class="vizlegend">${Object.entries(ORIGIN_COL).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}<span class="tl-erakey">${ERAS.map((e) => e.label).join(" · ")}</span></div>`;
  $("#tlSort").onchange = (e) => { tl.sort = e.target.value; drawTimeline(); };
  $("#tlDir").onclick = () => { tl.dir *= -1; drawTimeline(); };
  $("#tlList").querySelectorAll(".tl-row").forEach((row) => {
    row.addEventListener("click", () => R().openPerson(row.dataset.id));
    row.addEventListener("pointerenter", (e) => {
      const id = row.dataset.id, p = R().P[id], life = lifespan(id);
      showTip(`<b>${R().esc(p.n)}</b><span>${life.locked ? "Living · details private" : R().esc(personYears(id))}</span><span>${R().esc(originOf(id))} · ${R().esc(R().relLabel(id))}</span>`, e.clientX, e.clientY);
    });
    row.addEventListener("pointerleave", hideTip);
  });
}

// ---------- Migration map ----------
function primaryPlace(id) {
  const v = R().view_(id); if (!v || (v.liv && !v.unlocked)) return null;
  const pl = v.pl || [];
  return pl.find((s) => s.k === "born") || pl.find((s) => s.k === "lived") || pl.find((s) => s.k === "died") || pl[0] || null;
}
async function drawMap() {
  const token = ++mapDraw;
  const el = rootEl();
  const regs = R().REGIONS[R().TREE] || R().REGIONS.brandon;
  const cur = regs.find((r) => r[0] === mapState.region) || regs[0];
  mapState.region = cur[0];
  el.innerHTML = `<div class="vizhud">
      <div class="vizhud-l"><b>Migration Map</b><span>Pins for recorded places, arcs from parents’ places to children’s</span></div>
      <div class="vizhud-r regions">${regs.map(([n]) => `<button type="button" class="chip${n === cur[0] ? " on" : ""}" data-region="${R().esc(n)}">${R().esc(n)}</button>`).join("")}</div>
    </div>
    <div class="mapstage"><div class="mapbox wide" id="migmap"><svg viewBox="0 0 900 560" role="img" aria-label="Family migration map"></svg><div class="mapcap" id="migcap">Loading map…</div></div>
    <div class="migwho" id="migwho"><div class="flt-sub">Tap a pin to see who was there, then open a person card.</div></div></div>
    <div class="vizlegend"><span><i style="background:#5d6b3b"></i>Birth / life places</span><span><i style="background:#8a5a2b"></i>Voyage / arrival</span><span><i style="background:#7a2f2f"></i>Military</span><span>Gold arcs: parent → child migration</span></div>`;
  el.querySelectorAll("[data-region]").forEach((b) => b.addEventListener("click", () => { mapState.region = b.dataset.region; drawMap(); }));
  const all = [];
  for (const p0 of R().D.people) {
    if (!matchesFilter(p0.id) && R().state.filter) continue;
    const p = R().view_(p0.id); if (!p || (p.liv && !p.unlocked)) continue;
    for (const s of p.pl || []) all.push(Object.assign({ pid: p.id }, s));
  }
  const pins = R().mapPlaces(all);
  const svg = $("#migmap svg");
  const people = (q) => [...new Set(q.items.map((s) => s.pid))];
  if (token !== mapDraw || current !== "map" || !svg) return;
  await R().renderMap(svg, pins, {
    H: 560, bounds: cur[1] || undefined,
    count: (q) => people(q).length,
    size: (q) => Math.min(14, 6 + Math.sqrt(people(q).length) * 1.6),
    color: (q) => (q.items.some((s) => s.k === "served") ? R().PLACE_KIND.served[1] : q.items.some((s) => s.k === "arrived" || s.k === "departed" || s.k === "emigrated") ? R().PLACE_KIND.arrived[1] : "#5d6b3b"),
    label: (q) => q.items.slice().sort((a, b) => a.l.length - b.l.length)[0].l,
    onPin: (i) => showMapWho(pins[i]),
  });
  if (token !== mapDraw || current !== "map") return;
  drawMigrationArcs(svg, pins, cur[1]);
  const cap = $("#migcap");
  if (cap) cap.textContent = `${pins.length} places · arcs follow parent-to-child moves · living relatives’ places stay private until family sign-in`;
}
function projectFactory(svg, bounds, pins) {
  // Match renderMap() in app.js so arcs land on the same pins.
  const vb = svg.viewBox.baseVal, W = vb.width || 560, H = vb.height || 560;
  let la0, la1, lo0, lo1, exactOnly;
  if (bounds) { [lo0, la0, lo1, la1] = bounds; exactOnly = true; }
  else {
    const framePins = pins.filter((q) => q.items.some((s) => s.a !== 2 || s.m === "county" || s.m === "area"));
    const F = framePins.length ? framePins : pins;
    if (!F.length) { lo0 = -80; la0 = 30; lo1 = 12; la1 = 52; exactOnly = false; }
    else {
      la0 = Math.min(...F.map((q) => q.lat)); la1 = Math.max(...F.map((q) => q.lat));
      lo0 = Math.min(...F.map((q) => q.lon)); lo1 = Math.max(...F.map((q) => q.lon));
      exactOnly = F.every((q) => q.items.every((s) => s.a !== 2));
    }
  }
  const minSpan = exactOnly ? 0.18 : 2.5;
  const mid = (la0 + la1) / 2, k = Math.cos((mid * Math.PI) / 180);
  let spanX = Math.max((lo1 - lo0) * k, minSpan), spanY = Math.max(la1 - la0, minSpan * 0.6);
  if (!bounds) { spanX *= 1.35; spanY *= 1.45; }
  if (spanX / spanY < W / H) spanX = (spanY * W) / H; else spanY = (spanX * H) / W;
  const cx = ((lo0 + lo1) / 2) * k, cy = (la0 + la1) / 2, sc = W / spanX;
  return { X: (lon) => (lon * k - (cx - spanX / 2)) * sc, Y: (lat) => ((cy + spanY / 2) - lat) * sc };
}
function drawMigrationArcs(svg, pins, bounds) {
  const proj = projectFactory(svg, bounds, pins);
  const seen = new Set();
  let g = "";
  let n = 0;
  for (const child of R().D.people) {
    if (R().state.filter && !matchesFilter(child.id)) continue;
    const cp = primaryPlace(child.id); if (!cp) continue;
    for (const pid of R().parentsOf(child.id)) {
      const pp = primaryPlace(pid); if (!pp) continue;
      if (Math.abs(pp.lat - cp.lat) < 0.05 && Math.abs(pp.lon - cp.lon) < 0.05) continue;
      const key = [pp.lat.toFixed(2), pp.lon.toFixed(2), cp.lat.toFixed(2), cp.lon.toFixed(2)].join("|");
      if (seen.has(key)) continue; seen.add(key);
      const ax = proj.X(pp.lon), ay = proj.Y(pp.lat), bx = proj.X(cp.lon), by = proj.Y(cp.lat);
      const mx = (ax + bx) / 2, my = Math.min(ay, by) - Math.hypot(bx - ax, by - ay) * 0.18;
      g += `<path class="mig-arc" data-child="${R().esc(child.id)}" data-parent="${R().esc(pid)}" d="M${ax.toFixed(1)},${ay.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}" />`;
      n++;
      if (n > 400) break;
    }
    if (n > 400) break;
  }
  svg.insertAdjacentHTML("beforeend", `<g class="mig-arcs">${g}</g>`);
  svg.querySelectorAll(".mig-arc").forEach((p) => {
    p.addEventListener("click", (e) => { e.stopPropagation(); R().openPerson(p.dataset.child); });
    p.addEventListener("pointerenter", (e) => {
      const c = R().P[p.dataset.child], par = R().P[p.dataset.parent];
      showTip(`<b>${R().esc(par.n)}</b><span>→ ${R().esc(c.n)}</span>`, e.clientX, e.clientY);
    });
    p.addEventListener("pointerleave", hideTip);
  });
}
function showMapWho(q) {
  const byP = new Map(); for (const s of q.items) { if (!byP.has(s.pid)) byP.set(s.pid, []); byP.get(s.pid).push(s); }
  const name = q.items.slice().sort((a, b) => a.l.length - b.l.length)[0].l;
  $("#migwho").innerHTML = `<div class="sec">${R().esc(name)}</div>` + [...byP].map(([pid, ss]) => R().personRow(R().P[pid], ss.map((s) => (R().PLACE_KIND[s.k] || [s.k])[0] + (s.y ? " " + s.y : "")).join(" · "), R().P[pid].liv ? "" : R().P[pid].st)).join("");
  $("#migwho").querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => R().openPerson(b.dataset.open)));
}
function highlightMapPerson(id) {
  const box = $("#migwho"); if (!box) return;
  const p = R().view_(id);
  if (!p || (p.liv && !p.unlocked)) { box.innerHTML = `<div class="flt-sub">${R().esc(R().P[id].n)} is living. Places stay private until family sign-in.</div>`; return; }
  box.innerHTML = `<div class="sec">${R().esc(p.n)}</div>` + R().personRow(R().P[id], (p.pl || []).map((s) => s.l).slice(0, 3).join(" · "));
  box.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => R().openPerson(b.dataset.open)));
}

// ---------- 3D constellation ----------
function webglOK() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl"))); }
  catch { return false; }
}
function stop3d() {
  if (!three) return;
  three.alive = false;
  if (three.raf) cancelAnimationFrame(three.raf);
  if (three.renderer) { three.renderer.dispose(); }
  three = null;
}
function familyGen() {
  const gen = new Map([[R().FOCAL, 0]]);
  const q = [R().FOCAL];
  while (q.length) {
    const id = q.shift(), g = gen.get(id);
    for (const p of R().parentsOf(id)) if (R().P[p] && !gen.has(p)) { gen.set(p, g + 1); q.push(p); }
    for (const k of R().kidsOf(id)) if (!gen.has(k)) { gen.set(k, g - 1); q.push(k); }
    for (const s of R().P[id].sp) if (R().P[s] && !gen.has(s)) { gen.set(s, g); q.push(s); }
  }
  for (const p of R().D.people) if (!gen.has(p.id)) gen.set(p.id, 0);
  return gen;
}
function layout3d() {
  const gen = familyGen();
  const groups = new Map();
  for (const p of R().D.people) { const g = gen.get(p.id); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p.id); }
  const pos = {};
  for (const [g, ids] of groups) {
    ids.sort((a, b) => R().by(a) - R().by(b) || a.localeCompare(b));
    const n = ids.length, rad = Math.max(8, 5 + Math.sqrt(n) * 2.15);
    ids.forEach((id, i) => {
      const a = (i / n) * Math.PI * 2 + g * 0.17;
      pos[id] = { x: Math.cos(a) * rad, y: g * 7.2, z: Math.sin(a) * rad, g };
    });
  }
  return pos;
}
function colorFor(id, mode) {
  const p = R().P[id], v = R().view_(id);
  if (p.liv && !v.unlocked) return STCOL.living;
  if (mode === "origin") return ORIGIN_COL[originOf(id)] || ORIGIN_COL.Unknown;
  if (mode === "branch") return BRANCH[(branchMap(R().FOCAL).get(id) ?? 2) % BRANCH.length];
  return STCOL[p.liv ? "living" : p.st] || STCOL.probable;
}
function draw3d() {
  const el = rootEl();
  if (!webglOK() || !window.THREE) {
    el.innerHTML = `<div class="vizfallback"><h3>3D view unavailable</h3><p>This browser does not support WebGL, so the constellation cannot be drawn. Use Living Tree, Radial Fan, Timeline, the Migration Map, or Family Stats instead.</p></div>`;
    return;
  }
  el.innerHTML = `<div class="vizhud dark">
      <div class="vizhud-l"><b>3D Constellation</b><span>Orbit, pan, zoom · generations stacked in depth · ${R().D.people.length} people</span></div>
      <div class="vizhud-r">
        <label>Color
          <select id="c3mode"><option value="certainty">Certainty</option><option value="origin">Origin</option><option value="branch">Branch</option></select>
        </label>
        <button type="button" class="chip" id="c3reset">Reset camera</button>
        <button type="button" class="chip" id="c3spin">Auto-rotate</button>
      </div>
    </div>
    <div class="c3wrap" id="c3wrap"><canvas id="c3"></canvas><div class="c3label" id="c3label" hidden></div></div>
    <div class="vizlegend dark"><span>Drag to orbit · scroll or pinch to zoom · right-drag or two-finger drag to pan · click a node to open the card</span></div>`;
  start3d($("#c3"), $("#c3wrap"));
  $("#c3reset").onclick = () => resetCam(true);
  $("#c3spin").onclick = (e) => { if (!three) return; three.spin = !three.spin; e.currentTarget.classList.toggle("on", three.spin); };
  $("#c3mode").onchange = (e) => { if (three) { three.mode = e.target.value; paint3d(); } };
}
function start3d(canvas, wrap) {
  const THREE = window.THREE;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x121a28, 1);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x121a28, 80, 260);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 800);
  const pos = layout3d();
  const ids = R().D.people.map((p) => p.id);
  const geo = new THREE.SphereGeometry(0.72, 10, 10);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, ids.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  ids.forEach((id, i) => {
    const v = pos[id];
    dummy.position.set(v.x, v.y, v.z);
    const s = id === R().FOCAL ? 1.7 : R().DIRECT.has(id) ? 1.25 : 1;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  // links
  const linkPos = [];
  const addCurve = (a, b, segs) => {
    const A = pos[a], B = pos[b]; if (!A || !B) return;
    let px = A.x, py = A.y, pz = A.z;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2 + 1.4, mz = (A.z + B.z) / 2;
      const x = (1 - t) * (1 - t) * A.x + 2 * (1 - t) * t * mx + t * t * B.x;
      const y = (1 - t) * (1 - t) * A.y + 2 * (1 - t) * t * my + t * t * B.y;
      const z = (1 - t) * (1 - t) * A.z + 2 * (1 - t) * t * mz + t * t * B.z;
      linkPos.push(px, py, pz, x, y, z); px = x; py = y; pz = z;
    }
  };
  const drawnSp = new Set();
  for (const id of ids) {
    for (const p of R().parentsOf(id)) if (pos[p]) addCurve(p, id, 6);
    for (const s of R().P[id].sp) { const k = [id, s].sort().join("|"); if (pos[s] && !drawnSp.has(k)) { drawnSp.add(k); addCurve(id, s, 4); } }
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.Float32BufferAttribute(linkPos, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xc4b48a, transparent: true, opacity: 0.22 }));
  scene.add(lines);
  scene.add(new THREE.AmbientLight(0xf0e6cc, 0.55));
  const key = new THREE.DirectionalLight(0xfff2d0, 0.9); key.position.set(20, 40, 18); scene.add(key);
  const fill = new THREE.DirectionalLight(0x8aa0c8, 0.35); fill.position.set(-18, 10, -12); scene.add(fill);
  let maxR = 24, minY = Infinity, maxY = -Infinity;
  for (const v of Object.values(pos)) { maxR = Math.max(maxR, Math.hypot(v.x, v.z)); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
  const fitR = Math.max(maxR * 1.72, (maxY - minY) * 1.28, 52);
  const midY = (minY + maxY) / 2;
  three = {
    alive: true, renderer, scene, camera, mesh, ids, pos, wrap, canvas,
    mode: "certainty", spin: false,
    theta: 0.7, phi: 1.05, radius: fitR, target: new THREE.Vector3(0, midY, 0),
    home: { theta: 0.7, phi: 1.05, radius: fitR, tx: 0, ty: midY, tz: 0 },
    hover: -1, fly: null, raf: 0, ptr: new Map(), pinch: null,
  };
  paint3d();
  resetCam(false);
  bind3d();
  resize3d();
  loop3d();
}
function paint3d() {
  if (!three) return;
  const THREE = window.THREE, color = new THREE.Color();
  three.ids.forEach((id, i) => {
    const on = matchesFilter(id);
    color.set(colorFor(id, three.mode));
    if (R().state.filter && !on) color.multiplyScalar(0.28);
    if (R().state.sel === id) color.set("#f1e4bf");
    three.mesh.setColorAt(i, color);
  });
  if (three.mesh.instanceColor) three.mesh.instanceColor.needsUpdate = true;
}
function resize3d() {
  if (!three) return;
  const r = three.wrap.getBoundingClientRect();
  const w = Math.max(2, r.width), h = Math.max(2, r.height);
  three.renderer.setSize(w, h, false);
  three.camera.aspect = w / h; three.camera.updateProjectionMatrix();
}
function camPos() {
  const t = three;
  const x = t.target.x + t.radius * Math.sin(t.phi) * Math.sin(t.theta);
  const y = t.target.y + t.radius * Math.cos(t.phi);
  const z = t.target.z + t.radius * Math.sin(t.phi) * Math.cos(t.theta);
  t.camera.position.set(x, y, z);
  t.camera.lookAt(t.target);
}
function resetCam(anim) {
  if (!three) return;
  const dest = three.home || { theta: 0.7, phi: 1.05, radius: 92, tx: 0, ty: 8, tz: 0 };
  if (!anim) { Object.assign(three, { theta: dest.theta, phi: dest.phi, radius: dest.radius }); three.target.set(dest.tx, dest.ty, dest.tz); camPos(); return; }
  three.fly = { t: 0, from: { theta: three.theta, phi: three.phi, radius: three.radius, tx: three.target.x, ty: three.target.y, tz: three.target.z }, to: dest };
}
function flyTo(id) {
  if (!three || !three.pos[id]) return;
  const v = three.pos[id];
  three.fly = { t: 0, from: { theta: three.theta, phi: three.phi, radius: three.radius, tx: three.target.x, ty: three.target.y, tz: three.target.z },
    to: { theta: three.theta, phi: 1.0, radius: 28, tx: v.x, ty: v.y, tz: v.z } };
}
function loop3d() {
  if (!three || !three.alive) return;
  three.raf = requestAnimationFrame(loop3d);
  if (three.fly) {
    three.fly.t = Math.min(1, three.fly.t + 0.045);
    const k = 1 - Math.pow(1 - three.fly.t, 3), a = three.fly.from, b = three.fly.to;
    three.theta = a.theta + (b.theta - a.theta) * k;
    three.phi = a.phi + (b.phi - a.phi) * k;
    three.radius = a.radius + (b.radius - a.radius) * k;
    three.target.set(a.tx + (b.tx - a.tx) * k, a.ty + (b.ty - a.ty) * k, a.tz + (b.tz - a.tz) * k);
    if (three.fly.t >= 1) three.fly = null;
  } else if (three.spin) three.theta += 0.0025;
  camPos();
  three.renderer.render(three.scene, three.camera);
}
function pick3d(ev) {
  if (!three) return -1;
  const THREE = window.THREE;
  const r = three.canvas.getBoundingClientRect();
  const mouse = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(mouse, three.camera);
  const hit = ray.intersectObject(three.mesh);
  return hit.length ? hit[0].instanceId : -1;
}
function bind3d() {
  const c = three.canvas;
  const pts = three.ptr;
  c.addEventListener("pointerdown", (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); three.moved = 0; });
  c.addEventListener("pointermove", (e) => {
    if (!three) return;
    if (pts.has(e.pointerId)) {
      const prev = pts.get(e.pointerId); const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: prev.b });
      three.moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (three.pinch) { three.radius = Math.max(12, Math.min(220, three.radius * (three.pinch / d))); three.target.x -= dx * 0.04; three.target.y += dy * 0.04; }
        three.pinch = d; return;
      }
      three.pinch = null;
      const pan = prev.b === 2 || e.shiftKey;
      if (pan) { three.target.x -= dx * 0.05; three.target.y += dy * 0.05; }
      else { three.theta -= dx * 0.005; three.phi = Math.max(0.12, Math.min(Math.PI - 0.12, three.phi - dy * 0.005)); }
      three.fly = null;
    } else {
      const i = pick3d(e);
      const lab = $("#c3label");
      if (i >= 0) {
        const id = three.ids[i], p = R().P[id];
        lab.hidden = false; lab.innerHTML = `<b>${R().esc(p.n)}</b> · ${R().esc(personYears(id))}`;
        lab.style.left = e.clientX - three.wrap.getBoundingClientRect().left + 12 + "px";
        lab.style.top = e.clientY - three.wrap.getBoundingClientRect().top + 12 + "px";
        c.style.cursor = "pointer";
      } else { lab.hidden = true; c.style.cursor = "grab"; }
    }
  });
  const up = (e) => {
    if (!three) return;
    const tap = three.moved < 8 && pts.size === 1;
    pts.delete(e.pointerId); if (pts.size < 2) three.pinch = null;
    if (tap) { const i = pick3d(e); if (i >= 0) R().openPerson(three.ids[i]); }
  };
  c.addEventListener("pointerup", up);
  c.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); });
  c.addEventListener("wheel", (e) => { e.preventDefault(); if (!three) return; three.radius = Math.max(12, Math.min(220, three.radius * Math.exp(e.deltaY * 0.0014))); three.fly = null; }, { passive: false });
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("resize", resize3d);
}

// ---------- Family stats ----------
function statsN(n) { return `n = ${n}`; }
function statsNum(v, digits) {
  if (v == null || Number.isNaN(v)) return "—";
  return digits == null ? String(v) : Number(v).toFixed(digits);
}
function statsPersonBtn(id, extra) {
  const p = R().P[id]; if (!p) return "";
  const years = personYears(id);
  return `<button type="button" class="st-person${dimClass(id)}" data-id="${R().esc(id)}"><b>${R().esc(p.n)}</b>${extra ? `<small>${extra}</small>` : years ? `<small>${R().esc(years)}</small>` : ""}</button>`;
}
function statsBars(rows, maxHint) {
  const max = Math.max(1, maxHint || 0, ...rows.map((r) => r.count || r.average || 0));
  return `<div class="st-bars">${rows.map((r) => {
    const val = r.count != null ? r.count : r.average;
    const w = Math.max(2, ((val || 0) / max) * 100);
    const label = r.label || r.key;
    const right = r.count != null ? r.count : (r.average == null ? "—" : r.average);
    return `<div class="st-bar"><span>${R().esc(label)}</span><i style="width:${w}%"></i><em>${right}${r.n != null ? ` · ${statsN(r.n)}` : ""}</em></div>`;
  }).join("")}</div>`;
}
function statsRank(rows, kind) {
  if (!rows.length) return `<p class="st-empty">No documented names in this sample.</p>`;
  return `<ol class="st-rank">${rows.map((r, i) => {
    const open = statsOpen.kind === kind && statsOpen.key === r.key;
    const people = open ? r.ids.map((id) => statsPersonBtn(id)).join("") : "";
    return `<li><button type="button" class="st-rankbtn${open ? " on" : ""}" data-kind="${kind}" data-key="${R().esc(r.key)}"><span class="st-n">${i + 1}</span><b>${R().esc(r.label)}</b><em>${r.count}</em></button>${open ? `<div class="st-people">${people}</div>` : ""}</li>`;
  }).join("")}</ol>`;
}
function statsWorkHTML(st) {
  const work = st.work || { occupations: { n: 0, top: [], categories: [], eras: [] }, property: { n: 0, people: 0, groups: [] } };
  const occ = work.occupations;
  const prop = work.property;
  const tab = statsWorkTab === "property" ? "property" : "occupations";
  const occBody = !occ.n
    ? `<p class="st-empty">No deceased-person occupations are recorded in this tree’s public data.</p>`
    : `<p class="st-sub">Documented occupations and trades from deceased public records · ${statsN(occ.n)} people · ${occ.records} occupation lines</p>
       <h4>Grouped trades</h4>
       <div class="st-chips">${occ.categories.map((c) => {
         const open = statsOpen.kind === "occ-cat" && statsOpen.key === c.id;
         return `<button type="button" class="chip${open ? " on" : ""}" data-kind="occ-cat" data-key="${R().esc(c.id)}">${R().esc(c.label)} <span class="cnt">${c.count}</span></button>${open ? `<div class="st-people">${c.ids.map((id) => statsPersonBtn(id)).join("")}</div>` : ""}`;
       }).join("")}</div>
       <h4>Most often recorded occupations</h4>
       ${statsRank(occ.top, "occ-label")}
       ${occ.eras.length ? `<h4>Era of the occupation record</h4>${statsBars(occ.eras.map((e) => ({ label: e.label, count: e.count })))}` : ""}`;
  const propBody = !prop.n
    ? `<p class="st-empty">No property, land, or estate snapshots are recorded in this tree’s public data.</p>`
    : `<p class="st-sub">Documented property milestones from deceased public records · ${statsN(prop.n)} snapshots · ${prop.people} people. Values are shown as the records state them.</p>
       ${prop.groups.filter((g) => g.n).map((g) => `<div class="st-propgroup"><h4 class="st-proph">${R().esc(g.label)} · ${statsN(g.n)}</h4>${g.items.map((item) => `<article class="st-snap"><button type="button" class="st-person" data-id="${R().esc(item.id)}"><b>${R().esc(item.name)}</b><small>${item.year ? item.year : "Year not stated"}${item.place ? " · " + R().esc(item.place) : ""}</small></button><p>${R().esc(item.fact)}</p>${item.source ? `<small class="st-cite">${R().esc(String(item.source).slice(0, 180))}</small>` : ""}${item.rating ? `<span class="rt ${R().esc(item.rating)}">${R().esc(item.rating)}</span>` : ""}</article>`).join("")}</div>`).join("")}
       ${prop.groups.some((g) => !g.n) ? `<p class="st-empty">No records in this tree for: ${prop.groups.filter((g) => !g.n).map((g) => g.label).join("; ")}.</p>` : ""}`;
  return `<section class="st-work" id="stWork">
      <div class="st-workhd">
        <div><h3>Occupations &amp; Property History</h3><p class="st-sub">Factual extracts from deceased public records only. Living relatives are left out of these counts.</p></div>
        <div class="st-tabs" role="tablist" aria-label="Occupations and property">
          <button type="button" class="chip${tab === "occupations" ? " on" : ""}" data-worktab="occupations" role="tab" aria-selected="${tab === "occupations"}">Occupations &amp; Trades</button>
          <button type="button" class="chip${tab === "property" ? " on" : ""}" data-worktab="property" role="tab" aria-selected="${tab === "property"}">Property, Land &amp; Estates</button>
        </div>
      </div>
      <div class="st-card">${tab === "occupations" ? occBody : propBody}</div>
    </section>`;
}
function drawStats() {
  const el = rootEl();
  const S = window.RootsStats;
  if (!S) {
    el.innerHTML = `<div class="vizfallback"><h3>Stats unavailable</h3><p>The family stats helpers did not load.</p></div>`;
    return;
  }
  const prevWrap = el.querySelector("#stWrap");
  const keepScroll = prevWrap ? prevWrap.scrollTop : 0;
  const people = R().D.people.map((p) => R().view_(p.id));
  const st = S.computeFamilyStats(people, { kidsOf: R().kidsOf });
  const who = R().TREE === "holly" ? "Holly’s" : "Brandon’s";
  const privacy = st.totals.unlocked
    ? "Family view is on, so unlocked living records are included where they exist."
    : "Living relatives stay private: date, age, marriage, birthplace, and military figures use deceased records only. Names and sex still include living people, because those fields are public.";
  const oldest = st.longevity[0];
  const sexM = st.sex.malePct, sexF = st.sex.femalePct, sexU = st.sex.unknownPct;
  const cert = st.certainty;
  const certRows = [
    { label: "Proven", count: cert.proven },
    { label: "Probable", count: cert.probable },
    { label: "Compiled", count: cert.compiled },
    { label: "Hypothesis", count: cert.hypothesis },
    { label: "Family-provided", count: cert.family },
  ].filter((r) => r.count);
  el.innerHTML = `<div class="vizhud">
      <div class="vizhud-l"><b>Family Stats</b><span>${who} tree · ${st.totals.people} people · ${st.totals.deceased} deceased · ${st.totals.living} living</span></div>
      <div class="vizhud-r"><span class="st-privnote">${st.totals.livingLocked} living records locked</span></div>
    </div>
    <div class="st-wrap" id="stWrap">
      <p class="st-lead">${privacy} Every figure is computed from the loaded tree data, and sample sizes are shown as <i>n</i>.</p>
      <div class="st-kpis">
        <div><b>${statsNum(st.ageAtDeath.average, 1)}</b><span>Average age at death</span><small>${statsN(st.ageAtDeath.n)}</small></div>
        <div><b>${oldest ? oldest.age : "—"}</b><span>Oldest documented life</span><small>${oldest ? R().esc(oldest.name) : statsN(0)}</small></div>
        <div><b>${statsNum(st.childrenPerMother.average, 1)}</b><span>Children per mother</span><small>${statsN(st.childrenPerMother.n)}</small></div>
        <div><b>${statsNum(st.ageAtMarriage.average, 1)}</b><span>Average age at marriage</span><small>${statsN(st.ageAtMarriage.n)}</small></div>
        <div><b>${st.span ? st.span.centuries : "—"}</b><span>Centuries spanned</span><small>${st.span ? st.span.from + "–" + st.span.to : "no dated span"}</small></div>
        <div><b>${st.immigrants.n}</b><span>Documented immigrants</span><small>${st.immigrants.compiled ? st.immigrants.compiled + " compiled only" : "from the records"}</small></div>
      </div>

      <div class="st-grid">
        <section class="st-card">
          <h3>Male and female</h3>
          <p class="st-sub">Known sex on the public tree · ${statsN(st.sex.n)}</p>
          <div class="st-split" role="img" aria-label="Male ${sexM} percent, female ${sexF} percent">
            <i class="m" style="width:${sexM}%"></i><i class="f" style="width:${sexF}%"></i><i class="u" style="width:${sexU}%"></i>
          </div>
          <div class="st-splitlab"><span><i class="m"></i>Male ${st.sex.male} · ${sexM}%</span><span><i class="f"></i>Female ${st.sex.female} · ${sexF}%</span>${st.sex.unknown ? `<span><i class="u"></i>Unspecified ${st.sex.unknown} · ${sexU}%</span>` : ""}</div>
        </section>

        <section class="st-card">
          <h3>Average age at death</h3>
          <p class="st-sub">Documented birth and death years · living people excluded</p>
          <div class="st-mini">
            <div><b>${statsNum(st.ageAtDeath.average, 1)}</b><span>All documented</span><small>${statsN(st.ageAtDeath.n)}</small></div>
            <div><b>${statsNum(st.ageAtDeath.adults.average, 1)}</b><span>Adults 18+</span><small>${statsN(st.ageAtDeath.adults.n)}</small></div>
            <div><b>${statsNum(st.ageAtDeath.male.average, 1)}</b><span>Male</span><small>${statsN(st.ageAtDeath.male.n)}</small></div>
            <div><b>${statsNum(st.ageAtDeath.female.average, 1)}</b><span>Female</span><small>${statsN(st.ageAtDeath.female.n)}</small></div>
          </div>
        </section>

        <section class="st-card">
          <h3>Average age at marriage</h3>
          <p class="st-sub">First documented marriage with a birth year · ${statsN(st.ageAtMarriage.n)}</p>
          <div class="st-mini">
            <div><b>${statsNum(st.ageAtMarriage.average, 1)}</b><span>Overall</span><small>${statsN(st.ageAtMarriage.n)}</small></div>
            <div><b>${statsNum(st.ageAtMarriage.male.average, 1)}</b><span>Male</span><small>${statsN(st.ageAtMarriage.male.n)}</small></div>
            <div><b>${statsNum(st.ageAtMarriage.female.average, 1)}</b><span>Female</span><small>${statsN(st.ageAtMarriage.female.n)}</small></div>
          </div>
        </section>

        <section class="st-card">
          <h3>Who lived the oldest</h3>
          <p class="st-sub">Documented ages from birth and death years · ${statsN(st.ageAtDeath.n)}</p>
          <div class="st-people">${st.longevity.map((r) => statsPersonBtn(r.id, `${r.age} years · ${r.birthYear}–${r.deathYear}${r.exact ? "" : " · year-level"}`)).join("") || `<p class="st-empty">No documented lifespans yet.</p>`}</div>
        </section>

        <section class="st-card">
          <h3>Most common birthdays</h3>
          <p class="st-sub">Exact month and day only · ${statsN(st.birthdays.n)}</p>
          ${st.birthdays.top.length ? `<ol class="st-days">${st.birthdays.top.map((r) => `<li><button type="button" class="st-rankbtn" data-kind="bday" data-key="${R().esc(r.key)}"><b>${R().esc(r.label)}</b><em>${r.count}</em></button>${statsOpen.kind === "bday" && statsOpen.key === r.key ? `<div class="st-people">${r.ids.map((id) => statsPersonBtn(id)).join("")}</div>` : ""}</li>`).join("")}</ol>` : `<p class="st-empty">No exact birthdays in the public records.</p>`}
          <h4>Birth month</h4>
          <p class="st-sub">Exact month, with or without a day · ${statsN(st.birthdays.monthN)}</p>
          ${statsBars(st.birthdays.months)}
        </section>

        <section class="st-card">
          <h3>Most common death days</h3>
          <p class="st-sub">Exact month and day only · ${statsN(st.deathDays.n)}</p>
          ${st.deathDays.top.length ? `<ol class="st-days">${st.deathDays.top.map((r) => `<li><button type="button" class="st-rankbtn" data-kind="dday" data-key="${R().esc(r.key)}"><b>${R().esc(r.label)}</b><em>${r.count}</em></button>${statsOpen.kind === "dday" && statsOpen.key === r.key ? `<div class="st-people">${r.ids.map((id) => statsPersonBtn(id)).join("")}</div>` : ""}</li>`).join("")}</ol>` : `<p class="st-empty">No exact death days in the public records.</p>`}
          <h4>Death month</h4>
          <p class="st-sub">Exact month, with or without a day · ${statsN(st.deathDays.monthN)}</p>
          ${statsBars(st.deathDays.months)}
        </section>

        <section class="st-card">
          <h3>Most common first names</h3>
          <p class="st-sub">Public names, including living relatives · tap a name to list people</p>
          ${statsRank(st.firstNames, "first")}
        </section>

        <section class="st-card">
          <h3>Most common middle names</h3>
          <p class="st-sub">Taken from the words between first and last name · maiden names in parentheses are left out</p>
          ${statsRank(st.middleNames, "middle")}
        </section>

        <section class="st-card">
          <h3>Most common surnames</h3>
          <p class="st-sub">Last public name after titles, nicknames, and suffixes are removed</p>
          ${statsRank(st.surnames, "last")}
        </section>

        <section class="st-card">
          <h3>Children per mother</h3>
          <p class="st-sub">Documented mothers with at least one child in the tree · ${statsN(st.childrenPerMother.n)}</p>
          <div class="st-people">${st.childrenPerMother.largest.map((r) => statsPersonBtn(r.id, `${r.children} children`)).join("")}</div>
        </section>

        <section class="st-card">
          <h3>Average lifespan by century</h3>
          <p class="st-sub">Grouped by birth century · documented ages only</p>
          ${st.lifespanByCentury.length ? statsBars(st.lifespanByCentury.map((c) => ({ label: c.label, average: c.average, n: c.n }))) : `<p class="st-empty">Not enough dated lifespans.</p>`}
        </section>

        <section class="st-card">
          <h3>Birthplaces and immigrants</h3>
          <p class="st-sub">Deceased and unlocked records with a birthplace · ${statsN(st.birthplaces.n)} · immigrants ${st.immigrants.n}</p>
          ${st.birthplaces.top.length ? statsRank(st.birthplaces.top, "place") : `<p class="st-empty">No public birthplaces recorded.</p>`}
        </section>

        <section class="st-card">
          <h3>Shared birthdays</h3>
          <p class="st-sub">Relatives born on the same exact month and day · ${statsN(st.birthdays.n)}</p>
          ${st.sharedBirthdays.length ? st.sharedBirthdays.map((g) => `<div class="st-share"><b>${R().esc(g.label)}</b><small>${g.ids.length} people</small><div class="st-people">${g.ids.map((id) => statsPersonBtn(id)).join("")}</div></div>`).join("") : `<p class="st-empty">No shared exact birthdays in this sample.</p>`}
        </section>

        <section class="st-card">
          <h3>Earliest documented ancestor</h3>
          <p class="st-sub">Earliest public birth year, then the span through the latest dated record</p>
          ${st.earliest ? statsPersonBtn(st.earliest.id, `${st.earliest.approx ? "about " : ""}${st.earliest.year}${st.earliest.yrs ? " · " + st.earliest.yrs : ""}`) : `<p class="st-empty">No dated ancestor yet.</p>`}
          ${st.span ? `<p class="st-span">${st.span.from} to ${st.span.to} · ${st.span.years} years · ${st.span.centuries} ${st.span.centuries === 1 ? "century" : "centuries"}</p>` : ""}
        </section>

        <section class="st-card">
          <h3>Military service and record certainty</h3>
          <p class="st-sub">Service uses deceased and unlocked records · certainty covers ${statsN(cert.n)} deceased people</p>
          ${statsBars(certRows, cert.n)}
          <p class="st-sub" style="margin-top:12px">${st.military.n} people with a military note or war badge</p>
          <div class="st-people">${st.military.people.map((r) => statsPersonBtn(r.id, (r.wars || []).join(", ") || "Military record")).join("") || `<p class="st-empty">No military records in the public data.</p>`}</div>
        </section>
      </div>
      ${statsWorkHTML(st)}
    </div>
    <div class="vizlegend"><span>Tap a name to open the person card</span><span>Tap a ranked name or date to list the matching relatives</span><span>Approximate, ranged, and unclear dates stay out of the exact-day counts</span></div>`;

  el.querySelectorAll(".st-person").forEach((b) => b.addEventListener("click", () => R().openPerson(b.dataset.id)));
  el.querySelectorAll(".st-rankbtn, .st-chips [data-kind]").forEach((b) => b.addEventListener("click", () => {
    const kind = b.dataset.kind, key = b.dataset.key;
    statsOpen = statsOpen.kind === kind && statsOpen.key === key ? { kind: null, key: null } : { kind, key };
    drawStats();
  }));
  el.querySelectorAll("[data-worktab]").forEach((b) => b.addEventListener("click", () => {
    statsWorkTab = b.dataset.worktab;
    drawStats();
  }));
  const wrap = $("#stWrap");
  if (wrap) wrap.scrollTop = keepScroll;
  const opened = wrap && wrap.querySelector(".st-rankbtn.on");
  if (opened) opened.scrollIntoView({ block: "nearest" });
}

window.RootsViews = { attach, show, hide, refresh, applyFilter, focus };
})();
