/* Milaan GST — GSTR-3B, TCS reconciliation, ITC (2A/2B) matching, payments, P&L, picklist. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { num, r2, str, upper, normH, parseDate, dateKey, daysBetween, gstinInfo } = G;

  function pickCols(t, spec) {
    const used = new Set(), map = {};
    for (const f in spec) {
      let idx = -1;
      for (const c of spec[f]) { const i = t.keys.indexOf(c); if (i >= 0 && !used.has(i)) { idx = i; break; } }
      if (idx < 0 && t.subKeys) for (const c of spec[f]) { const i = t.subKeys.indexOf(c); if (i >= 0 && !used.has(i)) { idx = i; break; } }
      if (idx < 0) for (const c of spec[f]) { if (c.indexOf(' ') < 0) continue; const i = t.keys.findIndex((k, j) => !used.has(j) && (' ' + k + ' ').includes(' ' + c + ' ')); if (i >= 0) { idx = i; break; } }
      if (idx >= 0) { map[f] = idx; used.add(idx); }
    }
    return map;
  }
  function tablesOf(files) {
    const out = [];
    for (const f of files) {
      if (f.sheets) for (const sh of f.sheets) { const t = G.ingest.extractTable(sh.rows); if (t && t.data.length) out.push({ file: f.name, sheet: sh.name, t }); }
    }
    return out;
  }

  /* =================== GSTR-3B =================== */
  function setOff(liab, itc) {
    // work in whole paise so every column adds up exactly as shown
    const p2 = (v) => Math.max(0, r2(+v || 0));
    const L = { i: p2(liab.i), c: p2(liab.c), s: p2(liab.s), cs: p2(liab.cs) };
    const C = { i: p2(itc.i), c: p2(itc.c), s: p2(itc.s), cs: p2(itc.cs) };
    const u = { ii: 0, ic: 0, is: 0, cc: 0, ci: 0, ss: 0, si: 0, cscs: 0 };
    const take = (from, to, key) => { const x = Math.min(C[from], L[to]); C[from] = r2(C[from] - x); L[to] = r2(L[to] - x); u[key] = r2(u[key] + x); };
    take('i', 'i', 'ii');
    // IGST credit next covers the CGST/SGST that their own credit cannot (Rule 88A: IGST credit is used up first)
    const gapC = Math.max(0, L.c - C.c), gapS = Math.max(0, L.s - C.s);
    let x = Math.min(C.i, r2(gapC)); C.i = r2(C.i - x); L.c = r2(L.c - x); u.ic = r2(u.ic + x);
    x = Math.min(C.i, r2(gapS)); C.i = r2(C.i - x); L.s = r2(L.s - x); u.is = r2(u.is + x);
    take('i', 'c', 'ic'); take('i', 's', 'is');
    take('c', 'c', 'cc'); take('c', 'i', 'ci');
    take('s', 's', 'ss'); take('s', 'i', 'si');
    take('cs', 'cs', 'cscs');
    return { use: u, cash: L, carry: C };
  }
  const LATE_CAP = { nil: 500, a: 2000, b: 5000, c: 10000 };
  function lateFee(days, isNil, slab) {
    if (days <= 0) return 0;
    const perDay = isNil ? 20 : 50;
    return Math.min(days * perDay, isNil ? LATE_CAP.nil : LATE_CAP[slab || 'a']);
  }
  const CAT_X = ['22', '23', '24', '27', '29', '30', '32', '33', '36', '37', '26', '25', '34', '35', '31'];
  function dueDates(p) {
    const m = p.m, y = p.y;
    const nm = m === 12 ? 1 : m + 1, ny = m === 12 ? y + 1 : y;
    const st = (p.gstin || '').slice(0, 2);
    const q = p.freq === 'Q';
    const out = q ? { gstr1: { y: ny, m: nm, d: 13 }, gstr3b: { y: ny, m: nm, d: CAT_X.includes(st) ? 22 : 24 } } : { gstr1: { y: ny, m: nm, d: 11 }, gstr3b: { y: ny, m: nm, d: 20 } };
    // extensions notified by the government, entered in the admin panel
    const ov = G.site && G.site.dueOverride;
    if (ov) {
      const a = ov(q ? 'GSTR-1 (QRMP)' : 'GSTR-1', y, m, p.gstin), b = ov(q ? 'GSTR-3B (QRMP)' : 'GSTR-3B', y, m, p.gstin);
      if (a) out.gstr1 = { y: a.y, m: a.m, d: a.d, ext: true };
      if (b) out.gstr3b = { y: b.y, m: b.m, d: b.d, ext: true };
    }
    return out;
  }
  function gstr3b(res, itc, tcs, filing) {
    const L = res.liability;
    const so = setOff({ i: L.iamt, c: L.camt, s: L.samt, cs: L.csamt }, itc || {});
    const t = tcs || { i: 0, c: 0, s: 0 };
    const afterTcs = {
      i: Math.max(0, r2(so.cash.i - (t.i || 0))), c: Math.max(0, r2(so.cash.c - (t.c || 0))), s: Math.max(0, r2(so.cash.s - (t.s || 0))), cs: so.cash.cs,
      left: { i: Math.max(0, r2((t.i || 0) - so.cash.i)), c: Math.max(0, r2((t.c || 0) - so.cash.c)), s: Math.max(0, r2((t.s || 0) - so.cash.s)) }
    };
    const due = dueDates(res.profile);
    let days = 0, interest = 0, fee = 0;
    if (filing) {
      days = Math.max(0, daysBetween(due.gstr3b, filing));
      // Rule 88B: no interest on the part paid from cash already in the ledger by the due date (accepted TCS)
      const cashTax = afterTcs.i + afterTcs.c + afterTcs.s + afterTcs.cs;
      interest = r2(cashTax * 0.18 * days / 365);
      const isNil = Math.abs(L.txval) < 0.01 && res.nilTotal < 0.01;
      fee = lateFee(days, isNil, res.profile.slab || 'a');
    }
    return { t31a: L, t31c: res.nilTotal, t32: res.t32, itc: itc || { i: 0, c: 0, s: 0, cs: 0 }, setoff: so, tcs: t, cash: afterTcs, due, days, interest, lateFee: fee };
  }

  /* =================== TCS reconciliation =================== */
  const ECO_NAMES = { amazon: ['amazon'], flipkart: ['flipkart', 'shopsy'], meesho: ['fashnear', 'meesho'], myntra: ['myntra'], jiomart: ['reliance retail', 'jiomart'], ajio: ['ajio'], snapdeal: ['acevector', 'snapdeal', 'jasper'], glowroad: ['glowroad'], limeroad: ['limeroad'], tatacliq: ['tata unistore', 'tata cliq'], nykaa: ['nykaa', 'fsn e commerce'], citymall: ['citymall', 'city mall'], firstcry: ['firstcry', 'brainbees'], pepperfry: ['pepperfry', 'trendsutra'], snapmint: ['snapmint'], roposo: ['roposo', 'glance'] };
  const TCS_SPEC = {
    gstin: ['gstin of e commerce operator', 'gstin of ecommerce operator', 'gstin of the e commerce operator', 'gstin of e commerce operator collector', 'gstin of collector', 'gstin of deductor collector', 'gstin of deductor', 'e commerce operator gstin', 'eco gstin', 'etin', 'gstin'],
    name: ['trade name', 'trade legal name', 'legal name', 'name of e commerce operator', 'name of collector', 'name of deductor collector', 'name'],
    period: ['tax period', 'return period', 'month', 'period'],
    gross: ['gross value of supplies', 'gross value of supplies made', 'gross value', 'value of supplies made', 'gross amount'],
    returned: ['value of supplies returned', 'value of supplies return', 'supplies returned', 'value of returns', 'returns'],
    net: ['net amount liable for tcs', 'net value of supplies', 'net amount liable', 'amount liable for tcs', 'net amount', 'net value'],
    igst: ['integrated tax', 'igst', 'integrated tax amount', 'tcs igst', 'amount of tax integrated tax'],
    cgst: ['central tax', 'cgst', 'central tax amount', 'tcs cgst', 'amount of tax central tax'],
    sgst: ['state ut tax', 'state tax', 'sgst', 'sgst utgst', 'state ut tax amount', 'tcs sgst', 'amount of tax state ut tax']
  };
  function parseTcs(files) {
    const rows = [];
    for (const { file, t } of tablesOf(files)) {
      const c = pickCols(t, TCS_SPEC);
      if (c.gstin === undefined || (c.net === undefined && c.gross === undefined)) continue;
      for (const r of t.data) {
        const g = upper(r[c.gstin]).replace(/\s/g, '');
        if (!gstinInfo(g).valid) continue;
        const gross = c.gross !== undefined ? num(r[c.gross]) : 0, ret = c.returned !== undefined ? Math.abs(num(r[c.returned])) : 0;
        const net = c.net !== undefined ? num(r[c.net]) : gross - ret;
        rows.push({ gstin: g, name: c.name !== undefined ? str(r[c.name]) : '', period: c.period !== undefined ? str(r[c.period]) : '', gross: gross || net + ret, returned: ret, net, i: c.igst !== undefined ? num(r[c.igst]) : 0, c: c.cgst !== undefined ? num(r[c.cgst]) : 0, s: c.sgst !== undefined ? num(r[c.sgst]) : 0, file });
      }
    }
    return rows;
  }
  function platformOfEco(row, profile) {
    if (profile.ecoMap && profile.ecoMap[row.gstin]) return profile.ecoMap[row.gstin];
    for (const p in profile.eco || {}) if (profile.eco[p] === row.gstin) return p;
    const n = (row.name || '').toLowerCase();
    for (const p in ECO_NAMES) if (ECO_NAMES[p].some((k) => n.includes(k))) return p;
    return '';
  }
  function tcsReco(res, ecoRows, profile, tol) {
    tol = tol || { abs: 10, pct: 0.001 };
    const books = new Map();
    for (const l of res.lines) {
      if (!l.rate) continue;
      const pl = G.ingest.PLAT[l.platform];
      const on = profile.ecoOn && l.platform in profile.ecoOn ? profile.ecoOn[l.platform] : pl && pl.eco;
      if (!on) continue;
      let b = books.get(l.platform);
      if (!b) { b = { platform: l.platform, sales: 0, returns: 0, net: 0, tcs: 0, tax: 0 }; books.set(l.platform, b); }
      if (l.kind === 'sale') b.sales += l.taxable; else b.returns -= l.taxable;
      b.net += l.taxable; b.tcs += l.tcsT; b.tax += l.tax;
    }
    const eco = new Map();
    for (const r of ecoRows) {
      const p = platformOfEco(r, profile) || '?' + r.gstin;
      let e = eco.get(p);
      if (!e) { e = { platform: p, gstin: r.gstin, name: r.name, gross: 0, returned: 0, net: 0, i: 0, c: 0, s: 0 }; eco.set(p, e); }
      e.gross += r.gross; e.returned += r.returned; e.net += r.net; e.i += r.i; e.c += r.c; e.s += r.s;
    }
    const keys = new Set([...books.keys(), ...eco.keys()]);
    const rows = [];
    for (const k of keys) {
      const b = books.get(k), e = eco.get(k);
      const row = { platform: k.startsWith('?') ? '' : k, gstin: e ? e.gstin : (profile.eco && profile.eco[k]) || '', name: e ? e.name : '', books: b || null, eco: e || null };
      const bn = b ? b.net : 0, en = e ? e.net : 0;
      row.diff = bn - en;
      row.diffPct = en ? row.diff / en : bn ? 1 : 0;
      row.ecoTcs = e ? e.i + e.c + e.s : 0;
      row.expectedTcs = en * 0.005;
      row.reportTcs = b ? b.tcs : 0;
      row.tcsRateOk = !e || Math.abs(row.ecoTcs - row.expectedTcs) <= Math.max(1, row.expectedTcs * 0.01);
      if (!e) row.status = 'no-eco';
      else if (!b) row.status = 'no-books';
      else row.status = Math.abs(row.diff) <= Math.max(tol.abs, Math.abs(en) * tol.pct) ? 'matched' : 'mismatch';
      rows.push(row);
    }
    rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    const credit = { i: 0, c: 0, s: 0 };
    for (const e of eco.values()) { credit.i = r2(credit.i + e.i); credit.c = r2(credit.c + e.c); credit.s = r2(credit.s + e.s); }
    return { rows, credit, matched: rows.filter((r) => r.status === 'matched').length, mismatched: rows.filter((r) => r.status !== 'matched').length };
  }

  /* =================== ITC: GSTR-2B / 2A vs purchase register =================== */
  const BOOK_SPEC = {
    gstin: ['supplier gstin', 'gstin of supplier', 'party gstin', 'vendor gstin', 'gstin uin of supplier', 'supplier gst number', 'gstin'],
    name: ['supplier name', 'party name', 'vendor name', 'trade legal name', 'name of supplier', 'name'],
    inv: ['invoice no', 'invoice number', 'supplier invoice no', 'bill no', 'bill number', 'document number', 'doc no', 'inv no', 'invoice details invoice number', 'invoice'],
    date: ['invoice date', 'bill date', 'document date', 'invoice details invoice date', 'date'],
    val: ['invoice value', 'invoice details invoice value', 'bill amount', 'invoice amount', 'total amount', 'gross amount', 'total'],
    taxable: ['taxable value', 'taxable amount', 'assessable value', 'taxable'],
    igst: ['igst', 'igst amount', 'integrated tax', 'tax amount integrated tax', 'integrated tax amount'],
    cgst: ['cgst', 'cgst amount', 'central tax', 'tax amount central tax', 'central tax amount'],
    sgst: ['sgst', 'sgst amount', 'state ut tax', 'tax amount state ut tax', 'sgst utgst', 'state tax'],
    cess: ['cess', 'cess amount', 'tax amount cess'],
    itcavl: ['itc availability'], rev: ['supply attract reverse charge', 'reverse charge']
  };
  function docsFromTables(files, src) {
    const out = [];
    for (const { file, sheet, t } of tablesOf(files)) {
      if (src === '2b' && /^(read me|readme|itc available|itc not available|summary)/i.test(sheet)) continue;
      const c = pickCols(t, BOOK_SPEC);
      if (c.gstin === undefined || c.inv === undefined) continue;
      for (const r of t.data) {
        const g = upper(r[c.gstin]).replace(/\s/g, '');
        if (g.length !== 15) continue;
        const d = {
          src, file, sheet, gstin: g, name: c.name !== undefined ? str(r[c.name]) : '', inv: str(r[c.inv]), date: parseDate(c.date !== undefined ? r[c.date] : ''),
          val: c.val !== undefined ? num(r[c.val]) : 0, taxable: c.taxable !== undefined ? num(r[c.taxable]) : 0,
          i: c.igst !== undefined ? num(r[c.igst]) : 0, c: c.cgst !== undefined ? num(r[c.cgst]) : 0, s: c.sgst !== undefined ? num(r[c.sgst]) : 0, cs: c.cess !== undefined ? num(r[c.cess]) : 0,
          itcavl: c.itcavl !== undefined ? upper(r[c.itcavl]) !== 'NO' && upper(r[c.itcavl]) !== 'N' : true, note: /cdn|credit/i.test(sheet) ? 'Credit note' : ''
        };
        if (!d.inv) continue;
        if (d.note) { d.taxable = -Math.abs(d.taxable); d.i = -Math.abs(d.i); d.c = -Math.abs(d.c); d.s = -Math.abs(d.s); d.cs = -Math.abs(d.cs); d.val = -Math.abs(d.val); }
        out.push(d);
      }
    }
    return out;
  }
  function docsFromJson(json, src) {
    const out = [];
    const data = json.data && json.data.docdata ? json.data.docdata : json.docdata || json;
    const push = (ctin, trdnm, inv, isNote) => {
      let tx = 0, i = 0, c = 0, s = 0, cs = 0;
      for (const it of inv.items || inv.itms || []) {
        const d = it.itm_det || it;
        tx += num(d.txval); i += num(d.igst != null ? d.igst : d.iamt); c += num(d.cgst != null ? d.cgst : d.camt); s += num(d.sgst != null ? d.sgst : d.samt); cs += num(d.cess != null ? d.cess : d.csamt);
      }
      if (!(inv.items || inv.itms)) { tx = num(inv.txval); i = num(inv.igst); c = num(inv.cgst); s = num(inv.sgst); cs = num(inv.cess); }
      const sg = isNoteCredit(inv, isNote) ? -1 : 1;
      out.push({ src, file: 'JSON', sheet: isNote ? 'CDNR' : 'B2B', gstin: upper(ctin), name: trdnm || '', inv: str(inv.inum || inv.ntnum || inv.nt_num), date: parseDate(inv.dt || inv.idt || inv.nt_dt), val: sg * Math.abs(num(inv.val)), taxable: sg * Math.abs(tx), i: sg * Math.abs(i), c: sg * Math.abs(c), s: sg * Math.abs(s), cs: sg * Math.abs(cs), itcavl: str(inv.itcavl || 'Y').toUpperCase() !== 'N', note: isNote ? 'Credit note' : '' });
    };
    const isNoteCredit = (n, isNote) => isNote && str(n.typ || n.ntty || 'C').toUpperCase() !== 'D';
    for (const sup of data.b2b || []) for (const inv of sup.inv || []) push(sup.ctin, sup.trdnm, inv, false);
    for (const sup of data.cdnr || []) for (const nt of sup.nt || []) push(sup.ctin, sup.trdnm, nt, true);
    return out;
  }
  const normInv = (s) => upper(s).replace(/[^A-Z0-9]/g, '');
  const coreInv = (s) => upper(s).replace(/\b(20)?\d{2}\s*[-\/]\s*(20)?\d{2}\b/g, ' ').replace(/[^A-Z0-9]/g, '').replace(/(^|[A-Z])0+(\d)/g, '$1$2');
  const taxT = (d) => d.i + d.c + d.s + d.cs;
  function itcReco(books, twoB, opt) {
    opt = Object.assign({ tol: 10, days: 5 }, opt || {});
    const pairs = [];
    const usedB = new Set(), used2 = new Set();
    const index = (arr, f) => { const m = new Map(); arr.forEach((d, i) => { const k = d.gstin + '|' + f(d.inv); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
    const i2 = index(twoB, normInv), c2 = index(twoB, coreInv);
    books.forEach((b, bi) => {
      const k = b.gstin + '|' + normInv(b.inv);
      const cand = (i2.get(k) || []).find((j) => !used2.has(j));
      if (cand !== undefined) { pairs.push({ b: bi, t: cand, how: 'exact' }); usedB.add(bi); used2.add(cand); }
    });
    books.forEach((b, bi) => {
      if (usedB.has(bi)) return;
      const cand = (c2.get(b.gstin + '|' + coreInv(b.inv)) || []).find((j) => !used2.has(j));
      if (cand !== undefined) { pairs.push({ b: bi, t: cand, how: 'number-format' }); usedB.add(bi); used2.add(cand); }
    });
    books.forEach((b, bi) => {
      if (usedB.has(bi)) return;
      const j = twoB.findIndex((t, ti) => !used2.has(ti) && t.gstin === b.gstin && Math.abs(taxT(t) - taxT(b)) <= opt.tol && Math.abs(t.taxable - b.taxable) <= opt.tol && (!t.date || !b.date || Math.abs(daysBetween(t.date, b.date)) <= opt.days));
      if (j >= 0) { pairs.push({ b: bi, t: j, how: 'amount' }); usedB.add(bi); used2.add(j); }
    });
    const rows = [];
    for (const p of pairs) {
      const b = books[p.b], t = twoB[p.t];
      const dTx = b.taxable - t.taxable, dTax = taxT(b) - taxT(t);
      const dateDiff = b.date && t.date ? daysBetween(t.date, b.date) : 0;
      let status = Math.abs(dTx) <= opt.tol && Math.abs(dTax) <= opt.tol ? 'matched' : 'mismatch';
      if (p.how !== 'exact' && status === 'matched') status = 'probable';
      rows.push({ status, how: p.how, gstin: b.gstin, name: b.name || t.name, books: b, twoB: t, dTx, dTax, dateDiff });
    }
    books.forEach((b, i) => { if (!usedB.has(i)) rows.push({ status: 'books-only', gstin: b.gstin, name: b.name, books: b, twoB: null, dTx: b.taxable, dTax: taxT(b), dateDiff: 0 }); });
    twoB.forEach((t, i) => { if (!used2.has(i)) rows.push({ status: '2b-only', gstin: t.gstin, name: t.name, books: null, twoB: t, dTx: -t.taxable, dTax: -taxT(t), dateDiff: 0 }); });
    const order = { mismatch: 0, 'books-only': 1, '2b-only': 2, probable: 3, matched: 4 };
    rows.sort((a, b) => order[a.status] - order[b.status] || a.gstin.localeCompare(b.gstin));
    const sum = {};
    for (const r of rows) {
      const s = sum[r.status] || (sum[r.status] = { count: 0, booksTax: 0, twoBTax: 0 });
      s.count++; if (r.books) s.booksTax += taxT(r.books); if (r.twoB) s.twoBTax += taxT(r.twoB);
    }
    const sup = new Map();
    for (const r of rows) {
      const s = sup.get(r.gstin) || { gstin: r.gstin, name: r.name, booksTax: 0, twoBTax: 0, issues: 0 };
      if (r.books) s.booksTax += taxT(r.books); if (r.twoB) s.twoBTax += taxT(r.twoB);
      if (r.status !== 'matched') s.issues++;
      if (!s.name && r.name) s.name = r.name;
      sup.set(r.gstin, s);
    }
    const heads = (arr) => arr.reduce((a, d) => { a.i += d.i; a.c += d.c; a.s += d.s; a.cs += d.cs; return a; }, { i: 0, c: 0, s: 0, cs: 0 });
    const eligible2B = heads(twoB.filter((t) => t.itcavl));
    const matchedITC = heads(rows.filter((r) => r.twoB && r.books && r.twoB.itcavl).map((r) => ({ i: Math.min(r.books.i, r.twoB.i), c: Math.min(r.books.c, r.twoB.c), s: Math.min(r.books.s, r.twoB.s), cs: Math.min(r.books.cs, r.twoB.cs) })));
    return { rows, sum, suppliers: [...sup.values()].sort((a, b) => Math.abs(b.booksTax - b.twoBTax) - Math.abs(a.booksTax - a.twoBTax)), eligible2B, matchedITC, books: heads(books), opt };
  }

  /* =================== payments =================== */
  const PAY_SPEC = {
    order: ['sub order no', 'sub order num', 'suborder id', 'order item id', 'order id', 'amazon order id', 'order number', 'order no', 'order'],
    amount: ['final settlement amount', 'settlement value rs', 'settlement value', 'bank settlement value rs', 'net settlement amount', 'net settlement', 'settlement amount', 'amount settled', 'net payout', 'total', 'net amount', 'amount'],
    date: ['payment date', 'settlement date', 'date time', 'posted date', 'deposit date', 'transaction date', 'date'],
    status: ['live order status', 'order status', 'status', 'transaction type', 'type'],
    sku: ['supplier sku', 'sku', 'seller sku']
  };
  const normOrder = (s) => upper(s).replace(/\s+/g, '');
  function payReco(res, files, opt) {
    opt = Object.assign({ highPct: 0.35 }, opt || {});
    const pays = new Map();
    const feeTotals = new Map();
    let parsed = 0;
    for (const { t } of tablesOf(files)) {
      const c = pickCols(t, PAY_SPEC);
      if (c.order === undefined || c.amount === undefined) continue;
      const feeCols = t.keys.map((k, i) => ({ k, i, h: t.headers[i] })).filter((x) => /commission|fee|charge|tcs|tds|penalty|recovery|deduction|waiver|compensation|claim/.test(x.k) && x.i !== c.amount && !/rate|percentage|reason|\bid$|total sale|sale amount|price|listing/.test(x.k));
      for (const r of t.data) {
        const o = normOrder(r[c.order]);
        if (!o) continue;
        parsed++;
        let p = pays.get(o);
        if (!p) { p = { order: o, amount: 0, rows: 0, date: null, status: '', fees: {}, sku: c.sku !== undefined ? str(r[c.sku]) : '' }; pays.set(o, p); }
        p.amount += num(r[c.amount]); p.rows++;
        const d = c.date !== undefined ? parseDate(r[c.date]) : null;
        if (d && (!p.date || dateKey(d) > dateKey(p.date))) p.date = d;
        if (c.status !== undefined && str(r[c.status])) p.status = str(r[c.status]);
        for (const fc of feeCols) { const v = num(r[fc.i]); if (v) { p.fees[fc.h] = (p.fees[fc.h] || 0) + v; feeTotals.set(fc.h, (feeTotals.get(fc.h) || 0) + v); } }
      }
    }
    const sales = new Map();
    if (res) for (const l of res.lines) {
      if (!l.orderId) continue;
      const o = normOrder(l.orderId);
      let s = sales.get(o);
      if (!s) { s = { order: o, platform: l.platform, gross: 0, returned: 0, sku: l.sku, desc: l.desc, date: l.invDate }; sales.set(o, s); }
      if (l.kind === 'sale') s.gross += l.invValue; else s.returned += -l.invValue;
    }
    // only judge orders of the platforms this payment file covers
    let scope = opt.platforms;
    if (!scope) { scope = new Set(); for (const o of pays.keys()) { const s = sales.get(o); if (s) scope.add(s.platform); } }
    const rows = [];
    const all = new Set([...pays.keys()]);
    for (const [o, s] of sales) if (scope.has(s.platform)) all.add(o);
    for (const o of all) {
      const s = sales.get(o), p = pays.get(o);
      const expected = s ? s.gross - s.returned : 0;
      const isRet = (s && s.returned > 0.5 && s.gross - s.returned < 0.5) || (p && /return|rto|refund|cancel/i.test(p.status));
      let status;
      if (!p) status = isRet ? 'returned' : 'unpaid';
      else if (!s) status = 'payment-only';
      else if (isRet) status = 'returned';
      else status = p.amount <= 0 ? 'unpaid' : (expected - p.amount) / (expected || 1) > opt.highPct ? 'high-deduction' : 'paid';
      if (s && !p && s.gross < 0.5) continue;
      rows.push({ order: o, platform: s ? s.platform : '', sku: (s && s.sku) || (p && p.sku) || '', desc: s ? s.desc : '', date: s ? s.date : null, expected, received: p ? p.amount : 0, deduction: p && s ? expected - p.amount : 0, payDate: p ? p.date : null, payStatus: p ? p.status : '', fees: p ? p.fees : {}, status });
    }
    const order = { 'high-deduction': 0, unpaid: 1, 'payment-only': 2, returned: 3, paid: 4 };
    rows.sort((a, b) => order[a.status] - order[b.status] || b.expected - a.expected);
    const sum = {};
    for (const r of rows) { const s = sum[r.status] || (sum[r.status] = { count: 0, expected: 0, received: 0 }); s.count++; s.expected += r.expected; s.received += r.received; }
    return { rows, sum, scope: [...scope], fees: [...feeTotals.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)), parsed, totalExpected: rows.reduce((a, r) => a + r.expected, 0), totalReceived: rows.reduce((a, r) => a + r.received, 0) };
  }

  /* =================== P&L =================== */
  function parseCosts(files) {
    const out = {};
    for (const { t } of tablesOf(files)) {
      const c = pickCols(t, { sku: ['sku', 'seller sku', 'sku code', 'supplier sku', 'item code'], cost: ['cost per unit', 'cost price', 'purchase price', 'unit cost', 'cost', 'cogs'], pack: ['packaging per order', 'packaging cost', 'packing cost', 'packaging'] });
      if (c.sku === undefined || c.cost === undefined) continue;
      for (const r of t.data) { const s = str(r[c.sku]); if (s) out[s] = { cost: num(r[c.cost]), pack: c.pack !== undefined ? num(r[c.pack]) : 0 }; }
    }
    return out;
  }
  function pnl(res, costs, opt, pay) {
    opt = Object.assign({ feePct: {}, other: {}, itcOnFees: true }, opt || {});
    const plats = new Map(), skus = new Map(), months = new Map();
    const P = (k) => { let p = plats.get(k); if (!p) { p = { platform: k, gross: 0, returns: 0, net: 0, gst: 0, revenue: 0, qty: 0, orders: new Set(), cogs: 0, pack: 0, fees: 0, feeSrc: 'estimate', other: 0, tcs: 0, tds: 0 }; plats.set(k, p); } return p; };
    const missing = new Set();
    const noCost = { qty: 0, revenue: 0 };
    const orderSku = new Map();
    const payFees = new Map();
    if (pay) for (const r of pay.rows) {
      if (r.sku) orderSku.set(r.order, r.sku);
      if (!r.platform) continue;
      let f = 0;
      for (const k in r.fees) if (!/tcs|tds/i.test(k)) f += Math.abs(r.fees[k]);
      if (f) payFees.set(r.platform, (payFees.get(r.platform) || 0) + f);
    }
    for (const l0 of res.lines) {
      const l = !l0.sku && l0.orderId && orderSku.has(upper(l0.orderId).replace(/\s+/g, '')) ? Object.assign({}, l0, { sku: orderSku.get(upper(l0.orderId).replace(/\s+/g, '')) }) : l0;
      const p = P(l.platform);
      if (l.kind === 'sale') p.gross += l.invValue; else p.returns += l.invValue;
      p.net += l.invValue; p.gst += l.tax + l.cess; p.revenue += l.taxable; p.qty += l.qty; p.tcs += l.tcsT; p.tds += l.tds;
      const c = costs[l.sku];
      if (l.kind === 'sale' && l.orderId && !p.orders.has(l.orderId)) { p.orders.add(l.orderId); if (c && c.pack) p.pack += c.pack; }
      if (!c) { noCost.qty += l.qty; noCost.revenue += l.taxable; }
      const cogs = c ? c.cost * l.qty : 0;
      if (!c && l.sku) missing.add(l.sku);
      p.cogs += cogs;
      const key = l.sku || l.desc || '(no SKU)';
      let s = skus.get(key);
      if (!s) { s = { sku: key, desc: l.desc, platform: new Set(), qty: 0, revenue: 0, cogs: 0, hasCost: !!c }; skus.set(key, s); }
      s.platform.add(l.platform); s.qty += l.qty; s.revenue += l.taxable; s.cogs += cogs;
      const mk = l.invDate ? l.invDate.y * 100 + l.invDate.m : 0;
      const mo = months.get(mk) || { key: mk, revenue: 0, cogs: 0 };
      mo.revenue += l.taxable; mo.cogs += cogs; months.set(mk, mo);
    }
    // fees come from the payment file where it covers the platform, otherwise the % estimate
    for (const p of plats.values()) {
      p.orders = p.orders.size;
      if (payFees.has(p.platform)) { p.fees = payFees.get(p.platform); p.feeSrc = 'payment file'; }
      else p.fees = p.gross * ((opt.feePct[p.platform] != null ? opt.feePct[p.platform] : 15) / 100);
      p.feesNet = opt.itcOnFees ? p.fees / 1.18 : p.fees;
      p.other = num(opt.other[p.platform]);
      p.profit = p.revenue - p.feesNet - p.cogs - p.pack - p.other;
      p.margin = p.revenue ? p.profit / p.revenue : 0;
    }
    const list = [...plats.values()].sort((a, b) => b.revenue - a.revenue);
    const T = list.reduce((a, p) => { for (const k of ['gross', 'returns', 'net', 'gst', 'revenue', 'fees', 'feesNet', 'cogs', 'pack', 'other', 'profit', 'tcs', 'tds', 'qty', 'orders']) a[k] = (a[k] || 0) + p[k]; return a; }, {});
    T.margin = T.revenue ? T.profit / T.revenue : 0;
    const feeRate = T.revenue ? T.feesNet / T.revenue : 0;
    const skuList = [...skus.values()].map((s) => { s.platform = [...s.platform]; s.fees = s.revenue * feeRate; s.profit = s.revenue - s.fees - s.cogs; s.margin = s.revenue ? s.profit / s.revenue : 0; return s; }).sort((a, b) => b.revenue - a.revenue);
    return { platforms: list, total: T, skus: skuList, missing: [...missing], noCost, months: [...months.values()].sort((a, b) => a.key - b.key) };
  }

  /* =================== picklist =================== */
  const PICK_SPEC = {
    sku: ['sku', 'seller sku', 'supplier sku', 'lineitem sku', 'sku code', 'sku id', 'item sku'],
    product: ['product name', 'product title', 'item description', 'lineitem name', 'product', 'title', 'item name', 'description'],
    size: ['size', 'variant', 'variation', 'variant title', 'size variant'],
    qty: ['quantity', 'qty', 'item quantity', 'lineitem quantity', 'units'],
    status: ['reason for credit entry', 'order status', 'status', 'fulfillment status', 'live order status', 'event sub type'],
    order: ['sub order no', 'order id', 'order item id', 'order number', 'name'],
    courier: ['courier partner', 'courier', 'shipping provider', 'carrier', 'logistics partner']
  };
  function picklist(files, include) {
    const items = new Map(), statuses = new Map();
    let orders = 0;
    for (const { t } of tablesOf(files)) {
      const c = pickCols(t, PICK_SPEC);
      if (c.sku === undefined && c.product === undefined) continue;
      for (const r of t.data) {
        const st = c.status !== undefined ? str(r[c.status]) || '(blank)' : '(all)';
        statuses.set(st, (statuses.get(st) || 0) + 1);
        if (include && !include.has(st)) continue;
        const sku = c.sku !== undefined ? str(r[c.sku]) : '';
        const size = c.size !== undefined ? str(r[c.size]) : '';
        const key = (sku || str(r[c.product])) + '|' + size;
        const it = items.get(key) || { sku, size, product: c.product !== undefined ? str(r[c.product]) : '', qty: 0, orders: 0, couriers: new Set() };
        it.qty += c.qty !== undefined ? num(r[c.qty]) || 1 : 1; it.orders++; orders++;
        if (c.courier !== undefined && str(r[c.courier])) it.couriers.add(str(r[c.courier]));
        items.set(key, it);
      }
    }
    const list = [...items.values()].map((x) => Object.assign(x, { couriers: [...x.couriers].join(', ') })).sort((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku));
    return { items: list, statuses: [...statuses.entries()].map(([s, n]) => ({ status: s, count: n })).sort((a, b) => b.count - a.count), orders, units: list.reduce((a, x) => a + x.qty, 0) };
  }

  G.reco = { pickCols, tablesOf, setOff, lateFee, dueDates, gstr3b, parseTcs, tcsReco, platformOfEco, docsFromTables, docsFromJson, itcReco, normInv, coreInv, taxT, payReco, parseCosts, pnl, picklist, CAT_X, ECO_NAMES };
})(typeof window !== 'undefined' ? window : globalThis);
