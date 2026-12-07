/* Milaan GST — views: TCS, GSTR-3B, ITC (2B), payments, profit and loss, picklist. */
(function (root) {
  'use strict';
  const G = root.GST;
  const UI = G.ui, S = G.state;
  const { esc, money, amt, int, pct, num, r2, fmtDate, gstinInfo } = G;
  const { $, $$, kpis, tbl, chip, bars, tabs, drop, bindDrop, vhead, bizbar, nm, taxOf, toast, refresh } = UI;
  const sel = (b) => (b ? ' selected' : '');
  const taxT = (d) => d.i + d.c + d.s + d.cs;
  const sampleNote = (txt, attr) => '<div class="note sample" style="margin-top:14px"><span>' + txt + '</span><button class="btn sm" ' + attr + '>Load sample file</button></div>';

  /* ======================= TCS ======================= */
  function tcsResult() {
    const res = S.res, p = UI.profile();
    if (!res || !S.tcsRows || !p) return null;
    return G.reco.tcsReco(res, S.tcsRows, p);
  }
  UI.view('tcs', {
    title: 'TCS reconciliation',
    render() {
      const res = UI.ensureBuilt();
      const p = UI.profile();
      let h = vhead('TCS: your reports against the operator statement', 'Each marketplace collects 0.5% TCS on your net taxable sales and reports it in GSTR-8. Check it against your own reports before you accept the credit on the GST portal.');
      h += bizbar();
      if (!res) return h + UI.needRes('This check compares your sales reports with what each marketplace reported.');
      h += drop('tz', 'Drop the TCS credit statement', 'On the GST portal: Services → Returns → TDS and TCS credit received → pick the period → download as Excel or CSV.', '.xlsx,.xls,.csv,.txt,.zip', true);
      if (!S.tcsRows && p.sample) h += sampleNote('Using the sample seller? Load its TCS statement, where Meesho reported a different value on purpose.', 'data-tcs-sample');
      const r = tcsResult();
      if (!r) return h;
      if (!r.rows.length) return h + '<div class="note warn" style="margin-top:16px">No operator rows were found. The file needs columns for operator GSTIN and net value or gross value.</div>';
      const credit = r.credit.i + r.credit.c + r.credit.s;
      const diff = r.rows.reduce((a, x) => a + (x.status === 'matched' ? 0 : Math.abs(x.diff)), 0);
      h += '<div class="block">' + kpis([
        { l: 'TCS credit in the statement', v: money(credit), s: 'IGST ' + amt(r.credit.i) + ' · CGST ' + amt(r.credit.c) + ' · SGST ' + amt(r.credit.s), hi: true },
        { l: 'Platforms that match', v: r.matched + ' of ' + r.rows.length },
        { l: 'Net value to explain', v: money(diff), bad: diff > 0.5 }
      ]) + '</div>';
      const cols = [
        { h: 'Operator', f: (x) => '<b>' + esc(x.platform ? nm(x.platform) : x.name || 'Unknown operator') + '</b>' + (x.gstin ? '<div class="small mono muted">' + esc(x.gstin) + '</div>' : '') },
        { h: 'Your reports', n: 1, f: (x) => (x.books ? amt(x.books.net) : '—') }, { h: 'Operator says', n: 1, f: (x) => (x.eco ? amt(x.eco.net) : '—') },
        { h: 'Difference', n: 1, f: (x) => '<b' + (Math.abs(x.diff) > 0.5 && x.status !== 'matched' ? ' style="color:var(--bad)"' : '') + '>' + amt(x.diff) + '</b>' },
        { h: 'TCS by operator', n: 1, f: (x) => amt(x.ecoTcs) + (x.eco && !x.tcsRateOk ? '<div class="small" style="color:var(--bad)">not 0.5% of net</div>' : '') },
        { h: 'TCS in your reports', n: 1, f: (x) => amt(x.reportTcs) }, { h: '', f: (x) => chip(x.status) }
      ];
      h += '<div class="block"><h3 style="margin-bottom:10px">Net taxable value, platform by platform</h3>' + tbl(cols, r.rows, { stack: true }) + '</div>';
      const mis = r.rows.filter((x) => x.status !== 'matched');
      if (mis.length) {
        h += '<div class="panel" style="margin-top:18px"><h3>What to do about a difference</h3><ul class="steps" style="margin-top:8px">' +
          '<li><b>Operator shows more than your reports:</b> look for returns or cancellations the operator has not adjusted, or sales of another month. If the operator is wrong, ask them to amend GSTR-8; you may reject the entry.</li>' +
          '<li><b>Operator shows less:</b> some sales may be missing from GSTR-8, or your report includes another month. Your liability is what you actually sold; the TCS credit is what the operator deposited.</li>' +
          '<li><b>Accept on the portal:</b> in TDS and TCS credit received, accept each entry you agree with. Accepted TCS reaches the electronic cash ledger and can pay GST in GSTR-3B.</li></ul></div>';
      }
      const fill = r.rows.filter((x) => x.platform && x.gstin && x.eco && (!p.eco || p.eco[x.platform] !== x.gstin));
      h += '<div class="row" style="margin-top:18px"><button class="btn ghost" data-tcs-xl>Download Excel</button>' + (fill.length ? '<button class="btn ghost" data-tcs-fill>Use these operator GSTINs in Table 14</button>' : '') + '<a class="btn ghost" href="#gstr3b">Use the credit in GSTR-3B</a></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'tz', async (files) => {
        const raw = await UI.readFiles(files);
        const rows = G.reco.parseTcs(raw);
        if (!rows.length) { toast('No operator rows found in that file.', true); return; }
        S.tcsRows = rows; toast(rows.length + ' operator row' + (rows.length === 1 ? '' : 's') + ' read'); refresh();
      });
      const sb = $('[data-tcs-sample]', el);
      if (sb) sb.onclick = () => { S.tcsRows = G.reco.parseTcs([G.sample.tcsStatement(S.res)]); refresh(); };
      const fb = $('[data-tcs-fill]', el);
      if (fb) fb.onclick = () => {
        const p = UI.profile(), r = tcsResult();
        p.eco = p.eco || {};
        let n = 0;
        for (const x of r.rows) if (x.platform && x.gstin && x.eco) { p.eco[x.platform] = x.gstin; n++; }
        UI.saveProfiles(); UI.rebuild(); toast(n + ' operator GSTIN' + (n === 1 ? '' : 's') + ' saved for Table 14'); refresh();
      };
      const xb = $('[data-tcs-xl]', el);
      if (xb) xb.onclick = () => {
        const r = tcsResult(), res = S.res;
        UI.saveBook('TCS_reconciliation_' + res.gstin + '_' + res.fp + '.xlsx', (X) => UI.book(X, [{
          name: 'TCS reconciliation',
          aoa: [['Operator', 'Operator GSTIN', 'Sales in your reports', 'Returns in your reports', 'Net in your reports', 'Gross per operator', 'Returns per operator', 'Net per operator', 'Difference', 'TCS IGST', 'TCS CGST', 'TCS SGST', 'TCS at 0.5% of operator net', 'TCS in your reports', 'Status']]
            .concat(r.rows.map((x) => [x.platform ? nm(x.platform) : x.name, x.gstin, x.books ? r2(x.books.sales) : '', x.books ? r2(x.books.returns) : '', x.books ? r2(x.books.net) : '', x.eco ? r2(x.eco.gross) : '', x.eco ? r2(x.eco.returned) : '', x.eco ? r2(x.eco.net) : '', r2(x.diff), x.eco ? r2(x.eco.i) : '', x.eco ? r2(x.eco.c) : '', x.eco ? r2(x.eco.s) : '', r2(x.expectedTcs), r2(x.reportTcs), x.status]))
        }]));
      };
    }
  });

  /* ======================= GSTR-3B ======================= */
  function g3() {
    if (!S.g3b) S.g3b = { itc: { i: 0, c: 0, s: 0, cs: 0 }, tcs: null, filing: '' };
    return S.g3b;
  }
  UI.view('gstr3b', {
    title: 'GSTR-3B working',
    render() {
      const res = UI.ensureBuilt();
      const p = UI.profile();
      let h = vhead('GSTR-3B working', 'Liability from your GSTR-1, input tax credit set off in the order Rule 88A requires, TCS from the cash ledger, then interest and late fee if you file late.');
      h += bizbar();
      if (!res) return h + UI.needRes('GSTR-3B starts from the outward supplies in GSTR-1.');
      const st = g3();
      const tr = tcsResult();
      const tcs = st.tcs || (tr ? { i: tr.credit.i, c: tr.credit.c, s: tr.credit.s } : { i: 0, c: 0, s: 0 });
      const due = G.reco.dueDates(res.profile);
      const filing = st.filing ? G.parseDate(st.filing) : null;
      const r = G.reco.gstr3b(Object.assign({}, res, { profile: Object.assign({}, res.profile, { slab: p.slab || 'a' }) }), st.itc, tcs, filing);
      const u = r.setoff.use, L = r.t31a;
      const cashTax = r.cash.i + r.cash.c + r.cash.s + r.cash.cs;
      if (p.y * 100 + p.m >= 202507) h += '<div class="note" style="margin-bottom:16px">From the July 2025 tax period, the tax on sales that the portal fills into GSTR-3B from GSTR-1 cannot be edited in GSTR-3B. If GSTR-1 had a mistake, correct it in GSTR-1A before you file GSTR-3B.</div>';
      const total = cashTax + r.interest + r.lateFee;
      const itcUsed = Object.values(u).reduce((a, x) => a + x, 0);
      const tcsUsed = (r.setoff.cash.i - r.cash.i) + (r.setoff.cash.c - r.cash.c) + (r.setoff.cash.s - r.cash.s);
      h += kpis([
        { l: 'Cash to pay', v: money(total), s: r.days ? 'includes interest and late fee' : 'tax after ITC and TCS', hi: true },
        { l: 'Paid with ITC', v: money(itcUsed) }, { l: 'Paid from TCS credit', v: money(tcsUsed) },
        { l: 'Due date', v: fmtDate(r.due.gstr3b), s: r.days ? r.days + ' days late' : 'GSTR-1 by ' + fmtDate(r.due.gstr1), bad: r.days > 0 }
      ]);
      const inp = (k, v, lbl) => '<label class="field"><span>' + lbl + '</span><input inputmode="decimal" data-g3="' + k + '" value="' + (v ? r2(v) : '') + '" placeholder="0"></label>';
      h += '<div class="cols" style="margin-top:22px"><div class="panel"><h3>Input tax credit this period</h3><p class="muted small" style="margin-bottom:12px">Eligible ITC from GSTR-2B, Table 4(A)(5). ' + (S.itcLast ? '<button class="link" data-itc-use>Use the matched ITC from the 2B check</button>' : 'Run the <a href="#itc">ITC check</a> to fill this from GSTR-2B.') + '</p><div class="form">' +
        inp('i', st.itc.i, 'IGST') + inp('c', st.itc.c, 'CGST') + inp('s', st.itc.s, 'SGST/UTGST') + inp('cs', st.itc.cs, 'Cess') + '</div></div>' +
        '<div class="panel"><h3>TCS credit and filing date</h3><p class="muted small" style="margin-bottom:12px">Accepted TCS sits in the cash ledger. ' + (tr ? 'Filled from your TCS check.' : '<a href="#tcs">Load the TCS statement</a> to fill it.') + '</p><div class="form">' +
        '<label class="field"><span>TCS IGST</span><input inputmode="decimal" data-tcs="i" value="' + (tcs.i ? r2(tcs.i) : '') + '" placeholder="0"></label><label class="field"><span>TCS CGST</span><input inputmode="decimal" data-tcs="c" value="' + (tcs.c ? r2(tcs.c) : '') + '" placeholder="0"></label><label class="field"><span>TCS SGST</span><input inputmode="decimal" data-tcs="s" value="' + (tcs.s ? r2(tcs.s) : '') + '" placeholder="0"></label>' +
        '<label class="field"><span>Filing date</span><input type="date" data-filing value="' + esc(st.filing || G.isoDate(due.gstr3b)) + '"></label></div></div></div>';
      const row = (head, liab, fromI, fromC, fromS, fromCs, cashBefore, cashAfter) => ({ head, liab, fromI, fromC, fromS, fromCs, tcs: cashBefore - cashAfter, cash: cashAfter });
      const so = r.setoff.cash;
      const rows = [
        row('Integrated tax', L.iamt, u.ii, u.ci, u.si, 0, so.i, r.cash.i), row('Central tax', L.camt, u.ic, u.cc, 0, 0, so.c, r.cash.c),
        row('State/UT tax', L.samt, u.is, 0, u.ss, 0, so.s, r.cash.s), row('Cess', L.csamt, 0, 0, 0, u.cscs, so.cs, r.cash.cs)
      ];
      const T = rows.reduce((a, x) => { for (const k of ['liab', 'fromI', 'fromC', 'fromS', 'fromCs', 'tcs', 'cash']) a[k] = (a[k] || 0) + x[k]; return a; }, {});
      h += '<div class="block"><h3 style="margin-bottom:10px">Table 6.1 · Payment of tax</h3>' + tbl([
        { h: 'Tax', f: (x) => x.head }, { h: 'Liability', n: 1, f: (x) => amt(x.liab) }, { h: 'By IGST credit', n: 1, f: (x) => amt(x.fromI) }, { h: 'By CGST credit', n: 1, f: (x) => amt(x.fromC) },
        { h: 'By SGST credit', n: 1, f: (x) => amt(x.fromS) }, { h: 'By cess credit', n: 1, f: (x) => amt(x.fromCs) }, { h: 'From TCS cash', n: 1, f: (x) => amt(x.tcs) }, { h: 'Cash to pay', n: 1, f: (x) => '<b>' + amt(x.cash) + '</b>' }
      ], rows, { stack: true, foot: ['Total', amt(T.liab), amt(T.fromI), amt(T.fromC), amt(T.fromS), amt(T.fromCs), amt(T.tcs), amt(T.cash)] });
      const carry = r.setoff.carry;
      if (carry.i + carry.c + carry.s + carry.cs > 0.5) h += '<p class="more">Credit carried to next month: IGST ' + amt(carry.i) + ' · CGST ' + amt(carry.c) + ' · SGST ' + amt(carry.s) + ' · Cess ' + amt(carry.cs) + '.</p>';
      const left = r.cash.left;
      if (left.i + left.c + left.s > 0.5) h += '<p class="more">TCS left in the cash ledger: IGST ' + amt(left.i) + ' · CGST ' + amt(left.c) + ' · SGST ' + amt(left.s) + '.</p>';
      if (r.days) h += '<div class="note warn" style="margin-top:14px">Filing ' + r.days + ' days after the due date adds interest of ' + money(r.interest) + ' (18% a year on tax paid in cash) and a late fee of ' + money(r.lateFee) + '.</div>';
      h += '</div>';
      h += '<div class="cols block"><div><h3 style="margin-bottom:10px">Table 3.1 · Outward supplies</h3>' + tbl([{ h: 'Nature of supply', f: (x) => x[0] }, { h: 'Taxable value', n: 1, f: (x) => amt(x[1]) }, { h: 'IGST', n: 1, f: (x) => amt(x[2]) }, { h: 'CGST', n: 1, f: (x) => amt(x[3]) }, { h: 'SGST', n: 1, f: (x) => amt(x[4]) }],
        [['(a) Taxable supplies', L.txval, L.iamt, L.camt, L.samt], ['(c) Nil rated and exempted', r.t31c, 0, 0, 0]], { stack: true }) + '</div>' +
        '<div><h3 style="margin-bottom:10px">Table 3.2 · Inter-state sales to unregistered buyers</h3>' + tbl([{ h: 'Place of supply', f: (x) => esc(UI.posName(x.pos)) }, { h: 'Taxable value', n: 1, f: (x) => amt(x.txval) }, { h: 'IGST', n: 1, f: (x) => amt(x.iamt) }], r.t32, { empty: 'No inter-state B2C sales', max: 40 }) + '</div></div>';
      h += '<div class="row" style="margin-top:20px"><button class="btn ghost" data-g3-xl>Download Excel</button></div>';
      S.g3Last = { r, rows, T };
      return h;
    },
    bind(el) {
      const st = g3();
      const upd = () => { clearTimeout(st.t); st.t = setTimeout(refresh, 500); };
      $$('[data-g3]', el).forEach((i) => { i.oninput = () => { st.itc[i.dataset.g3] = Math.max(0, num(i.value)); upd(); }; });
      $$('[data-tcs]', el).forEach((i) => {
        i.oninput = () => {
          if (!st.tcs) { const tr = tcsResult(); st.tcs = tr ? { i: tr.credit.i, c: tr.credit.c, s: tr.credit.s } : { i: 0, c: 0, s: 0 }; }
          st.tcs[i.dataset.tcs] = Math.max(0, num(i.value)); upd();
        };
      });
      const f = $('[data-filing]', el);
      if (f) f.onchange = () => { st.filing = f.value; refresh(); };
      const iu = $('[data-itc-use]', el);
      if (iu) iu.onclick = () => { const m = S.itcLast.matchedITC; st.itc = { i: r2(m.i), c: r2(m.c), s: r2(m.s), cs: r2(m.cs) }; refresh(); };
      const xb = $('[data-g3-xl]', el);
      if (xb) xb.onclick = () => {
        const res = S.res, g = S.g3Last, r = g.r, L = r.t31a;
        UI.saveBook('GSTR3B_working_' + res.gstin + '_' + res.fp + '.xlsx', (X) => UI.book(X, [
          { name: '3.1 and 3.2', aoa: [['Table', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess'], ['3.1(a) Outward taxable supplies', r2(L.txval), r2(L.iamt), r2(L.camt), r2(L.samt), r2(L.csamt)], ['3.1(c) Nil rated and exempted', r2(r.t31c), 0, 0, 0, 0], [], ['3.2 Place of supply', 'Taxable value', 'IGST']].concat(r.t32.map((x) => [G.stateLabel(x.pos), r2(x.txval), r2(x.iamt)])) },
          { name: '6.1 Payment of tax', aoa: [['Tax', 'Liability', 'Paid by IGST credit', 'Paid by CGST credit', 'Paid by SGST credit', 'Paid by cess credit', 'Paid from TCS cash', 'Cash to pay']].concat(g.rows.map((x) => [x.head, r2(x.liab), r2(x.fromI), r2(x.fromC), r2(x.fromS), r2(x.fromCs), r2(x.tcs), r2(x.cash)])).concat([['Total', r2(g.T.liab), r2(g.T.fromI), r2(g.T.fromC), r2(g.T.fromS), r2(g.T.fromCs), r2(g.T.tcs), r2(g.T.cash)], [], ['Due date', fmtDate(r.due.gstr3b)], ['Days late', r.days], ['Interest at 18%', r2(r.interest)], ['Late fee', r2(r.lateFee)]]) }
        ]));
      };
    }
  });

  /* ======================= ITC ======================= */
  function itcResult() {
    if (!S.itcBooks || !S.itcTwoB) return null;
    const o = S.itcOpt || (S.itcOpt = { tol: 10, days: 5 });
    S.itcLast = G.reco.itcReco(S.itcBooks, S.itcTwoB, o);
    return S.itcLast;
  }
  async function readItc(files, src) {
    const raw = await UI.readFiles(files);
    let docs = [];
    for (const f of raw) {
      if (f.json) docs = docs.concat(G.reco.docsFromJson(f.json, src));
      else if (f.sheets) docs = docs.concat(G.reco.docsFromTables([f], src));
    }
    return docs;
  }
  UI.view('itc', {
    title: 'ITC reconciliation',
    render() {
      let h = vhead('ITC: purchase register against GSTR-2B', 'Match every purchase invoice with what your suppliers reported. Claim credit only for invoices that appear in GSTR-2B, and chase the rest.');
      h += bizbar();
      h += '<div class="split">' + drop('bz', S.itcBooks ? int(S.itcBooks.length) + ' invoices in your books · replace' : 'Purchase register', 'Excel or CSV from Tally, Busy or your own sheet: supplier GSTIN, invoice number, date, taxable value and tax.', '.xlsx,.xls,.csv,.txt', true) +
        drop('gz', S.itcTwoB ? int(S.itcTwoB.length) + ' documents in GSTR-2B · replace' : 'GSTR-2B or 2A', 'JSON or Excel downloaded from the GST portal: Returns Dashboard → GSTR-2B → Download.', '.json,.xlsx,.xls,.csv,.zip', true) + '</div>';
      if (!S.itcBooks && !S.itcTwoB) h += sampleNote('No files to hand? Load a sample purchase register and GSTR-2B with a few planted differences.', 'data-itc-sample');
      const r = itcResult();
      if (!r) return h;
      const sm = r.sum, c = (k) => (sm[k] ? sm[k].count : 0);
      const at = (k) => (sm[k] ? sm[k].booksTax : 0);
      h += '<div class="block">' + kpis([
        { l: 'Eligible ITC in GSTR-2B', v: money(taxT(r.eligible2B)), hi: true },
        { l: 'ITC in your books', v: money(taxT(r.books)) },
        { l: 'Matched', v: int(c('matched')) + ' invoices' },
        { l: 'To review', v: int(c('mismatch') + c('probable')), bad: c('mismatch') > 0 },
        { l: 'Not in 2B', v: int(c('books-only')), s: money(at('books-only')) + ' ITC at risk', bad: c('books-only') > 0 },
        { l: 'Not in books', v: int(c('2b-only')) }
      ]) + '</div>';
      h += '<div class="row" style="margin-top:14px"><label class="field" style="max-width:180px"><span>Tolerance (₹)</span><input inputmode="decimal" data-tol value="' + S.itcOpt.tol + '"></label><label class="field" style="max-width:180px"><span>Date window (days)</span><input inputmode="numeric" data-days value="' + S.itcOpt.days + '"></label></div>';
      const t = S.itcTab || 'issues';
      h += tabs([{ id: 'issues', label: 'To act on', cnt: r.rows.filter((x) => x.status !== 'matched').length, bad: c('mismatch') + c('books-only') > 0 }, { id: 'matched', label: 'Matched', cnt: c('matched') }, { id: 'suppliers', label: 'By supplier', cnt: r.suppliers.length }], t);
      if (t === 'suppliers') {
        h += tbl([{ h: 'Supplier', f: (s) => esc(s.name || '—') + '<div class="small mono muted">' + esc(s.gstin) + '</div>' }, { h: 'Tax in books', n: 1, f: (s) => amt(s.booksTax) }, { h: 'Tax in 2B', n: 1, f: (s) => amt(s.twoBTax) }, { h: 'Difference', n: 1, f: (s) => amt(s.booksTax - s.twoBTax) }, { h: 'Invoices to review', n: 1, f: (s) => int(s.issues) }], r.suppliers, { stack: true, rowCls: (s) => (Math.abs(s.booksTax - s.twoBTax) > 1 ? 'neg' : '') });
      } else {
        const rows = r.rows.filter((x) => (t === 'matched' ? x.status === 'matched' : x.status !== 'matched'));
        const pg = UI.pager('itc' + t, rows.length, 60);
        h += tbl([
          { h: '', f: (x) => chip(x.status) + (x.how && x.how !== 'exact' ? '<div class="small muted">by ' + (x.how === 'amount' ? 'amount' : 'number format') + '</div>' : '') },
          { h: 'Supplier', f: (x) => esc(x.name || '—') + '<div class="small mono muted">' + esc(x.gstin) + '</div>' },
          { h: 'Invoice in books', f: (x) => (x.books ? esc(x.books.inv) + '<div class="small muted">' + fmtDate(x.books.date) + '</div>' : '—') },
          { h: 'Invoice in 2B', f: (x) => (x.twoB ? esc(x.twoB.inv) + '<div class="small muted">' + fmtDate(x.twoB.date) + (x.twoB.itcavl ? '' : ' · ITC not available') + '</div>' : '—') },
          { h: 'Tax in books', n: 1, f: (x) => (x.books ? amt(taxT(x.books)) : '—') }, { h: 'Tax in 2B', n: 1, f: (x) => (x.twoB ? amt(taxT(x.twoB)) : '—') },
          { h: 'Difference', n: 1, f: (x) => '<b>' + amt(x.dTax) + '</b>' }
        ], rows.slice(pg.from, pg.to), { stack: true, empty: t === 'matched' ? 'No exact matches yet' : 'Nothing to act on. Every invoice matches.' }) + pg.html;
        if (t === 'issues' && rows.length) h += '<div class="panel soft" style="margin-top:16px"><ul class="steps"><li><b>Not in 2B:</b> the supplier has not reported the invoice. Ask them to file it; credit can be taken only once it shows in your GSTR-2B.</li><li><b>Mismatch:</b> amounts differ beyond the tolerance. Check the invoice copy and ask the supplier to amend if their figure is wrong.</li><li><b>Not in books:</b> a supplier reported an invoice you have not recorded. Record it, or tell the supplier if it is not yours.</li></ul></div>';
      }
      h += '<div class="row" style="margin-top:18px"><button class="btn ghost" data-itc-xl>Download Excel</button><a class="btn ghost" href="#gstr3b">Use matched ITC in GSTR-3B</a><button class="link bad" data-itc-clear>Clear files</button></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'bz', async (f) => { const d = await readItc(f, 'books'); if (!d.length) { toast('No invoices found. The sheet needs supplier GSTIN and invoice number columns.', true); return; } S.itcBooks = d; refresh(); });
      bindDrop(el, 'gz', async (f) => { const d = await readItc(f, '2b'); if (!d.length) { toast('No GSTR-2B documents found in that file.', true); return; } S.itcTwoB = d; refresh(); });
      const sb = $('[data-itc-sample]', el);
      if (sb) sb.onclick = () => { const p = UI.profile() || { m: 11, y: 2026 }; const pu = G.sample.purchase(p.m, p.y); S.itcBooks = G.reco.docsFromTables([pu.books], 'books'); S.itcTwoB = G.reco.docsFromJson(pu.twoB.json, '2b'); refresh(); };
      $$('[data-tab]', el).forEach((b) => { b.onclick = () => { S.itcTab = b.dataset.tab; refresh(); }; });
      const tol = $('[data-tol]', el), days = $('[data-days]', el);
      if (tol) tol.onchange = () => { S.itcOpt.tol = Math.max(0, num(tol.value)); refresh(); };
      if (days) days.onchange = () => { S.itcOpt.days = Math.max(0, Math.round(num(days.value))); refresh(); };
      const cl = $('[data-itc-clear]', el);
      if (cl) cl.onclick = () => { S.itcBooks = S.itcTwoB = S.itcLast = null; refresh(); };
      const xb = $('[data-itc-xl]', el);
      if (xb) xb.onclick = () => {
        const r = S.itcLast;
        const d = (x) => (x ? [x.inv, fmtDate(x.date), r2(x.taxable), r2(x.i), r2(x.c), r2(x.s), r2(x.cs)] : ['', '', '', '', '', '', '']);
        UI.saveBook('ITC_reconciliation.xlsx', (X) => UI.book(X, [
          { name: 'Invoices', aoa: [['Status', 'Matched by', 'Supplier GSTIN', 'Supplier', 'Books invoice', 'Books date', 'Books taxable', 'Books IGST', 'Books CGST', 'Books SGST', 'Books cess', '2B invoice', '2B date', '2B taxable', '2B IGST', '2B CGST', '2B SGST', '2B cess', 'Taxable difference', 'Tax difference']].concat(r.rows.map((x) => [x.status, x.how || '', x.gstin, x.name].concat(d(x.books), d(x.twoB), [r2(x.dTx), r2(x.dTax)]))) },
          { name: 'Suppliers', aoa: [['Supplier GSTIN', 'Supplier', 'Tax in books', 'Tax in 2B', 'Difference', 'Invoices to review']].concat(r.suppliers.map((s) => [s.gstin, s.name, r2(s.booksTax), r2(s.twoBTax), r2(s.booksTax - s.twoBTax), s.issues])) }
        ]));
      };
    }
  });

  /* ======================= payments ======================= */
  const PAY_ORDER = ['high-deduction', 'unpaid', 'payment-only', 'returned', 'paid'];
  function payResult() { return S.payFiles ? G.reco.payReco(S.res, S.payFiles, {}) : null; }
  UI.view('payments', {
    title: 'Payment reconciliation',
    render() {
      const res = UI.ensureBuilt();
      const p = UI.profile();
      let h = vhead('Payments: orders against settlements', 'Find orders that were never paid, deductions that look too high, and payments that match no sale.');
      h += bizbar();
      h += drop('pz', 'Drop payment or settlement reports', 'Meesho payments sheet, Flipkart settlement report, Amazon date-range or settlement report, or any sheet with order ID and amount received.', '.xlsx,.xls,.csv,.txt,.zip', true);
      if (!res) h += '<div class="note warn" style="margin-top:14px">Without sales reports every payment shows as unmatched. <a href="#upload">Upload the sales reports</a> for the same period first.</div>';
      if (!S.payFiles && p && p.sample && res) h += sampleNote('Using the sample seller? Load its Meesho payments sheet.', 'data-pay-sample');
      const r = payResult();
      if (!r) return h;
      if (!r.parsed) return h + '<div class="note warn" style="margin-top:16px">No payment rows found. The sheet needs an order ID column and an amount column such as Final Settlement Amount.</div>';
      const s = (k) => r.sum[k] || { count: 0, expected: 0, received: 0 };
      h += '<div class="block">' + kpis([
        { l: 'Received', v: money(r.totalReceived), s: 'for ' + r.scope.map(nm).join(', '), hi: true },
        { l: 'Sale value of these orders', v: money(r.totalExpected) },
        { l: 'Not paid yet', v: int(s('unpaid').count), s: money(s('unpaid').expected), bad: s('unpaid').count > 0 },
        { l: 'High deductions', v: int(s('high-deduction').count), bad: s('high-deduction').count > 0 },
        { l: 'Payment without sale', v: int(s('payment-only').count) }
      ]) + '</div>';
      const all = r.rows.length;
      h += '<div class="status-strip" aria-hidden="true">' + PAY_ORDER.map((k) => s(k).count ? '<i style="width:' + (s(k).count / all * 100) + '%;background:' + ({ paid: 'var(--up-fill)', returned: 'var(--axis)', unpaid: 'var(--bad-fill)', 'high-deduction': 'var(--bad)', 'payment-only': 'var(--warn-fill)' })[k] + '"></i>' : '').join('') + '</div>' +
        '<div class="legend">' + PAY_ORDER.map((k) => chip(k) + ' ' + int(s(k).count)).join('') + '</div>';
      const f = S.payF || '';
      h += '<div class="filters" style="margin-top:16px"><label class="sr" for="pF">Show</label><select id="pF"><option value="">Every order</option>' + PAY_ORDER.map((k) => '<option value="' + k + '"' + sel(f === k) + '>' + esc(UI.chip(k).replace(/<[^>]+>/g, '')) + '</option>').join('') + '</select></div>';
      const rows = r.rows.filter((x) => !f || x.status === f);
      const pg = UI.pager('pay' + f, rows.length, 60);
      h += tbl([
        { h: 'Order', f: (x) => '<span class="mono small">' + esc(x.order) + '</span>' }, { h: 'Platform', f: (x) => esc(nm(x.platform)) }, { h: 'SKU', f: (x) => '<span class="small">' + esc(x.sku) + '</span>' }, { h: 'Sold on', f: (x) => fmtDate(x.date) },
        { h: 'Sale value', n: 1, f: (x) => amt(x.expected) }, { h: 'Received', n: 1, f: (x) => amt(x.received) }, { h: 'Deducted', n: 1, f: (x) => (x.received && x.expected ? amt(x.deduction) + '<div class="small muted">' + pct(x.expected ? x.deduction / x.expected : 0) + '</div>' : '—') },
        { h: 'Paid on', f: (x) => fmtDate(x.payDate) }, { h: '', f: (x) => chip(x.status) }
      ], rows.slice(pg.from, pg.to), { stack: true, empty: 'No orders in this group' }) + pg.html;
      if (r.fees.length) h += '<div class="block"><h3 style="margin-bottom:10px">Fees and deductions in the file</h3>' + bars(r.fees.slice(0, 10).map((x) => ({ label: x.name, value: Math.abs(x.amount) })), { fmt: (v) => money(v) }) + '</div>';
      h += '<div class="row" style="margin-top:18px"><button class="btn ghost" data-pay-xl>Download Excel</button><a class="btn ghost" href="#pnl">See profit and loss</a><button class="link bad" data-pay-clear>Clear files</button></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'pz', async (files) => { const raw = await UI.readFiles(files); S.payFiles = (S.payFiles || []).concat(raw.filter((x) => x.sheets)); refresh(); });
      const sb = $('[data-pay-sample]', el);
      if (sb) sb.onclick = () => { S.payFiles = [G.sample.payments(S.res)]; refresh(); };
      const pf = $('#pF', el);
      if (pf) pf.onchange = () => { S.payF = pf.value; refresh(); };
      const cl = $('[data-pay-clear]', el);
      if (cl) cl.onclick = () => { S.payFiles = null; refresh(); };
      const xb = $('[data-pay-xl]', el);
      if (xb) xb.onclick = () => {
        const r = payResult();
        const feeNames = r.fees.map((x) => x.name);
        UI.saveBook('Payment_reconciliation.xlsx', (X) => UI.book(X, [
          { name: 'Orders', aoa: [['Order', 'Platform', 'SKU', 'Product', 'Sold on', 'Sale value', 'Received', 'Deducted', 'Paid on', 'Payment status in file', 'Result'].concat(feeNames)].concat(r.rows.map((x) => [x.order, nm(x.platform), x.sku, x.desc, fmtDate(x.date), r2(x.expected), r2(x.received), r2(x.deduction), fmtDate(x.payDate), x.payStatus, x.status].concat(feeNames.map((k) => (x.fees[k] ? r2(x.fees[k]) : ''))))) },
          { name: 'Summary', aoa: [['Result', 'Orders', 'Sale value', 'Received']].concat(PAY_ORDER.map((k) => [k, r.sum[k] ? r.sum[k].count : 0, r.sum[k] ? r2(r.sum[k].expected) : 0, r.sum[k] ? r2(r.sum[k].received) : 0])) }
        ]));
      };
    }
  });

  /* ======================= profit and loss ======================= */
  function costs() { return G.store.get(UI.costsKey(), {}); }
  function setCosts(c) { G.store.set(UI.costsKey(), c); }
  UI.view('pnl', {
    title: 'Profit and loss',
    render() {
      const res = UI.ensureBuilt();
      let h = vhead('Profit and loss by platform and product', 'Net sales from your reports, less marketplace fees, product cost, packaging and other spends. GST is left out: it is not your income.');
      h += bizbar();
      if (!res) return h + UI.needRes('Profit starts from the sales in your reports.');
      const c = costs();
      const o = S.pnlOpt;
      const pay = S.payFiles ? payResult() : null;
      const r = G.reco.pnl(res, c, o, pay);
      const T = r.total;
      const hasCosts = Object.keys(c).length > 0;
      h += kpis([
        { l: 'Profit before income tax', v: money(T.profit), s: pct(T.margin) + ' of net sales', hi: true, bad: T.profit < 0 },
        { l: 'Net sales (excl. GST)', v: money(T.revenue) }, { l: 'Marketplace fees', v: money(T.feesNet), s: o.itcOnFees ? 'net of GST credit' : 'incl. GST' },
        { l: 'Product cost', v: money(T.cogs) }, { l: 'Packaging', v: money(T.pack) }, { l: 'Other', v: money(T.other) }
      ]);
      if (!hasCosts) h += '<div class="note warn" style="margin-top:16px">Add product costs to see real profit. Download the template, fill the cost per unit, and drop it back here.' + (UI.profile().sample ? ' <button class="link" data-cost-sample>Use sample costs</button>' : '') + '</div>';
      else if (r.noCost.qty > 0.5) h += '<div class="note warn" style="margin-top:16px">' + int(r.noCost.qty) + ' units worth ' + money(r.noCost.revenue) + ' have no cost yet, so profit is overstated. Fill them in below.</div>';
      h += '<div class="block"><h3 style="margin-bottom:10px">By platform</h3>' + tbl([
        { h: 'Platform', f: (x) => esc(nm(x.platform)) }, { h: 'Units', n: 1, f: (x) => amt(x.qty, 0) }, { h: 'Net sales', n: 1, f: (x) => amt(x.revenue) },
        { h: 'Fees', n: 1, f: (x) => amt(x.feesNet) + '<div class="small muted">' + (x.feeSrc === 'payment file' ? 'from payment file' : (o.feePct[x.platform] != null ? o.feePct[x.platform] : 15) + '% estimate') + '</div>' },
        { h: 'Product cost', n: 1, f: (x) => amt(x.cogs) }, { h: 'Packaging', n: 1, f: (x) => amt(x.pack) }, { h: 'Other', n: 1, f: (x) => amt(x.other) },
        { h: 'Profit', n: 1, f: (x) => '<b>' + amt(x.profit) + '</b>' }, { h: 'Margin', n: 1, f: (x) => pct(x.margin) }
      ], r.platforms, { stack: true, rowCls: (x) => (x.profit < 0 ? 'neg' : ''), foot: ['Total', amt(T.qty, 0), amt(T.revenue), amt(T.feesNet), amt(T.cogs), amt(T.pack), amt(T.other), amt(T.profit), pct(T.margin)] }) + '</div>';
      h += '<details class="panel" style="margin-top:18px"' + (S.pnlOpen ? ' open' : '') + ' data-pnl-opts><summary style="cursor:pointer;font-weight:700">Fees and other spends</summary><p class="muted small" style="margin:10px 0">Fees come from the payment file where you loaded one; otherwise from the percentage of gross sales you set here. Other spends are ads, storage, staff or anything else per platform for the month.</p>' +
        '<div class="scroll"><table class="tbl"><thead><tr><th>Platform</th><th>Fee % of gross sales</th><th>Other spends (₹)</th></tr></thead><tbody>' +
        r.platforms.map((x) => '<tr><td>' + esc(nm(x.platform)) + '</td><td><input class="inline" inputmode="decimal" data-fee="' + x.platform + '" value="' + (o.feePct[x.platform] != null ? o.feePct[x.platform] : 15) + '" aria-label="Fee percent for ' + esc(nm(x.platform)) + '"></td><td><input class="inline" inputmode="decimal" data-oth="' + x.platform + '" value="' + (o.other[x.platform] || '') + '" placeholder="0" aria-label="Other spends for ' + esc(nm(x.platform)) + '"></td></tr>').join('') +
        '</tbody></table></div><label class="check" style="margin-top:12px"><input type="checkbox" data-itcfee' + (o.itcOnFees ? ' checked' : '') + '> I claim GST credit on marketplace fees (fees counted without the 18% GST)</label><div class="row" style="margin-top:12px"><button class="btn sm" data-pnl-save>Apply</button></div></details>';
      const missing = r.skus.filter((x) => !x.hasCost && x.qty > 0);
      if (missing.length) {
        h += '<div class="block"><h3 style="margin-bottom:6px">Products without a cost</h3><p class="muted small" style="margin-bottom:10px">Cost per unit is what you pay for one piece, before GST if you claim credit on purchases.</p>' + tbl([
          { h: 'Product', f: (x) => esc(x.sku) + (x.desc && x.desc !== x.sku ? '<div class="small muted">' + esc(x.desc) + '</div>' : '') }, { h: 'Units sold', n: 1, f: (x) => amt(x.qty, 0) }, { h: 'Net sales', n: 1, f: (x) => amt(x.revenue) },
          { h: 'Cost per unit', f: (x) => '<input class="inline" inputmode="decimal" data-cost="' + esc(x.sku) + '" aria-label="Cost per unit for ' + esc(x.sku) + '">' }, { h: 'Packaging per order', f: (x) => '<input class="inline" inputmode="decimal" data-pack="' + esc(x.sku) + '" aria-label="Packaging for ' + esc(x.sku) + '">' }
        ], missing, { max: 60 }) + '<div class="row" style="margin-top:12px"><button class="btn sm" data-cost-save>Save costs</button></div></div>';
      }
      h += '<div class="block"><h3 style="margin-bottom:10px">By product</h3>' + tbl([
        { h: 'Product', f: (x) => esc(x.sku) + (x.desc && x.desc !== x.sku ? '<div class="small muted">' + esc(x.desc.slice(0, 50)) + '</div>' : '') }, { h: 'Platforms', f: (x) => esc(x.platform.map(nm).join(', ')) },
        { h: 'Units', n: 1, f: (x) => amt(x.qty, 0) }, { h: 'Net sales', n: 1, f: (x) => amt(x.revenue) }, { h: 'Fees (avg)', n: 1, f: (x) => amt(x.fees) }, { h: 'Product cost', n: 1, f: (x) => (x.hasCost ? amt(x.cogs) : '—') },
        { h: 'Profit', n: 1, f: (x) => (x.hasCost ? '<b>' + amt(x.profit) + '</b>' : '—') }, { h: 'Margin', n: 1, f: (x) => (x.hasCost ? pct(x.margin) : '—') }
      ], r.skus, { stack: true, max: 80, rowCls: (x) => (x.hasCost && x.profit < 0 ? 'neg' : '') }) + '</div>';
      h += '<div class="block"><h3 style="margin-bottom:10px">Product costs</h3>' + drop('cz', 'Drop a cost sheet', 'Columns: SKU, Cost per unit, and optionally Packaging per order. Saved for this business in this browser.', '.xlsx,.xls,.csv,.txt', true) +
        '<div class="row" style="margin-top:12px"><button class="btn ghost sm" data-cost-tpl>Download cost template</button><button class="btn ghost sm" data-pnl-xl>Download P&amp;L Excel</button>' + (hasCosts ? '<button class="link bad" data-cost-clear>Clear saved costs</button>' : '') + '</div></div>';
      S.pnlLast = r;
      return h;
    },
    bind(el) {
      const d = $('[data-pnl-opts]', el);
      if (d) d.addEventListener('toggle', () => { S.pnlOpen = d.open; });
      const cs = $('[data-cost-sample]', el);
      if (cs) cs.onclick = () => { const c = {}; G.sample.skuCosts().slice(1).forEach((x) => { c[x[0]] = { cost: x[2], pack: x[3] }; }); setCosts(c); refresh(); };
      const ps = $('[data-pnl-save]', el);
      if (ps) ps.onclick = () => {
        const o = S.pnlOpt;
        $$('[data-fee]', el).forEach((i) => { o.feePct[i.dataset.fee] = Math.max(0, num(i.value)); });
        $$('[data-oth]', el).forEach((i) => { o.other[i.dataset.oth] = Math.max(0, num(i.value)); });
        o.itcOnFees = $('[data-itcfee]', el).checked;
        G.store.set('pnlOpt', o); refresh();
      };
      const sv = $('[data-cost-save]', el);
      if (sv) sv.onclick = () => {
        const c = costs();
        let n = 0;
        $$('[data-cost]', el).forEach((i) => { const v = num(i.value); if (v > 0) { const pk = $('[data-pack="' + CSS.escape(i.dataset.cost) + '"]', el); c[i.dataset.cost] = { cost: v, pack: pk ? num(pk.value) : 0 }; n++; } });
        if (!n) { toast('Enter a cost for at least one product', true); return; }
        setCosts(c); toast(n + ' cost' + (n === 1 ? '' : 's') + ' saved'); refresh();
      };
      bindDrop(el, 'cz', async (files) => {
        const raw = await UI.readFiles(files);
        const got = G.reco.parseCosts(raw);
        const n = Object.keys(got).length;
        if (!n) { toast('No SKU and cost columns found in that sheet.', true); return; }
        setCosts(Object.assign(costs(), got)); toast(n + ' product costs loaded'); refresh();
      });
      const cl = $('[data-cost-clear]', el);
      if (cl) cl.onclick = async () => { if (await UI.ask('Clear saved product costs?', 'Costs for this business are removed from this browser.', 'Clear')) { setCosts({}); refresh(); } };
      const tp = $('[data-cost-tpl]', el);
      if (tp) tp.onclick = () => {
        const c = costs();
        const seen = new Map();
        for (const l of S.res.lines) { const k = l.sku || l.desc; if (k && !seen.has(k)) seen.set(k, l.desc); }
        UI.saveBook('Product_costs_template.xlsx', (X) => UI.book(X, [{ name: 'Costs', aoa: [['SKU', 'Product', 'Cost per unit', 'Packaging per order']].concat([...seen.entries()].map(([k, dsc]) => [k, dsc || '', c[k] ? c[k].cost : '', c[k] ? c[k].pack : ''])) }]));
      };
      const xb = $('[data-pnl-xl]', el);
      if (xb) xb.onclick = () => {
        const r = S.pnlLast, res = S.res;
        UI.saveBook('Profit_and_loss_' + res.gstin + '_' + res.fp + '.xlsx', (X) => UI.book(X, [
          { name: 'Platforms', aoa: [['Platform', 'Orders', 'Units', 'Gross sales incl. GST', 'Returns incl. GST', 'GST', 'Net sales excl. GST', 'Fees', 'Fees used in P&L', 'Fee source', 'Product cost', 'Packaging', 'Other', 'Profit', 'Margin %', 'TCS', 'TDS']].concat(r.platforms.map((x) => [nm(x.platform), x.orders, r2(x.qty), r2(x.gross), r2(x.returns), r2(x.gst), r2(x.revenue), r2(x.fees), r2(x.feesNet), x.feeSrc, r2(x.cogs), r2(x.pack), r2(x.other), r2(x.profit), r2(x.margin * 100), r2(x.tcs), r2(x.tds)])) },
          { name: 'Products', aoa: [['SKU', 'Description', 'Platforms', 'Units', 'Net sales', 'Fees (average rate)', 'Product cost', 'Profit', 'Margin %', 'Cost known']].concat(r.skus.map((x) => [x.sku, x.desc || '', x.platform.map(nm).join(', '), r2(x.qty), r2(x.revenue), r2(x.fees), r2(x.cogs), r2(x.profit), r2(x.margin * 100), x.hasCost ? 'Yes' : 'No'])) }
        ]));
      };
    }
  });

  /* ======================= picklist ======================= */
  function pickResult() {
    if (!S.pickFiles) return null;
    return G.reco.picklist(S.pickFiles, S.pickInc || null);
  }
  async function pickPdf(pk) {
    UI.busy('Making the PDF…');
    try {
      const PL = await G.loadScript('pdflib');
      const doc = await PL.PDFDocument.create();
      const font = await doc.embedFont(PL.StandardFonts.Helvetica), bold = await doc.embedFont(PL.StandardFonts.HelveticaBold);
      const W = 595.28, H = 841.89, M = 36;
      const asc = (s) => String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '?');
      const fit = (s, w, f, z) => { s = asc(s); while (s && f.widthOfTextAtSize(s, z) > w) s = s.slice(0, -1); return s; };
      const cols = [['#', 26], ['SKU', 150], ['Size', 56], ['Product', 196], ['Qty', 38], ['Orders', 38], ['Done', 20]];
      let page, y;
      const head = () => {
        page = doc.addPage([W, H]); y = H - M;
        page.drawText('Picklist', { x: M, y: y - 14, size: 18, font: bold }); y -= 22;
        page.drawText(asc(new Date().toLocaleString('en-IN') + '  |  ' + pk.orders + ' orders  |  ' + pk.units + ' units  |  ' + pk.items.length + ' products'), { x: M, y: y - 10, size: 9, font }); y -= 26;
        let x = M;
        for (const [c, w] of cols) { page.drawText(c, { x: c === 'Qty' || c === 'Orders' ? x + w - bold.widthOfTextAtSize(c, 9) - 4 : x, y, size: 9, font: bold }); x += w; }
        y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1 }); y -= 14;
      };
      head();
      pk.items.forEach((it, i) => {
        if (y < M + 16) head();
        let x = M;
        const cells = [String(i + 1), it.sku || '-', it.size || '-', it.product || '', String(it.qty), String(it.orders), ''];
        cells.forEach((v, k) => {
          const w = cols[k][1];
          const f = k === 4 ? bold : font;
          if (k === 6) page.drawRectangle({ x: x + 4, y: y - 2, width: 10, height: 10, borderWidth: 0.8, borderColor: PL.rgb(0.2, 0.2, 0.2) });
          else { const t = fit(v, w - 6, f, 9.5); page.drawText(t, { x: k === 4 || k === 5 ? x + w - f.widthOfTextAtSize(t, 9.5) - 4 : x, y, size: 9.5, font: f }); }
          x += w;
        });
        y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: PL.rgb(0.8, 0.8, 0.8) }); y -= 13;
      });
      const bytes = await doc.save();
      UI.done();
      UI.save('Picklist_' + G.isoDate(G.todayLocal()) + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
    } catch (e) { UI.done(); toast('Could not make the PDF: ' + e.message, true); }
  }
  UI.view('picklist', {
    title: 'Picklist',
    render() {
      let h = vhead('Picklist from today’s orders', 'Drop the pending orders export from each marketplace. Products are added up across files so you pick each SKU once.');
      h += drop('kz', S.pickFiles ? S.pickFiles.length + ' file' + (S.pickFiles.length === 1 ? '' : 's') + ' loaded · add more' : 'Drop order exports', 'Meesho pending orders, Flipkart orders to dispatch, Amazon unshipped orders, Shopify orders. Needs a SKU or product column; quantity, size and status are used when present.', '.xlsx,.xls,.csv,.txt,.tsv', false);
      if (!S.pickFiles) return h + sampleNote('No export to hand? Load a sample Meesho orders file.', 'data-pick-sample');
      const all = G.reco.picklist(S.pickFiles, null);
      const inc = S.pickInc || new Set(all.statuses.map((x) => x.status));
      const pk = pickResult();
      if (!all.statuses.length) return h + '<div class="note warn" style="margin-top:16px">No SKU or product column found in these files.</div>';
      h += '<div class="block"><h3 style="margin-bottom:8px">Order status to include</h3><div class="row">' + all.statuses.map((x) => '<label class="check"><input type="checkbox" data-st="' + esc(x.status) + '"' + (inc.has(x.status) ? ' checked' : '') + '> ' + esc(x.status) + ' <span class="muted">(' + int(x.count) + ')</span></label>').join('') + '</div></div>';
      h += '<div class="block">' + kpis([{ l: 'Units to pick', v: int(pk.units), hi: true }, { l: 'Orders', v: int(pk.orders) }, { l: 'Products', v: int(pk.items.length) }]) + '</div>';
      h += '<div class="block">' + tbl([
        { h: 'SKU', f: (x) => '<b>' + esc(x.sku || '—') + '</b>' }, { h: 'Size', f: (x) => esc(x.size || '—') }, { h: 'Product', f: (x) => esc((x.product || '').slice(0, 60)) },
        { h: 'Quantity', n: 1, f: (x) => '<b>' + int(x.qty) + '</b>' }, { h: 'Orders', n: 1, f: (x) => int(x.orders) }, { h: 'Courier', f: (x) => esc(x.couriers) }
      ], pk.items, { stack: true, empty: 'No orders with the chosen status' }) + '</div>';
      h += '<div class="row" style="margin-top:18px"><button class="btn" data-pick-pdf' + (pk.items.length ? '' : ' disabled') + '>Download PDF</button><button class="btn ghost" data-pick-xl' + (pk.items.length ? '' : ' disabled') + '>Excel</button><button class="link bad" data-pick-clear>Clear files</button></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'kz', async (files) => { const raw = await UI.readFiles(files); S.pickFiles = (S.pickFiles || []).concat(raw.filter((x) => x.sheets)); S.pickInc = null; refresh(); });
      const sb = $('[data-pick-sample]', el);
      if (sb) sb.onclick = () => { S.pickFiles = [G.sample.orders()]; S.pickInc = null; refresh(); };
      $$('[data-st]', el).forEach((c) => {
        c.onchange = () => {
          const all = G.reco.picklist(S.pickFiles, null);
          if (!S.pickInc) S.pickInc = new Set(all.statuses.map((x) => x.status));
          if (c.checked) S.pickInc.add(c.dataset.st); else S.pickInc.delete(c.dataset.st);
          refresh();
        };
      });
      const cl = $('[data-pick-clear]', el);
      if (cl) cl.onclick = () => { S.pickFiles = null; S.pickInc = null; refresh(); };
      const pd = $('[data-pick-pdf]', el);
      if (pd) pd.onclick = () => pickPdf(pickResult());
      const xb = $('[data-pick-xl]', el);
      if (xb) xb.onclick = () => {
        const pk = pickResult();
        UI.saveBook('Picklist_' + G.isoDate(G.todayLocal()) + '.xlsx', (X) => UI.book(X, [{ name: 'Picklist', aoa: [['SKU', 'Size', 'Product', 'Quantity', 'Orders', 'Courier', 'Picked']].concat(pk.items.map((x) => [x.sku, x.size, x.product, x.qty, x.orders, x.couriers, ''])) }]));
      };
    }
  });

  void gstinInfo; void tabs;
})(window);
