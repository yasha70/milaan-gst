/* Milaan GST — GSTR-1 computation, portal JSON and offline-tool Excel. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { r2, fpOf, fmtDate, dateKey, stateLabel, lastDay, gstinInfo, MONTHS } = G;

  const UQC = [['BAG', 'BAGS'], ['BAL', 'BALE'], ['BDL', 'BUNDLES'], ['BKL', 'BUCKLES'], ['BOU', 'BILLION OF UNITS'], ['BOX', 'BOX'], ['BTL', 'BOTTLES'], ['BUN', 'BUNCHES'], ['CAN', 'CANS'], ['CBM', 'CUBIC METERS'], ['CCM', 'CUBIC CENTIMETERS'], ['CMS', 'CENTIMETERS'], ['CTN', 'CARTONS'], ['DOZ', 'DOZENS'], ['DRM', 'DRUMS'], ['GGK', 'GREAT GROSS'], ['GMS', 'GRAMMES'], ['GRS', 'GROSS'], ['GYD', 'GROSS YARDS'], ['KGS', 'KILOGRAMS'], ['KLR', 'KILOLITRE'], ['KME', 'KILOMETRE'], ['LTR', 'LITRES'], ['MLT', 'MILILITRE'], ['MTR', 'METERS'], ['MTS', 'METRIC TON'], ['NOS', 'NUMBERS'], ['OTH', 'OTHERS'], ['PAC', 'PACKS'], ['PCS', 'PIECES'], ['PRS', 'PAIRS'], ['QTL', 'QUINTAL'], ['ROL', 'ROLLS'], ['SET', 'SETS'], ['SQF', 'SQUARE FEET'], ['SQM', 'SQUARE METERS'], ['SQY', 'SQUARE YARDS'], ['TBS', 'TABLETS'], ['TGM', 'TEN GROSS'], ['THD', 'THOUSANDS'], ['TON', 'TONNES'], ['TUB', 'TUBES'], ['UGS', 'US GALLONS'], ['UNT', 'UNITS'], ['YDS', 'YARDS'], ['NA', 'NOT APPLICABLE']];
  const UQC_DESC = Object.fromEntries(UQC);
  const DOC_TYPES = { 1: 'Invoices for outward supply', 2: 'Invoices for inward supply from unregistered person', 3: 'Revised Invoice', 4: 'Debit Note', 5: 'Credit Note', 6: 'Receipt voucher', 7: 'Payment Voucher', 8: 'Refund voucher', 9: 'Delivery Challan for job work', 10: 'Delivery Challan for supply on approval', 11: 'Delivery Challan in case of liquid gas', 12: 'Delivery Challan in cases other than by way of supply (excluding at S no. 9 to 11)' };
  const NIL_DESC = { INTRB2B: 'Inter-State supplies to registered persons', INTRAB2B: 'Intra-State supplies to registered persons', INTRB2C: 'Inter-State supplies to unregistered persons', INTRAB2C: 'Intra-State supplies to unregistered persons' };

  const WARN_TEXT = {
    'other-gstin': ['info', 'Rows belonging to another GSTIN were set aside'],
    'pos-missing': ['warn', 'Delivery state missing — your home state was assumed'],
    'split-conflict': ['warn', 'Tax type in the report (IGST vs CGST+SGST) does not match the delivery state'],
    'odd-rate': ['warn', 'Unusual GST rate'],
    'tax-mismatch': ['warn', 'Tax amount differs from taxable value × rate by more than ₹1'],
    'qty-missing': ['info', 'Quantity missing — counted as 1'],
    'cancel-ignored': ['info', 'Cancel rows without a matching shipment were ignored'],
    'out-of-period': ['warn', 'Sales dated outside the return period'],
    'b2b-bad-gstin': ['error', 'Buyer GSTIN fails the check-digit test'],
    'b2b-no-invoice': ['error', 'B2B row without an invoice number (order ID used instead)'],
    'gen-note': ['info', 'Credit note numbers generated for returns (report had none)'],
    'hsn-missing': ['error', 'HSN code missing'],
    'hsn-short-b2b': ['warn', 'HSN shorter than required for B2B supplies'],
    'hsn-short-b2c': ['info', 'HSN shorter than required for B2C supplies'],
    'b2cs-negative': ['warn', 'Returns exceed sales for a state and rate in B2CS — kept out of the JSON; report via B2CS amendment (Table 10) of the original month'],
    'hsn-negative': ['warn', 'Net value for an HSN is negative (returns exceed sales)'],
    'eco-missing': ['warn', 'E-commerce operator GSTIN not set (needed for Table 14)'],
    'dup-invoice': ['warn', 'Same invoice number found in more than one file'],
    'dup-order': ['warn', 'Same order sold in two different files. Check that no report was added twice'],
    'note-date': ['info', 'Credit note date moved to the last day of the period'],
    'inv-missing': ['warn', 'Sales without an invoice number, so they cannot be counted in Table 13 (documents issued). Add the marketplace’s invoice report, or enter the series under Documents'],
    'rate-old-slab': ['warn', '12% or 28% on a sale after 22 September 2025, when most goods moved to 5%, 18% or 40%. Check the rate set on the marketplace'],
    'rate-apparel': ['warn', 'Clothing or footwear rate does not follow the rule from 22 September 2025: 5% up to ₹2,500 a piece, 18% above']
  };
  // GST rate changes of 22 September 2025 (56th GST Council)
  const GST2_FROM = 20250922;
  function rateChecks(l) {
    if (l.kind !== 'sale' || !l.rate || dateKey(l.invDate) < GST2_FROM) return;
    const h = l.hsn || '';
    if ((l.rate === 12 || l.rate === 28) && !/^24/.test(h) && !/^210690/.test(h)) l.flags.push('rate-old-slab');
    const apparel = /^6[12]/.test(h), shoes = /^640[1-5]/.test(h);
    if (apparel || shoes) {
      const unit = Math.abs(l.taxable) / Math.max(1, Math.abs(l.qty || 0));
      const want = unit <= 2500 + 0.005 ? 5 : 18;
      if (l.rate !== want && !l.flags.includes('rate-old-slab')) l.flags.push('rate-apparel');
    }
  }

  function periodRange(p) {
    const m = p.m, y = p.y;
    let sm = p.freq === 'Q' ? m - 2 : m, sy = y;
    if (sm <= 0) { sm += 12; sy -= 1; }
    return { from: { y: sy, m: sm, d: 1 }, to: { y, m, d: lastDay(m, y) } };
  }
  const agg = () => ({ txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 });
  function add(a, l, f) { f = f || 1; a.txval += l.taxable * f; a.iamt += l.iamt * f; a.camt += l.camt * f; a.samt += l.samt * f; a.csamt += l.cess * f; }
  function addTo(items, rate, l, f) { if (!items.has(rate)) items.set(rate, agg()); add(items.get(rate), l, f); }
  const taxOf = (a) => a.iamt + a.camt + a.samt + a.csamt;
  const roundAgg = (a) => ({ txval: r2(a.txval), iamt: r2(a.iamt), camt: r2(a.camt), samt: r2(a.samt), csamt: r2(a.csamt) });
  function genNo(prefix, base) {
    const b = String(base || '').toUpperCase().replace(/[^A-Z0-9\/-]/g, '');
    return (prefix + b.slice(-(16 - prefix.length))) || prefix + Date.now().toString().slice(-10);
  }

  function warns() {
    const m = new Map();
    return {
      add(code, l, amount, extra) {
        let w = m.get(code);
        if (!w) { const t = WARN_TEXT[code] || ['warn', code]; w = { code, level: t[0], msg: t[1], count: 0, amount: 0, samples: [] }; m.set(code, w); }
        w.count++; w.amount += amount || 0;
        if (w.samples.length < 6) w.samples.push(extra || (l ? { file: l.file, row: l.row, ref: l.invNo || l.orderId || l.sku || '' } : {}));
      },
      list() { const o = { error: 0, warn: 1, info: 2 }; return [...m.values()].sort((a, b) => o[a.level] - o[b.level] || b.count - a.count); }
    };
  }

  function build(linesAll, profile, opt) {
    opt = Object.assign({ b2csNegative: 'exclude', table14: true, ecoTag: false, excludeOutOfPeriod: false }, opt || {});
    const gstin = profile.gstin;
    const home = gstin.slice(0, 2);
    const fp = fpOf(profile.m, profile.y);
    const limit = G.b2clLimit(profile.m, profile.y);
    const split = G.hsnSplit(profile.m, profile.y);
    const range = periodRange(profile);
    const fromK = dateKey(range.from), toK = dateKey(range.to);
    const minHsn = profile.aato5cr ? 6 : 4;
    const W = warns();
    const PLAT = G.ingest.PLAT;
    const ecoOf = (p) => {
      const pl = PLAT[p];
      const on = profile.ecoOn && Object.prototype.hasOwnProperty.call(profile.ecoOn, p) ? profile.ecoOn[p] : pl ? pl.eco : false;
      return on ? ((profile.eco && profile.eco[p]) || '') : null;
    };
    const hsnFix = profile.hsnFix || {};
    const hsnMap = profile.hsnMap || {};
    const uqcMap = profile.uqc || {};

    // 1. lines of this GSTIN
    const other = new Map();
    const L = [];
    for (const s of linesAll) {
      if (s.sellerGstin && s.sellerGstin !== gstin) { other.set(s.sellerGstin, (other.get(s.sellerGstin) || 0) + 1); continue; }
      const l = Object.assign({}, s, { flags: s.flags.slice() });
      const fk = l.sku || l.desc;
      if (fk && hsnFix[fk]) l.hsn = hsnFix[fk];
      else if (hsnMap[l.hsn || '']) l.hsn = hsnMap[l.hsn || ''];
      L.push(l);
    }
    for (const [g, n] of other) W.add('other-gstin', null, 0, { file: g, row: n + ' rows', ref: g });

    // 2. fill missing delivery state from same order
    const posByOrder = new Map();
    for (const l of L) if (l.pos && l.orderId) posByOrder.set(l.orderId, l.pos);
    for (const l of L) {
      if (l.pos) continue;
      const p = l.orderId && posByOrder.get(l.orderId);
      if (p) l.pos = p; else { l.pos = home; l.flags.push('pos-missing'); }
    }

    // 3. Amazon "Cancel" rows only reverse a shipment present in the same file
    const saleInv = new Set();
    for (const l of L) if (l.kind === 'sale' && l.invNo) saleInv.add(l.src + '|' + l.invNo);
    for (const l of L) {
      if (l.kind !== 'cancel' || l.adapter !== 'amazon') continue;
      if (Math.abs(l.taxable) + Math.abs(l.tax) > 0.005 && !saleInv.has(l.src + '|' + l.invNo)) {
        l.taxable = l.tax = l.cess = l.qty = l.invValue = l.tcsI = l.tcsC = l.tcsS = l.tcsT = l.tds = 0;
        l.flags.push('cancel-ignored');
      }
    }

    // 4. period + classification
    const keep = [];
    const invSrc = new Map();
    for (const l of L) {
      const k = dateKey(l.invDate);
      if (l.kind === 'sale' && k && (k < fromK || k > toK)) {
        l.flags.push('out-of-period');
        if (opt.excludeOutOfPeriod) { W.add('out-of-period', l, l.taxable); continue; }
      }
      l.supply = l.pos === home ? 'INTRA' : 'INTER';
      if (l.supply === 'INTER') { l.iamt = l.tax; l.camt = 0; l.samt = 0; } else { l.iamt = 0; l.camt = l.tax / 2; l.samt = l.tax / 2; }
      if (l.hint && l.hint !== l.supply) l.flags.push('split-conflict');
      l.b2b = !!l.buyerGstin;
      l.nil = !l.rate;
      l.eco = ecoOf(l.platform);
      if (l.b2b && !gstinInfo(l.buyerGstin).valid) l.flags.push('b2b-bad-gstin');
      if (l.kind === 'sale' && !l.invNo && !l.b2b && (Math.abs(l.taxable) > 0.005 || Math.abs(l.invValue) > 0.005)) l.flags.push('inv-missing');
      rateChecks(l);
      if (l.kind === 'sale' && l.invNo) {
        const s = invSrc.get(l.invNo);
        if (!s) invSrc.set(l.invNo, l.src);
        else if (s !== l.src && !l.flags.includes('dup')) { l.flags.push('dup'); W.add('dup-invoice', l, l.taxable); }
      } else if (l.kind === 'sale' && l.orderId) {
        // the same order sold in two different files usually means a report was added twice
        const k = 'o|' + l.platform + '|' + l.orderId + '|' + (l.sku || '');
        const s = invSrc.get(k);
        if (!s) invSrc.set(k, l.src);
        else if (s !== l.src && !l.flags.includes('dup')) { l.flags.push('dup'); W.add('dup-order', l, l.taxable); }
      }
      keep.push(l);
    }
    for (const l of keep) for (const f of l.flags) if (f !== 'dup' && !(f === 'out-of-period' && opt.excludeOutOfPeriod)) W.add(f, l, l.taxable);

    // 5. sections
    const b2b = new Map(), cdnr = new Map(), b2cInv = new Map(), cdnur = new Map(), b2cs = new Map(), nil = new Map(), hsn = new Map(), eco = new Map();
    const periodEnd = range.to;
    const noteDate = (l) => {
      let d = l.noteDate || (l.kind === 'return' ? l.invDate : null) || periodEnd;
      if (dateKey(d) > dateKey(periodEnd)) { d = periodEnd; W.add('note-date', l, 0); }
      return d;
    };
    for (const l of keep) {
      if (l.nil) {
        const k = (l.supply === 'INTER' ? 'INTR' : 'INTRA') + (l.b2b ? 'B2B' : 'B2C');
        nil.set(k, (nil.get(k) || 0) + l.taxable);
      }
      if (l.b2b) {
        if (l.kind === 'return') {
          let no = l.noteNo;
          if (!no) { no = genNo('CN', l.invNo || l.orderId); W.add('gen-note', l, l.taxable); }
          const key = l.buyerGstin + '|' + no;
          let n = cdnr.get(key);
          if (!n) { n = { ctin: l.buyerGstin, name: l.buyerName, nt_num: no, nt_dt: noteDate(l), pos: l.pos, supply: l.supply, val: 0, items: new Map(), platform: l.platform, inum: l.invNo }; cdnr.set(key, n); }
          n.val += -l.invValue;
          if (!l.nil) addTo(n.items, l.rate, l, -1);
        } else {
          let inum = l.invNo;
          if (!inum) { inum = genNo('', l.orderId); W.add('b2b-no-invoice', l, l.taxable); }
          const key = l.buyerGstin + '|' + inum;
          let v = b2b.get(key);
          if (!v) { v = { ctin: l.buyerGstin, name: l.buyerName, inum, idt: l.invDate || periodEnd, pos: l.pos, supply: l.supply, val: 0, items: new Map(), platform: l.platform, eco: l.eco }; b2b.set(key, v); }
          v.val += l.invValue;
          if (!l.nil) addTo(v.items, l.rate, l);
        }
      } else if (l.kind !== 'return' && l.invNo) {
        let g = b2cInv.get(l.invNo);
        if (!g) { g = { inum: l.invNo, idt: l.invDate || periodEnd, pos: l.pos, supply: l.supply, val: 0, lines: [], platform: l.platform, eco: l.eco }; b2cInv.set(l.invNo, g); }
        g.val += l.invValue;
        g.lines.push(l);
      }
    }
    // B2CL invoices
    const b2cl = new Map();
    const b2clSet = new Set();
    for (const g of b2cInv.values()) {
      if (g.supply === 'INTER' && g.val > limit) {
        const items = new Map();
        for (const l of g.lines) { l.sec = 'b2cl'; if (!l.nil) addTo(items, l.rate, l); }
        b2cl.set(g.inum, { inum: g.inum, idt: g.idt, pos: g.pos, val: g.val, items, platform: g.platform, eco: g.eco });
        b2clSet.add(g.inum);
      }
    }
    // B2C lines: B2CS or CDNUR
    for (const l of keep) {
      if (l.b2b || l.nil || l.sec === 'b2cl') continue;
      if (l.kind === 'return' && l.supply === 'INTER' && (b2clSet.has(l.invNo) || Math.abs(l.invValue) > limit)) {
        let no = l.noteNo;
        if (!no) { no = genNo('CN', l.invNo || l.orderId); W.add('gen-note', l, l.taxable); }
        let n = cdnur.get(no);
        if (!n) { n = { typ: 'B2CL', nt_num: no, nt_dt: noteDate(l), pos: l.pos, val: 0, items: new Map(), platform: l.platform, inum: l.invNo }; cdnur.set(no, n); }
        n.val += -l.invValue;
        addTo(n.items, l.rate, l, -1);
        l.sec = 'cdnur';
        continue;
      }
      l.sec = 'b2cs';
      const etin = opt.ecoTag && l.eco ? l.eco : '';
      const key = l.pos + '|' + l.rate + '|' + etin;
      let b = b2cs.get(key);
      if (!b) { b = Object.assign({ pos: l.pos, rate: l.rate, etin, supply: l.supply }, agg()); b2cs.set(key, b); }
      add(b, l);
    }
    for (const l of keep) if (!l.sec) l.sec = l.nil ? 'nil' : l.b2b ? (l.kind === 'return' ? 'cdnr' : 'b2b') : 'b2cs';

    // HSN summary
    for (const l of keep) {
      const h = l.hsn || '';
      const tab = split ? (l.b2b ? 'B2B' : 'B2C') : 'ALL';
      const uqc = uqcMap[h] || (h.startsWith('99') ? 'NA' : 'NOS');
      const key = tab + '|' + h + '|' + l.rate + '|' + uqc;
      let e = hsn.get(key);
      if (!e) { e = Object.assign({ tab, hsn: h, desc: '', uqc, rate: l.rate, qty: 0, val: 0 }, agg()); hsn.set(key, e); }
      if (!e.desc && l.desc) e.desc = l.desc;
      e.qty += uqc === 'NA' ? 0 : l.qty;
      e.val += l.invValue;
      add(e, l);
    }
    for (const e of hsn.values()) {
      if (!e.hsn) W.add('hsn-missing', null, e.txval, { file: 'HSN summary', row: e.tab, ref: 'rate ' + e.rate + '%' });
      else if (e.hsn.length < minHsn) W.add(e.tab === 'B2C' ? 'hsn-short-b2c' : 'hsn-short-b2b', null, e.txval, { file: 'HSN ' + e.hsn, row: e.tab, ref: e.hsn });
      if (e.txval < -0.5) W.add('hsn-negative', null, e.txval, { file: 'HSN ' + e.hsn, row: e.tab, ref: e.hsn });
    }
    const b2csAll = [...b2cs.values()].filter((b) => Math.abs(b.txval) > 0.005 || Math.abs(taxOf(b)) > 0.005).sort((a, b) => a.pos.localeCompare(b.pos) || a.rate - b.rate);
    for (const b of b2csAll) if (b.txval < -0.005) W.add('b2cs-negative', null, b.txval, { file: 'B2CS', row: stateLabel(b.pos), ref: b.rate + '%' });

    // Table 14 (supplies through e-commerce operators, TCS u/s 52)
    for (const l of keep) {
      if (l.eco === null || l.eco === undefined || l.nil) continue;
      const key = l.eco || '?' + l.platform;
      let e = eco.get(key);
      if (!e) { e = Object.assign({ etin: l.eco, platform: l.platform }, agg()); eco.set(key, e); }
      add(e, l);
    }
    for (const e of eco.values()) if (!e.etin) W.add('eco-missing', null, e.txval, { file: PLAT[e.platform] ? PLAT[e.platform].name : e.platform, row: '', ref: 'Table 14' });

    // Documents issued (Table 13)
    const docs = docSeries(keep, fromK, toK, b2b, b2cl, cdnr, cdnur);

    // Summaries
    const byPlat = new Map(), byState = new Map(), byRate = new Map(), byMonth = new Map();
    for (const l of keep) {
      let p = byPlat.get(l.platform);
      if (!p) { p = Object.assign({ platform: l.platform, sales: 0, returns: 0, gross: 0, qty: 0, tcsI: 0, tcsC: 0, tcsS: 0, tcsT: 0, tds: 0, rows: 0, orders: new Set() }, agg()); byPlat.set(l.platform, p); }
      if (l.kind === 'sale') { p.sales += l.taxable; p.gross += l.invValue; } else p.returns += l.taxable;
      add(p, l); p.qty += l.qty; p.rows++;
      p.tcsI += l.tcsI; p.tcsC += l.tcsC; p.tcsS += l.tcsS; p.tcsT += l.tcsT; p.tds += l.tds;
      if (l.orderId) p.orders.add(l.orderId);
      let s = byState.get(l.pos); if (!s) { s = Object.assign({ pos: l.pos }, agg()); byState.set(l.pos, s); } add(s, l);
      let rt = byRate.get(l.rate); if (!rt) { rt = Object.assign({ rate: l.rate }, agg()); byRate.set(l.rate, rt); } add(rt, l);
      const mk = l.invDate ? l.invDate.y * 100 + l.invDate.m : 0;
      let mo = byMonth.get(mk); if (!mo) { mo = Object.assign({ key: mk }, agg()); byMonth.set(mk, mo); } add(mo, l);
    }
    const plats = [...byPlat.values()].map((p) => Object.assign(p, { orders: p.orders.size })).sort((a, b) => b.txval - a.txval);

    const sec = {
      b2b: [...b2b.values()].filter((v) => Math.abs(v.val) > 0.005 || [...v.items.values()].some((a) => Math.abs(a.txval) > 0.005)),
      b2cl: [...b2cl.values()],
      b2cs: b2csAll.filter((b) => opt.b2csNegative === 'include' || b.txval >= 0),
      b2csNeg: opt.b2csNegative === 'include' ? [] : b2csAll.filter((b) => b.txval < 0),
      cdnr: [...cdnr.values()], cdnur: [...cdnur.values()],
      nil: [...nil.entries()].map(([k, v]) => ({ sply_ty: k, nil: v })).filter((x) => Math.abs(x.nil) > 0.005),
      hsn: [...hsn.values()].sort((a, b) => a.tab.localeCompare(b.tab) || a.hsn.localeCompare(b.hsn) || a.rate - b.rate),
      eco: [...eco.values()], docs
    };
    const tot = (arr, f) => arr.reduce((a, x) => { const s = f(x); a.txval += s.txval; a.iamt += s.iamt; a.camt += s.camt; a.samt += s.samt; a.csamt += s.csamt; return a; }, agg());
    const itemsTot = (v) => tot([...v.items.values()], (x) => x);
    const summary = {
      b2b: Object.assign(tot(sec.b2b, itemsTot), { count: sec.b2b.length, parties: new Set(sec.b2b.map((x) => x.ctin)).size, val: sec.b2b.reduce((a, x) => a + x.val, 0) }),
      b2cl: Object.assign(tot(sec.b2cl, itemsTot), { count: sec.b2cl.length, val: sec.b2cl.reduce((a, x) => a + x.val, 0) }),
      b2cs: Object.assign(tot(sec.b2cs, (x) => x), { count: sec.b2cs.length }),
      cdnr: Object.assign(tot(sec.cdnr, itemsTot), { count: sec.cdnr.length, val: sec.cdnr.reduce((a, x) => a + x.val, 0) }),
      cdnur: Object.assign(tot(sec.cdnur, itemsTot), { count: sec.cdnur.length, val: sec.cdnur.reduce((a, x) => a + x.val, 0) }),
      nil: { count: sec.nil.length, txval: sec.nil.reduce((a, x) => a + x.nil, 0) },
      hsn: Object.assign(tot(sec.hsn, (x) => x), { count: sec.hsn.length }),
      eco: Object.assign(tot(sec.eco, (x) => x), { count: sec.eco.length }),
      docs: { count: docs.reduce((a, d) => a + d.rows.length, 0), issued: docs.filter((d) => d.doc_num === 1).reduce((a, d) => a + d.rows.reduce((b, r) => b + r.totnum, 0), 0), cancelled: docs.reduce((a, d) => a + d.rows.reduce((b, r) => b + r.cancel, 0), 0) }
    };
    const liab = agg();
    ['b2b', 'b2cl', 'b2cs'].forEach((k) => { const s = summary[k]; liab.txval += s.txval; liab.iamt += s.iamt; liab.camt += s.camt; liab.samt += s.samt; liab.csamt += s.csamt; });
    ['cdnr', 'cdnur'].forEach((k) => { const s = summary[k]; liab.txval -= s.txval; liab.iamt -= s.iamt; liab.camt -= s.camt; liab.samt -= s.samt; liab.csamt -= s.csamt; });
    const t32 = new Map();
    for (const b of sec.b2cs) if (b.supply === 'INTER') { const v = t32.get(b.pos) || { pos: b.pos, txval: 0, iamt: 0 }; v.txval += b.txval; v.iamt += b.iamt; t32.set(b.pos, v); }
    for (const b of sec.b2cl) { const t = itemsTot(b); const v = t32.get(b.pos) || { pos: b.pos, txval: 0, iamt: 0 }; v.txval += t.txval; v.iamt += t.iamt; t32.set(b.pos, v); }
    for (const n of sec.cdnur) { const t = itemsTot(n); const v = t32.get(n.pos) || { pos: n.pos, txval: 0, iamt: 0 }; v.txval -= t.txval; v.iamt -= t.iamt; t32.set(n.pos, v); }

    return {
      gstin, fp, profile: Object.assign({}, profile), opt, limit, split, range,
      lines: keep, sec, summary, liability: liab, nilTotal: summary.nil.txval,
      t32: [...t32.values()].filter((x) => Math.abs(x.txval) > 0.005).sort((a, b) => a.pos.localeCompare(b.pos)),
      platforms: plats, states: [...byState.values()].sort((a, b) => b.txval - a.txval), rates: [...byRate.values()].sort((a, b) => a.rate - b.rate),
      months: [...byMonth.values()].sort((a, b) => a.key - b.key),
      warnings: W.list(), otherGstins: [...other.entries()].map(([g, n]) => ({ gstin: g, rows: n })),
      builtAt: new Date().toISOString()
    };
  }

  /* Table 13: invoice series from the numbers present */
  function natCmp(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }
  function seriesOf(list) {
    const groups = new Map();
    for (const it of list) {
      const m = it.no.match(/^(.*?)(\d+)$/);
      const key = m ? m[1] + '#' + m[2].length : it.no;
      let g = groups.get(key);
      if (!g) { g = { nums: new Map() }; groups.set(key, g); }
      const prev = g.nums.get(it.no);
      g.nums.set(it.no, prev === undefined ? it.cancel : prev && it.cancel);
    }
    const rows = [];
    for (const g of groups.values()) {
      const nos = [...g.nums.keys()].sort(natCmp);
      const cancel = [...g.nums.values()].filter(Boolean).length;
      rows.push({ from: nos[0], to: nos[nos.length - 1], totnum: nos.length, cancel, net_issue: nos.length - cancel });
    }
    return rows.sort((a, b) => natCmp(a.from, b.from));
  }
  function docSeries(lines, fromK, toK, b2b, b2cl, cdnr, cdnur) {
    const inv = new Map();
    for (const l of lines) {
      if (l.kind === 'return' || !l.invNo) continue;
      const k = dateKey(l.invDate);
      if (k && (k < fromK || k > toK)) continue;
      const cancelled = l.kind === 'cancel';
      const prev = inv.get(l.invNo);
      if (prev === undefined) inv.set(l.invNo, { no: l.invNo, live: !cancelled, cancelled });
      else { prev.live = prev.live || !cancelled; prev.cancelled = prev.cancelled || cancelled; }
    }
    // an invoice whose value nets to zero after a cancel row counts as cancelled
    const netVal = new Map();
    for (const l of lines) if (l.invNo && l.kind !== 'return') netVal.set(l.invNo, (netVal.get(l.invNo) || 0) + l.invValue);
    const invList = [...inv.values()].map((x) => ({ no: x.no, cancel: x.cancelled && Math.abs(netVal.get(x.no) || 0) < 0.5 }));
    const notes = new Map();
    for (const n of cdnr.values()) notes.set(n.nt_num, { no: n.nt_num, cancel: false });
    for (const n of cdnur.values()) notes.set(n.nt_num, { no: n.nt_num, cancel: false });
    for (const l of lines) if (l.kind === 'return' && l.noteNo && !notes.has(l.noteNo)) notes.set(l.noteNo, { no: l.noteNo, cancel: false });
    const out = [];
    if (invList.length) out.push({ doc_num: 1, doc_typ: DOC_TYPES[1], rows: seriesOf(invList) });
    if (notes.size) out.push({ doc_num: 5, doc_typ: DOC_TYPES[5], rows: seriesOf([...notes.values()]) });
    return out;
  }

  /* ---------- portal JSON ---------- */
  function itemsJSON(items, supply, b2cl) {
    return [...items.entries()].filter(([, a]) => Math.abs(a.txval) > 0.004 || Math.abs(taxOf(a)) > 0.004).sort((a, b) => a[0] - b[0]).map(([rt, a]) => {
      const d = { txval: r2(a.txval), rt };
      if (supply === 'INTER' || b2cl) d.iamt = r2(a.iamt); else { d.camt = r2(a.camt); d.samt = r2(a.samt); }
      d.csamt = r2(a.csamt);
      return { num: Math.round(rt * 100) + 1, itm_det: d };
    });
  }
  function toJSON(res, extraDocs) {
    const j = { gstin: res.gstin, fp: res.fp, version: 'GST3.2.2', hash: 'hash' };
    const s = res.sec;
    if (s.b2b.length) {
      const by = new Map();
      for (const v of s.b2b) {
        const it = itemsJSON(v.items, v.supply);
        if (!it.length) continue;
        if (!by.has(v.ctin)) by.set(v.ctin, []);
        by.get(v.ctin).push({ inum: v.inum, idt: fmtDate(v.idt), val: r2(v.val), pos: v.pos, rchrg: 'N', inv_typ: 'R', itms: it });
      }
      j.b2b = [...by.entries()].map(([ctin, inv]) => ({ ctin, inv }));
      if (!j.b2b.length) delete j.b2b;
    }
    if (s.b2cl.length) {
      const by = new Map();
      for (const v of s.b2cl) {
        if (!by.has(v.pos)) by.set(v.pos, []);
        by.get(v.pos).push({ inum: v.inum, idt: fmtDate(v.idt), val: r2(v.val), itms: itemsJSON(v.items, 'INTER', true) });
      }
      j.b2cl = [...by.entries()].map(([pos, inv]) => ({ pos, inv }));
    }
    const b2cs = s.b2cs;
    if (b2cs.length) {
      j.b2cs = b2cs.map((b) => {
        const o = { sply_ty: b.supply, pos: b.pos, typ: b.etin ? 'E' : 'OE' };
        if (b.etin) o.etin = b.etin;
        o.txval = r2(b.txval); o.rt = b.rate;
        if (b.supply === 'INTER') o.iamt = r2(b.iamt); else { o.camt = r2(b.camt); o.samt = r2(b.samt); }
        o.csamt = r2(b.csamt);
        return o;
      });
    }
    if (s.cdnr.length) {
      const by = new Map();
      for (const n of s.cdnr) {
        const it = itemsJSON(n.items, n.supply);
        if (!it.length) continue;
        if (!by.has(n.ctin)) by.set(n.ctin, []);
        by.get(n.ctin).push({ ntty: 'C', nt_num: n.nt_num, nt_dt: fmtDate(n.nt_dt), pos: n.pos, rchrg: 'N', inv_typ: 'R', val: r2(n.val), itms: it });
      }
      j.cdnr = [...by.entries()].map(([ctin, nt]) => ({ ctin, nt }));
      if (!j.cdnr.length) delete j.cdnr;
    }
    if (s.cdnur.length) j.cdnur = s.cdnur.map((n) => ({ typ: 'B2CL', ntty: 'C', nt_num: n.nt_num, nt_dt: fmtDate(n.nt_dt), pos: n.pos, val: r2(n.val), itms: itemsJSON(n.items, 'INTER', true) }));
    if (s.nil.length) j.nil = { inv: s.nil.map((x) => ({ sply_ty: x.sply_ty, expt_amt: 0, nil_amt: r2(x.nil), ngsup_amt: 0 })) };
    if (s.hsn.length) {
      const row = (e, i) => ({ num: i + 1, hsn_sc: e.hsn, desc: (e.desc || '').replace(/[^\w\s.,\-\/&()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30), uqc: e.uqc, qty: r2(e.qty), rt: e.rate, txval: r2(e.txval), iamt: r2(e.iamt), camt: r2(e.camt), samt: r2(e.samt), csamt: r2(e.csamt) });
      const valid = s.hsn.filter((e) => e.hsn && Math.abs(e.txval) > 0.004);
      if (res.split) {
        const b = valid.filter((e) => e.tab === 'B2B').map(row), c = valid.filter((e) => e.tab === 'B2C').map(row);
        j.hsn = {};
        if (b.length) j.hsn.hsn_b2b = b;
        if (c.length) j.hsn.hsn_b2c = c;
      } else j.hsn = { data: valid.map(row) };
    }
    const docs = extraDocs || s.docs;
    if (docs.length) j.doc_issue = { doc_det: docs.filter((d) => d.rows.length).map((d) => ({ doc_num: d.doc_num, doc_typ: d.doc_typ, docs: d.rows.map((r, i) => ({ num: i + 1, from: r.from, to: r.to, totnum: r.totnum, cancel: r.cancel, net_issue: r.totnum - r.cancel })) })) };
    if (res.opt.table14) {
      const e = s.eco.filter((x) => x.etin && Math.abs(x.txval) > 0.004);
      if (e.length) j.supeco = { clttx: e.map((x) => ({ etin: x.etin, suppval: r2(x.txval), igst: r2(x.iamt), cgst: r2(x.camt), sgst: r2(x.samt), cess: r2(x.csamt) })) };
    }
    return j;
  }

  /* ---------- Excel workbook (offline tool layout + workings) ---------- */
  const xd = (d) => (d ? G.pad2(d.d) + '-' + MONTHS[d.m - 1].slice(0, 3) + '-' + d.y : '');
  function sheetWithSummary(X, title, sumLabels, sumValues, headers, rows) {
    const aoa = [[title], sumLabels, sumValues, headers].concat(rows);
    const ws = X.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(12, Math.min(40, String(h).length + 2)) }));
    return ws;
  }
  function workbook(res, extraDocs) {
    const X = root.XLSX;
    const wb = X.utils.book_new();
    const s = res.sec, S = res.summary, p = res.profile;
    const per = MONTHS[p.m - 1] + ' ' + p.y + (p.freq === 'Q' ? ' (quarter)' : '');
    // Summary
    const sumRows = [
      [G.BRAND + ' — GSTR-1 working'], ['GSTIN', res.gstin], ['Legal name', p.name || ''], ['Return period', per], ['Generated', new Date().toLocaleString('en-IN')], [],
      ['Section', 'Records', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess'],
      ['4A B2B invoices', S.b2b.count, r2(S.b2b.txval), r2(S.b2b.iamt), r2(S.b2b.camt), r2(S.b2b.samt), r2(S.b2b.csamt)],
      ['5 B2C large invoices', S.b2cl.count, r2(S.b2cl.txval), r2(S.b2cl.iamt), 0, 0, r2(S.b2cl.csamt)],
      ['7 B2C others (net)', S.b2cs.count, r2(S.b2cs.txval), r2(S.b2cs.iamt), r2(S.b2cs.camt), r2(S.b2cs.samt), r2(S.b2cs.csamt)],
      ['9B Credit notes — registered', S.cdnr.count, r2(S.cdnr.txval), r2(S.cdnr.iamt), r2(S.cdnr.camt), r2(S.cdnr.samt), r2(S.cdnr.csamt)],
      ['9B Credit notes — unregistered', S.cdnur.count, r2(S.cdnur.txval), r2(S.cdnur.iamt), 0, 0, r2(S.cdnur.csamt)],
      ['8 Nil rated', S.nil.count, r2(S.nil.txval), 0, 0, 0, 0],
      ['Net liability', '', r2(res.liability.txval), r2(res.liability.iamt), r2(res.liability.camt), r2(res.liability.samt), r2(res.liability.csamt)],
      ['12 HSN summary', S.hsn.count, r2(S.hsn.txval), r2(S.hsn.iamt), r2(S.hsn.camt), r2(S.hsn.samt), r2(S.hsn.csamt)],
      ['14 Supplies through e-commerce operators', S.eco.count, r2(S.eco.txval), r2(S.eco.iamt), r2(S.eco.camt), r2(S.eco.samt), r2(S.eco.csamt)], [],
      ['Platform', 'Rows', 'Sales (taxable)', 'Returns (taxable)', 'Net taxable', 'Tax', 'TCS in report', 'Income-tax TDS (194-O / 393)']
    ].concat(res.platforms.map((x) => [G.ingest.PLAT[x.platform] ? G.ingest.PLAT[x.platform].name : x.platform, x.rows, r2(x.sales), r2(x.returns), r2(x.txval), r2(taxOf(x)), r2(x.tcsT), r2(x.tds)]));
    const ws0 = X.utils.aoa_to_sheet(sumRows);
    ws0['!cols'] = [{ wch: 40 }, { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 }];
    X.utils.book_append_sheet(wb, ws0, 'Summary');

    const posL = (c) => stateLabel(c);
    const ecoName = (pl) => (G.ingest.PLAT[pl] ? G.ingest.PLAT[pl].name : pl);
    // b2b
    const b2bRows = [];
    for (const v of s.b2b) for (const [rt, a] of v.items) b2bRows.push([v.ctin, v.name || '', v.inum, xd(v.idt), r2(v.val), posL(v.pos), 'N', '', 'Regular B2B', '', rt, r2(a.txval), r2(a.csamt)]);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For B2B, SEZ, DE (4A, 4B, 6B, 6C)', ['No. of Recipients', '', 'No. of Invoices', '', 'Total Invoice Value', '', '', '', '', '', '', 'Total Taxable Value', 'Total Cess'], [S.b2b.parties, '', S.b2b.count, '', r2(S.b2b.val), '', '', '', '', '', '', r2(S.b2b.txval), r2(S.b2b.csamt)], ['GSTIN/UIN of Recipient', 'Receiver Name', 'Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Reverse Charge', 'Applicable % of Tax Rate', 'Invoice Type', 'E-Commerce GSTIN', 'Rate', 'Taxable Value', 'Cess Amount'], b2bRows), 'b2b,sez,de');
    // b2cl
    const b2clRows = [];
    for (const v of s.b2cl) for (const [rt, a] of v.items) b2clRows.push([v.inum, xd(v.idt), r2(v.val), posL(v.pos), '', rt, r2(a.txval), r2(a.csamt), '']);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For B2CL(5)', ['No. of Invoices', '', 'Total Inv Value', '', '', '', 'Total Taxable Value', 'Total Cess', ''], [S.b2cl.count, '', r2(S.b2cl.val), '', '', '', r2(S.b2cl.txval), r2(S.b2cl.csamt), ''], ['Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'], b2clRows), 'b2cl');
    // b2cs
    const b2csRows = s.b2cs.map((b) => [b.etin ? 'E' : 'OE', posL(b.pos), '', b.rate, r2(b.txval), r2(b.csamt), b.etin || '']);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For B2CS(7)', ['', '', '', '', 'Total Taxable  Value', 'Total Cess', ''], ['', '', '', '', r2(S.b2cs.txval), r2(S.b2cs.csamt), ''], ['Type', 'Place Of Supply', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'], b2csRows), 'b2cs');
    // cdnr
    const cdnrRows = [];
    for (const n of s.cdnr) for (const [rt, a] of n.items) cdnrRows.push([n.ctin, n.name || '', n.nt_num, xd(n.nt_dt), 'C', posL(n.pos), 'N', 'Regular B2B', r2(n.val), '', rt, r2(a.txval), r2(a.csamt)]);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For CDNR(9B)', ['No. of Recipients', '', 'No. of Notes', '', '', '', '', '', 'Total Note Value', '', '', 'Total Taxable Value', 'Total Cess'], [new Set(s.cdnr.map((n) => n.ctin)).size, '', S.cdnr.count, '', '', '', '', '', r2(S.cdnr.val), '', '', r2(S.cdnr.txval), r2(S.cdnr.csamt)], ['GSTIN/UIN of Recipient', 'Receiver Name', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Reverse Charge', 'Note Supply Type', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'], cdnrRows), 'cdnr');
    // cdnur
    const cdnurRows = [];
    for (const n of s.cdnur) for (const [rt, a] of n.items) cdnurRows.push(['B2CL', n.nt_num, xd(n.nt_dt), 'C', posL(n.pos), r2(n.val), '', rt, r2(a.txval), r2(a.csamt)]);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For CDNUR(9B)', ['', 'No. of Notes/Vouchers', '', '', '', 'Total Note Value', '', '', 'Total Taxable Value', 'Total Cess'], ['', S.cdnur.count, '', '', '', r2(S.cdnur.val), '', '', r2(S.cdnur.txval), r2(S.cdnur.csamt)], ['UR Type', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'], cdnurRows), 'cdnur');
    // exemp
    const nilRows = ['INTRB2B', 'INTRAB2B', 'INTRB2C', 'INTRAB2C'].map((k) => { const x = s.nil.find((n) => n.sply_ty === k); return [NIL_DESC[k], x ? r2(x.nil) : 0, 0, 0]; });
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For Nil rated, exempted and non GST outward supplies (8)', ['', 'Total Nil Rated Supplies', 'Total Exempted Supplies', 'Total Non-GST Supplies'], ['', r2(S.nil.txval), 0, 0], ['Description', 'Nil Rated Supplies', 'Exempted(other than nil rated/non GST supply)', 'Non-GST Supplies'], nilRows), 'exemp');
    // hsn
    const hsnHead = ['HSN', 'Description', 'UQC', 'Total Quantity', 'Total Value', 'Rate', 'Taxable Value', 'Integrated Tax Amount', 'Central Tax Amount', 'State/UT Tax Amount', 'Cess Amount'];
    const hsnRow = (e) => [e.hsn, e.desc.slice(0, 30), e.uqc + '-' + (UQC_DESC[e.uqc] || ''), r2(e.qty), r2(e.val), e.rate, r2(e.txval), r2(e.iamt), r2(e.camt), r2(e.samt), r2(e.csamt)];
    const tabs = res.split ? [['B2B', 'hsn(b2b)'], ['B2C', 'hsn(b2c)']] : [['ALL', 'hsn']];
    for (const [tab, name] of tabs) {
      const rows = s.hsn.filter((e) => e.tab === tab);
      const t = rows.reduce((a, e) => { a.txval += e.txval; a.iamt += e.iamt; a.camt += e.camt; a.samt += e.samt; a.csamt += e.csamt; a.val += e.val; return a; }, { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0, val: 0 });
      X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For HSN(12)' + (tab === 'ALL' ? '' : ' ' + tab), ['No. of HSN', '', '', '', 'Total Value', '', 'Total Taxable Value', 'Total Integrated Tax', 'Total Central Tax', 'Total State/UT Tax', 'Total Cess'], [rows.length, '', '', '', r2(t.val), '', r2(t.txval), r2(t.iamt), r2(t.camt), r2(t.samt), r2(t.csamt)], hsnHead, rows.map(hsnRow)), name);
    }
    // docs
    const docs = extraDocs || s.docs;
    const docRows = [];
    for (const d of docs) for (const r of d.rows) docRows.push([d.doc_typ, r.from, r.to, r.totnum, r.cancel]);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary of documents issued during the tax period (13)', ['', '', '', 'Total Number', 'Total Cancelled'], ['', '', '', docRows.reduce((a, r) => a + r[3], 0), docRows.reduce((a, r) => a + r[4], 0)], ['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Number', 'Cancelled'], docRows), 'docs');
    // eco (Table 14)
    const ecoRows = s.eco.filter((e) => e.etin).map((e) => ['Liable to collect tax u/s 52(TCS)', e.etin, ecoName(e.platform), r2(e.txval), r2(e.iamt), r2(e.camt), r2(e.samt), r2(e.csamt)]);
    X.utils.book_append_sheet(wb, sheetWithSummary(X, 'Summary For Supplies through ECO-14', ['', 'No. of E-Commerce Operators', '', 'Total Net Value of Supplies', 'Total Integrated Tax', 'Total Central Tax', 'Total State/UT Tax', 'Total Cess'], ['', ecoRows.length, '', r2(S.eco.txval), r2(S.eco.iamt), r2(S.eco.camt), r2(S.eco.samt), r2(S.eco.csamt)], ['Nature of Supply', 'GSTIN of E-Commerce Operator', 'E-Commerce Operator Name', 'Net value of supplies', 'Integrated tax', 'Central tax', 'State/UT tax', 'Cess'], ecoRows), 'eco');
    // workings
    const st = [['Place of supply', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess']].concat(res.states.map((x) => [posL(x.pos), r2(x.txval), r2(x.iamt), r2(x.camt), r2(x.samt), r2(x.csamt)]));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(st), 'State-wise');
    const rt = [['Rate %', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess']].concat(res.rates.map((x) => [x.rate, r2(x.txval), r2(x.iamt), r2(x.camt), r2(x.samt), r2(x.csamt)]));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rt), 'Rate-wise');
    const wr = [['Level', 'Check', 'Rows', 'Value affected', 'Examples']].concat(res.warnings.map((w) => [w.level, w.msg, w.count, r2(w.amount), w.samples.map((x) => [x.file, x.row, x.ref].filter(Boolean).join(' ')).join(' | ')]));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(wr), 'Checks');
    const tx = [['File', 'Row', 'Platform', 'Type', 'Section', 'Invoice no', 'Invoice date', 'Order ID', 'Buyer GSTIN', 'Place of supply', 'SKU', 'HSN', 'Qty', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST', 'Cess', 'Invoice value', 'TCS', 'TDS', 'Checks']]
      .concat(res.lines.map((l) => [l.file, l.row, ecoName(l.platform), l.kind, (l.sec || '').toUpperCase(), l.invNo, fmtDate(l.invDate), l.orderId, l.buyerGstin, posL(l.pos), l.sku, l.hsn, r2(l.qty), l.rate, r2(l.taxable), r2(l.iamt), r2(l.camt), r2(l.samt), r2(l.cess), r2(l.invValue), r2(l.tcsT), r2(l.tds), l.flags.join(', ')]));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(tx), 'Transactions');
    return wb;
  }

  G.gstr1 = { build, toJSON, workbook, periodRange, UQC, UQC_DESC, DOC_TYPES, NIL_DESC, WARN_TEXT, taxOf, seriesOf, xd };
})(typeof window !== 'undefined' ? window : globalThis);
