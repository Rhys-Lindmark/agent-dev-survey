// Agent Developer Survey 2027. Renders site/data/github.json and site/data/survey.json.
// No dependencies. The page works at ai.rhyslindmark.com/ai-dev-survey-2027 and on its own Worker.
'use strict';

const MOUNT = '/ai-dev-survey-2027';
const BASE = location.pathname.startsWith(MOUNT) ? MOUNT + '/' : '/';
const SLOTS = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];
const AGENT_SLOT = { claude: 0, codex: 1, copilot: 2, devin: 3, cursor: 5 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
};
const color = (i) => `var(${SLOTS[i % SLOTS.length]})`;
const pct = (x, d = 0) => (x == null || isNaN(x) ? '–' : `${(x * 100).toFixed(d)}%`);
const pct1 = (x) => (x < 0.01 && x > 0 ? `${(x * 100).toFixed(2)}%` : pct(x, x < 0.1 ? 1 : 0));
const big = (n) => {
  if (n == null) return '–';
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(n));
};
const monthLabel = (m) => { const [y, mo] = m.split('-'); return `${MONTHS[+mo - 1]} ${y.slice(2)}`; };
const monthLong = (m) => { const [y, mo] = m.split('-'); return `${MONTHS[+mo - 1]} ${y}`; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- tooltip

const tip = $('#tip');
function showTip(html, x, y) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${Math.max(8, top)}px`;
}
const hideTip = () => { tip.hidden = true; };
function hoverTip(node, html) {
  node.addEventListener('mousemove', (e) => showTip(typeof html === 'function' ? html() : html, e.clientX, e.clientY));
  node.addEventListener('mouseleave', hideTip);
}

// ------------------------------------------------------------------ marks

// Ranked horizontal bars. rows: [{label, value, tip?, other?}]
function bars(rows, { fmt = pct, max } = {}) {
  const m = max ?? Math.max(...rows.map((r) => r.value), 1e-9);
  const box = el('div', { class: 'bars', role: 'table' });
  for (const r of rows) {
    const fill = el('div', { class: `fill${r.other ? ' other' : ''}`, style: `width:${(100 * r.value) / m}%` });
    const lab = el('div', { class: 'lab', role: 'cell', title: r.label, text: r.label });
    const track = el('div', { class: 'track', 'aria-hidden': 'true' }, fill);
    const val = el('div', { class: 'val', role: 'cell', text: fmt(r.value) });
    hoverTip(track, `<b>${esc(r.label)}</b><br>${r.tip || fmt(r.value)}`);
    box.append(lab, track, val);
  }
  return box;
}

function topRows(shares, n = 8, { other = true } = {}) {
  const entries = Object.entries(shares || {}).sort((a, b) => b[1] - a[1]);
  const rows = entries.slice(0, n).map(([label, value]) => ({ label, value }));
  const rest = entries.slice(n).reduce((s, [, v]) => s + v, 0);
  if (other && rest > 0.0005) rows.push({ label: `Other (${entries.length - n})`, value: rest, other: true });
  return rows;
}

// One tile per maker, newest model first, with each model as a chip. Monogram badges, no logos.
function roster(ms, headSet) {
  const byMaker = {};
  for (const m of ms) (byMaker[m.maker] ||= []).push(m);
  const makers = Object.keys(byMaker).sort((a, b) => byMaker[b].reduce((x, m) => (m.released > x ? m.released : x), '').localeCompare(byMaker[a].reduce((x, m) => (m.released > x ? m.released : x), '')));
  const mono = (name) => name.replace(/[^A-Za-z0-9 .]/g, '').split(/[\s.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || name.slice(0, 2);
  return el('div', { class: 'roster' }, makers.map((mk, i) => {
    const list = byMaker[mk].sort((a, b) => b.released.localeCompare(a.released));
    return el('div', { class: 'maker' },
      el('div', { class: 'maker-head' }, el('span', { class: 'badge', style: `background:${color(i)}`, 'aria-hidden': 'true', text: mono(mk) }), el('b', { text: mk }), el('span', { class: 'q-meta', text: `${list.reduce((s, m) => s + m.n, 0)} respondents` })),
      el('div', { class: 'chips' }, list.map((m) => el('span', { class: `mchip${m.set === headSet ? ' head' : ''}`, title: `${m.name}, released ${m.released}, ${m.n} respondents${m.set === headSet ? ', headline set' : m.set === 'lineage' ? ', older generation' : `, ${m.set}`}` },
        m.name, el('small', { text: ` ${m.released} · ${m.n}` }), m.set === headSet ? el('i', { text: 'headline' }) : null))));
  }));
}

// 95% Wilson interval for k of n.
function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const ph = k / n, d = 1 + z * z / n, c = ph + z * z / (2 * n), w = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n));
  return [(c - w) / d, (c + w) / d];
}

// Ratio dot plot on a log scale centred on 1.0x. rows: [{label, value, tip?, faded?}]
function indexDots(rows, { lo = 0.25, hi = 4 } = {}) {
  const box = el('div', { class: 'idx', role: 'table' });
  const L = Math.log2, span = L(hi) - L(lo), x = (v) => (100 * (L(Math.min(hi, Math.max(lo, v))) - L(lo))) / span;
  box.append(el('div', { class: 'lab' }), el('div', { class: 'idx-axis' }, ...[0.25, 0.5, 1, 2, 4].filter((t) => t >= lo && t <= hi).map((t) => el('span', { style: `left:${x(t)}%`, text: `${t}×` }))), el('div'));
  for (const r of rows) {
    const a = x(1), b = x(r.value);
    const track = el('div', { class: `idx-track${r.faded ? ' faded' : ''}`, 'aria-hidden': 'true' },
      el('i', { class: 'one', style: `left:${a}%` }),
      el('span', { class: r.value >= 1 ? 'over' : 'under', style: `left:${Math.min(a, b)}%;width:${Math.abs(b - a)}%` }),
      el('b', { class: r.value >= 1 ? 'over' : 'under', style: `left:${b}%` }));
    hoverTip(track, `<b>${esc(r.label)}</b><br>${r.tip || `${r.value.toFixed(2)}×`}`);
    box.append(el('div', { class: 'lab', role: 'cell', text: r.label }), track, el('div', { class: 'val', role: 'cell', text: r.faded ? '–' : `${r.value.toFixed(r.value < 10 ? 1 : 0)}×` }));
  }
  return box;
}

// Grouped bars: one row per category, one bar per series. series: [{name, color, values: {cat: share}}]
function groupedBars(cats, series, { fmt = pct, legend: showLegend = true } = {}) {
  const m = Math.max(...series.flatMap((s) => cats.map((c) => s.values[c] || 0)), 1e-9);
  const w = el('div');
  if (showLegend) w.append(legend(series.map((s) => ({ name: s.name, color: s.color }))));
  const box = el('div', { class: 'gbars' });
  for (const c of cats) {
    const group = el('div', { class: 'gb-bars' }, series.map((s) => {
      if (s.sparse && !(c in s.values)) return null;
      const v = s.values[c] || 0;
      const row = el('div', { class: 'gb-row' }, el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${(100 * v) / m}%;background:${s.color}` })), el('span', { class: 'val', text: fmt(v) }));
      hoverTip(row, `<b>${esc(c)}</b><br>${esc(s.name)}: ${fmt(v)}`);
      return row;
    }));
    box.append(el('div', { class: 'lab', text: c }), group);
  }
  w.append(box);
  return w;
}

// Left/right bars around a label column.
function diverging(rows, leftName, rightName) {
  // Headroom so the value label beside the longest bar stays inside the column.
  const m = 1.3 * Math.max(...rows.flatMap((r) => [r.left, r.right]), 1e-9);
  const wrap = el('div');
  wrap.append(el('div', { class: 'div-head' }, el('span', { text: leftName }), el('span'), el('span', { text: rightName })));
  const box = el('div', { class: 'div' });
  for (const r of rows) {
    const l = el('div', { class: 'l' }, el('span', { style: `width:${(100 * r.left) / m}%` }));
    const rr = el('div', { class: 'r' }, el('span', { style: `width:${(100 * r.right) / m}%` }));
    if (r.left) l.append(el('em', { style: `right:calc(${(100 * r.left) / m}% + 4px)`, text: pct(r.left) }));
    if (r.right) rr.append(el('em', { style: `left:calc(${(100 * r.right) / m}% + 4px)`, text: pct(r.right) }));
    const t = `<b>${esc(r.label)}</b><div class="row"><span>${leftName}</span><span>${pct(r.left)}</span></div><div class="row"><span>${rightName}</span><span>${pct(r.right)}</span></div>`;
    hoverTip(l, t); hoverTip(rr, t);
    box.append(l, el('div', { class: 'lab', text: r.label }), rr);
  }
  wrap.append(box);
  return wrap;
}

// Multi-series line chart with a crosshair tooltip. series: [{name, color, values}]
function lineChart(container, { labels, series, fmt = big, height = 260, tipLabels, ref, bridge = 0, points = false }) {
  const draw = () => {
    container.innerHTML = '';
    const W = Math.max(300, container.clientWidth);
    const endLabels = series.length <= 6;
    const M = { l: 48, r: endLabels ? 128 : 12, t: 10, b: 26 };
    const w = W - M.l - M.r, h = height - M.t - M.b;
    const all = series.flatMap((s) => s.values).filter((v) => v != null);
    const top = niceMax(Math.max(...all, ref ?? 0, 1e-9));
    const x = (i) => M.l + (labels.length === 1 ? w / 2 : (i * w) / (labels.length - 1));
    const y = (v) => M.t + h - (v / top) * h;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${height}`);
    svg.setAttribute('height', height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', series.map((s) => { let i = s.values.length - 1; while (i > 0 && s.values[i] == null) i--; return s.values[i] == null ? s.name : `${s.name}: ${fmt(s.values[i])} in ${labels[i]}`; }).join('; '));
    let g = `<g class="grid">`;
    for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g += `<line x1="${M.l}" x2="${M.l + w}" y1="${y(v)}" y2="${y(v)}"/>`; }
    g += `</g><g class="axis">`;
    for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }
    const every = Math.ceil(labels.length / Math.max(2, Math.floor(w / 64)));
    labels.forEach((lab, i) => { if (i % every === 0 || i === labels.length - 1) g += `<text x="${x(i)}" y="${height - 6}" text-anchor="middle">${monthLabel(lab)}</text>`; });
    g += `</g>`;
    if (ref != null) g += `<line class="ref" x1="${M.l}" x2="${M.l + w}" y1="${y(ref)}" y2="${y(ref)}"/><text class="ref-label" x="${M.l + 4}" y="${y(ref) - 5}">${fmt(ref)}</text>`;
    for (const s of series) {
      // bridge: join across gaps of up to `bridge` missing points (unmeasured months), break on longer ones.
      let d = '', lastI = null, pts = '';
      s.values.forEach((v, i) => {
        if (v == null) return;
        d += `${lastI != null && i - lastI - 1 <= bridge ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; lastI = i;
        if (points) pts += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" style="fill:${s.color};stroke:var(--bg);stroke-width:2"/>`;
      });
      g += `<path class="line" d="${d}" style="stroke:${s.color}"/>${pts}`;
    }
    if (endLabels) {
      const ends = series.map((s) => {
        let i = s.values.length - 1; while (i > 0 && s.values[i] == null) i--;
        return { s, i, y: y(s.values[i] ?? 0) };
      }).sort((a, b) => a.y - b.y);
      for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
      // If the stack ran past the bottom of the plot, push it back up.
      const floor = M.t + h;
      if (ends.length && ends.at(-1).y > floor) {
        ends.at(-1).y = floor;
        for (let k = ends.length - 2; k >= 0; k--) if (ends[k + 1].y - ends[k].y < 14) ends[k].y = ends[k + 1].y - 14;
      }
      for (const e of ends) g += `<text class="end-label" x="${x(e.i) + 8}" y="${e.y + 4}">${esc(e.s.name)} ${fmt(e.s.values[e.i])}</text>`;
    }
    g += `<line class="cross" y1="${M.t}" y2="${M.t + h}" x1="-10" x2="-10" visibility="hidden"/>`;
    g += `<g class="hover-dots"></g><rect class="hit" x="${M.l}" y="${M.t}" width="${w}" height="${h}" fill="transparent"/>`;
    svg.innerHTML = g;
    container.append(svg);
    const cross = svg.querySelector('.cross'), dots = svg.querySelector('.hover-dots'), hit = svg.querySelector('.hit');
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - M.l) / w) * (labels.length - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      dots.innerHTML = series.filter((s) => s.values[i] != null).map((s) => `<circle cx="${x(i)}" cy="${y(s.values[i])}" r="4" style="fill:${s.color};stroke:var(--bg);stroke-width:2"/>`).join('');
      const rows = series.filter((s) => s.values[i] != null).sort((a, b) => b.values[i] - a.values[i])
        .map((s) => `<div class="row"><span><i style="background:${s.color}"></i>${esc(s.name)}</span><span>${(tipLabels || fmt)(s.values[i], s, i)}</span></div>`).join('');
      showTip(`<b>${monthLong(labels[i])}</b>${rows}`, e.clientX, e.clientY);
    };
    hit.addEventListener('mousemove', move);
    hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; hideTip(); });
  };
  draw();
  new ResizeObserver(() => { if (Math.abs(container.clientWidth - (container._w || 0)) > 4) { container._w = container.clientWidth; draw(); } }).observe(container);
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  // Each of these splits into 4 clean gridline steps (e.g. 32% -> 8, 16, 24, 32).
  for (const m of [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function legend(items) {
  return el('div', { class: 'legend' }, items.map((it) => el('span', {}, el('i', { style: `background:${it.color}` }), it.name)));
}

function table(head, rows, numCols = []) {
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { class: numCols.includes(i) ? 'num' : null, text: h })))));
  const tb = el('tbody');
  for (const r of rows) tb.append(el('tr', {}, r.map((c, i) => el('td', { class: numCols.includes(i) ? 'num' : null }, c))));
  t.append(tb);
  return el('div', { class: 'table-wrap' }, t);
}

// A block with view buttons: views = [{name, render: () => Node}]
function viewBlock(title, meta, views, sub) {
  const box = el('div', { class: 'q' });
  box.append(el('div', { class: 'q-head' }, el('h3', { text: title }), meta ? el('span', { class: 'q-meta', text: meta }) : null));
  if (sub) box.append(el('p', { class: 'sub', [/<(code|a|b)[ >]/.test(sub) ? 'html' : 'text']: sub })); // html only for our own notes (code, links, bold); data text never reaches here
  const body = el('div');
  if (views.length > 1) {
    const btns = el('div', { class: 'views', role: 'group', 'aria-label': 'View' });
    views.forEach((v, i) => {
      const b = el('button', { type: 'button', 'aria-pressed': i === 0 ? 'true' : 'false', text: v.name, onclick: () => {
        btns.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true');
        body.innerHTML = ''; body.append(v.render());
      } });
      btns.append(b);
    });
    box.append(btns);
  }
  body.append(views[0].render());
  box.append(body);
  return box;
}

// ----------------------------------------------------------------- github

function renderGithub(g) {
  const ms = g.months, last = ms.length - 1;
  const B = {};
  B.snapshot = (el('p', { class: 'sub', html: `<b>Snapshot:</b> these numbers run through ${monthLong(ms[last])} (collected ${g.collected}) and will not be updated.` }));
  const agents = Object.keys(g.agents);
  const agentTotal = g.ai_any || ms.map((_, i) => agents.reduce((s, a) => s + (g.agent_prs[a][i] || 0), 0));
  const share = agentTotal.map((v, i) => (g.all_prs[i] ? v / g.all_prs[i] : null));

  // 1. PRs with an AI-tool marker
  B.marker = (viewBlock('Pull requests with an AI-tool marker', `GitHub search, ${monthLong(ms[0])} to ${monthLong(ms[last])}`, [
    { name: 'Share of all PRs', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, fmt: (v) => pct(v, v < 0.1 ? 1 : 0), series: [{ name: 'Any AI-tool marker', color: color(0), values: share }] })); return c; } },
    { name: 'By tool', render: () => { const w = el('div'), c1 = el('div', { class: 'chart' }); w.append(legend(agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]) }))), c1); setTimeout(() => lineChart(c1, { labels: ms, series: agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]), values: g.agent_prs[a] })) })); return w; } },
    { name: 'All PRs on GitHub', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, series: [{ name: 'All PRs', color: 'var(--gray)', values: g.all_prs }, { name: 'With an AI-tool marker', color: color(0), values: agentTotal }] })); return c; } },
    { name: 'Table', render: () => table(['Month', ...agents.map((a) => g.agents[a].name), 'Any marker', 'All PRs'], ms.map((m, i) => [monthLabel(m), ...agents.map((a) => big(g.agent_prs[a][i])), big(agentTotal[i]), big(g.all_prs[i])]).reverse(), agents.map((_, i) => i + 1).concat(agents.length + 1, agents.length + 2)) },
  ], `Public repositories only. A marker means an AI tool wrote at least part of the PR, usually with a person driving it, not that no human was involved. Tools whose markers are off, local use that leaves none, and AI code pasted by hand are not counted, so the other ${pct(1 - share[last])} of ${monthLong(ms[last])}’s PRs are “no AI marker”, not “human”. Some marker hits are not the tool (see the Codex note below), so the count is not a strict floor. Total PRs grew about ${(g.all_prs[last] / g.all_prs[0]).toFixed(1)}× over the period; the unmarked part includes unmarked AI work and bots such as Dependabot, and bots in the denominator pull the share down. Per-tool lines can overlap slightly; “Any marker” counts each PR once. ${g.traces && Object.keys(g.traces).length ? ' How each tool is detected is under “How we detect AI PRs” below.' : ''}`));

  // 2. How we detect AI PRs
  if (g.traces && Object.keys(g.traces).length) B.detect = detectBox(g);

  // 3. Which languages AI over-writes: share of AI-marked PRs / share of unmarked PRs, by repo language.
  if (!g.lang_ai) return { agentTotal, share, ranked: [], byLang: {}, pooled: null, qLabel: '', MIN_AI: 1000, B };
  const lms = g.lang_months, LM = lms.length;
  const MIN_AI = 1000;
  const counts = (idx) => {
    const ai = {}, un = {};
    for (const l of g.langs) { ai[l] = idx.reduce((s, i) => s + (g.lang_ai[l][i] || 0), 0); un[l] = idx.reduce((s, i) => s + Math.max(0, (g.lang_all[l][i] || 0) - (g.lang_ai[l][i] || 0)), 0); }
    const A = Object.values(ai).reduce((a, b) => a + b, 0), U = Object.values(un).reduce((a, b) => a + b, 0);
    return Object.fromEntries(g.langs.map((l) => [l, { ai: ai[l], un: un[l], aiShare: ai[l] / A, unShare: un[l] / U, idx: un[l] ? (ai[l] / A) / (un[l] / U) : null }]));
  };
  const q3 = [LM - 3, LM - 2, LM - 1].filter((i) => i >= 0);
  const pooled = counts(q3);
  const top = [...g.langs];  // all tracked languages; a top-15 cut hid Ruby, the lowest
  const qLabel = `${monthLong(lms[q3[0]])} to ${monthLong(lms[q3.at(-1)])}`;
  const series = Object.fromEntries(g.langs.map((l) => [l, lms.map((_, i) => { const c = counts([i])[l]; return c.ai >= MIN_AI ? c.idx : null; })]));
  const picked = ['Rust', 'Swift', 'TypeScript', 'Java'].filter((l) => g.langs.includes(l));
  const slotOf = Object.fromEntries(picked.map((l, i) => [l, i]));
  const overTime = () => {
    const w = el('div'), chart = el('div', { class: 'chart' }), chips = el('div', { class: 'controls' }, 'Compare:');
    // Every month on the axis, so a ten-month gap in collection does not look like one step.
    const axis = []; for (let [y, m] = lms[0].split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= lms.at(-1); m === 12 ? (y++, m = 1) : m++) axis.push(`${y}-${String(m).padStart(2, '0')}`);
    const onAxis = (vals) => axis.map((a) => { const i = lms.indexOf(a); return i < 0 ? null : vals[i]; });
    const redraw = () => lineChart(chart, { labels: axis, fmt: (v) => `${v.toFixed(1)}×`, ref: 1, bridge: 1, points: true, series: picked.map((l) => ({ name: l, color: color(slotOf[l]), values: onAxis(series[l]) })) });
    const sel = el('select', { 'aria-label': 'Add a language' }, el('option', { value: '', text: 'add language…' }), g.langs.map((l) => el('option', { value: l, text: l })));
    const drawChips = () => {
      chips.querySelectorAll('.chip').forEach((c) => c.remove());
      picked.forEach((l) => chips.insertBefore(el('button', { class: 'chip', type: 'button', 'aria-label': `Remove ${l}`, onclick: () => { picked.splice(picked.indexOf(l), 1); delete slotOf[l]; drawChips(); redraw(); } }, el('i', { style: `background:${color(slotOf[l])}` }), l, ' ×'), sel));
    };
    sel.addEventListener('change', () => {
      const l = sel.value; sel.value = '';
      if (!l || picked.includes(l)) return;
      if (picked.length >= 6) { const gone = picked.shift(); delete slotOf[gone]; }
      const used = new Set(Object.values(slotOf));
      slotOf[l] = [0, 1, 2, 3, 4, 5].find((x) => !used.has(x));
      picked.push(l); drawChips(); redraw();
    });
    chips.append(sel); drawChips(); w.append(chips, chart); setTimeout(redraw);
    return w;
  };
  const ranked = top.map((l) => ({ l, ...pooled[l] })).sort((a, b) => b.idx - a.idx);
  B.langIndex = (viewBlock('Which languages AI over-writes', `AI-marked vs unmarked PRs, by repo language, ${qLabel}`, [
    { name: 'Ranked', render: () => indexDots(ranked.map((r) => ({ label: r.l, value: r.idx, faded: r.ai < MIN_AI, tip: `${r.idx.toFixed(2)}×<br>${pct1(r.aiShare)} of AI-marked PRs (${big(r.ai)})<br>${pct1(r.unShare)} of unmarked PRs (${big(r.un)})` }))) },
    { name: 'Over time', render: overTime },
    { name: 'Shares', render: () => table(['Language', 'AI-marked PRs', 'Unmarked PRs', 'Index'], ranked.map((r) => [r.l, pct1(r.aiShare), pct1(r.unShare), `${r.idx.toFixed(2)}×`]), [1, 2, 3]) },
  ], `Index = a language’s share of AI-marked PRs ÷ its share of PRs with no AI marker. 1.0× means AI tools write it at the same rate as everyone else; right of 1.0× they over-write it. Shares are within these ${g.langs.length} languages, by each repository’s primary language (a TypeScript change in a mostly-Python repo counts as Python). The index reflects which languages’ developers use tools that leave a marker, mostly Claude Code (${pct((g.agent_prs.claude?.at(-1) || 0) / g.ai_any.at(-1))} of marked PRs); unmarked PRs include AI work from tools that leave none (IDE Copilot, for one), so it is not a measure of which languages AI handles best. It moves a lot over time: Python was well above 1.0× in 2025. Months with fewer than ${big(MIN_AI)} AI-marked PRs in a language are left out.${g.concentration ? ' ' + g.concentration.note : ''}`));

  // 4. Which languages each tool writes
  const byToolAny = agents.some((a) => Object.values(g.lang_by_agent_last?.[a] || {}).some((v) => v));
  if (byToolAny) B.langByTool = (viewBlock(`Share of each tool’s PRs by language`, `share of each tool’s PRs in these ${g.langs.length} languages`, [
    { name: 'Small multiples', render: () => el('div', { class: 'multiples' }, agents.map((a) => {
      const src = g.lang_by_agent_last[a] || {}; const tot = g.langs.reduce((s, l) => s + (src[l] || 0), 0);
      if (!tot) return null;
      return el('div', {}, el('h4', { text: `${g.agents[a].name} (${big(tot)})` }), bars(topRows(Object.fromEntries(g.langs.map((l) => [l, (src[l] || 0) / tot])), 6)));
    })) },
    { name: 'Table', render: () => table(['Language', ...agents.map((a) => g.agents[a].name)], g.langs.map((l) => [l, ...agents.map((a) => big((g.lang_by_agent_last[a] || {})[l]))]), agents.map((_, i) => i + 1)) },
  ]));

  const byLang = Object.fromEntries(ranked.map((r) => [r.l, r]));
  return { agentTotal, share, ranked, byLang, pooled, qLabel, MIN_AI, B };
}

// Other exhaust: agent instruction files, SDK downloads, reported adoption and revenue.
function renderExhaust(ex, g) {
  const out = { config: null, configTake: '', sdk: null, reported: [] };
  const ms = ex.months;
  const panel = (title, meta, take, views, note) => {
    const b = viewBlock(title, meta, views, note);
    if (take) b.insertBefore(el('p', { class: 'panel-take', html: take }), b.children[1]);
    return b;
  };
  const lastIdx = (arr) => { let i = arr.length - 1; while (i > 0 && arr[i] == null) i--; return i; };
  const lines = (labels, obj, fmt = big) => () => {
    const w = el('div'), c = el('div', { class: 'chart' }), ks = Object.keys(obj);
    w.append(legend(ks.map((k, i) => ({ name: k, color: color(i) }))), c);
    setTimeout(() => lineChart(c, { labels, fmt, series: ks.map((k, i) => ({ name: k, color: color(i), values: obj[k] })) }));
    return w;
  };

  // Agent instruction files: commits that name them, per month; and files that exist now.
  if (ex.config) {
    const ks = Object.keys(ex.config).filter((k) => ex.config[k].some((v) => v));
    const obj = Object.fromEntries(ks.map((k) => [k, ex.config[k]]));
    const i = lastIdx(obj[ks[0]] || [0]);
    const rank = ks.map((k) => [k, obj[k][i] || 0]).sort((a, b) => b[1] - a[1]);
    const cf = Object.entries(g?.config_files || {}).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
    out.configTake = rank.length > 1 ? `In commit messages, <b>${rank[0][0]}</b> is named ${(rank[0][1] / Math.max(1, rank[1][1])).toFixed(1)}× as often as ${rank[1][0]} (${monthLong(ms[i])}).` : '';
    out.config = panel('Exhaust: instruction files in commits', 'GitHub commit and code search',
      rank.length > 1 ? `In ${monthLong(ms[i])}, <b>${rank[0][0]}</b> was named in ${big(rank[0][1])} commit messages, ${(rank[0][1] / Math.max(1, rank[1][1])).toFixed(1)}× ${rank[1][0]} (${big(rank[1][1])}).` : '',
      [{ name: 'Commits per month', render: lines(ms, obj) },
        ...(cf.length ? [{ name: 'Files today', render: () => bars(cf.map(([k, v]) => ({ label: k, value: v })), { fmt: big }) }] : []),
        { name: 'Queries', render: () => table(['File', 'Commit search'], ks.map((k) => [k, el('code', { text: ex.config_queries[k] })])) }],
      'Commits whose message names the file, a proxy for repos adding or editing it (code search cannot date files). “Files today” counts files by GitHub code search: approximate, and it includes forks and copies.');
  }

  // SDK downloads.
  if (ex.npm) {
    const i = lastIdx(ex.npm.Anthropic || [0]);
    const r = Object.keys(ex.npm).map((k) => [k, ex.npm[k][i] || 0]).sort((a, b) => b[1] - a[1]);
    let take = `In ${monthLong(ms[i])}, the npm SDKs were downloaded ${r.map(([k, v]) => `${k} ${big(v)}`).join(', ')} times.`;
    if (ex.pypi) {
      const j = ex.pypi_months.length - 1;
      take += ` On PyPI: ${Object.keys(ex.pypi).map((k) => [k, ex.pypi[k][j]]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${big(v)}`).join(', ')} (${monthLong(ex.pypi_months[j])}).`;
    }
    out.sdk = panel('Model SDK downloads', 'npm and PyPI, per month', take,
      [{ name: 'npm', render: lines(ms, ex.npm) },
        ...(ex.pypi ? [{ name: 'PyPI', render: lines(ex.pypi_months, ex.pypi) }] : []),
        { name: 'Packages', render: () => table(['Lab', 'npm', 'PyPI'], Object.keys(ex.npm_packages).map((k) => [k, el('code', { text: ex.npm_packages[k] }), el('code', { text: ex.pypi_packages[k] })])) }],
      'Downloads include CI and other machines, so they track how much software depends on each SDK, not people. PyPI’s public stats cover only the last six months.');
  }

  // Reported figures, typed in from their sources.
  for (const sec of (ex.reported || {}).sections || []) {
    const series = sec.series || {}, keys = Object.keys(series);
    if (!keys.length) continue;
    const labels = [...new Set(keys.flatMap((k) => series[k].map((p) => p.date.slice(0, 7))))].sort();
    const obj = Object.fromEntries(keys.map((k) => [k, labels.map((m) => { const p = series[k].find((x) => x.date.slice(0, 7) === m); return p ? p.value : null; })]));
    const fmt = sec.unit === 'percent' ? (v) => `${v.toFixed(v < 10 ? 1 : 0)}%` : sec.unit === 'usd_b' ? (v) => `$${v >= 10 ? Math.round(v) : v.toFixed(1)}B` : big;
    out.reported.push({ take: sec.take, node: panel(sec.title, sec.meta, out.reported.length ? (sec.take || '') : '', [
      { name: 'Chart', render: lines(labels, obj, fmt) },
      { name: 'Sources', render: () => table(['Series', 'Date', 'Value', 'Source'], keys.flatMap((k) => series[k].filter((p) => p.url).map((p) => [k, p.date, fmt(p.value), el('a', { href: p.url, text: p.source })]))) },
    ], sec.note) });
  }
  return out;
}

// The table of AI traces: what each tool leaves on a PR, how often, and how precise.
function detectBox(g) {
  const T = g.traces || {}, agents = g.agents;
  const used = new Set(Object.values(agents).flatMap((a) => a.traces || []));
  const kindName = { body: 'PR text', branch: 'Branch name', app: 'Opened by app', label: 'Label' };
  const toolName = (a) => agents[a]?.name || { gemini: 'Gemini', amp: 'Amp', aider: 'Aider', opencode: 'opencode', factory: 'Factory', any: 'Any tool' }[a] || a;
  const rows = Object.entries(T).sort((a, b) => (used.has(b[0]) - used.has(a[0])) || (b[1].count || 0) - (a[1].count || 0));
  const prec = (t) => { if (!t.n) return '–'; const [lo, hi] = wilson(t.confirmed, t.n); return `${t.confirmed}/${t.n} (${pct(lo)} to ${pct(hi)})`; };
  const c = g.validation?.codex;
  const box = el('div', { class: 'q detect', id: 'detect' });
  box.append(el('div', { class: 'q-head' }, el('h3', { text: 'How we detect AI PRs' }), el('span', { class: 'q-meta', text: `traces measured on ${monthLong(g.traces_month || g.months.at(-1))} PRs` })));
  box.append(el('p', { class: 'sub', html: `Each tool leaves different traces. We searched GitHub for every trace we could find, then checked 25 recent hits for each (one page of results, so they can cluster in a few repositories) for independent evidence of the same tool: the app that opened it, a commit authored by the tool, its co-author line. <b>Confirmed</b> counts those; a script looked for the evidence, and the Codex sample was also read by hand. Traces marked “used” are joined with OR into each tool’s detector, and the page counts a PR once however many it carries.` }));
  box.append(el('details', { class: 'more', id: 'traces' }, el('summary', { text: `All ${rows.length} traces we checked, with PR counts and hand-checked precision` }), table(['Tool', 'Trace', 'Kind', 'PRs', 'Confirmed in sample (95% interval)', 'Default', 'Used'],
    rows.map(([k, t]) => [toolName(t.agent), el('code', { text: t.query }), kindName[t.kind] || t.kind, big(t.count), prec(t), t.default, used.has(k) ? 'yes' : 'no']), [3])));
  const notes = [
    `Branch names and app authors catch far more than PR text: most Cursor PRs come from <code>cursor/</code> branches opened by the user through the Cursor app, so counting only PRs authored by the app missed about 15 in 16.`,
    c ? `Codex left a chatgpt.com/codex/tasks link in its PRs until October 2025; that month ${pct(c.both / c.branch)} of <code>codex/</code> PRs carried the link. After it, Codex is counted by branch name alone. Its branch count fell ${(() => { const i = g.months.indexOf('2025-11'), v = g.agent_prs.codex; return i > 0 && v[i] && v[i - 1] ? pct(1 - v[i] / v[i - 1]) : 'sharply'; })()} in November 2025, the same month the link vanished; we could not tell whether use fell or Codex also changed how it names branches, so treat that step with care. Since then only ${g.traces?.cx_branch ? `${g.traces.cx_branch.confirmed} of ${g.traces.cx_branch.n}` : 'some'} sampled <code>codex/</code> PRs show independent Codex evidence. Codex run locally commits as the developer, so unconfirmed is not wrong, but if only the confirmed share is Codex its count could be as low as about ${big(g.agent_prs.codex.at(-1) * (g.corroborated?.precision?.codex || 0.32))}.` : '',
    g.validation?.copilot?.note ? esc(g.validation.copilot.note).replace('copilot/', '<code>copilot/</code>') : '',
    g.corroborated?.prs ? `Weighting each tool by the confirmed share of its sample gives ${big(g.corroborated.prs)} marked PRs in ${monthLong(g.corroborated.month)}, ${pct(g.corroborated.prs / g.all_prs.at(-1))} of all, against ${pct(g.ai_any.at(-1) / g.all_prs.at(-1), 1)} counting every hit.` : '',
    `Text that only mentions a tool (“Gemini CLI”) is mostly discussion, not a marker, and is not used. Tools with no default marker in PRs (most local use of Copilot, Cursor’s editor, Gemini CLI, Aider) are invisible here.`,
    `Markers can be turned off: Claude Code’s footer and co-author line by a setting, branch names by renaming. So the counts miss whatever the tools wrote with markers off.`,
  ].filter(Boolean);
  box.append(el('ul', { class: 'notes' }, notes.map((n) => el('li', { html: n }))));
  return box;
}

// ----------------------------------------------------------------- survey

let FT = null;  // live first-try tests (firsttry.json, from the Head of Language project)

function renderSurvey(s, gx, pr, st) {
  const models = Object.fromEntries(s.models.map((m) => [m.id, m]));
  const headSet = s.headline_set;
  const R = s.results;
  const order = (ids) => ids.sort((a, b) => (models[a].set === headSet ? 0 : 1) - (models[b].set === headSet ? 0 : 1) || models[b].released.localeCompare(models[a].released));
  const respondents = s.models.filter((m) => m.n > 0);
  const tag = (m) => (m.set === headSet ? '' : m.set === 'lineage' ? ` (${m.released.slice(0, 4)})` : '');
  const HN = s.models.filter((m) => m.set === headSet).length;  // headline shares average these models equally
  const nMeta = (r) => `${HN} current models · ${r.n} answers in all`;

  const cohortViews = (r) => {
    const cs = Object.keys(r.by_cohort || {});
    if (cs.length < 2) return [];
    return [{ name: 'By model generation', render: () => el('div', {},
      el('p', { class: 'sub', text: 'Models grouped by the year they were released. Each model counts once.' }),
      el('div', { class: 'multiples' }, cs.map((c) => el('div', {}, el('h4', { text: `${c} models` }), bars(topRows(r.by_cohort[c], 6)))))) }];
  };
  const byModelView = (r, fmt = (s) => s) => ({ name: 'By model', render: () => table(['Model', 'Answers'],
    order(Object.keys(r.by_model)).map((id) => [el('span', {}, models[id].name, el('span', { class: 'set-tag', text: tag(models[id]) })),
      Object.entries(r.by_model[id]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}${models[id].n > 1 ? ` ${pct(v)}` : ''}`).join(', ')])) });

  // Where GitHub can measure the answer, show it beside what models say.
  const SAY = { name: 'Asked', color: 'var(--s7)' };
  const prG = pr?.groups || {}, AIg = prG.ai, UNg = prG.people;  // ai is weighted to the month's marker mix; people = no AI marker, no bot, no agent app
  const share = (obj, n) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, n ? v / n : 0]));
  const showSeries = (key, nKey, nLabel = 'n') => [
    { name: `AI-marked PRs (${big(AIg[nLabel])})`, color: 'var(--s1)', values: share(AIg[key], AIg[nKey]) },
    { name: `No AI marker (${big(UNg[nLabel])})`, color: 'var(--gray)', values: share(UNg[key], UNg[nKey]) }];
  const gapTxt = (id) => { const x = pr?.gaps?.[id]; return x ? `${Math.round(x.diff * 100)} points, ${x.ci95.map((v) => Math.round(v * 100)).join(' to ')}` : ''; };
  const PS = pr?.sampled || {};
  const prLong = pr ? `${big(PS.ai)} AI-marked PRs, weighted to ${monthLong(PS.weights_month)}’s marker mix, against ${big(PS.people)} with no AI marker, opened ${monthLong(pr.days[0].slice(0, 7))} to ${monthLong(pr.days[1].slice(0, 7))}; bots and other agent apps are left out (see <a href="#method">Methodology</a>). “Asked” bars are the share of models picking each answer, not a share of their work, so compare rankings, not heights.` : '';
  const prNote = pr ? `From the PR sample described under the work-type chart (weighted; bots and other agent apps left out); “Asked” bars are the share of models picking each answer.` : '';
  const PAIR = {
    work_kind: (r) => {
      if (!AIg?.n_classified) return null;
      const map = { "Debugging other people's code": 'Debugging / bug fix', 'Explaining code': 'Explaining code / docs' };
      const say = Object.fromEntries(Object.entries(r.overall).map(([k, v]) => [map[k] || k, v]));
      const cats = pr.kinds_order.filter((k) => (say[k] || 0) + (AIg.kinds[k] || 0) / AIg.n_classified + (UNg.kinds[k] || 0) / UNg.n_classified > 0.01);
      return { render: () => groupedBars(cats, [{ ...SAY, values: say }, ...showSeries('kinds', 'n_classified')]),
        note: `${prLong} Work type by ${pr.model.split('/')[1]} from each PR’s title, description and changed files; a blind hand-check agreed on 79 of 100. Web frontend: ${gapTxt('web_frontend')} (95% interval, sampling error only) above PRs with no marker.` };
    },
    js_pm: (r) => AIg?.js_lock_n >= 20 ? { render: () => groupedBars(['pnpm', 'npm', 'Yarn', 'Bun'], [{ ...SAY, values: r.overall }, ...showSeries('js_locks', 'js_lock_prs', 'js_lock_n')]),
      note: `${prNote} Package manager = the lockfile a PR changed (pnpm-lock.yaml, package-lock.json, yarn.lock, bun.lock), among PRs that changed one. Most of these PRs likely edit an existing project, so the lockfile mostly shows the repository’s earlier choice, not what the agent would pick for the survey’s new project.` } : null,
    pr_size: (r) => AIg?.sizes ? { render: () => groupedBars(['Under 50 lines', '50 to 200 lines', '200 to 500 lines', 'Over 500 lines'], [{ ...SAY, values: r.overall }, ...showSeries('sizes', 'n')]),
      note: `${prNote} Size = lines added plus lines deleted, generated files included. Median: ${big(AIg.median_lines)} lines for AI-marked PRs, ${big(UNg.median_lines)} with no marker. Under 50 lines: ${gapTxt('under_50')} against PRs with no marker; 50 to 200 lines: ${gapTxt('lines_50_200')}; over 500 lines: ${gapTxt('over_500')}. Branch-marked PRs run a little larger than footer-marked ones; the weighting moves these shares by a few points.` } : null,
    tdd: (r) => AIg?.n ? { render: () => el('div', {}, groupedBars(Object.keys(r.overall), [{ ...SAY, values: r.overall }]),
        el('p', { class: 'measured', html: `<b>In PRs:</b> ${pct(AIg.touch_tests / AIg.n)} of AI-marked PRs change a test file, against ${pct(UNg.touch_tests / UNg.n)} of PRs with no AI marker (${gapTxt('touch_tests')}).` })),
      note: `${prNote} A PR “changes a test file” if any changed path looks like a test (tests/, __tests__/, *.test.*, *_test.go, test_*.py and similar). That says tests were touched, not that they came first.` } : null,
  };
  const qBlock = (q) => {
    const r = R[q.id]; if (!r) return null;
    const meta = nMeta(r);
    if (q.type === 'pick' || q.type === 'choice' || q.type === 'multi') {
      if (!r.overall || !Object.keys(r.overall).length) return null;
      const rows = q.type === 'pick' ? topRows(r.overall, 8) : Object.entries(r.overall).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
      let sub = q.type === 'multi' ? `Share of respondents choosing each, up to ${q.max}.` : null;
      const pair = PAIR[q.id] && pr ? PAIR[q.id](r) : null;
      if (pair) sub = [sub, pair.note].filter(Boolean).join(' ');
      const vb = viewBlock(q.ask, meta, [...(pair ? [{ name: 'Asked vs In PRs', render: pair.render }] : []), { name: pair ? 'Asked' : 'All', render: () => bars(rows) }, byModelView(r), ...cohortViews(r)], sub);
      if (pair) vb.classList.add('has-show');
      return vb;
    }
    if (q.type === 'scale' || q.type === 'number') {
      const lo = q.type === 'scale' ? q.min : 0, hi = q.type === 'scale' ? q.max : 100;
      const fmt = (v) => (q.unit === 'percent' ? `${Math.round(v)}%` : v.toFixed(1));
      const render = () => {
        const w = el('div');
        w.append(el('div', { class: 'stat' }, fmt(r.overall), el('small', { text: q.type === 'scale' ? `average, ${q.min} = ${q.ends[0]}, ${q.max} = ${q.ends[1]}` : 'average of models' })));
        const dots = el('div', { class: 'dots', 'aria-hidden': 'true' });
        for (const [id, v] of Object.entries(r.by_model)) {
          const d = el('span', { class: models[id].set === headSet ? '' : 'lineage', style: `left:${(100 * (v - lo)) / (hi - lo)}%` });
          hoverTip(d, `<b>${esc(models[id].name)}</b><br>${fmt(v)}`);
          dots.append(d);
        }
        for (const t of [lo, (lo + hi) / 2, hi]) dots.append(el('span', { class: 'tick', style: `left:${(100 * (t - lo)) / (hi - lo)}%;background:none;box-shadow:none;width:auto;height:auto`, text: q.unit === 'percent' ? `${t}%` : t }));
        w.append(dots);
        return w;
      };
      return viewBlock(q.ask, meta, [{ name: 'All', render }, { name: 'By model', render: () => table(['Model', 'Average'], order(Object.keys(r.by_model)).map((id) => [models[id].name + tag(models[id]), fmt(r.by_model[id])]), [1]) }]);
    }
    if (q.type === 'text') {
      return viewBlock(q.ask, meta, [{ name: 'Quotes', render: () => el('ul', { class: 'quotes' },
        order(Object.keys(r.by_model)).map((id) => el('li', {}, `“${r.by_model[id][0]}”`, el('cite', { text: models[id].name })))) }]);
    }
    return null;
  };

  // Named blocks; assemble() places them into question sections.
  const B = {};
  const qById = Object.fromEntries(s.questions.map((q) => [q.id, q]));
  B.q = (id) => (qById[id] ? qBlock(qById[id]) : null);

  // Who answered: maker tiles, with the full table behind a toggle.
  {
    const tbl = table(['Model', 'Maker', 'Released', 'Respondents', ''], order(respondents.map((m) => m.id)).map((id) => {
      const m = models[id]; return [m.name, m.maker, m.released, String(m.n), el('span', { class: 'set-tag', text: m.set === headSet ? 'headline' : m.set === 'lineage' ? 'older generation' : m.set })];
    }), [3]);
    const wrap = el('div', { hidden: true }, tbl);
    const btn = el('button', { type: 'button', class: 'toggle', 'aria-expanded': 'false', text: 'Show table', onclick: () => { wrap.hidden = !wrap.hidden; btn.textContent = wrap.hidden ? 'Show table' : 'Hide table'; btn.setAttribute('aria-expanded', String(!wrap.hidden)); } });
    B.roster = [roster(respondents, headSet), btn, wrap];
  }

  // Languages
  const P = R._languages_pooled;
  const langPair = gx?.pooled ? (() => {
    const langs = Object.keys(gx.pooled).sort((a, b) => (P.overall[b] || 0) + gx.pooled[b].aiShare - (P.overall[a] || 0) - gx.pooled[a].aiShare).slice(0, 12);
    return { name: 'Asked vs In PRs', render: () => groupedBars(langs, [{ ...SAY, values: P.overall },
      { name: 'AI-marked PRs', color: 'var(--s1)', values: Object.fromEntries(langs.map((l) => [l, gx.pooled[l].aiShare])) },
      { name: 'PRs with no AI marker', color: 'var(--gray)', values: Object.fromEntries(langs.map((l) => [l, gx.pooled[l].unShare])) }]) };
  })() : null;
  B.langPopular = viewBlock('Most popular languages', `${HN} current models · ${P.questions.length} scenarios`, [
    ...(langPair ? [langPair] : []),
    { name: langPair ? 'Asked' : 'All', render: () => bars(topRows(P.overall, 10)) },
    byModelView(P),
    ...cohortViews(P),
  ], `Asked: share of picks across ${P.questions.length} “which language would you use for…” scenarios (each is in the appendix), averaging the ${HN} current models equally. The mix depends on the scenarios: three of them (a network proxy, rewriting unsafe C, a WebAssembly module) are systems work, where most of Rust’s picks come from.${langPair ? ` In PRs: share of PRs by repository language, ${gx.qLabel}, within the ${Object.keys(gx.pooled).length} languages tracked.` : ''}`);
  if (langPair) B.langPopular.classList.add('has-show');
  const div = (a, b, la, lb, title, sub) => {
    const langs = new Set([...Object.keys(R[a].overall || {}), ...Object.keys(R[b].overall || {})]);
    const rows = [...langs].map((l) => ({ label: l, left: R[b].overall[l] || 0, right: R[a].overall[l] || 0 }))
      .sort((x, y) => (y.right - y.left) - (x.right - x.left)).slice(0, 12);
    return viewBlock(title, `${HN} current models`, [{ name: 'All', render: () => diverging(rows, lb, la) }, { name: `${la}: by model`, render: byModelView(R[a]).render }, { name: `${lb}: by model`, render: byModelView(R[b]).render }], sub);
  };
  B.admired = div('lang_desired', 'lang_dreaded', 'Want to write more', 'Never again', 'Admired and dreaded', 'Which language each model most wants to write more of in 2027, and which it would most like never to write again.');
  B.firstTry = div('lang_reliable', 'lang_unreliable', 'Works first try', 'Fails first try', 'Where models say their code works on the first try', null);
  B.tested = FT ? (() => {
    const r = (o) => Object.fromEntries(Object.entries(o).map(([l, v]) => [l, v.rate]));
    const n = FT.first_try[FT.langs[0]].n, ci = (l) => FT.first_try[l].ci95.map((x) => Math.round(x * 100)).join('–');
    const jg = FT.paired['JavaScript minus Go'];
    const box = viewBlock('Tested: how often the first attempt passes', `${FT.models.length} open-weight models · ${FT.n_tasks} tasks · ${n} programs per language`, [
      { name: 'All four models', render: () => groupedBars(FT.langs, [{ name: 'First try', color: 'var(--s3)', values: r(FT.first_try) }, { name: 'After one round of feedback', color: 'var(--s5)', values: r(FT.after_feedback) }]) },
      { name: 'First try by model', render: () => groupedBars(FT.langs, Object.keys(FT.by_model).map((m, i) => ({ name: m, color: ['var(--s1)', 'var(--s3)', 'var(--s5)', 'var(--s7)'][i], values: FT.by_model[m] }))) },
    ], `From the <a href="${FT.page}">Head of Language project</a>: ${FT.models.join(', ')} each wrote ${FT.n_tasks} stdin-to-stdout tasks twice in every language; each program was compiled and run against hidden tests, and failures got one round of feedback. “First try” means passing every hidden test, which is stricter than the survey’s “works”. 95% intervals are about ±7 points (Python ${ci('Python')}, C ${ci('C')}); JavaScript beats Go by ${Math.round(jg.diff * 100)} points (${jg.ci95.map((x) => Math.round(x * 100)).join(' to ')}, paired by task), and JavaScript is at or above Go for every model. These are cheaper models than the survey’s current set (two of the four are in it); on DeepSeek, Rust, Python and C++ all pass about 90%. <a href="${FT.readme}">Method and data</a>.`);
    box.classList.add('tested');
    box.querySelector('.q-head').append(el('span', { class: 'tag t-live', text: 'Live' }));
    return box;
  })() : el('div', { class: 'q tested' }, el('div', { class: 'q-head' }, el('h3', { text: 'Live: does it actually work on the first try?' }), el('span', { class: 'tag coming', text: 'Live: coming' })));

  // Do models recommend their own maker? Asked (two survey questions) and Live (AEO's coding-agent question).
  {
    const sp = s.self_preference || {}, byMk = {};
    for (const [id, r] of Object.entries(sp.llm_api || {})) {
      const m = models[id]; if (!m || m.set !== headSet) continue;
      const o = (byMk[m.maker] ||= { api: [], coding: [] });
      o.api.push(r.own); if (sp.llm_coding?.[id]) o.coding.push(sp.llm_coding[id].own);
    }
    const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const makers = Object.keys(byMk).sort((a, b) => avg(byMk[b].api) + avg(byMk[b].coding) - avg(byMk[a].api) - avg(byMk[a].coding));
    const own = st?.own;
    if (makers.length) {
      const series = [
        { name: 'Asked: default LLM API', color: 'var(--s7)', values: Object.fromEntries(makers.map((k) => [k, avg(byMk[k].api)])) },
        { name: 'Asked: model for a coding agent', color: 'var(--s5)', values: Object.fromEntries(makers.map((k) => [k, avg(byMk[k].coding)])) },
      ];
      if (own) series.push({ name: `Live: top pick is its maker’s coding agent (${Object.entries(own.makers).map(([k, o]) => `${k} ${o.own} of ${o.n} models`).join(', ')})`, color: 'var(--s3)', sparse: true, values: Object.fromEntries(Object.entries(own.makers).map(([k, o]) => [k, o.own / o.n])) });
      const prod = own ? Object.entries(own.product).filter(([k]) => own.makers[k]).map(([k, v]) => `${v} for ${k}`).join(', ') : '';
      B.ownMaker = viewBlock('How often a model names its own maker', `${HN} current models, ${makers.length} labs`, [{ name: 'By lab', render: () => groupedBars(makers, series) }],
        `Asked: for each model, the share of its answers to “Which company’s model API do you call by default?” and “Which model family would you pick to power a coding agent?” that name its own maker, averaged over the lab’s current models. Labs with no bar were never named by anyone, their own models included.${own ? ` Live: <a href="https://ai.rhyslindmark.com/aeo/${own.slug}">Open AEO</a> asked ${own.n_models} models which coding agent a team should buy; the bar is the share of a lab’s models whose top pick is its own product (${prod}). Only those labs have a coding agent among AEO’s answers, and the Live question is about a product, not a model, so it is a looser test. Overall, ${Object.entries(own.all_picks).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} of ${own.n_models} models put ${k} first`).join(', ')}.` : ''} Every model’s answers are in the appendix.`);
      // Baseline: what models from labs without a frontier API pick, versus each lab's own models.
      const outs = Object.keys(R.llm_api?.by_model || {}).filter((id) => models[id]?.set === headSet && !['Anthropic', 'OpenAI'].includes(models[id].maker));
      const outShare = (lab) => avg(outs.map((id) => R.llm_api.by_model[id][lab] || 0));
      const self = (lab) => avg(byMk[lab]?.api || []);
      let h = outs.length && byMk.Anthropic && byMk.OpenAI ? `Asked which model API to call, models from the other ${new Set(outs.map((id) => models[id].maker)).size} labs split <b>${pct(outShare('Anthropic'))} Anthropic, ${pct(outShare('OpenAI'))} OpenAI</b>. Anthropic’s own models pick Anthropic ${pct(self('Anthropic'))} of the time; OpenAI’s pick OpenAI ${pct(self('OpenAI'))}.` : '';
      const oa = own?.makers?.OpenAI, cc = own?.all_picks?.[own.product.Anthropic];
      if (h && oa && cc) h += ` Asked live which coding agent to buy, ${cc} of ${own.n_models} models put ${own.product.Anthropic} first; ${own.product.OpenAI} was the top pick of ${oa.own} model, one of OpenAI’s own.`;
      B.ownHeadline = h;
      B.ownTable = table(['Model', 'Maker', 'Default LLM API', 'Own maker', 'Model for a coding agent', 'Own maker'],
        order(Object.keys(sp.llm_api || {})).map((id) => [models[id].name + tag(models[id]), models[id].maker, sp.llm_api[id]?.top ?? '-', pct(sp.llm_api[id]?.own), sp.llm_coding?.[id]?.top ?? '-', pct(sp.llm_coding?.[id]?.own)]), [3, 5]);
    }
  }

  // Near-identical scenario questions live in the appendix; their section keeps one summary.
  const SHORT = {
    lang_cli: 'CLI tool', lang_api: 'Startup JSON API', lang_fast: 'High-throughput network proxy', lang_data: 'Data pipeline (hundreds of GB)',
    lang_mobile: 'iOS + Android app', lang_embedded: 'Microcontroller firmware', lang_game: '2D game prototype', lang_rewrite: 'Rewrite unsafe C parser',
    lang_script: 'One-off script', lang_agent: 'LLM agent backend', lang_wasm: 'Browser WebAssembly module',
    db_app: 'Database, SaaS app', db_analytics: 'Analytics engine', db_vector: 'Vector store', fw_fullstack: 'Full-stack framework', fw_python_api: 'Python API framework',
    css: 'Styling (React)', ui_lib: 'React components', js_test: 'TypeScript test runner', lint_js: 'Linter / formatter', orm_ts: 'Postgres from TypeScript',
    hosting: 'Hosting', cloud: 'Cloud provider', auth: 'Sign-in', payments: 'Payments', jobs: 'Background jobs', llm_api: 'Default LLM API', llm_coding: 'Model for a coding agent',
    editor: 'Editor for the human',
  };
  const LABEL = {
    ...SHORT, breaks: 'What makes them write wrong code', dep_or_write: 'Add a dependency or write it', stuck: 'Stuck on a failing test', comments: 'How many comments',
    indent: 'Tabs or spaces', monorepo: 'Monorepo or many repos', max_file: 'File size that hurts editing', review_every_line: 'Should a human read every line?',
    trust: 'How much to trust their code', lang_grow: 'Language that grows most in 2027', lang_shrink: 'Language that shrinks most in 2027',
    lang_matters: 'Does language choice matter more?', human_skill: 'Most valuable human skill', risk: 'Biggest risk of agent code',
    change: 'How agents change coding (quotes)', types_matter: 'Do static types help?',
  };
  const APPX = new Set(Object.keys(SHORT));
  const topOf = (id) => Object.entries(R[id]?.overall || {}).sort((a, b) => b[1] - a[1]);
  {
    const ids = s.questions.filter((q) => q.section === 'stack' && APPX.has(q.id) && R[q.id]?.overall).map((q) => q.id);
    B.defaultStack = viewBlock('Asked: the default stack', `${ids.length} questions`, [
      { name: 'Top pick', render: () => bars(ids.map((id) => { const t = topOf(id)[0]; return { label: `${SHORT[id]}: ${t[0]}`, value: t[1], tip: `${esc(SHORT[id])}<br>${esc(t[0])} ${pct(t[1])}` }; }).sort((a, b) => b.value - a.value)) },
    ], 'Each bar is one question’s most-picked answer and its share. Every question, with runners-up and per-model answers, is in the appendix.');
  }

  // Appendix: compact expandable rows. `used` = questions already shown in a section.
  B.appendix = (used, extra = []) => {
    const ap = $('#appendix-body'); if (!ap) return;
    const row = (q) => {
      const r = R[q.id]; if (!r) return null;
      let cells;
      if (typeof r.overall === 'number') cells = [el('span', { class: 'appx-c first', text: q.unit === 'percent' ? `${Math.round(r.overall)}% on average` : `${r.overall.toFixed(1)} on average` })];
      else if (r.overall && Object.keys(r.overall).length) { const t = topOf(q.id); cells = [0, 1, 2].map((k) => el('span', { class: `appx-c${k ? '' : ' first'}`, text: t[k] ? `${t[k][0]} ${pct(t[k][1])}` : '' })); }
      else cells = [el('span', { class: 'appx-c first', text: `${Object.keys(r.by_model || {}).length} quotes` })];
      const body = APPX.has(q.id) ? el('div', {}, el('p', { class: 'sub', text: `${q.ask} (${r.n} answers)` }), bars(topRows(r.overall, 8)), byModelView(r).render()) : qBlock(q);
      if (!body) return null;
      return el('details', { id: `q-${q.id}` }, el('summary', {}, el('span', { class: 'appx-l', text: LABEL[q.id] || q.ask }), ...cells), el('div', { class: 'appx-body' }, body));
    };
    const group = (title, rows, id) => { rows = rows.filter(Boolean); if (rows.length) ap.append(el('h3', { class: 'appx-h', id, text: title }), el('div', { class: 'appx' }, rows)); };
    group('Languages: every scenario', s.questions.filter((q) => q.section === 'languages' && APPX.has(q.id)).map(row));
    group('Databases, frameworks and tools: every question', s.questions.filter((q) => q.section === 'stack' && APPX.has(q.id)).map(row));
    const skip = new Set([...APPX, ...used, 'lang_desired', 'lang_dreaded', 'lang_reliable', 'lang_unreliable']);
    group('Other questions', s.questions.filter((q) => !skip.has(q.id)).map(row), 'future');
    group('Detail tables', extra.map(([id, label, node]) => node && el('details', { id }, el('summary', {}, el('span', { class: 'appx-l', text: label })), el('div', { class: 'appx-body' }, node))));
  };
  return B;
}

// --------------------------------------------------------- key results

// Hero art: one isometric bar per month of PRs with an AI-tool marker, rising toward the viewer.
function drawHero(g, s) {
  const svg = $('#hero-art'); if (!svg || !g) return;
  const ms = g.months, tot = g.ai_any || ms.map((_, i) => Object.keys(g.agents).reduce((a, k) => a + (g.agent_prs[k][i] || 0), 0));
  const from = tot.findIndex((v) => v > 0.002 * Math.max(...tot)), vals = tot.slice(from), max = Math.max(...vals);
  const c = Math.cos(Math.PI / 6), sn = 0.5, U = 22, H = 330;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const P = (X, Y, Z) => { const x = (X - Y) * c * U, y = (X + Y) * sn * U - Z;
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); return [x, y]; };
  const pts = (a) => a.map((p) => P(...p).map((v) => v.toFixed(1)).join(',')).join(' ');
  let out = '';
  // Each month steps up and to the right (into the page), so draw the last month first.
  const at = (i) => [i * 0.35, -i * 1.15];
  for (let i = vals.length - 1; i >= 0; i--) {
    const [X, Y] = at(i), w = 0.9, h = Math.max(5, (vals[i] / max) * H);
    out += `<polygon class="lf" points="${pts([[X, Y + w, 0], [X + w, Y + w, 0], [X + w, Y + w, h], [X, Y + w, h]])}"/>`;
    out += `<polygon class="rt" points="${pts([[X + w, Y, 0], [X + w, Y + w, 0], [X + w, Y + w, h], [X + w, Y, h]])}"/>`;
    out += `<polygon class="top" points="${pts([[X, Y, h], [X + w, Y, h], [X + w, Y + w, h], [X, Y + w, h]])}"/>`;
  }
  const [lx, ly] = P(...at(0), 0), [rx, ry] = P(at(vals.length - 1)[0] + 0.9, at(vals.length - 1)[1] + 0.9, 0);
  out += `<text x="${(lx - 30).toFixed(0)}" y="${(ly + 34).toFixed(0)}">${monthLong(ms[from])}</text><text x="${(rx + 8).toFixed(0)}" y="${(ry + 16).toFixed(0)}">${monthLong(ms.at(-1))}</text>`;
  out += `<text x="${(rx + 8).toFixed(0)}" y="${(ry + 32).toFixed(0)}">${big(vals.at(-1))} AI-marked PRs</text>`;
  const pad = 12;
  svg.setAttribute('viewBox', `${(box[0] - 40).toFixed(0)} ${(box[1] - pad).toFixed(0)} ${(box[2] - box[0] + 140).toFixed(0)} ${(box[3] - box[1] + 50).toFixed(0)}`);
  svg.innerHTML = out;
  const n = s ? s.models.filter((m) => m.n && m.set !== 'pilot').length : 0;
  if (n) $('#hero-cap').textContent = `What AI models say about how they code, what pull requests from AI coding tools show, and what the models recommend.`;
}

// ------------------------------------------------------------ page sections

const BUCKET = { asked: 'Asked', prs: 'In PRs', live: 'Live', exhaust: 'Exhaust' };
const tagHtml = (ts) => `<span class="tags">${ts.map((t) => `<span class="tag t-${t}">${BUCKET[t]}</span>`).join('')}</span>`;

// Stack: one small chart per topic that has at least two buckets.
function stackCompare(st) {
  const MIN_PRS = 10;
  const SER = { asked: ['Asked', 'var(--s7)'], ai: ['AI-marked PRs', 'var(--s1)'], unmarked: ['No AI marker', 'var(--gray)'], live: ['Live (AEO)', 'var(--s3)'] };
  const cards = [];
  let anyPrs = false;
  for (const t of st.topics) {
    const tiers = [];
    if (t.asked) tiers.push(['asked', t.asked, `${t.asked_n} models`]);
    for (const g of ['ai', 'unmarked']) {
      const p = t.prs?.[g];
      if (g === 'unmarked' && !tiers.some(([k]) => k === 'ai')) continue;  // unmarked bars only beside AI-marked ones
      if (p && p.n >= MIN_PRS) tiers.push([g, Object.fromEntries(Object.entries(p.counts).map(([k, v]) => [k, v / p.n])), `${p.n} PRs`]);
    }
    if (t.live) tiers.push(['live', t.live, `${t.live_n} answers`]);
    const kinds = new Set(tiers.map(([k]) => (k === 'unmarked' ? 'ai' : k)));
    if (kinds.size < 2) continue;
    if (tiers.some(([k]) => k === 'ai')) anyPrs = true;
    const tools = t.tools.map((k) => [k, Math.max(...tiers.map(([, v]) => v[k] || 0))]).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
    cards.push(el('div', { class: 'stk' },
      el('h4', {}, t.label, t.aeo ? el('a', { href: `https://ai.rhyslindmark.com/aeo/${t.aeo.slug}`, class: 'aeo-link', text: 'AEO question ↗', title: t.aeo.headline }) : null),
      groupedBars(tools, tiers.map(([k, v, n]) => ({ name: `${SER[k][0]} (${n})`, color: SER[k][1], values: v })), { legend: false }),
      el('p', { class: 'stk-n', text: tiers.map(([k, , n]) => `${SER[k][0]}: ${n}`).join(' · ') })));
  }
  if (!cards.length) return null;
  const used = ['asked', ...(anyPrs ? ['ai', 'unmarked'] : []), 'live'];
  const box = el('div', { class: 'q has-show' },
    el('div', { class: 'q-head' }, el('h3', { text: 'What models pick, what their PRs add, what they recommend' }), el('span', { class: 'q-meta', text: `${cards.length} topics` })),
    legend(used.map((k) => ({ name: SER[k][0], color: SER[k][1] }))),
    el('div', { class: 'stk-grid' }, cards),
    el('p', { class: 'sub', html: `<b>Asked:</b> the survey question, answered as the developer with no requirements. ${anyPrs ? `<b>In PRs:</b> among sampled PRs that add a new dependency (not a version bump) for one of a topic’s tools, the share adding each (a PR can add several); topics with fewer than ${MIN_PRS} such PRs show no PR bars. ` : st.prs ? `<b>In PRs:</b> not charted. Only ${big(st.prs.dep_prs.ai)} of ${big(st.prs.n.ai)} sampled AI-marked PRs and ${big(st.prs.dep_prs.unmarked)} of ${big(st.prs.n.unmarked)} with no marker add any new dependency (version bumps don’t count), and no topic reaches ${MIN_PRS}; the package-manager charts below use lockfiles instead. ` : ''}<b>Live:</b> <a href="${st.aeo.url}">Open AEO</a> asked ${st.aeo.models} of the same current models the question as a buyer, describing a team, its needs and a budget, and counted which tool each answer put first (shares normalized across name variants). Most gaps come from those needs, not from the model changing its mind: the payments buyer sells in 30 countries with no finance team (a merchant of record like Paddle fits); the hosting buyer is an agency running Python APIs, workers and cron with no surprise bandwidth bills; the vector-store buyer has 100M embeddings and needs hybrid search; the sign-in buyer needs SAML SSO and SCIM; the database buyer needs multi-region scale. Follow each “AEO question” link for the full prompt.` }));
  return box;
}

function assemble({ g, s, pr, st, gx, ext, sv }) {
  const root = $('#sections');
  const H = {};
  const T = (have, coming) => el('span', { class: 'tags' }, have.filter(Boolean).map((b) => el('span', { class: `tag t-${b}`, text: BUCKET[b] })), (coming || []).filter(Boolean).map((b) => el('span', { class: 'tag coming', text: `${BUCKET[b]}: coming` })));
  const safe = (f) => { try { const t = f(); return t && !/NaN|undefined|Infinity/.test(t) ? t : ''; } catch { return ''; } };
  const add = (id, title, have, coming, headline, nodes) => {
    nodes = (nodes || []).flat().filter(Boolean);
    if (!nodes.length) return;
    const box = el('section', { id }, el('div', { class: 'sec-head' }, el('h2', { text: title }), T(have, coming)));
    if (headline) box.append(el('p', { class: 'headline', html: headline }));
    box.append(...nodes);
    root.append(box);
  };
  const R = s?.results || {};
  const top = (id, k = 0) => Object.entries(R[id]?.overall || {}).sort((a, b) => b[1] - a[1])[k];
  const last = g ? g.months.length - 1 : 0, M = g ? monthLong(g.months[last]) : '';
  const AIg = pr?.groups?.ai, UNg = pr?.groups?.people;
  const q = (id) => sv?.q(id);

  // 1. Who answered
  if (sv) add('profile', 'Who answered', ['asked'], [], safe(() => `${s.respondents} survey sessions from ${s.models.filter((m) => m.n).length} models made by ${new Set(s.models.filter((m) => m.n).map((m) => m.maker)).size} labs. Each session answered the whole survey.`), sv.roster);

  // 2. How much code agents ship
  const pctAi = R.pct_ai_2027?.overall;
  const corr = g?.corroborated?.prs ? ` (about ${pct(g.corroborated.prs / g.all_prs[last])} counting only hits our samples could corroborate)` : '';
  H.volume = safe(() => `<b>${pct(gx.share[last], 1)}</b> of public pull requests opened on GitHub in ${M} carried an AI-tool marker, ${(gx.agentTotal[last] / 1e6).toFixed(1)}M of ${(g.all_prs[last] / 1e6).toFixed(1)}M${corr}.${typeof pctAi === 'number' ? ` Asked to guess, models say AI will write ${Math.round(pctAi)}% of new code pushed in 2027.` : ''}`);
  const pctBlock = q('pct_ai_2027');
  if (pctBlock && gx) { pctBlock.classList.add('has-show'); pctBlock.append(el('p', { class: 'measured', html: `<b>In PRs:</b> ${pct(gx.share[last])} of public PRs opened in ${M} carry an AI-tool marker. A marked PR is not all AI-written, and unmarked PRs include AI work, so the two numbers measure different things.` })); }
  if (gx) add('github', 'How many PRs carry an AI tool’s marker', ['prs', 'asked'], [], H.volume, [gx.B.snapshot, gx.B.marker, el('p', { class: 'sub', html: 'Per repository, the share is uneven: in 138 established popular repositories, November’s pooled share was 18.2% and the median repository’s 5.3%. See <a href="https://ai.rhyslindmark.com/oss-bot#ai-oss">AI and open source right now</a>, from the OSS Bot project, which also compares merge outcomes.' }), pctBlock, gx.B.detect]);

  // 3. What work agents do
  if (AIg?.n_classified) {
    const map = { "Debugging other people's code": 'Debugging / bug fix', 'Explaining code': 'Explaining code / docs' };
    const say = Object.fromEntries(Object.entries(R.work_kind?.overall || {}).map(([k, v]) => [map[k] || k, v]));
    // The kind AI-marked PRs over-represent most against PRs with no marker. "Asked" is a pick share, so count models and sessions.
    const sh = (G, k) => (G.kinds[k] || 0) / G.n_classified;
    const [k] = pr.kinds_order.filter((x) => x !== 'Other').sort((x, y) => (sh(AIg, y) - sh(UNg, y)) - (sh(AIg, x) - sh(UNg, x)));
    const ask = Object.entries(map).find(([, v]) => v === k)?.[0] || k;
    const cur = s.models.filter((m) => m.set === s.headline_set && m.n);
    const sess = Math.round(cur.reduce((t, m) => t + (R.work_kind?.by_model?.[m.id]?.[ask] || 0) * m.n, 0)), nSess = cur.reduce((t, m) => t + m.n, 0);
    const always = cur.filter((m) => (R.pr_size?.by_model?.[m.id]?.['50 to 200 lines'] || 0) >= 0.999).length;
    const gw = pr.gaps?.web_frontend, go = pr.gaps?.over_500;
    const askTxt = sess <= 2 ? `models almost never name it as the work they are asked to do most (${sess === 0 ? 'no' : sess === 1 ? 'one' : 'two'} of ${nSess} survey sessions)` : `${sess} of ${nSess} survey sessions name it as the work they are asked to do most`;
    const sz = (k2) => [pct((AIg.sizes[k2] || 0) / AIg.n), pct((UNg.sizes[k2] || 0) / UNg.n)];
    const cmpTxt = (gid, more, fewer, same, k2) => { const x = pr.gaps?.[gid]; if (!x) return ''; const [a2, b2] = sz(k2); return `${x.ci95[0] > 0 ? more : x.ci95[1] < 0 ? fewer : same} (${a2} against ${b2} ${k2.toLowerCase()})`; };
    const size = AIg.sizes && always ? ` ${always} of ${cur.length} models always say they prefer PRs of 50 to 200 lines; ${pct((AIg.sizes['50 to 200 lines'] || 0) / AIg.n)} of AI-marked PRs are that size. Against PRs with no marker they have ${cmpTxt('under_50', 'more tiny PRs', 'fewer tiny PRs', 'about as many tiny PRs', 'Under 50 lines')}, and ${cmpTxt('over_500', 'more large ones', 'fewer large ones', 'no clear difference in large ones', 'Over 500 lines')}.` : '';
    H.work = safe(() => `<b>${k}</b> is the kind of work AI-marked PRs over-represent most: <b>${pct(sh(AIg, k))}</b> of them against ${pct(sh(UNg, k))} of PRs with no marker${gw && k === 'Web frontend' ? ` (${Math.round(gw.ci95[0] * 100)} to ${Math.round(gw.ci95[1] * 100)} points more)` : ''}, yet ${askTxt}.${size}`);
  } else H.workAsked = safe(() => `Asked what they are asked to do most, models say ${top('work_kind')[0].toLowerCase()} (${pct(top('work_kind')[1])}), then ${top('work_kind', 1)[0].toLowerCase()} (${pct(top('work_kind', 1)[1])}).`);
  add('work', 'What work agents do', ['asked', AIg ? 'prs' : null], AIg ? [] : ['prs'], H.work || H.workAsked, [el('span', { id: 'practice' }), q('work_kind'), q('pr_size'), q('tdd')]);

  // Live coding test from the Head of Language project (ai.rhyslindmark.com/agent-native).
  const AN = 'https://ai.rhyslindmark.com/agent-native';
  const liveNote = (html) => el('div', { class: 'q live-note' }, el('div', { class: 'q-head' }, el('h3', { text: 'Live: what a coding test found' }), el('span', { class: 'tag t-live', text: 'Live' })), el('p', { class: 'sub', html }));
  const anLang = liveNote(`<a href="${AN}">What makes a language agent-native?</a> ran Python, TypeScript, Rust and Vow, a new language built for agents, on 17 tasks (1,300 one-shot samples, 42 agent runs). Without model-written tests, 16 to 21% of injected bugs shipped in Python, TypeScript and Rust alike, and the three could not be told apart. Making code pass the model’s own tests cut that to about 3%, though those tests were wrong more often than the code. The new language mostly cost first-try passes.`);
  const anAdmired = liveNote(`Models say they most want to write ${esc(top('lang_desired')?.[0] || 'Rust')}. In a <a href="${AN}">live test of Python, TypeScript, Rust and a new agent-native language</a>, the language mattered less than whether the model had to pass its own tests: shipped bugs fell from about 19% to 3% with them, and Python, TypeScript and Rust were indistinguishable without them.`);

  // 4. Languages
  const r = gx?.ranked?.filter((x) => x.ai >= gx.MIN_AI) || [];
  const lp = R._languages_pooled?.overall, lt = lp && Object.entries(lp).sort((a, b) => b[1] - a[1]);
  H.lang = safe(() => `Asked, models pick <b>${lt[0][0]}</b> most (${pct(lt[0][1])} of language picks across 11 scenarios, three of them systems work), then ${lt[1][0]} (${pct(lt[1][1])}).${r.length > 3 ? ` In PRs, AI tools over-write <b>${r[0].l}</b> (${r[0].idx.toFixed(1)}× its share of unmarked PRs) and under-write <b>${r.at(-1).l}</b> and <b>${r.at(-2).l}</b> (${r.at(-1).idx.toFixed(2)}× and ${r.at(-2).idx.toFixed(2)}×), by share of marked vs unmarked PRs.` : ''}`);
  if (sv) add('languages', 'Languages', ['asked', r.length ? 'prs' : null], ['live'], H.lang, [sv.langPopular, gx?.B?.langIndex, anLang]);

  // 5. First try
  H.first = safe(() => `Models say their code most often works on the first try in <b>${top('lang_reliable')[0]}</b> (${pct(top('lang_reliable')[1])}) and most often fails in <b>${top('lang_unreliable')[0]}</b> (${pct(top('lang_unreliable')[1])}).${FT ? ` Tested, Python does pass most often on the first try (${pct(FT.first_try.Python.rate)}), but the rest of the ranking flips: <b>JavaScript</b>, which ${pct(R.lang_unreliable.overall.JavaScript || 0)} of models name as where their code fails, passes ${pct(FT.first_try.JavaScript.rate)}, while <b>Go</b>, their second pick to work, passes ${pct(FT.first_try.Go.rate)}. C, not C++, is lowest (${pct(FT.first_try.C.rate)}).` : ' Live tests of that claim are coming.'}`);
  if (sv) add('first-try', 'Does it work on the first try?', FT ? ['asked', 'live'] : ['asked'], FT ? [] : ['live'], H.first, [sv.firstTry, sv.tested]);

  // 6. Stack
  if (sv) {
    const cmp = st ? stackCompare(st) : null;
    const hasPrs = st?.topics?.some((t) => t.prs?.ai?.n >= 10);
    const firstOf = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1])[0];
    const gaps = (st?.topics || []).filter((t) => t.asked && t.live).map((t) => { const a = firstOf(t.asked), l = firstOf(t.live); return { t, a, l, gap: a[0] !== l[0] ? a[1] - (t.live[a[0]] || 0) : 0 }; })
      .filter((x) => x.gap > 0.3).sort((x, y) => y.gap - x.gap);
    const agree = (st?.topics || []).filter((t) => t.asked && t.live && firstOf(t.asked)[0] === firstOf(t.live)[0] && firstOf(t.live)[1] > 0.5);
    if (gaps.length >= 2) {
      const [x, y] = gaps;
      H.stack = `With no requirements, models pick <b>${x.a[0]}</b> for ${x.t.label.toLowerCase()} (${pct(x.a[1])} of current models) and <b>${y.a[0]}</b> for ${y.t.label.toLowerCase()} (${pct(y.a[1])}). Given a buyer whose needs favour something else, the same models put <b>${x.l[0]}</b> (${pct(x.l[1])}) and <b>${y.l[0]}</b> (${pct(y.l[1])}) first${agree.length ? `; where the needs fit the default they agree (${agree.slice(0, 2).map((t) => `${firstOf(t.asked)[0]} ${pct(firstOf(t.asked)[1])} asked, ${pct(firstOf(t.live)[1])} live`).join('; ')})` : ''}.`;
    }
    const prGap = (st?.topics || []).filter((t) => t.asked && t.prs?.ai?.n >= 20).map((t) => { const a = firstOf(t.asked), p = firstOf(t.prs.ai.counts); return { t, a, p, n: t.prs.ai.n }; }).find((x) => x.p && x.a[0] !== x.p[0] && x.p[1] > 0);
    if (prGap) H.stack = `${H.stack ? H.stack + ' ' : ''}In PRs, ${prGap.t.label.toLowerCase()} diverges too: models pick ${prGap.a[0]}, but AI-marked PRs that add one most often add <b>${prGap.p[0]}</b> (${prGap.p[1]} of ${prGap.n}).`;
    const prTag = hasPrs || AIg?.js_lock_prs || AIg?.py_lock_prs;  // the lockfile charts are PR evidence too
    add('stack', 'Databases, frameworks and tools', ['asked', prTag ? 'prs' : null, st ? 'live' : null], prTag ? [] : ['prs'], H.stack, [cmp, q('js_pm'), q('py_pm'), sv.defaultStack]);
  }

  // 7. Admired and dreaded
  if (sv) add('admired', 'Admired and dreaded', ['asked', 'live'], [], safe(() => `<b>${top('lang_desired')[0]}</b> is the language models most want to write more of (${pct(top('lang_desired')[1])}), and <b>${top('lang_dreaded')[0]}</b> the one they most want never to write again (${pct(top('lang_dreaded')[1])}). Asked Rust or Go for a new backend at a team that knows neither, ${pct(R.rust_or_go.overall.Go || 0)} pick Go.`), [sv.admired, q('rust_or_go'), anAdmired]);

  // 8. Own maker
  if (sv?.ownMaker) add('own-maker', 'Do models recommend their own maker?', ['asked', st?.own ? 'live' : null], [], sv.ownHeadline, [sv.ownMaker]);

  // 9. Agent instruction files: what models want vs what repos add
  const ff = R.first_file?.overall;
  H.files = safe(() => `Asked which file they open first in an unfamiliar repo, ${pct(ff['AGENTS.md'] || 0)} of answers say AGENTS.md and ${pct(ff['README.md'] || 0)} README.md. ${ext?.configTake || ''}`);
  if (sv) add('instructions', 'Agent instruction files', ['asked', ext?.config ? 'exhaust' : null], [], H.files, [q('first_file'), q('want_files'), ext?.config]);

  // 10. Adoption and revenue
  if (ext && (ext.sdk || ext.reported.length)) add('exhaust', 'Adoption and revenue', ['exhaust'], [], ext.reported.find((x) => x.take)?.take || '', [ext.sdk, ...ext.reported.map((x) => x.node)]);

  // Appendix
  sv?.appendix(['work_kind', 'pr_size', 'tdd', 'pct_ai_2027', 'js_pm', 'py_pm', 'rust_or_go', 'first_file', 'want_files'],
    [['own-maker-table', 'Own maker: every model', sv.ownTable], ['languages-by-tool', `Languages by tool, ${M}`, gx?.B?.langByTool]]);
  return H;
}

function renderKey(g, s, gx, H) {
  const out = [];
  // Each result is skipped if its numbers are missing (e.g. mid-collection).
  const add = (tags, f) => { try { const t = typeof f === 'function' ? f() : f; if (t && !/NaN|undefined|Infinity|–/.test(t)) out.push([tags, t]); } catch { /* skip */ } };
  const R = s?.results || {};
  const topOf = (id, k = 0) => Object.entries(R[id]?.overall || {}).sort((a, b) => b[1] - a[1])[k];
  if (g && gx) {
    const last = g.months.length - 1, share = gx.share[last], first = gx.share.findIndex((v) => v > 0.001);
    const cc = (g.agent_prs.claude?.[last] || 0) / gx.agentTotal[last];
    const others = () => {  // marked share without Claude Code, Jun 2025 on
      const j = g.months.indexOf('2025-06'); if (j < 0 || !g.agent_prs.claude) return '';
      const o = g.months.slice(j).map((_, k) => (g.ai_any[j + k] - g.agent_prs.claude[j + k]) / g.all_prs[j + k]);
      return `: other tools’ marked share has stayed between ${pct(Math.min(...o), 1)} and ${pct(Math.max(...o), 1)} since ${monthLong(g.months[j])}`;
    };
    const may = g.months.indexOf('2025-05'), pre = may > 0 ? Math.max(...gx.share.slice(0, may)) : null;
    const corr = g.corroborated?.prs ? `, about ${pct(g.corroborated.prs / g.all_prs[last])} counting only hits our samples could corroborate` : '';
    add(['prs'], () => `<b>${pct(share, 1)}</b> of public pull requests opened on GitHub in ${monthLong(g.months[last])} carried an AI-tool marker (${(gx.agentTotal[last] / 1e6).toFixed(1)}M of ${(g.all_prs[last] / 1e6).toFixed(1)}M${corr})${pre != null && pre < 0.001 ? ', up from under 0.1% before May 2025' : ''}. Claude Code, which marks by default, is ${pct(cc)} of marked PRs and nearly all of the rise${others()}; most other tools leave no marker by default, so their share is the most undercounted.`);
    if (typeof R.pct_ai_2027?.overall === 'number') add(['asked', 'prs'], () => `Models guess AI will write <b>${Math.round(R.pct_ai_2027.overall)}%</b> of new code pushed to GitHub in 2027. Markers already show an AI tool on ${pct(share)} of public PRs, though a marked PR is not all AI-written.`);
  }
  add(gx?.ranked?.length ? ['asked', 'prs'] : ['asked'], H.lang);
  if (FT && R.lang_reliable) add(['asked', 'live'], () => `Models say their code works first try most often in <b>Python</b> and fails most in C++ and JavaScript. Tested on ${FT.n_tasks} tasks, Python does lead (${pct(FT.first_try.Python.rate)}), but <b>JavaScript</b> passes ${pct(FT.first_try.JavaScript.rate)} and Go, the models’ second pick, ${pct(FT.first_try.Go.rate)}.`);
  if (H.work) add(['asked', 'prs'], H.work);
  if (H.stack) add(['asked', 'live'], H.stack.split(' In PRs,')[0]);
  if (s?.results) {
    const want = topOf('lang_desired'), rg = R.rust_or_go?.overall;
    if (want && rg) add(['asked'], () => `<b>${want[0]}</b> is the language models most want to write more of (${pct(want[1])} of current models), and asked Rust or Go for a new backend at a team that knows neither, ${pct(rg.Go || 0)} pick Go.`);
  }
  $('#key-list').innerHTML = out.slice(0, 6).map(([t, x]) => `<li>${tagHtml(t)} ${x}</li>`).join('');
}

function renderMethod(g, s, st, pr) {
  const pilot = s && s.headline_set === 'pilot';
  $('#method-body').innerHTML = `
    <p>Each section sets up to three kinds of evidence side by side: <b>Asked</b> (what models say in a survey), <b>In PRs</b> (what pull requests on GitHub that carry an AI tool’s marker show, against PRs with no marker) and <b>Live</b> (what happens when models are run on a task).</p>
    <p><b>Asked.</b> Each respondent is one model session that answers all ${s ? (s.questions_asked || s.questions.length) : ''} questions in one go, the way a developer fills out Stack Overflow’s survey. Models are asked to answer as themselves and to pick rather than hedge. Free-text picks are normalized to one name (“Postgres” and “PostgreSQL” count together). Headline numbers average each model’s answer shares, so every model counts once however many respondents it has. ${s?.dropped?.length ? `${s.dropped.length === 1 ? 'One question is' : `${s.dropped.length} questions are`} left off this page (which coding agent product does the best work, and each model’s training cutoff); their answers are in the raw data. ` : ''}Older model generations are asked the same questions and shown only in the “by model generation” views, as a stand-in for a year-over-year trend.
    ${pilot ? `<b>This is a pilot.</b>` : ''}</p>
    <p><b>In PRs.</b> Counts come from GitHub’s search API. A PR is AI-marked if it matches any tool’s detector${g?.traces && Object.keys(g.traces).length ? ' (see <a href="#detect">How we detect AI PRs</a>)' : ''}: ${g ? Object.values(g.agents).map((a) => `${esc(a.name)} <code>${esc(a.query)}</code>`).join('; ') : ''}. A PR’s language is its repository’s main language. Tools used without a marker are invisible, so the counts miss that work, while a share of marker hits (most for Codex) could not be corroborated.${pr ? ` Work type, size, lockfiles and added dependencies come from PRs opened ${pr.days[0]} to ${pr.days[1]}, spread across days in proportion to volume and drawn from the first 100 GitHub search results in random one-minute windows (GitHub returns them in its own order, so this is not a strictly random sample). Each PR is checked locally for the same markers as the monthly counts, from its title, description, author app and branch name; comments are not read. ${big(pr.sampled.ai)} are AI-marked and ${big(pr.sampled.people)} carry no marker. AI-marked shares are weighted to ${monthLong(pr.sampled.weights_month)}’s mix (${pct(pr.sampled.pop_branch_share)} branch-marked, the rest marked by a footer, trailer or app), because the sample over-drew branch-marked PRs, and by sampling route; ${big(pr.sampled.text)} sampled PRs stand for the second kind, so those shares are noisier. Left out: ${big(pr.sampled.bot)} bot PRs (Dependabot, Renovate and the like) and ${big(pr.sampled.other_agent)} opened through agent apps the monthly counts don’t detect (the Codex connector, the Claude app, Jules and others). Work type was classified by ${pr.model} from title, description and changed file paths.${pr.check ? ' ' + pr.check : ''} About 3% of the no-marker PRs still say in their text that AI wrote them (“Made with Cursor”, “PR created by Gemini”); they stay in that group, as in the monthly counts. Intervals cover sampling error only, not classifier error.` : ''} Collected ${g?.collected || ''}.</p>
    <p><b>Live.</b> ${st ? `Tool recommendations come from <a href="${st.aeo.url}">Open AEO</a>, which asks ${st.aeo.models} models realistic buyer questions and records which product each answer puts first (data as of ${st.aeo.generated.slice(0, 10)}). ` : ''}${FT ? `First-try coding tests come from <a href="${FT.page}">Head of Language</a>: ${FT.n_tasks} tasks in each of ${FT.langs.length} languages, ${FT.models.length} models, each program compiled and run against hidden tests.` : ''}</p>
    <p>Code, questions and raw answers: <a href="https://github.com/Rhys-Lindmark/agent-dev-survey">github.com/Rhys-Lindmark/agent-dev-survey</a>. Modeled on the <a href="https://survey.stackoverflow.co/2026">Stack Overflow Developer Survey</a>.</p>`;
}

function renderToc() {
  const secs = [...document.querySelectorAll('main section[id]')];
  $('#toc').innerHTML = secs.map((s) => `<li><a href="#${s.id}">${esc(s.querySelector('h2').textContent)}</a></li>`).join('');
  const links = [...document.querySelectorAll('#toc a')];
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${e.target.id}`));
  }, { rootMargin: '0px 0px -70% 0px' });
  secs.forEach((s) => io.observe(s));
}

(async function main() {
  const get = (f) => fetch(`${BASE}data/${f}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [g, s, pr, ex, st, ft] = await Promise.all([get('github.json'), get('survey.json'), get('prs.json'), get('exhaust.json'), get('stack.json'), get('firsttry.json')]);
  FT = ft;
  const gx = g ? renderGithub(g) : null;
  const ext = ex ? renderExhaust(ex, g) : null;
  const sv = s ? renderSurvey(s, gx, pr, st) : null;
  const H = assemble({ g, s, pr, st, gx, ext, sv });
  renderKey(g, s, gx, H);
  renderMethod(g, s, st, pr);
  drawHero(g, s);
  const totalAgentPRs = gx ? gx.agentTotal.reduce((a, b) => a + b, 0) : 0;
  $('#lede').textContent = [
    s ? `${s.respondents} survey sessions from ${s.models.filter((m) => m.n).length} AI models answered ${s.questions_asked || s.questions.length} questions about what they use and how they work. Headline shares average the ${s.models.filter((m) => m.set === s.headline_set).length} current models equally; older models appear in the by-generation views.` : '',
    g ? `Next to their answers: what ${big(totalAgentPRs)} GitHub pull requests with an AI-tool marker, opened since ${monthLong(g.months[0])}, show, and what the same models recommend to a described buyer.` : '',
  ].join(' ');
  renderToc();
  if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t?.tagName === 'DETAILS') t.open = true; t?.scrollIntoView(); }
})();
