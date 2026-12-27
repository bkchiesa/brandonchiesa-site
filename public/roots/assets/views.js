/* Roots visualizations: radial fan, lifespan timeline, migration map, 3D constellation.
   Reads window.Roots (loaded from /roots/data/<tree>.json). No tree data is hardcoded here. */
(function () {
"use strict";

const VIZ_IDS = ["fan", "timeline", "map", "3d"];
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
    el.innerHTML = `<div class="vizfallback"><h3>3D view unavailable</h3><p>This browser does not support WebGL, so the constellation cannot be drawn. Use Living Tree, Radial Fan, Timeline, or the Migration Map instead.</p></div>`;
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

window.RootsViews = { attach, show, hide, refresh, applyFilter, focus };
})();
