/* Milaan GST — views: dashboard (the period at a glance) and plans. */
(function (root) {
  'use strict';
  const G = root.GST;
  const UI = G.ui, S = G.state;
  const { esc, money, int, pct, MONTHS } = G;
  const { $, $$, vhead, bizbar, nm, taxOf, tbl } = UI;

  // the line icons are drawn once, in the sidebar; cards reuse them
  const icon = (route) => { const s = document.querySelector('.rail a[href="#' + route + '"] svg'); return s ? s.outerHTML : ''; };
  const ST_ICON = {
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5"/></svg>',
    bad: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v5.5M8 12.2h.01"/></svg>',
    warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v5.5M8 12.2h.01"/></svg>',
    todo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8h7"/></svg>'
  };
  const ST_WORD = { ok: 'Done', bad: 'Needs a fix', warn: 'Check', todo: 'Not started' };
  const ARROW = {
    up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3.5M3.5 8L8 3.5 12.5 8"/></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v9.5M3.5 8L8 12.5 12.5 8"/></svg>'
  };
  const plural = (n, one, many) => int(n) + ' ' + (n === 1 ? one : many || one + 's');
  const tipAttrs = (lines) => { const t = lines.filter(Boolean).join('\n'); return ' tabindex="-1" data-tip="' + esc(t) + '" aria-label="' + esc(t.replace(/\n/g, ', ')) + '"'; };
  const sumOf = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const rupees = (...v) => v.reduce((a, x) => a + Math.round(x || 0), 0);

  /* ---------- tooltip: one element, filled with text only ---------- */
  let tipEl = null;
  function tipShow(target) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('aria-hidden', 'true'); tipEl.hidden = true; document.body.appendChild(tipEl); }
    tipEl.textContent = target.getAttribute('data-tip');
    tipEl.hidden = false;
    const r = target.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 8;
    if (y < 8) y = r.bottom + 8;
    x = Math.max(8, Math.min(x, document.documentElement.clientWidth - w - 8));
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }
  function tipHide() { if (tipEl) tipEl.hidden = true; }
  document.addEventListener('mouseover', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tipShow(t); });
  document.addEventListener('mouseout', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t && !t.contains(e.relatedTarget)) tipHide(); });
  document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tipShow(t); else tipHide(); });
  document.addEventListener('focusout', tipHide);
  window.addEventListener('scroll', tipHide, { passive: true });
  window.addEventListener('hashchange', tipHide);

  /* ---------- chart pieces ---------- */
  // a chart card: title, note, the chart and its table twin behind a toggle
  function card(title, note, chart, table, cls) {
    return '<section class="dcard' + (cls ? ' ' + cls : '') + '"><div class="dhead"><div><h3>' + esc(title) + '</h3>' + (note ? '<p>' + note + '</p>' : '') + '</div>' +
      (table ? '<button type="button" class="vt" data-vt aria-pressed="false">Table</button>' : '') + '</div>' +
      '<div class="vz">' + chart + '</div>' + (table ? '<div class="vtab" hidden>' + table + '</div>' : '') + '</section>';
  }
  // ranked bars, one hue, value at the tip
  function rbars(items) {
    const max = Math.max(1e-9, ...items.map((x) => Math.abs(x.value)));
    return '<div class="rbars" role="list">' + items.map((x) => '<div class="rbar' + (x.other ? ' other' : '') + '" role="listitem"' + tipAttrs(x.tip) + '><span class="rl">' + esc(x.label) + '</span><span class="rt"><i style="--w:' + (Math.abs(x.value) / max).toFixed(4) + (x.value < 0 ? ';background:var(--bad)' : '') + '"></i><em>' + G.short(x.value) + '</em></span></div>').join('') + '</div>';
  }
  // round an axis maximum up to 1, 2, 2.5 or 5 times a power of ten
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v - 1e-9) return m * p;
    return 10 * p;
  }
  function tickFmt(v) {
    const t = (x, d) => String(+x.toFixed(d));
    if (v >= 1e7) return '₹' + t(v / 1e7, 2) + ' Cr';
    if (v >= 1e5) return '₹' + t(v / 1e5, 2) + ' L';
    if (v >= 1e3) return '₹' + t(v / 1e3, 1) + 'K';
    return '₹' + int(v);
  }
  // columns over time, one hue; only the highest is labelled on its cap
  function vcols(points) {
    const top = niceMax(Math.max(0, ...points.map((x) => x.value)));
    let best = -1, bv = -Infinity;
    points.forEach((x, i) => { if (x.value > bv) { bv = x.value; best = i; } });
    return '<div class="vchart"><div class="vgrid" aria-hidden="true">' +
      [1, 0.5, 0].map((y) => '<span' + (y === 0 ? ' class="base"' : '') + ' style="--y:' + y + '"><em>' + (y === 0 ? '0' : tickFmt(top * y)) + '</em></span>').join('') + '</div>' +
      '<div class="vcols" role="list">' + points.map((x, i) => '<div class="vcol" role="listitem"' + tipAttrs(x.tip) + '><span class="vs">' + (i === best && x.value > 0 ? '<em>' + G.short(x.value) + '</em>' : '') +
        '<i class="vb" style="--h:' + Math.max(0, x.value / top).toFixed(4) + '"></i></span><span class="vl">' + esc(x.axis || '') + '</span></div>').join('') + '</div></div>';
  }

  /* ---------- the figures of the period ---------- */
  function tcsNow(res, p) { return S.tcsRows && res && p ? G.reco.tcsReco(res, S.tcsRows, p) : null; }
  function g3Now(res, p, tr) {
    const st = S.g3b || { itc: { i: 0, c: 0, s: 0, cs: 0 }, tcs: null, filing: '' };
    const tcs = st.tcs || (tr ? { i: tr.credit.i, c: tr.credit.c, s: tr.credit.s } : { i: 0, c: 0, s: 0 });
    const filing = st.filing ? G.parseDate(st.filing) : null;
    const r = G.reco.gstr3b(Object.assign({}, res, { profile: Object.assign({}, res.profile, { slab: p.slab || 'a' }) }), st.itc, tcs, filing);
    const cash = r.cash.i + r.cash.c + r.cash.s + r.cash.cs;
    const itcUsed = Object.values(r.setoff.use).reduce((a, x) => a + x, 0);
    const tcsUsed = (r.setoff.cash.i - r.cash.i) + (r.setoff.cash.c - r.cash.c) + (r.setoff.cash.s - r.cash.s);
    return { total: rupees(r.cash.i, r.cash.c, r.cash.s, r.cash.cs, r.interest, r.lateFee), cash, itcUsed, tcsUsed, days: r.days, itcIn: st.itc.i + st.itc.c + st.itc.s + st.itc.cs };
  }
  function itcNow() {
    if (!S.itcBooks || !S.itcTwoB) return null;
    return S.itcLast || G.reco.itcReco(S.itcBooks, S.itcTwoB, S.itcOpt || { tol: 10, days: 5 });
  }
  function payNow(res) { return S.payFiles ? G.reco.payReco(res, S.payFiles, {}) : null; }
  function dueLine(name, what, d) {
    const left = G.daysBetween(G.todayLocal(), d);
    const txt = left > 1 ? 'in ' + left + ' days' : left === 1 ? 'tomorrow' : left === 0 ? 'today' : plural(-left, 'day') + ' late';
    return '<div class="due"><div class="cal" aria-hidden="true"><small>' + MONTHS[d.m - 1].slice(0, 3) + '</small><b>' + d.d + '</b></div>' +
      '<div><b>' + esc(name) + '</b><span>' + esc(what) + '<span class="sr"> · due ' + G.fmtDate(d) + '</span></span></div><span class="left' + (left < 0 ? ' late' : left <= 5 ? ' soon' : '') + '">' + txt + '</span></div>';
  }
  function duesCard(p) {
    const due = G.reco.dueDates(p);
    return '<section class="dcard"><div class="dhead"><div><h3>Due dates</h3><p>For ' + esc(UI.periodLabel(p.m, p.y, p.freq)) + (p.freq === 'Q' ? ', quarterly filer' : ', monthly filer') + '</p></div><a class="vt" href="#due-dates">All dates</a></div>' +
      '<div class="dues">' + dueLine('GSTR-1', 'Outward supplies', due.gstr1) + dueLine('GSTR-3B', 'Summary return and payment', due.gstr3b) + '</div></section>';
  }
  function quick(list, title, note, wide) {
    return '<section class="dcard' + (wide ? ' wide' : '') + '">' + (title ? '<div class="dhead"><div><h3>' + esc(title) + '</h3>' + (note ? '<p>' + esc(note) + '</p>' : '') + '</div></div>' : '') +
      '<div class="qgrid">' + list.map(([r, t]) => '<a class="qa-btn" href="#' + r + '">' + icon(r) + '<span>' + esc(t) + '</span></a>').join('') + '</div></section>';
  }

  /* ---------- dashboard ---------- */
  UI.view('dashboard', {
    title: 'Dashboard',
    render() {
      const res = UI.ensureBuilt();
      const p = UI.profile();
      if (!res) return welcome(p);
      const L = res.liability, W = res.warnings, S1 = res.summary;
      const per = UI.periodLabel(p.m, p.y, p.freq);
      const plats = res.platforms;
      const sales = sumOf(plats, (x) => x.sales), returns = -sumOf(plats, (x) => x.returns);
      const orders = sumOf(plats, (x) => x.orders);
      const tax = rupees(L.iamt, L.camt, L.samt, L.csamt);
      const tr = tcsNow(res, p);
      const g3 = g3Now(res, p, tr);
      let h = vhead('Dashboard', esc((p.name ? p.name + ' · ' : '') + res.gstin) + ' · ' + esc(per), '<a class="btn" href="#gstr1">' + icon('gstr1') + 'Review GSTR-1</a>');
      h += bizbar();
      if (p.sample) h += '<div class="note" style="margin-bottom:16px">You are looking at the sample seller: made-up figures for a fictitious business. <a href="#upload">Upload your own reports</a> to see yours.</div>';

      // the one headline figure, then four tiles
      const meta = [[orders, 'Order', 'Orders'], [plats.length, 'Marketplace', 'Marketplaces'], [res.states.length, 'State', 'States']];
      h += '<div class="dtop"><section class="herofig" aria-label="Net taxable value"><span class="lbl">Net taxable value for ' + esc(per) + '</span><span class="big">' + money(L.txval, 0) + '</span>' +
        '<span class="sub" data-delta>After returns, as it goes into GSTR-1 and GSTR-3B.</span><div class="meta">' + meta.map(([n, one, many]) => '<span><b>' + int(n) + '</b> ' + (n === 1 ? one : many) + '</span>').join('') + '</div></section>';
      const tcsTile = tr
        ? { l: 'TCS credit', v: money(tr.credit.i + tr.credit.c + tr.credit.s, 0), n: tr.mismatched ? '<span class="delta down">' + plural(tr.mismatched, 'marketplace') + ' to explain</span>' : 'Matches all ' + plural(tr.rows.length, 'marketplace') }
        : { l: 'TCS in your reports', v: money(sumOf(plats, (x) => x.tcsT), 0), n: '<a href="#tcs">Check it against GSTR-8</a>' };
      const tiles = [
        { r: 'gstr1', l: 'GST on sales', v: money(tax, 0), n: 'Effective rate ' + (L.txval > 0 ? pct(taxOf(L) / L.txval) : '—') },
        { r: 'pnl', l: 'Returns', v: money(returns, 0), n: sales > 0 ? pct(returns / sales) + ' of sales' : 'No sales in the reports' },
        Object.assign({ r: 'tcs' }, tcsTile),
        { r: 'gstr3b', l: 'GSTR-3B cash to pay', v: money(g3.total, 0), n: g3.itcIn > 0 || g3.tcsUsed > 0.5 ? 'After ' + money(g3.itcUsed, 0) + ' ITC and ' + money(g3.tcsUsed, 0) + ' TCS' : '<a href="#gstr3b">Add this month’s ITC</a>' }
      ];
      h += '<div class="tiles">' + tiles.map((t) => '<section class="tile"><span class="tl">' + esc(t.l) + icon(t.r) + '</span><span class="tv">' + t.v + '</span><span class="tn">' + t.n + '</span></section>').join('') + '</div></div>';

      h += '<div class="dgrid">';
      // sales by marketplace
      const pl = plats.length > 8 ? plats.slice(0, 7).concat([{ other: true, n: plats.length - 7, txval: sumOf(plats.slice(7), (x) => x.txval), sales: sumOf(plats.slice(7), (x) => x.sales), returns: sumOf(plats.slice(7), (x) => x.returns), orders: sumOf(plats.slice(7), (x) => x.orders) }]) : plats;
      const plTot = sumOf(plats, (x) => x.txval);
      const share = (v) => (Math.abs(plTot) > 0.005 ? pct(v / plTot) : '—');
      const plName = (x) => (x.other ? x.n + ' other marketplaces' : nm(x.platform));
      h += card('Sales by marketplace', Math.abs(res.nilTotal) > 0.5 ? 'Value after returns, including ' + money(res.nilTotal, 0) + ' of nil-rated and exempt sales' : 'Net taxable value after returns', rbars(pl.map((x) => ({
        label: plName(x), value: x.txval, other: x.other,
        tip: [plName(x), 'Net taxable ' + money(x.txval, 0) + ' · ' + share(x.txval) + ' of the total', 'Sales ' + money(x.sales, 0) + ' · returns ' + money(-x.returns, 0), plural(x.orders, 'order')]
      }))), tbl([
        { h: 'Marketplace', f: (x) => esc(plName(x)) }, { h: 'Orders', n: 1, f: (x) => int(x.orders) }, { h: 'Sales', n: 1, f: (x) => money(x.sales, 0) },
        { h: 'Returns', n: 1, f: (x) => money(-x.returns, 0) }, { h: 'Net taxable', n: 1, f: (x) => '<b>' + money(x.txval, 0) + '</b>' }, { h: 'Share', n: 1, f: (x) => share(x.txval) }
      ], plats, { stack: true }));

      // tax split: one whole in parts
      const parts = [['IGST', L.iamt, 'c1', 'Inter-state sales'], ['CGST', L.camt, 'c2', 'Intra-state, central share'], ['SGST/UTGST', L.samt, 'c3', 'Intra-state, state share'], ['Cess', L.csamt, 'c4', 'Compensation cess']].filter((x) => x[1] > 0.005);
      const ptot = sumOf(parts, (x) => x[1]);
      const segs = parts.length ? '<div class="seg" role="group" aria-label="GST on sales by kind of tax">' + parts.map((x) => '<span class="' + x[2] + '" style="flex:' + (x[1] / ptot).toFixed(4) + ' 1 0"' + tipAttrs([x[0], money(x[1], 0) + ' · ' + pct(x[1] / ptot) + ' of the tax', x[3]]) + '><b>' + pct(x[1] / ptot, 0) + '</b></span>').join('') + '</div>' +
        '<ul class="keys">' + parts.map((x) => '<li><i class="sw ' + x[2] + '" aria-hidden="true"></i><span>' + x[0] + ' <span class="muted small">' + x[3] + '</span></span><b>' + money(x[1], 0) + '</b></li>').join('') + '</ul>'
        : '<div class="empty">No tax on this period’s sales.</div>';
      h += card('GST on sales', 'Total ' + money(tax, 0) + ' on ' + money(L.txval, 0) + ' of taxable value', segs,
        parts.length ? tbl([{ h: 'Tax', f: (x) => x[0] }, { h: 'Amount', n: 1, f: (x) => money(x[1], 0) }, { h: 'Share', n: 1, f: (x) => pct(x[1] / ptot) }], parts) : '');

      // places of supply
      const st = res.states;
      const stTot = sumOf(st, (x) => x.txval);
      const sTop = st.length > 7 ? st.slice(0, 6).concat([{ other: true, n: st.length - 6, txval: sumOf(st.slice(6), (x) => x.txval), iamt: sumOf(st.slice(6), (x) => x.iamt), camt: sumOf(st.slice(6), (x) => x.camt), samt: sumOf(st.slice(6), (x) => x.samt) }]) : st;
      const stName = (x) => (x.other ? x.n + ' other states' : G.STATE_NAME[x.pos] || x.pos || 'Unknown');
      h += card('Top states', 'Where your buyers are, by taxable value', rbars(sTop.map((x) => ({
        label: stName(x), value: x.txval, other: x.other,
        tip: [stName(x), 'Taxable ' + money(x.txval, 0) + (stTot ? ' · ' + pct(x.txval / stTot) : ''), x.iamt > 0.005 ? 'IGST ' + money(x.iamt, 0) : 'CGST ' + money(x.camt, 0) + ' · SGST ' + money(x.samt, 0)]
      }))), tbl([
        { h: 'Place of supply', f: (x) => esc(stName(x)) }, { h: 'Taxable value', n: 1, f: (x) => money(x.txval, 0) }, { h: 'IGST', n: 1, f: (x) => money(x.iamt, 0) },
        { h: 'CGST', n: 1, f: (x) => money(x.camt, 0) }, { h: 'SGST/UTGST', n: 1, f: (x) => money(x.samt, 0) }
      ], st, { stack: true, max: 40 }));

      // sales over the period
      h += trendCard(res, p);

      // work list
      const errs = W.filter((w) => w.level === 'error').length, warns = W.filter((w) => w.level === 'warn').length;
      const hsnMiss = W.filter((w) => w.code === 'hsn-missing').length, ecoMiss = W.filter((w) => w.code === 'eco-missing').length;
      const items = [{ s: errs ? 'bad' : warns ? 'warn' : 'ok', t: 'GSTR-1 checks', d: errs ? plural(errs, 'error') + ' to fix before upload' : warns ? plural(warns, 'point') + ' to review' : 'No problems in ' + plural(res.lines.length, 'row'), go: 'gstr1', tab: 'checks', a: errs || warns ? 'Review' : 'Open' },
        { s: hsnMiss ? 'warn' : 'ok', t: 'HSN summary', d: hsnMiss ? 'HSN code missing in ' + plural(hsnMiss, 'group') : plural(S1.hsn.count, 'HSN row') + ' ready', go: 'gstr1', tab: 'hsn', a: hsnMiss ? 'Add HSN' : 'Open' }];
      if (S1.eco.count || ecoMiss) items.push({ s: ecoMiss ? 'warn' : 'ok', t: 'Table 14 operators', d: ecoMiss ? 'Operator GSTIN missing for ' + plural(ecoMiss, 'marketplace') : 'Operator GSTINs filled', go: 'gstr1', tab: 'eco', a: ecoMiss ? 'Fill in' : 'Open' });
      if (tr) {
        const diff = tr.rows.reduce((a, x) => a + (x.status === 'matched' ? 0 : Math.abs(x.diff)), 0);
        items.push({ s: tr.mismatched ? 'bad' : 'ok', t: 'TCS vs GSTR-8', d: tr.mismatched ? money(diff, 0) + ' to explain on ' + plural(tr.mismatched, 'marketplace') : 'All ' + plural(tr.rows.length, 'marketplace') + ' match', go: 'tcs', a: 'Open' });
      } else items.push({ s: 'todo', t: 'TCS vs GSTR-8', d: 'Load the TCS credit statement from the GST portal', go: 'tcs', a: 'Start' });
      const ir = itcNow();
      if (ir) {
        const c = (k) => (ir.sum[k] ? ir.sum[k].count : 0), risk = ir.sum['books-only'] ? ir.sum['books-only'].booksTax : 0;
        items.push({ s: c('books-only') ? 'bad' : c('mismatch') + c('probable') ? 'warn' : 'ok', t: 'ITC vs GSTR-2B', d: c('books-only') ? money(risk, 0) + ' ITC at risk on ' + plural(c('books-only'), 'invoice') : c('mismatch') + c('probable') ? plural(c('mismatch') + c('probable'), 'invoice') + ' to review' : plural(c('matched'), 'invoice') + ' matched', go: 'itc', a: 'Open' });
      } else items.push({ s: 'todo', t: 'ITC vs GSTR-2B', d: 'Match your purchase register with GSTR-2B', go: 'itc', a: 'Start' });
      const pr = payNow(res);
      if (pr && pr.parsed) {
        const c = (k) => (pr.sum[k] ? pr.sum[k].count : 0);
        items.push({ s: c('unpaid') ? 'bad' : c('high-deduction') ? 'warn' : 'ok', t: 'Payments', d: c('unpaid') ? plural(c('unpaid'), 'order') + ' not paid yet' : c('high-deduction') ? plural(c('high-deduction'), 'high deduction') : 'Every order paid', go: 'payments', a: 'Open' });
      } else items.push({ s: 'todo', t: 'Payments', d: 'Check settlements against your orders', go: 'payments', a: 'Start' });
      h += '<section class="dcard"><div class="dhead"><div><h3>Before you file</h3><p>' + int(items.filter((x) => x.s === 'ok').length) + ' of ' + items.length + ' checks done</p></div></div><ul class="checks">' +
        items.map((x) => '<li><span class="st ' + x.s + '">' + ST_ICON[x.s] + '<span class="sr">' + ST_WORD[x.s] + ': </span></span><div><b>' + esc(x.t) + '</b><span>' + esc(x.d) + '</span></div><a href="#' + x.go + '"' + (x.tab ? ' data-tabset="' + x.tab + '"' : '') + '>' + x.a + '</a></li>').join('') + '</ul></section>';
      h += '<div class="dstack">' + duesCard(res.profile) + quick([['upload', 'Upload reports'], ['gstr1', 'GSTR-1 JSON'], ['gstr3b', 'GSTR-3B working'], ['tcs', 'TCS check'], ['itc', 'ITC check'], ['payments', 'Payments'], ['labels', 'Crop labels'], ['picklist', 'Picklist']], 'Quick actions') + '</div>';
      h += '</div>';
      return h;
    },
    async bind(el) {
      $$('[data-vt]', el).forEach((b) => {
        b.onclick = () => {
          const c = b.closest('.dcard'), on = b.getAttribute('aria-pressed') !== 'true';
          $('.vz', c).hidden = on; $('.vtab', c).hidden = !on;
          b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Chart' : 'Table';
          UI.fitFigures(c);
        };
      });
      $$('[data-tabset]', el).forEach((a) => { a.onclick = () => { S.tab = a.dataset.tabset; }; });
      $$('.dcard [role=list], .dcard .seg', el).forEach((list) => {
        const items = $$(':scope > [data-tip]', list);
        items.forEach((it, i) => { it.tabIndex = i === 0 ? 0 : -1; });
        list.addEventListener('keydown', (e) => {
          const i = items.indexOf(document.activeElement);
          if (i < 0) return;
          let j;
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = Math.min(items.length - 1, i + 1);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = Math.max(0, i - 1);
          else if (e.key === 'Home') j = 0;
          else if (e.key === 'End') j = items.length - 1;
          else return;
          e.preventDefault();
          items[i].tabIndex = -1; items[j].tabIndex = 0; items[j].focus();
        });
      });
      // compare with the previous saved period of this GSTIN
      const res = S.res, box = $('[data-delta]', el);
      if (!res || !box) return;
      const p = res.profile, step = p.freq === 'Q' ? 3 : 1;
      let pm = p.m - step, py = p.y;
      if (pm < 1) { pm += 12; py--; }
      let list = [];
      try { list = (await G.kv.get('history')) || []; } catch (e) { list = []; }
      const prev = list.filter((x) => x.gstin === res.gstin && x.m === pm && x.y === py).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))[0];
      if (!prev || !box.isConnected) return;
      const cur = res.liability.txval, d = prev.txval ? (cur - prev.txval) / Math.abs(prev.txval) : 0;
      const dir = Math.abs(d) < 0.0005 ? 'flat' : d > 0 ? 'up' : 'down';
      box.innerHTML = '<span class="delta ' + dir + '">' + (ARROW[dir] || '') + (dir === 'flat' ? 'No change' : (d > 0 ? '+' : '−') + pct(Math.abs(d))) + '</span> vs ' + esc(UI.periodLabel(pm, py, p.freq)) + ' (' + money(prev.txval, 0) + ')';
    }
  });

  function trendCard(res, p) {
    if (p.freq === 'Q') {
      const months = res.months.filter((x) => x.key);
      const pts = months.map((x) => { const y = Math.floor(x.key / 100), m = x.key % 100; return { value: x.txval, axis: MONTHS[m - 1].slice(0, 3), tip: [MONTHS[m - 1] + ' ' + y, 'Net taxable ' + money(x.txval, 0)] }; });
      return card('Sales by month', 'Net taxable value in each month of the quarter', pts.length > 1 ? vcols(pts) : '<div class="empty">One month of sales so far.</div>',
        tbl([{ h: 'Month', f: (x) => esc(x.tip[0]) }, { h: 'Net taxable', n: 1, f: (x) => money(x.value, 0) }], pts));
    }
    const last = G.lastDay(p.m, p.y), by = new Array(last).fill(0), cnt = new Array(last).fill(0);
    for (const l of res.lines) {
      if (l.kind !== 'sale' || !l.invDate || l.invDate.m !== p.m || l.invDate.y !== p.y) continue;
      by[l.invDate.d - 1] += l.taxable; cnt[l.invDate.d - 1]++;
    }
    const mon = MONTHS[p.m - 1];
    const pts = by.map((v, i) => ({ value: v, n: cnt[i], axis: [1, 8, 15, 22, 29].includes(i + 1) ? String(i + 1) : '', tip: [(i + 1) + ' ' + mon + ' ' + p.y, 'Sales ' + money(v, 0), plural(cnt[i], 'invoice line')] }));
    const days = pts.filter((x) => x.value > 0);
    return card('Sales by day', 'Taxable value of invoices dated each day of ' + esc(mon) + ', before returns',
      days.length ? vcols(pts) : '<div class="empty">No invoices dated in ' + esc(mon) + '.</div>',
      tbl([{ h: 'Date', f: (x) => esc(x.tip[0]) }, { h: 'Sales', n: 1, f: (x) => money(x.value, 0) }, { h: 'Invoice lines', n: 1, f: (x) => int(x.n) }], days));
  }

  function welcome(p) {
    let h = vhead('Dashboard', 'Your month at a glance, as soon as this period’s reports are in.');
    h += bizbar();
    h += '<div class="welcome"><section class="dcard"><div class="dhead"><div><h3>Get your dashboard ready</h3><p>Three steps. Everything stays in this browser.</p></div></div><ol class="wsteps">' +
      '<li><div><b>Add your business</b><span>GSTIN, filing frequency and turnover band.</span></div>' + (p ? '<span class="chip ok">' + UI.TICK + 'Added</span>' : '<button class="btn sm" data-biz-new>Add business</button>') + '</li>' +
      '<li><div><b>Upload this month’s reports</b><span>Amazon, Flipkart, Meesho and 13 more marketplaces, ZIPs included.</span></div><a class="btn sm' + (p ? '' : ' ghost') + '" href="#upload">Upload</a></li>' +
      '<li><div><b>Review and download</b><span>GSTR-1 JSON for the portal, the Excel working and the GSTR-3B figures.</span></div><a class="btn ghost sm" href="#gstr1">Open GSTR-1</a></li></ol>' +
      '<div class="row"><button class="btn ghost" data-sample>Explore with the sample seller</button><span class="muted small">A fictitious seller’s November, worked by the same engine.</span></div></section>' +
      (p ? duesCard(p) : quick([['gstin', 'GSTIN checker'], ['labels', 'Label cropper'], ['calculators', 'GST calculators'], ['due-dates', 'Due dates'], ['json-excel', 'JSON ⇄ Excel'], ['error-report', 'Error report']], 'Works without reports', 'Free tools you can use right now.')) + '</div>';
    if (p) h += '<div class="dgrid">' + quick([['gstin', 'GSTIN checker'], ['labels', 'Label cropper'], ['calculators', 'GST calculators'], ['due-dates', 'Due dates'], ['json-excel', 'JSON ⇄ Excel'], ['error-report', 'Error report']], 'Works without reports', 'Free tools you can use right now.', true) + '</div>';
    return h;
  }

  /* ---------- plans ---------- */
  const YES = '<span class="yes"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="sr">Included</span></span>';
  const NO = '<span aria-hidden="true" class="muted">—</span><span class="sr">Not included</span>';
  UI.view('plans', {
    title: 'Plans',
    render() {
      let h = vhead('Plans', 'Every feature works today without paying or signing up. Paid plans will add what needs a server: accounts, sync across devices and reminders.');
      const own = G.cfg && G.cfg.plans;
      h += '<div class="plans">' + (own ? G.site.plansHtml('app') + '</div>' :
        '<div class="plan pick"><span class="tag">Your plan</span><h3>Seller</h3><div class="price"><span>₹0</span> <small>every month</small></div><ul><li>GSTR-1 JSON and Excel from 16 marketplaces and your own store</li><li>TCS, ITC and payment checks, GSTR-3B working</li><li>Profit and loss, picklist, label cropper</li><li>Every free tool, any number of GSTINs</li></ul><a class="btn" href="#upload">Upload reports</a></div>' +
        '<div class="plan"><span class="tag soon-tag">Coming soon</span><h3>Seller Plus</h3><div class="price tbd">Not priced yet</div><ul><li>Everything in Seller</li><li>Account with history synced across devices</li><li>Reminders before GSTR-1 and GSTR-3B are due</li><li>Priority help</li></ul><p class="soon">Not open yet. Everything in Seller is free in the meantime.</p></div>' +
        '<div class="plan"><span class="tag soon-tag">Coming soon</span><h3>CA and agencies</h3><div class="price tbd">Not priced yet</div><ul><li>Every client GSTIN in one dashboard</li><li>Staff logins and review before filing</li><li>Bulk processing of client reports</li><li>Your firm’s name on the Excel working</li></ul><p class="soon">Not open yet. Everything in Seller is free in the meantime.</p></div></div>');
      if (own) return h;
      const rows = [
        ['GSTR-1 JSON and Excel from 16 marketplaces', 1, 1, 1], ['TCS, ITC and payment reconciliation', 1, 1, 1], ['GSTR-3B working with interest and late fee', 1, 1, 1],
        ['Profit and loss, picklist and label cropper', 1, 1, 1], ['Free tools: JSON ⇄ Excel, validator, GSTIN checker, calculators', 1, 1, 1], ['Any number of GSTINs on this device', 1, 1, 1],
        ['Account with history synced across devices', 0, 1, 1], ['Reminders before due dates', 0, 1, 1], ['Priority help', 0, 1, 1],
        ['Client dashboard, staff logins and review', 0, 0, 1], ['Bulk processing of client reports', 0, 0, 1]
      ];
      h += '<section class="dcard compare" style="margin-top:18px"><div class="dhead"><div><h3>Compare plans</h3><p>What each plan includes</p></div></div>' +
        tbl([{ h: 'Feature', f: (x) => esc(x[0]) }, { h: 'Seller', f: (x) => (x[1] ? YES : NO) }, { h: 'Seller Plus', f: (x) => (x[2] ? YES : NO) }, { h: 'CA and agencies', f: (x) => (x[3] ? YES : NO) }], rows) + '</section>';
      h += '<div class="note" style="margin-top:18px">Why is it free? This version has no server: files are read in your browser and nothing is sent anywhere. Accounts, sync and reminders need one, so they wait for the paid plans.</div>';
      return h;
    }
  });
})(window);
