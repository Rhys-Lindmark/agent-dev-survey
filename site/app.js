// Agent Developer Survey 2027. Renders site/data/github.json and site/data/survey.json.
// No dependencies. The page works at ai.rhyslindmark.com/ai-dev-survey-2027 and on its own Worker.
'use strict';

const MOUNT = '/ai-dev-survey-2027';
const BASE = location.pathname.startsWith(MOUNT) ? MOUNT + '/' : '/';
const SLOTS = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];
const AGENT_SLOT = { claude: 0, codex: 1, copilot: 2, devin: 3, jules: 4, cursor: 5 };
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
function lineChart(container, { labels, series, fmt = big, height = 260, tipLabels }) {
  const draw = () => {
    container.innerHTML = '';
    const W = Math.max(300, container.clientWidth);
    const endLabels = series.length <= 6;
    const M = { l: 48, r: endLabels ? 128 : 12, t: 10, b: 26 };
    const w = W - M.l - M.r, h = height - M.t - M.b;
    const all = series.flatMap((s) => s.values).filter((v) => v != null);
    const top = niceMax(Math.max(...all, 1e-9));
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
  // After a fingerprint break the counts measure a template change, not usage: drop them.
  for (const a of agents) {
    const b = g.agents[a].break;
    if (b) g.agent_prs[a] = g.agent_prs[a].map((v, i) => (ms[i] > b ? null : v));
  }
  const agentTotal = ms.map((_, i) => agents.reduce((s, a) => s + (g.agent_prs[a][i] || 0), 0));
  const breakNote = agents.filter((a) => g.agents[a].break).map((a) => `${g.agents[a].name}’s line ends in ${monthLong(g.agents[a].break)}: after that its PRs stopped carrying the fingerprint (checked by reading sampled PRs).`).join(' ');

  // 1. Volume by agent
  root.append(viewBlock('Agent pull requests per month', `GitHub search, ${monthLong(ms[0])} to ${monthLong(ms[last])}`, [
    { name: 'Count', render: () => { const w = el('div'), c1 = el('div', { class: 'chart' }); w.append(legend(agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]) }))), c1); setTimeout(() => lineChart(c1, { labels: ms, series: agents.map((a) => ({ name: g.agents[a].name, color: color(AGENT_SLOT[a]), values: g.agent_prs[a] })) })); return w; } },
    { name: 'Share of all PRs', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, fmt: (v) => pct(v, v < 0.1 ? 1 : 0), series: [{ name: 'All agents', color: color(0), values: agentTotal.map((v, i) => v / g.all_prs[i]) }] })); return c; } },
    { name: 'All PRs on GitHub', render: () => { const c = el('div', { class: 'chart' }); setTimeout(() => lineChart(c, { labels: ms, series: [{ name: 'All PRs', color: 'var(--gray)', values: g.all_prs }, { name: 'Agent PRs', color: color(0), values: agentTotal }] })); return c; } },
    { name: 'Table', render: () => table(['Month', ...agents.map((a) => g.agents[a].name), 'All PRs'], ms.map((m, i) => [monthLong(m), ...agents.map((a) => big(g.agent_prs[a][i])), big(g.all_prs[i])]).reverse(), agents.map((_, i) => i + 1).concat(agents.length + 1)) },
  ], `${breakNote} ${fingerprintNote(g)}`));

  // 2. Is X getting more used? Agent share of each language's PRs, over time.
  const lms = g.lang_months;
  const pen = (l) => g.lang_claude[l].map((v, i) => (v != null && g.lang_all[l][i] ? v / g.lang_all[l][i] : null));
  const mixOf = (src, i) => { const tot = g.langs.reduce((s, l) => s + (src[l][i] || 0), 0); return Object.fromEntries(g.langs.map((l) => [l, (src[l][i] || 0) / tot])); };
  const picked = ['Rust', 'Go', 'TypeScript', 'Python'];
  const slotOf = Object.fromEntries(picked.map((l, i) => [l, i]));
  const penBlock = () => {
    const w = el('div');
    const chart = el('div', { class: 'chart' });
    const chips = el('div', { class: 'controls' }, 'Compare:');
    const redraw = () => lineChart(chart, { labels: lms, fmt: (v) => pct(v, v < 0.1 ? 1 : 0), series: picked.map((l) => ({ name: l, color: color(slotOf[l]), values: pen(l) })) });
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
      slotOf[l] = [0, 1, 2, 3, 4, 5].find((s) => !used.has(s));
      picked.push(l); drawChips(); redraw();
    });
    chips.append(sel); drawChips();
    w.append(chips, chart);
    setTimeout(redraw);
    return w;
  };
  const iL = lms.length - 1;
  const mixNow = mixOf(g.lang_claude, iL), mixAll = mixOf(g.lang_all, iL), mixThen = mixOf(g.lang_claude, 0);
  root.append(viewBlock('Is Rust getting more used? Agent share of each language’s pull requests', `Claude Code PRs ÷ all PRs, by repo language`, [
    { name: 'Over time', render: penBlock },
    { name: `Ranked, ${monthLong(lms[iL])}`, render: () => bars(g.langs.map((l) => ({ label: l, value: pen(l)[iL] ?? 0, tip: `${big(g.lang_claude[l][iL])} of ${big(g.lang_all[l][iL])} PRs` })).sort((a, b) => b.value - a.value), { fmt: pct1 }) },
    { name: 'Language mix', render: () => {
      const rows = g.langs.map((l) => ({ l, now: mixNow[l], all: mixAll[l], then: mixThen[l] })).sort((a, b) => b.now - a.now);
      return el('div', {},
        el('p', { class: 'sub', text: `Share of Claude Code PRs in each language, compared with all PRs. Over 1.0× means agents write that language more than people do.` }),
        table(['Language', `Agent PRs, ${monthLong(lms[0])}`, `Agent PRs, ${monthLong(lms[iL])}`, `All PRs, ${monthLong(lms[iL])}`, 'Agent vs all'],
          rows.map((r) => [r.l, pct1(r.then), pct1(r.now), pct1(r.all), `${(r.now / r.all).toFixed(2)}×`]), [1, 2, 3, 4]));
    } },
  ], `Of all pull requests opened in repositories of each language, the share that say they were generated with Claude Code. Claude Code is used here because it opened ${pct(g.agent_prs.claude[last] / agentTotal[last])} of fingerprinted agent PRs in ${monthLong(ms[last])}; the other agents are compared below.`));

  // 3. Which languages each agent writes
  root.append(viewBlock(`Languages by agent, ${monthLong(ms[last])}`, 'share of each agent’s PRs in these 18 languages', [
    { name: 'Small multiples', render: () => el('div', { class: 'multiples' }, agents.map((a) => {
      const src = g.lang_by_agent_last[a]; const tot = g.langs.reduce((s, l) => s + (src[l] || 0), 0);
      if (!tot || (g.agents[a].break && g.agents[a].break < ms[last])) return null; // fingerprint gone
      return el('div', {}, el('h4', { text: `${g.agents[a].name} (${big(tot)})` }), bars(topRows(Object.fromEntries(g.langs.map((l) => [l, (src[l] || 0) / tot])), 6)));
    })) },
    { name: 'Table', render: () => table(['Language', ...agents.map((a) => g.agents[a].name)], g.langs.map((l) => [l, ...agents.map((a) => big(g.lang_by_agent_last[a][l]))]), agents.map((_, i) => i + 1)) },
  ]));

  // 4. Merge rate
  const mm = g.merge_month;
  const mrows = [...agents, 'all'].map((a) => {
    const m = g.merge[a]; if (!m || !m.total) return null;
    const decided = m.total - (m.open || 0);
    return { a, name: a === 'all' ? 'All PRs on GitHub' : g.agents[a].name, merged: m.merged / m.total, total: m.total, open: (m.open || 0) / m.total, mergedOfDecided: decided ? m.merged / decided : null };
  }).filter(Boolean);
  root.append(viewBlock(`How many agent PRs get merged`, `PRs opened in ${monthLong(mm)}`, [
    { name: 'Merged', render: () => bars(mrows.map((r) => ({ label: r.name, value: r.merged, other: r.a === 'all', tip: `${pct(r.merged)} merged, ${pct(r.open)} still open, of ${big(r.total)}` }))) },
    { name: 'Table', render: () => table(['', 'PRs', 'Merged', 'Still open', 'Merged of closed'], mrows.map((r) => [r.name, big(r.total), pct(r.merged), pct(r.open), pct(r.mergedOfDecided)]), [1, 2, 3, 4]) },
  ], 'Many fingerprinted PRs are opened and merged by one person in their own repository, so a high rate partly measures solo use, not review.'));

  // 5. Agent context files
  const cf = Object.entries(g.config_files || {}).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
  if (cf.length) root.append(viewBlock('Instruction files for agents in public repos', 'GitHub code search, files', [
    { name: 'Files', render: () => bars(cf.map(([k, v]) => ({ label: k, value: v })), { fmt: big }) },
    { name: 'Query', render: () => table(['File', 'Search', 'Files'], cf.map(([k, v]) => [k, el('code', { text: g.config_queries[k] }), big(v)]), [2]) },
  ], 'Code search counts are approximate and include forks and copies.'));

  return { agentTotal, pen, mixNow, mixAll, mixThen, lms, iL };
}

// ----------------------------------------------------------------- survey

function renderSurvey(s) {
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

  const qBlock = (q) => {
    const r = R[q.id]; if (!r) return null;
    const meta = `${r.n} answers`;
    if (q.type === 'pick' || q.type === 'choice' || q.type === 'multi') {
      if (!r.overall || !Object.keys(r.overall).length) return null;
      const rows = q.type === 'pick' ? topRows(r.overall, 8) : Object.entries(r.overall).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
      const sub = q.type === 'multi' ? `Share of respondents choosing each, up to ${q.max}.` : null;
      return viewBlock(q.ask, meta, [{ name: 'All', render: () => bars(rows) }, byModelView(r), ...cohortViews(r)], sub);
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
      const nodes = [viewBlock('Most popular languages', `${P.questions.length} scenarios`, [
        { name: 'All', render: () => bars(topRows(P.overall, 10)) },
        byModelView(P),
        ...cohortViews(P),
      ], 'Share of picks across every “which language would you use for…” scenario below, each model weighted equally.')];
      const div = (a, b, la, lb, title, sub) => {
        const langs = new Set([...Object.keys(R[a].overall || {}), ...Object.keys(R[b].overall || {})]);
        const rows = [...langs].map((l) => ({ label: l, left: R[b].overall[l] || 0, right: R[a].overall[l] || 0 }))
          .sort((x, y) => (y.right - y.left) - (x.right - x.left)).slice(0, 12);
        return viewBlock(title, `${R[a].n} + ${R[b].n} answers`, [{ name: 'All', render: () => diverging(rows, lb, la) }, { name: `${la}: by model`, render: byModelView(R[a]).render }, { name: `${lb}: by model`, render: byModelView(R[b]).render }], sub);
      };
      nodes.push(div('lang_desired', 'lang_dreaded', 'Want to write more', 'Never again', 'Admired and dreaded', 'Which language each model most wants to write more of in 2027, and which it would most like never to write again.'));
      nodes.push(div('lang_reliable', 'lang_unreliable', 'Works first try', 'Fails first try', 'Where agents’ code works on the first try', null));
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

  for (const sec of s.sections) {
    const box = el('section', { id: sec.id }, el('h2', { text: sec.title }));
    if (sec.id === 'profile') {
      box.append(el('p', { class: 'sub', text: `${s.respondents} respondents from ${respondents.length} models. Each respondent is one session that filled out the whole survey.` }));
      box.append(table(['Model', 'Maker', 'Released', 'Respondents', ''], order(respondents.map((m) => m.id)).map((id) => {
        const m = models[id]; return [m.name, m.maker, m.released, String(m.n), el('span', { class: 'set-tag', text: m.set === headSet ? 'headline' : m.set === 'lineage' ? 'older generation' : m.set })];
      }), [3]));
    }
    if (special[sec.id]) box.append(...special[sec.id]());
    for (const q of s.questions.filter((q) => q.section === sec.id && !skip.has(q.id))) {
      const n = qBlock(q); if (n) box.append(n);
    }
    root.append(box);
  }
}

// --------------------------------------------------------- key results

// How the Codex and Copilot fingerprints were checked, from github.json's validation block.
function fingerprintNote(g) {
  const v = g.validation || {}, c = v.codex, cp = v.copilot, out = [];
  if (c) out.push(`Codex is counted by its branch names: it opens pull requests from <code>codex/…</code> branches by default. Its earlier fingerprint, a chatgpt.com/codex/tasks link in the PR body, disappeared after October 2025. That month the two agreed: ${pct(c.both / c.task_link)} of PRs with the link came from <code>codex/</code> branches, and ${pct(c.both / c.branch)} of <code>codex/</code> PRs had the link. In a hand-check of ${c.sample} <code>codex/</code> PRs from ${monthLong(c.sample_month)}, ${c.confirmed} were confirmed Codex (opened through OpenAI’s Codex GitHub app, or committed by Codex), ${c.consistent} looked like local Codex use (the developer’s own commits, no other agent’s marker) and ${c.other_tool} came from other tools reusing the prefix. So between ${pct(c.confirmed / c.sample)} and ${pct((c.confirmed + c.consistent) / c.sample)} of the Codex count is likely Codex. PRs that also carry Claude Code’s footer are left out.`);
  if (g.agent_prs.jules) out.push(`Jules’s fall from ${big(g.agent_prs.jules[g.months.indexOf('2026-01')])} to ${big(g.agent_prs.jules[g.months.indexOf('2026-02')])} PRs between January and February 2026 is not verified either way: it may be a change in how Jules marks its PRs.`);
  if (cp) { const b = cp.branch_vs_app, last = Object.keys(b).at(-1), prev = Object.keys(b).at(-2);
    out.push(`Copilot’s decline after March 2026 is real, not a fingerprint gap: through ${monthLong(prev)} its <code>copilot/</code> branches and its GitHub app agree within ${pct(Math.max(...Object.keys(b).slice(0, -1).map((k) => 1 - b[k][1] / b[k][0])))}. In ${monthLong(last)} about ${big(b[last][0] - b[last][1])} <code>copilot/</code> PRs did not come through its app, so its ${monthLong(last)} count may be low.`); }
  return out.join(' ');
}

function renderKey(g, s, gx) {
  const out = [];
  // Each result is skipped if its numbers are missing (e.g. mid-collection).
  const add = (f) => { try { const t = f(); if (t && !/NaN|undefined|Infinity|–/.test(t)) out.push(t); } catch { /* skip */ } };
  const last = g.months.length - 1, M = monthLong(g.months[last]);
  const agents = Object.keys(g.agents);
  if (gx) {
    const share = gx.agentTotal[last] / g.all_prs[last];
    const first = gx.agentTotal.findIndex((v, i) => v / g.all_prs[i] > 0.001);
    add(() => `<b>${pct(share, 1)}</b> of pull requests opened on GitHub in ${M} carried a coding agent’s fingerprint (${big(gx.agentTotal[last])} of ${big(g.all_prs[last])})${first >= 0 ? `, up from ${pct(gx.agentTotal[first] / g.all_prs[first], 1)} in ${monthLong(g.months[first])}` : ''}.`);
    const lead = agents.map((a) => [a, g.agent_prs[a][last] || 0]).sort((a, b) => b[1] - a[1]);
    const top3 = lead.slice(0, 3), sh = (i) => pct1(top3[i][1] / gx.agentTotal[last]);
    add(() => `Of the pull requests with an agent fingerprint, <b>${g.agents[top3[0][0]].name}</b> opened ${sh(0)}, then ${g.agents[top3[1][0]].name} (${sh(1)}) and ${g.agents[top3[2][0]].name} (${sh(2)}).${(() => { const c = g.validation?.codex, cx = g.agent_prs.codex?.[last]; if (!c || !cx || !top3.some(([a]) => a === 'codex')) return '';
      const at = (p) => pct(cx * p / (gx.agentTotal[last] - cx * (1 - p)));
      return ` Codex is counted by its <code>codex/</code> branch names; a hand-check found ${pct(c.confirmed / c.sample)}–${pct((c.confirmed + c.consistent) / c.sample)} of those PRs are Codex, which puts its true share at about ${at(c.confirmed / c.sample)}–${at((c.confirmed + c.consistent) / c.sample)}.`; })()} Agents used without a fingerprint are not counted at all.`);
    const rp = gx.pen('Rust');
    // Compare with the same month a year earlier when the series reaches back that far.
    const [y, mo] = gx.lms[gx.iL].split('-');
    const ago = Math.max(0, gx.lms.indexOf(`${+y - 1}-${mo}`));
    add(() => `<b>Rust:</b> ${pct1(rp[gx.iL])} of PRs in Rust repos said they were generated with Claude Code in ${monthLong(gx.lms[gx.iL])}, against ${pct1(rp[ago])} in ${monthLong(gx.lms[ago])}. Rust is ${pct1(gx.mixNow.Rust)} of Claude Code PRs and ${pct1(gx.mixAll.Rust)} of all PRs (${(gx.mixNow.Rust / gx.mixAll.Rust).toFixed(1)}×).`);
    const over = g.langs.map((l) => [l, gx.mixNow[l] / gx.mixAll[l]]).filter(([l, v]) => gx.mixAll[l] > 0.005 && isFinite(v)).sort((a, b) => b[1] - a[1]);
    if (over.length > 2) add(() => `Claude Code over-writes <b>${over[0][0]}</b> (${over[0][1].toFixed(1)}× its share of all PRs) and ${over[1][0]} (${over[1][1].toFixed(1)}×), and under-writes <b>${over.at(-1)[0]}</b> (${over.at(-1)[1].toFixed(1)}×).`);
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
    <p><b>Questionnaire.</b> Each respondent is one model session that answers all ${s ? s.questions.length : ''} questions in one go, the way a developer fills out Stack Overflow’s survey. Models are asked to answer as themselves and to pick rather than hedge. Free-text picks are normalized to one name (“Postgres” and “PostgreSQL” count together). Headline numbers average each model’s answer shares, so every model counts once however many respondents it has. Older model generations are asked the same questions and shown only in the “by model generation” views, as a stand-in for a year-over-year trend.
    ${pilot ? `<b>This is a pilot:</b> the ${s.respondents} respondents so far are Claude models answering as Claude Code subagents. The full panel (${s.models.filter((m) => m.set !== 'pilot').length} models from ${new Set(s.models.filter((m) => m.set !== 'pilot').map((m) => m.maker)).size} labs, through OpenRouter) is ready to run and will replace these numbers.` : ''}</p>
    <p><b>GitHub.</b> Counts come from GitHub’s search API. A PR counts for an agent if its body says “Generated with Claude Code”, comes from a <code>codex/…</code> branch (Codex’s default; the check is described under the first GitHub chart), or was opened by the GitHub app for Copilot’s coding agent, Devin, Jules or Cursor. A PR’s language is its repository’s main language. Agents used without a fingerprint (most local use of Cursor, Copilot, Gemini CLI, Aider and others) are invisible here, so every agent number is a floor, except Codex’s, which a branch name can also overcount. Collected ${g?.collected || ''}.</p>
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
  const [g, s] = await Promise.all([get('github.json'), get('survey.json')]);
  let gx = null;
  if (g) gx = renderGithub(g); else $('#github').remove();
  if (s) renderSurvey(s);
  renderKey(g, s, gx);
  renderMethod(g, s);
  const totalAgentPRs = gx ? gx.agentTotal.reduce((a, b) => a + b, 0) : 0;
  $('#lede').textContent = [
    s ? `${s.respondents} AI coding agents${s.headline_set === 'pilot' ? ' (pilot)' : ''} from ${s.models.filter((m) => m.n).length} models answered ${s.questions.length} questions about what they use and how they work.` : '',
    g ? `Plus ${big(totalAgentPRs)} pull requests they opened on GitHub since ${monthLong(g.months[0])}.` : '',
  ].join(' ');
  renderToc();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
