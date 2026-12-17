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
function groupedBars(cats, series, { fmt = pct } = {}) {
  const m = Math.max(...series.flatMap((s) => cats.map((c) => s.values[c] || 0)), 1e-9);
  const w = el('div');
  w.append(legend(series.map((s) => ({ name: s.name, color: s.color }))));
  const box = el('div', { class: 'gbars' });
  for (const c of cats) {
    const group = el('div', { class: 'gb-bars' }, series.map((s) => {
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
function lineChart(container, { labels, series, fmt = big, height = 260, tipLabels, ref }) {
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
    svg.setAttribute('aria-label', series.map((s) => `${s.name}: ${fmt(s.values.at(-1))} in ${labels.at(-1)}`).join('; '));
    let g = `<g class="grid">`;
    for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g += `<line x1="${M.l}" x2="${M.l + w}" y1="${y(v)}" y2="${y(v)}"/>`; }
    g += `</g><g class="axis">`;
    for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }
    const every = Math.ceil(labels.length / Math.max(2, Math.floor(w / 64)));
    labels.forEach((lab, i) => { if (i % every === 0 || i === labels.length - 1) g += `<text x="${x(i)}" y="${height - 6}" text-anchor="middle">${monthLabel(lab)}</text>`; });
    g += `</g>`;
    if (ref != null) g += `<line class="ref" x1="${M.l}" x2="${M.l + w}" y1="${y(ref)}" y2="${y(ref)}"/><text class="ref-label" x="${M.l + 4}" y="${y(ref) - 5}">${fmt(ref)}</text>`;
    for (const s of series) {
      let d = '', pen = false;
      s.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
      g += `<path class="line" d="${d}" style="stroke:${s.color}"/>`;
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
  if (sub) box.append(el('p', { class: 'sub', [/<code>/.test(sub) ? 'html' : 'text']: sub })); // html only for our own <code> notes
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
  const root = $('#github-body');
  const ms = g.months, last = ms.length - 1;
  root.append(el('p', { class: 'sub', html: `<b>Snapshot:</b> these numbers run through ${monthLong(ms[last])} (collected ${g.collected}) and will not be updated.` }));
  const agents = Object.keys(g.agents);
  const agentTotal = g.ai_any || ms.map((_, i) => agents.reduce((s, a) => s + (g.agent_prs[a][i] || 0), 0));
  const share = agentTotal.map((v, i) => (g.all_prs[i] ? v / g.all_prs[i] : null));

  // 1. PRs with an AI-tool marker
  root.append(viewBlock('Pull requests with an AI-tool marker', `GitHub search, ${monthLong(ms[0])} to ${monthLong(ms[last])}`, [
    { name: 'Share of all PRs', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, fmt: (v) => pct(v, v < 0.1 ? 1 : 0), series: [{ name: 'Any AI-tool marker', color: color(0), values: share }] })); return c; } },
    { name: 'By tool', render: () => { const w = el('div'), c1 = el('div', { class: 'chart' }); w.append(legend(agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]) }))), c1); setTimeout(() => lineChart(c1, { labels: ms, series: agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]), values: g.agent_prs[a] })) })); return w; } },
    { name: 'All PRs on GitHub', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, series: [{ name: 'All PRs', color: 'var(--gray)', values: g.all_prs }, { name: 'With an AI-tool marker', color: color(0), values: agentTotal }] })); return c; } },
    { name: 'Table', render: () => table(['Month', ...agents.map((a) => g.agents[a].name), 'Any marker', 'All PRs'], ms.map((m, i) => [monthLabel(m), ...agents.map((a) => big(g.agent_prs[a][i])), big(agentTotal[i]), big(g.all_prs[i])]).reverse(), agents.map((_, i) => i + 1).concat(agents.length + 1, agents.length + 2)) },
  ], `A marker means an AI tool wrote at least part of the PR, usually with a person driving it, not that no human was involved. These counts are a lower bound: tools whose markers are off, local use that leaves none, and AI code pasted by hand are not counted, so the other ${pct(1 - share[last])} of ${monthLong(ms[last])}’s PRs are “no AI marker”, not “human”. Per-tool lines can overlap slightly; “Any marker” counts each PR once. How each tool is detected is in the next box.`));

  // 2. How we detect AI PRs
  if (g.traces && Object.keys(g.traces).length) root.append(detectBox(g));

  // 3. Which languages AI over-writes: share of AI-marked PRs / share of unmarked PRs, by repo language.
  if (!g.lang_ai) return { agentTotal, share, ranked: [], byLang: {}, pooled: null, qLabel: '', MIN_AI: 1000 };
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
  const top = [...g.langs].sort((a, b) => (pooled[b].ai + pooled[b].un) - (pooled[a].ai + pooled[a].un)).slice(0, 15);
  const qLabel = `${monthLong(lms[q3[0]])} to ${monthLong(lms[q3.at(-1)])}`;
  const series = Object.fromEntries(g.langs.map((l) => [l, lms.map((_, i) => { const c = counts([i])[l]; return c.ai >= MIN_AI ? c.idx : null; })]));
  const picked = ['Rust', 'Swift', 'TypeScript', 'Java'].filter((l) => g.langs.includes(l));
  const slotOf = Object.fromEntries(picked.map((l, i) => [l, i]));
  const overTime = () => {
    const w = el('div'), chart = el('div', { class: 'chart' }), chips = el('div', { class: 'controls' }, 'Compare:');
    const redraw = () => lineChart(chart, { labels: lms, fmt: (v) => `${v.toFixed(1)}×`, ref: 1, series: picked.map((l) => ({ name: l, color: color(slotOf[l]), values: series[l] })) });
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
  root.append(viewBlock('Which languages AI over-writes', `AI-marked vs unmarked PRs, by repo language, ${qLabel}`, [
    { name: 'Ranked', render: () => indexDots(ranked.map((r) => ({ label: r.l, value: r.idx, faded: r.ai < MIN_AI, tip: `${r.idx.toFixed(2)}×<br>${pct1(r.aiShare)} of AI-marked PRs (${big(r.ai)})<br>${pct1(r.unShare)} of unmarked PRs (${big(r.un)})` }))) },
    { name: 'Over time', render: overTime },
    { name: 'Shares', render: () => table(['Language', 'AI-marked PRs', 'Unmarked PRs', 'Index'], ranked.map((r) => [r.l, pct1(r.aiShare), pct1(r.unShare), `${r.idx.toFixed(2)}×`]), [1, 2, 3]) },
  ], `Index = a language’s share of AI-marked PRs ÷ its share of PRs with no AI marker. 1.0× means AI tools write it at the same rate as everyone else; right of 1.0× they over-write it. Shares are within these ${g.langs.length} languages, by each repository’s primary language (a TypeScript change in a mostly-Python repo counts as Python). Unmarked PRs still include unmarked AI work, so the index understates any gap. Months with fewer than ${big(MIN_AI)} AI-marked PRs in a language are left out.${g.concentration ? ' ' + g.concentration.note : ''}`));

  // 4. Which languages each tool writes
  root.append(viewBlock(`Languages by tool, ${monthLong(ms[last])}`, `share of each tool’s PRs in these ${g.langs.length} languages`, [
    { name: 'Small multiples', render: () => el('div', { class: 'multiples' }, agents.map((a) => {
      const src = g.lang_by_agent_last[a] || {}; const tot = g.langs.reduce((s, l) => s + (src[l] || 0), 0);
      if (!tot) return null;
      return el('div', {}, el('h4', { text: `${g.agents[a].name} (${big(tot)})` }), bars(topRows(Object.fromEntries(g.langs.map((l) => [l, (src[l] || 0) / tot])), 6)));
    })) },
    { name: 'Table', render: () => table(['Language', ...agents.map((a) => g.agents[a].name)], g.langs.map((l) => [l, ...agents.map((a) => big((g.lang_by_agent_last[a] || {})[l]))]), agents.map((_, i) => i + 1)) },
  ]));

  const byLang = Object.fromEntries(ranked.map((r) => [r.l, r]));
  return { agentTotal, share, ranked, byLang, pooled, qLabel, MIN_AI };
}

// Other exhaust: agent instruction files, SDK downloads, reported adoption and revenue.
function renderExhaust(ex, g) {
  const root = $('#exhaust-body');
  const ms = ex.months;
  const panel = (title, meta, take, views, note) => {
    const b = viewBlock(title, meta, views, note);
    if (take) b.insertBefore(el('p', { class: 'panel-take', html: take }), b.children[1]);
    root.append(b);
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
    panel('Agent instruction files', 'GitHub commit and code search',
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
    panel('Model SDK downloads', 'npm and PyPI, per month', take,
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
    panel(sec.title, sec.meta, sec.take || '', [
      { name: 'Chart', render: lines(labels, obj, fmt) },
      { name: 'Sources', render: () => table(['Series', 'Date', 'Value', 'Source'], keys.flatMap((k) => series[k].filter((p) => p.url).map((p) => [k, p.date, fmt(p.value), el('a', { href: p.url, text: p.source })]))) },
    ], sec.note);
  }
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
  box.append(el('p', { class: 'sub', html: `Each tool leaves different traces. We searched GitHub for every trace we could find, then hand-checked a random sample of PRs for each: does the PR carry other evidence of the same tool (the app that opened it, a commit authored by the tool, its co-author line)? <b>Confirmed</b> counts those. Traces marked “used” are joined with OR into each tool’s detector, and the page counts a PR once however many it carries.` }));
  box.append(table(['Tool', 'Trace', 'Kind', 'PRs', 'Confirmed in sample (95% interval)', 'Default', 'Used'],
    rows.map(([k, t]) => [toolName(t.agent), el('code', { text: t.query }), kindName[t.kind] || t.kind, big(t.count), prec(t), t.default, used.has(k) ? 'yes' : 'no']), [3]));
  const notes = [
    `Branch names and app authors catch far more than PR text: most Cursor PRs come from <code>cursor/</code> branches opened by the user through the Cursor app, so counting only PRs authored by the app missed about 15 in 16.`,
    c ? `Codex left a chatgpt.com/codex/tasks link in its PRs until October 2025; that month ${pct(c.both / c.task_link)} of PRs with the link came from <code>codex/</code> branches. After it, Codex is counted by branch name alone. Its branch count fell ${(() => { const i = g.months.indexOf('2025-11'), v = g.agent_prs.codex; return i > 0 && v[i] && v[i - 1] ? pct(1 - v[i] / v[i - 1]) : 'sharply'; })()} in November 2025, the same month the link vanished; we could not tell whether use fell or Codex also changed how it names branches, so treat that step with care. Many <code>codex/</code> PRs show no other evidence (Codex run locally commits as the developer), so “confirmed” is a floor for Codex; a few come from other tools reusing the prefix.` : '',
    `Text that only mentions a tool (“Gemini CLI”) is mostly discussion, not a marker, and is not used. Tools with no default marker in PRs (most local use of Copilot, Cursor’s editor, Gemini CLI, Aider) are invisible here.`,
    `Markers can be turned off: Claude Code’s footer and co-author line by a setting, branch names by renaming. So every count is a floor for what the tools wrote.`,
  ].filter(Boolean);
  box.append(el('ul', { class: 'notes' }, notes.map((n) => el('li', { html: n }))));
  return box;
}

// ----------------------------------------------------------------- survey

function renderSurvey(s, gx, pr) {
  const root = $('#survey-body');
  const models = Object.fromEntries(s.models.map((m) => [m.id, m]));
  const headSet = s.headline_set;
  const R = s.results;
  const order = (ids) => ids.sort((a, b) => (models[a].set === headSet ? 0 : 1) - (models[b].set === headSet ? 0 : 1) || models[b].released.localeCompare(models[a].released));
  const respondents = s.models.filter((m) => m.n > 0);
  const tag = (m) => (m.set === headSet ? '' : m.set === 'lineage' ? ` (${m.released.slice(0, 4)})` : '');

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
  const SAY = { name: 'Models say', color: 'var(--s7)' };
  const prG = pr?.groups || {}, AIg = prG.ai, UNg = prG.unmarked;
  const share = (obj, n) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, n ? v / n : 0]));
  const showSeries = (key, nKey) => [
    { name: `AI-marked PRs (${big(AIg[nKey])})`, color: 'var(--s1)', values: share(AIg[key], AIg[nKey]) },
    { name: `PRs with no AI marker (${big(UNg[nKey])})`, color: 'var(--gray)', values: share(UNg[key], UNg[nKey]) }];
  const prNote = pr ? `Measured on a random sample of PRs opened ${monthLong(pr.days[0].slice(0, 7))} to ${monthLong(pr.days[1].slice(0, 7))}.` : '';
  const PAIR = {
    work_kind: (r) => {
      if (!AIg?.n_classified) return null;
      const map = { "Debugging other people's code": 'Debugging / bug fix', 'Explaining code': 'Explaining code / docs' };
      const say = Object.fromEntries(Object.entries(r.overall).map(([k, v]) => [map[k] || k, v]));
      const cats = pr.kinds_order.filter((k) => (say[k] || 0) + (AIg.kinds[k] || 0) / AIg.n_classified + (UNg.kinds[k] || 0) / UNg.n_classified > 0.01);
      return { render: () => groupedBars(cats, [{ ...SAY, values: say }, ...showSeries('kinds', 'n_classified')]),
        note: `${prNote} Each PR was classified from its title, description and changed files by ${pr.model.split('/')[1]} into the survey’s options, plus kinds of PR the survey had no option for.` };
    },
    js_pm: (r) => AIg?.js_lock_prs ? { render: () => groupedBars(['pnpm', 'npm', 'Yarn', 'Bun'], [{ ...SAY, values: r.overall }, ...showSeries('js_locks', 'js_lock_prs')]),
      note: `${prNote} Package manager = the lockfile a PR changed (pnpm-lock.yaml, package-lock.json, yarn.lock, bun.lock), among PRs that changed one.` } : null,
    py_pm: (r) => AIg?.py_lock_prs ? { render: () => { const map = { pip: 'pip (requirements.txt)' }; const say = Object.fromEntries(Object.entries(r.overall).map(([k, v]) => [map[k] || k, v]));
      return groupedBars(['uv', 'Poetry', 'pip (requirements.txt)', 'Pipenv', 'PDM'], [{ ...SAY, values: say }, ...showSeries('py_locks', 'py_lock_prs')]); },
      note: `${prNote} Tool = the dependency file a PR changed (uv.lock, poetry.lock, requirements.txt, Pipfile.lock, pdm.lock), among PRs that changed one.` } : null,
    pr_size: (r) => AIg?.sizes ? { render: () => groupedBars(['Under 50 lines', '50 to 200 lines', '200 to 500 lines', 'Over 500 lines'], [{ ...SAY, values: r.overall }, ...showSeries('sizes', 'n')]),
      note: `${prNote} Size = lines added plus lines deleted. Median: ${big(AIg.median_lines)} lines for AI-marked PRs, ${big(UNg.median_lines)} for unmarked.` } : null,
    tdd: (r) => AIg?.n ? { render: () => el('div', {}, groupedBars(Object.keys(r.overall), [{ ...SAY, values: r.overall }]),
        el('p', { class: 'measured', html: `<b>Data shows:</b> ${pct(AIg.touch_tests / AIg.n)} of AI-marked PRs change a test file, against ${pct(UNg.touch_tests / UNg.n)} of PRs with no AI marker.` })),
      note: `${prNote} A PR “changes a test file” if any changed path looks like a test (tests/, __tests__/, *.test.*, *_test.go, test_*.py and similar). That says tests were touched, not that they came first.` } : null,
  };
  const qBlock = (q) => {
    const r = R[q.id]; if (!r) return null;
    const meta = `${r.n} answers`;
    if (q.type === 'pick' || q.type === 'choice' || q.type === 'multi') {
      if (!r.overall || !Object.keys(r.overall).length) return null;
      const rows = q.type === 'pick' ? topRows(r.overall, 8) : Object.entries(r.overall).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
      let sub = q.type === 'multi' ? `Share of respondents choosing each, up to ${q.max}.` : null;
      const pair = PAIR[q.id] && pr ? PAIR[q.id](r) : null;
      if (pair) sub = [sub, pair.note].filter(Boolean).join(' ');
      const vb = viewBlock(q.ask, meta, [...(pair ? [{ name: 'Say vs show', render: pair.render }] : []), { name: pair ? 'Models say' : 'All', render: () => bars(rows) }, byModelView(r), ...cohortViews(r)], sub);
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
      if (q.id === 'cutoff') {
        return viewBlock('Training cutoff each model reports', meta, [{ name: 'Table', render: () => table(['Model', 'Released', 'Says its cutoff is'],
          order(Object.keys(r.by_model)).map((id) => [models[id].name, models[id].released, [...new Set(r.by_model[id])].slice(0, 3).join(', ')])) }]);
      }
      return viewBlock(q.ask, meta, [{ name: 'Quotes', render: () => el('ul', { class: 'quotes' },
        order(Object.keys(r.by_model)).map((id) => el('li', {}, `“${r.by_model[id][0]}”`, el('cite', { text: models[id].name })))) }]);
    }
    return null;
  };

  const special = {
    languages: () => {
      const P = R._languages_pooled;
      const langPair = gx?.pooled ? (() => {
        const langs = Object.keys(gx.pooled).sort((a, b) => (P.overall[b] || 0) + gx.pooled[b].aiShare - (P.overall[a] || 0) - gx.pooled[a].aiShare).slice(0, 12);
        return { name: 'Say vs show', render: () => groupedBars(langs, [{ ...SAY, values: P.overall },
          { name: 'AI-marked PRs', color: 'var(--s1)', values: Object.fromEntries(langs.map((l) => [l, gx.pooled[l].aiShare])) },
          { name: 'PRs with no AI marker', color: 'var(--gray)', values: Object.fromEntries(langs.map((l) => [l, gx.pooled[l].unShare])) }]) };
      })() : null;
      const langBlock = viewBlock('Most popular languages', `${P.questions.length} scenarios`, [
        ...(langPair ? [langPair] : []),
        { name: langPair ? 'Models say' : 'All', render: () => bars(topRows(P.overall, 10)) },
        byModelView(P),
        ...cohortViews(P),
      ], `Models say: share of picks across every “which language would you use for…” scenario below, each model weighted equally.${langPair ? ` In PRs: share of PRs by repository language, ${gx.qLabel}, within the ${Object.keys(gx.pooled).length} languages tracked.` : ''}`);
      if (langPair) langBlock.classList.add('has-show');
      const nodes = [langBlock];
      const div = (a, b, la, lb, title, sub) => {
        const langs = new Set([...Object.keys(R[a].overall || {}), ...Object.keys(R[b].overall || {})]);
        const rows = [...langs].map((l) => ({ label: l, left: R[b].overall[l] || 0, right: R[a].overall[l] || 0 }))
          .sort((x, y) => (y.right - y.left) - (x.right - x.left)).slice(0, 12);
        return viewBlock(title, `${R[a].n} + ${R[b].n} answers`, [{ name: 'All', render: () => diverging(rows, lb, la) }, { name: `${la}: by model`, render: byModelView(R[a]).render }, { name: `${lb}: by model`, render: byModelView(R[b]).render }], sub);
      };
      nodes.push(div('lang_desired', 'lang_dreaded', 'Want to write more', 'Never again', 'Admired and dreaded', 'Which language each model most wants to write more of in 2027, and which it would most like never to write again.'));
      nodes.push(div('lang_reliable', 'lang_unreliable', 'Works first try', 'Fails first try', 'Where agents’ code works on the first try', null));
      nodes.push(el('div', { class: 'q tested' }, el('div', { class: 'q-head' }, el('h3', { text: 'Does it work on the first try? Tested' }), el('span', { class: 'q-meta', text: 'coming soon' })),
        el('p', { class: 'sub', text: 'The same coding tasks and tests in Python, Go, TypeScript, Rust, JavaScript, C++ and C, run against these models to measure how often the first attempt compiles and passes. Results will appear here beside what the models say above.' })));
      return nodes;
    },
    stack: () => {
      const sp = s.self_preference;
      const rows = order(Object.keys(sp.llm_api || {})).map((id) => [models[id].name + tag(models[id]), models[id].maker,
        sp.llm_api[id]?.top ?? '–', pct(sp.llm_api[id]?.own), sp.llm_coding[id]?.top ?? '–', pct(sp.llm_coding[id]?.own)]);
      if (!rows.length) return [];
      return [viewBlock('Do models recommend their own maker?', null, [{ name: 'Table', render: () => table(['Model', 'Maker', 'Default LLM API', 'Own maker', 'Model for a coding agent', 'Own maker'], rows, [3, 5]) }],
        'For two questions below: which model API to call in an app, and which model family should power a coding agent.')];
    },
  };
  const skip = new Set(['lang_desired', 'lang_dreaded', 'lang_reliable', 'lang_unreliable']);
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
  const APPX = new Set(Object.keys(SHORT));
  for (const id of APPX) skip.add(id);
  const topOf = (id) => Object.entries(R[id]?.overall || {}).sort((a, b) => b[1] - a[1]);

  for (const sec of s.sections) {
    const box = el('section', { id: sec.id }, el('h2', { text: sec.title }));
    if (sec.id === 'profile') {
      box.append(el('p', { class: 'sub', text: `${s.respondents} respondents from ${respondents.length} models. Each respondent is one session that filled out the whole survey.` }));
      box.append(roster(respondents, headSet));
      const tbl = table(['Model', 'Maker', 'Released', 'Respondents', ''], order(respondents.map((m) => m.id)).map((id) => {
        const m = models[id]; return [m.name, m.maker, m.released, String(m.n), el('span', { class: 'set-tag', text: m.set === headSet ? 'headline' : m.set === 'lineage' ? 'older generation' : m.set })];
      }), [3]);
      const wrap = el('div', { hidden: true }, tbl);
      const btn = el('button', { type: 'button', class: 'toggle', 'aria-expanded': 'false', text: 'Show table', onclick: () => { wrap.hidden = !wrap.hidden; btn.textContent = wrap.hidden ? 'Show table' : 'Hide table'; btn.setAttribute('aria-expanded', String(!wrap.hidden)); } });
      box.append(btn, wrap);
    }
    if (special[sec.id]) box.append(...special[sec.id]());
    if (sec.id === 'stack') {
      const ids = s.questions.filter((q) => q.section === 'stack' && APPX.has(q.id) && R[q.id]?.overall).map((q) => q.id);
      box.append(viewBlock('The default stack', `${ids.length} questions`, [
        { name: 'Top pick', render: () => bars(ids.map((id) => { const t = topOf(id)[0]; return { label: `${SHORT[id]}: ${t[0]}`, value: t[1], tip: `${esc(SHORT[id])}<br>${esc(t[0])} ${pct(t[1])}` }; }).sort((a, b) => b.value - a.value)) },
      ], 'Each bar is one question’s most-picked answer and its share. Every question, with runners-up and per-model answers, is in the appendix.'));
    }
    for (const q of s.questions.filter((q) => q.section === sec.id && !skip.has(q.id))) {
      const n = qBlock(q); if (n) box.append(n);
    }
    root.append(box);
  }

  // Appendix: one compact, expandable table per group.
  const ap = $('#appendix-body');
  if (ap) for (const [title, secId] of [['Languages', 'languages'], ['Databases, frameworks and tools', 'stack']]) {
    const qs = s.questions.filter((q) => q.section === secId && APPX.has(q.id) && R[q.id]?.overall);
    if (!qs.length) continue;
    ap.append(el('h3', { class: 'appx-h', text: title }));
    const list = el('div', { class: 'appx' });
    for (const q of qs) {
      const t = topOf(q.id), r = R[q.id];
      list.append(el('details', { id: `q-${q.id}` },
        el('summary', {}, el('span', { class: 'appx-l', text: SHORT[q.id] }), ...[0, 1, 2].map((k) => el('span', { class: `appx-c${k ? '' : ' first'}`, text: t[k] ? `${t[k][0]} ${pct(t[k][1])}` : '' }))),
        el('div', { class: 'appx-body' }, el('p', { class: 'sub', text: `${q.ask} (${r.n} answers)` }), bars(topRows(r.overall, 8)), byModelView(r).render())));
    }
    ap.append(list);
  }
}

// --------------------------------------------------------- key results

// Hero art: one isometric bar per month of PRs with an AI-tool marker, rising toward the viewer.
function drawHero(g, s) {
  const svg = $('#hero-art'); if (!svg || !g) return;
  const ms = g.months, tot = ms.map((_, i) => Object.keys(g.agents).reduce((a, k) => a + (g.agent_prs[k][i] || 0), 0));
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
  if (n) $('#hero-cap').textContent = `What ${n} AI models say about how they code, and what their pull requests on GitHub actually show.`;
}

function renderKey(g, s, gx) {
  const out = [];
  // Each result is skipped if its numbers are missing (e.g. mid-collection).
  const add = (f) => { try { const t = f(); if (t && !/NaN|undefined|Infinity|–/.test(t)) out.push(t); } catch { /* skip */ } };
  const last = g.months.length - 1, M = monthLong(g.months[last]);
  const agents = Object.keys(g.agents);
  if (gx) {
    const share = gx.share[last];
    const first = gx.share.findIndex((v) => v > 0.001);
    add(() => `<b>${pct(share, 1)}</b> of pull requests opened on GitHub in ${M} carried an AI-tool marker (${big(gx.agentTotal[last])} of ${big(g.all_prs[last])}), up from ${pct(gx.share[first], 1)} in ${monthLong(g.months[first])}. That is a lower bound: tools whose markers are off or absent leave no trace.`);
    const lead = agents.map((a) => [a, g.agent_prs[a][last] || 0]).sort((a, b) => b[1] - a[1]);
    const T = gx.agentTotal[last], top3 = lead.slice(0, 3), sh = (i) => pct1(top3[i][1] / T);
    add(() => `Claude Code marks every PR it writes unless the user turns that off; most other tools mark only their cloud agents. With that skew, <b>${g.agents[top3[0][0]].name}</b> carries ${sh(0)} of marked PRs, then ${g.agents[top3[1][0]].name} (${sh(1)}) and ${g.agents[top3[2][0]].name} (${sh(2)}).`);
    const r = gx.ranked.filter((x) => x.ai >= gx.MIN_AI);
    if (r.length > 3) add(() => `Compared with PRs that carry no AI marker, AI-marked PRs over-write <b>${r[0].l}</b> (${r[0].idx.toFixed(1)}×) and ${r[1].l} (${r[1].idx.toFixed(1)}×), and under-write <b>${r.at(-1).l}</b> (${r.at(-1).idx.toFixed(1)}×), by repo language, ${gx.qLabel}.`);
  }
  if (s && s.respondents) {
    const P = s.results._languages_pooled.overall, top = Object.entries(P).sort((a, b) => b[1] - a[1]);
    add(() => `Asked which language they would use across ${s.results._languages_pooled.questions.length} scenarios, models picked <b>${top[0][0]}</b> most (${pct(top[0][1])}), then ${top[1][0]} (${pct(top[1][1])}) and ${top[2][0]} (${pct(top[2][1])}).`);
    const R = s.results;
    const topOf = (id) => Object.entries(R[id]?.overall || {}).sort((a, b) => b[1] - a[1])[0];
    // Rust: the language models most want to write vs. what they recommend for a team.
    const want = topOf('lang_desired'), rg = R.rust_or_go?.overall;
    if (want && rg) add(() => `<b>${want[0]}</b> is the language models most want to write more of (${pct(want[1])}), but asked Rust or Go for a team’s new backend, ${pct(rg.Go || 0)} pick Go.`);
    // Newer vs older models: the language whose share of picks moved most between the first and last cohort.
    const coh = R._languages_pooled.by_cohort || {}, cs = Object.keys(coh).sort();
    if (cs.length > 1) {
      const a0 = coh[cs[0]], a1 = coh[cs.at(-1)];
      const moves = [...new Set([...Object.keys(a0), ...Object.keys(a1)])].map((l) => [l, (a1[l] || 0) - (a0[l] || 0)]).sort((x, y) => y[1] - x[1]);
      const up = moves[0], down = moves.at(-1);
      add(() => `Newer models pick <b>${up[0]}</b> more: ${pct(coh[cs[0]][up[0]] || 0)} of picks from ${cs[0]} models, ${pct(coh[cs.at(-1)][up[0]] || 0)} from ${cs.at(-1)} models. ${down[0]} fell most (${pct(coh[cs[0]][down[0]] || 0)} to ${pct(coh[cs.at(-1)][down[0]] || 0)}).`);
    }
    // Self-preference: which makers' models name their own maker's API.
    const M = Object.fromEntries(s.models.map((m) => [m.id, m]));
    const own = {};
    for (const [id, r] of Object.entries(s.self_preference?.llm_api || {})) { if (M[id].set === 'pilot') continue; (own[M[id].maker] ||= []).push(r.own); }
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const loyal = Object.entries(own).filter(([, xs]) => avg(xs) >= 0.75).map(([k]) => k);
    const others = Object.entries(own).filter(([, xs]) => avg(xs) < 0.25).map(([k]) => k);
    const share = (ks) => avg(ks.flatMap((k) => own[k]));
    if (loyal.length && others.length) add(() => `Asked which model API to call in an app, ${loyal.join(' and ')} models named their own maker in <b>${pct(share(loyal))}</b> of answers. Models from the other ${others.length} labs (${others.join(', ')}) named their own in ${pct(share(others))}.`);
    // Questions where the headline models agree almost completely.
    const unanimous = s.questions.filter((q) => q.section === 'stack' && q.type === 'pick').map((q) => [q, topOf(q.id)]).filter(([, t]) => t && t[1] >= 0.97).map(([, t]) => t[0]);
    if (unanimous.length >= 3) add(() => `Near-unanimous defaults (97% or more): ${unanimous.join(', ')}.`);
  }
  $('#key-list').innerHTML = out.map((x) => `<li>${x}</li>`).join('');
}

function renderMethod(g, s) {
  const pilot = s && s.headline_set === 'pilot';
  $('#method-body').innerHTML = `
    <p>The survey has two halves: what agents <i>say</i> they would use, from a questionnaire, and what they <i>ship</i>, from GitHub.</p>
    <p><b>Questionnaire.</b> Each respondent is one model session that answers all ${s ? (s.questions_asked || s.questions.length) : ''} questions in one go, the way a developer fills out Stack Overflow’s survey. Models are asked to answer as themselves and to pick rather than hedge. Free-text picks are normalized to one name (“Postgres” and “PostgreSQL” count together). Headline numbers average each model’s answer shares, so every model counts once however many respondents it has. ${s?.dropped?.length ? `${s.dropped.length === 1 ? 'One question is' : `${s.dropped.length} questions are`} left off this page (which coding agent product does the best work, and each model’s training cutoff); their answers are in the raw data. ` : ''}Older model generations are asked the same questions and shown only in the “by model generation” views, as a stand-in for a year-over-year trend.
    ${pilot ? `<b>This is a pilot:</b> the ${s.respondents} respondents so far are Claude models answering as Claude Code subagents. The full panel (${s.models.filter((m) => m.set !== 'pilot').length} models from ${new Set(s.models.filter((m) => m.set !== 'pilot').map((m) => m.maker)).size} labs, through OpenRouter) is ready to run and will replace these numbers.` : ''}</p>
    <p><b>GitHub.</b> Counts come from GitHub’s search API. A PR counts for an agent if its body says “Generated with Claude Code”, comes from a <code>codex/…</code> branch (Codex’s default; the check is described under the first GitHub chart), or was opened by the GitHub app for Copilot’s coding agent, Devin or Cursor (shown as Copilot, Devin and Cursor). A PR’s language is its repository’s main language. Agents used without a fingerprint (most local use of Cursor, Copilot, Gemini CLI, Aider and others) are invisible here, so every agent number is a floor, except Codex’s, which a branch name can also overcount. Collected ${g?.collected || ''}.</p>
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
  const [g, s, pr, ex] = await Promise.all([get('github.json'), get('survey.json'), get('prs.json'), get('exhaust.json')]);
  let gx = null;
  if (g) gx = renderGithub(g); else $('#github').remove();
  if (ex) renderExhaust(ex, g); else $('#exhaust').remove();
  if (s) renderSurvey(s, gx, pr);
  renderKey(g, s, gx);
  renderMethod(g, s);
  drawHero(g, s);
  const totalAgentPRs = gx ? gx.agentTotal.reduce((a, b) => a + b, 0) : 0;
  $('#lede').textContent = [
    s ? `${s.respondents} AI coding agents${s.headline_set === 'pilot' ? ' (pilot)' : ''} from ${s.models.filter((m) => m.n).length} models answered ${s.questions_asked || s.questions.length} questions about what they use and how they work.` : '',
    g ? `Next to their answers: what ${big(totalAgentPRs)} GitHub pull requests with an AI-tool marker, opened since ${monthLong(g.months[0])}, actually show.` : '',
  ].join(' ');
  renderToc();
  if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t?.tagName === 'DETAILS') t.open = true; t?.scrollIntoView(); }
})();
