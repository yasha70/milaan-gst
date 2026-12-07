/* Milaan GST — free utilities: GSTR-1 JSON ⇄ Excel, error report, validator, GSTIN check, calculators, due dates. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { num, r2, str, upper, normH, gstinInfo, STATE_NAME, parseDate, fmtDate, dateKey, RATES, MONTHS, pad2, lastDay } = G;

  const LABEL = {
    ctin: 'Recipient GSTIN', inum: 'Invoice no', idt: 'Invoice date', val: 'Value', pos: 'Place of supply', rchrg: 'Reverse charge', inv_typ: 'Invoice type', etin: 'E-commerce GSTIN',
    num: 'Item no', txval: 'Taxable value', rt: 'Rate %', iamt: 'IGST', camt: 'CGST', samt: 'SGST/UTGST', csamt: 'Cess', sply_ty: 'Supply type', typ: 'Type',
    nt_num: 'Note no', nt_dt: 'Note date', ntty: 'Note type', hsn_sc: 'HSN', desc: 'Description', uqc: 'UQC', qty: 'Quantity', nil_amt: 'Nil rated', expt_amt: 'Exempted', ngsup_amt: 'Non-GST',
    doc_num: 'Doc no', doc_typ: 'Document type', from: 'From', to: 'To', totnum: 'Total', cancel: 'Cancelled', net_issue: 'Net issued', suppval: 'Net value of supplies', igst: 'IGST', cgst: 'CGST', sgst: 'SGST/UTGST', cess: 'Cess',
    exp_typ: 'Export type', sbpcode: 'Port code', sbnum: 'Shipping bill no', sbdt: 'Shipping bill date', ad_amt: 'Advance amount', _part: 'Part', flag: 'Flag', chksum: 'Checksum', error_msg: 'Error message', error_cd: 'Error code'
  };
  const SECTION_NAME = { b2b: '4A B2B', b2ba: '9A B2B amended', b2cl: '5 B2C large', b2cla: '9A B2CL amended', b2cs: '7 B2C others', b2csa: '10 B2CS amended', cdnr: '9B Credit/debit notes (registered)', cdnra: '9C CDNR amended', cdnur: '9B Credit/debit notes (unregistered)', cdnura: '9C CDNUR amended', exp: '6A Exports', expa: '9A Exports amended', at: '11A Advances received', ata: '11A Advances amended', txpd: '11B Advance adjusted', txpda: '11B Advance adjusted amended', nil: '8 Nil / exempt', hsn: '12 HSN summary', doc_issue: '13 Documents issued', supeco: '14 Supplies through ECO', supecoa: '14A ECO amended', ecom: '15 Supplies u/s 9(5)', ecoma: '15A amended' };
  const SKIP_TOP = new Set(['gstin', 'fp', 'gt', 'cur_gt', 'version', 'hash', 'chksum', 'filing_typ', 'ret_period']);

  function flatObj(o, out, pre) {
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) flatObj(v, out, pre);
      else if (!Array.isArray(v)) out[k] = v;
    }
    return out;
  }
  function flatten(section) {
    const rows = [];
    const walk = (obj, ctx) => {
      const base = Object.assign({}, ctx);
      const arrays = [];
      for (const [k, v] of Object.entries(obj)) {
        if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object') arrays.push([k, v]); else base[k] = v.join(', '); }
        else if (v && typeof v === 'object') flatObj(v, base);
        else base[k] = v;
      }
      if (!arrays.length) { rows.push(base); return; }
      for (const [k, arr] of arrays) for (const it of arr) walk(it, arrays.length > 1 ? Object.assign({}, base, { _part: k }) : base);
    };
    if (Array.isArray(section)) section.forEach((x) => walk(x, {})); else if (section && typeof section === 'object') walk(section, {});
    const cols = [];
    rows.forEach((r) => Object.keys(r).forEach((k) => { if (!cols.includes(k)) cols.push(k); }));
    return { cols, rows };
  }
  function unwrap(json) {
    if (json && json.data && typeof json.data === 'object' && !Array.isArray(json.data) && (json.data.b2b || json.data.b2cs || json.data.hsn)) return json.data;
    return json;
  }
  function jsonSections(json) {
    const j = unwrap(json);
    const out = [];
    for (const [k, v] of Object.entries(j)) {
      if (SKIP_TOP.has(k) || v == null || typeof v !== 'object') continue;
      const f = flatten(v);
      if (!f.rows.length) continue;
      const tot = { txval: 0, tax: 0 };
      for (const r of f.rows) { tot.txval += num(r.txval != null ? r.txval : r.suppval != null ? r.suppval : r.nil_amt); tot.tax += num(r.iamt != null ? r.iamt : r.igst) + num(r.camt != null ? r.camt : r.cgst) + num(r.samt != null ? r.samt : r.sgst) + num(r.csamt != null ? r.csamt : r.cess); }
      out.push({ key: k, name: SECTION_NAME[k] || k, cols: f.cols, rows: f.rows, txval: tot.txval, tax: tot.tax });
    }
    return { gstin: j.gstin || '', fp: j.fp || j.ret_period || '', sections: out };
  }
  function jsonWorkbook(info) {
    const X = root.XLSX;
    const wb = X.utils.book_new();
    const sum = [['GSTIN', info.gstin], ['Return period', info.fp], [], ['Section', 'Rows', 'Taxable value', 'Tax']].concat(info.sections.map((s) => [s.name, s.rows.length, r2(s.txval), r2(s.tax)]));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(sum), 'Summary');
    for (const s of info.sections) {
      const aoa = [s.cols.map((c) => LABEL[c] || c)].concat(s.rows.map((r) => s.cols.map((c) => (r[c] == null ? '' : r[c]))));
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), s.key.slice(0, 31));
    }
    return wb;
  }

  /* ---------- offline-tool Excel to JSON ---------- */
  function sheetRows(sheets, re) {
    const sh = sheets.find((s) => re.test(s.name.trim()));
    if (!sh) return null;
    const hdr = sh.rows.findIndex((r) => r.some((c) => /^(gstin\/uin of recipient|invoice number|type|ur type|hsn|nature of document|description|note number|nature of supply)$/i.test(str(c))));
    if (hdr < 0) return null;
    const keys = sh.rows[hdr].map((c) => normH(c));
    return sh.rows.slice(hdr + 1).filter((r) => r.some((c) => c !== '' && c != null)).map((r) => { const o = {}; keys.forEach((k, i) => { o[k] = r[i]; }); return o; });
  }
  const posCode = (v) => G.stateCode(v);
  const xdate = (v) => fmtDate(parseDate(v));
  function excelToJson(sheets, gstin, fp) {
    const home = gstin.slice(0, 2);
    const j = { gstin, fp, version: 'GST3.2.2', hash: 'hash' };
    const item = (rt, tx, inter, cess) => { const d = { txval: r2(tx), rt }; const t = r2(tx * rt / 100); if (inter) d.iamt = t; else { d.camt = r2(t / 2); d.samt = r2(t / 2); } d.csamt = r2(cess || 0); return { num: Math.round(rt * 100) + 1, itm_det: d }; };
    const notes = [];
    const b2b = sheetRows(sheets, /^b2b/i);
    if (b2b && b2b.length) {
      const by = new Map();
      for (const r of b2b) {
        const ctin = upper(r['gstin uin of recipient']); const inum = str(r['invoice number']); if (!ctin || !inum) continue;
        const pos = posCode(r['place of supply']); const k = ctin + '|' + inum;
        let inv = by.get(k);
        if (!inv) { inv = { ctin, inv: { inum, idt: xdate(r['invoice date']), val: r2(num(r['invoice value'])), pos, rchrg: upper(r['reverse charge']) === 'Y' ? 'Y' : 'N', inv_typ: 'R', itms: [] } }; by.set(k, inv); }
        inv.inv.itms.push(item(num(r.rate), num(r['taxable value']), pos !== home, num(r['cess amount'])));
      }
      const g = new Map();
      for (const v of by.values()) { if (!g.has(v.ctin)) g.set(v.ctin, []); g.get(v.ctin).push(v.inv); }
      j.b2b = [...g.entries()].map(([ctin, inv]) => ({ ctin, inv }));
      notes.push(['B2B', by.size + ' invoices']);
    }
    const b2cl = sheetRows(sheets, /^b2cl$/i);
    if (b2cl && b2cl.length) {
      const by = new Map();
      for (const r of b2cl) {
        const inum = str(r['invoice number']); if (!inum) continue;
        const pos = posCode(r['place of supply']);
        let inv = by.get(inum);
        if (!inv) { inv = { pos, inv: { inum, idt: xdate(r['invoice date']), val: r2(num(r['invoice value'])), itms: [] } }; by.set(inum, inv); }
        inv.inv.itms.push(item(num(r.rate), num(r['taxable value']), true, num(r['cess amount'])));
      }
      const g = new Map();
      for (const v of by.values()) { if (!g.has(v.pos)) g.set(v.pos, []); g.get(v.pos).push(v.inv); }
      j.b2cl = [...g.entries()].map(([pos, inv]) => ({ pos, inv }));
      notes.push(['B2CL', by.size + ' invoices']);
    }
    const b2cs = sheetRows(sheets, /^b2cs$/i);
    if (b2cs && b2cs.length) {
      j.b2cs = b2cs.filter((r) => r['place of supply']).map((r) => {
        const pos = posCode(r['place of supply']); const inter = pos !== home; const rt = num(r.rate); const tx = num(r['taxable value']); const t = r2(tx * rt / 100);
        const o = { sply_ty: inter ? 'INTER' : 'INTRA', pos, typ: str(r['e commerce gstin']) ? 'E' : 'OE' };
        if (str(r['e commerce gstin'])) o.etin = upper(r['e commerce gstin']);
        o.txval = r2(tx); o.rt = rt; if (inter) o.iamt = t; else { o.camt = r2(t / 2); o.samt = r2(t / 2); } o.csamt = r2(num(r['cess amount']));
        return o;
      });
      notes.push(['B2CS', j.b2cs.length + ' rows']);
    }
    const cdnr = sheetRows(sheets, /^cdnr$/i);
    if (cdnr && cdnr.length) {
      const by = new Map();
      for (const r of cdnr) {
        const ctin = upper(r['gstin uin of recipient']); const no = str(r['note number']); if (!ctin || !no) continue;
        const pos = posCode(r['place of supply']); const k = ctin + '|' + no;
        let n = by.get(k);
        if (!n) { n = { ctin, nt: { ntty: upper(r['note type']) || 'C', nt_num: no, nt_dt: xdate(r['note date']), pos, rchrg: upper(r['reverse charge']) === 'Y' ? 'Y' : 'N', inv_typ: 'R', val: r2(num(r['note value'])), itms: [] } }; by.set(k, n); }
        n.nt.itms.push(item(num(r.rate), num(r['taxable value']), pos !== home, num(r['cess amount'])));
      }
      const g = new Map();
      for (const v of by.values()) { if (!g.has(v.ctin)) g.set(v.ctin, []); g.get(v.ctin).push(v.nt); }
      j.cdnr = [...g.entries()].map(([ctin, nt]) => ({ ctin, nt }));
      notes.push(['CDNR', by.size + ' notes']);
    }
    const cdnur = sheetRows(sheets, /^cdnur$/i);
    if (cdnur && cdnur.length) {
      const by = new Map();
      for (const r of cdnur) {
        const no = str(r['note number']); if (!no) continue;
        let n = by.get(no);
        if (!n) { n = { typ: upper(r['ur type']) || 'B2CL', ntty: upper(r['note type']) || 'C', nt_num: no, nt_dt: xdate(r['note date']), pos: posCode(r['place of supply']), val: r2(num(r['note value'])), itms: [] }; by.set(no, n); }
        n.itms.push(item(num(r.rate), num(r['taxable value']), true, num(r['cess amount'])));
      }
      j.cdnur = [...by.values()];
      notes.push(['CDNUR', by.size + ' notes']);
    }
    const ex = sheetRows(sheets, /^exemp$/i);
    if (ex && ex.length) {
      const map = { 'inter state supplies to registered persons': 'INTRB2B', 'intra state supplies to registered persons': 'INTRAB2B', 'inter state supplies to unregistered persons': 'INTRB2C', 'intra state supplies to unregistered persons': 'INTRAB2C' };
      const inv = ex.map((r) => ({ sply_ty: map[normH(r.description)], nil_amt: r2(num(r['nil rated supplies'])), expt_amt: r2(num(r['exempted other than nil rated non gst supply'])), ngsup_amt: r2(num(r['non gst supplies'])) })).filter((x) => x.sply_ty && (x.nil_amt || x.expt_amt || x.ngsup_amt));
      if (inv.length) { j.nil = { inv }; notes.push(['Nil', inv.length + ' rows']); }
    }
    const hsnRow = (r, i) => {
      const rt = num(r.rate); const tx = num(r['taxable value']);
      return { num: i + 1, hsn_sc: str(r.hsn).replace(/\.0+$/, ''), desc: str(r.description).slice(0, 30), uqc: upper(r.uqc).split('-')[0] || 'NOS', qty: r2(num(r['total quantity'])), rt, txval: r2(tx), iamt: r2(num(r['integrated tax amount'])), camt: r2(num(r['central tax amount'])), samt: r2(num(r['state ut tax amount'])), csamt: r2(num(r['cess amount'])) };
    };
    const hb = sheetRows(sheets, /^hsn\s*\(?b2b\)?$/i), hc = sheetRows(sheets, /^hsn\s*\(?b2c\)?$/i), h = sheetRows(sheets, /^hsn$/i);
    if ((hb && hb.length) || (hc && hc.length)) { j.hsn = {}; if (hb && hb.length) j.hsn.hsn_b2b = hb.filter((r) => r.hsn).map(hsnRow); if (hc && hc.length) j.hsn.hsn_b2c = hc.filter((r) => r.hsn).map(hsnRow); notes.push(['HSN', ((hb || []).length + (hc || []).length) + ' rows']); }
    else if (h && h.length) { j.hsn = { data: h.filter((r) => r.hsn).map(hsnRow) }; notes.push(['HSN', h.length + ' rows']); }
    const docs = sheetRows(sheets, /^docs$/i);
    if (docs && docs.length) {
      const by = new Map();
      for (const r of docs) {
        const nat = str(r['nature of document']); if (!nat) continue;
        const dn = Number(Object.keys(G.gstr1.DOC_TYPES).find((k) => G.gstr1.DOC_TYPES[k].toLowerCase() === nat.toLowerCase())) || 1;
        if (!by.has(dn)) by.set(dn, []);
        const tot = num(r['total number']), can = num(r.cancelled);
        by.get(dn).push({ num: by.get(dn).length + 1, from: str(r['sr no from']), to: str(r['sr no to']), totnum: tot, cancel: can, net_issue: tot - can });
      }
      j.doc_issue = { doc_det: [...by.entries()].map(([doc_num, d]) => ({ doc_num, doc_typ: G.gstr1.DOC_TYPES[doc_num], docs: d })) };
      notes.push(['Docs', docs.length + ' rows']);
    }
    const eco = sheetRows(sheets, /^eco$/i);
    if (eco && eco.length) {
      const clttx = eco.filter((r) => /52/.test(str(r['nature of supply'])) && r['gstin of e commerce operator']).map((r) => ({ etin: upper(r['gstin of e commerce operator']), suppval: r2(num(r['net value of supplies'])), igst: r2(num(r['integrated tax'])), cgst: r2(num(r['central tax'])), sgst: r2(num(r['state ut tax'])), cess: r2(num(r.cess)) }));
      if (clttx.length) { j.supeco = { clttx }; notes.push(['Table 14', clttx.length + ' operators']); }
    }
    return { json: j, notes };
  }

  /* ---------- error report ---------- */
  const ID_KEYS = ['ctin', 'inum', 'idt', 'nt_num', 'nt_dt', 'pos', 'sply_ty', 'rt', 'hsn_sc', 'etin', 'num', 'doc_num', 'typ'];
  function errorReport(json) {
    const out = [];
    const walk = (node, path, ctx) => {
      if (Array.isArray(node)) { node.forEach((x, i) => walk(x, path, ctx)); return; }
      if (!node || typeof node !== 'object') return;
      const c = Object.assign({}, ctx);
      for (const k of ID_KEYS) if (node[k] != null && typeof node[k] !== 'object') c[k] = node[k];
      const msg = node.error_msg || node.error_message || node.errMsg || node.error;
      if (msg && typeof msg !== 'object') {
        out.push({ section: path[0] || '', name: SECTION_NAME[path[0]] || path[0] || '', code: str(node.error_cd || node.error_code || node.errCd || ''), msg: str(msg), ref: ID_KEYS.filter((k) => c[k] != null && k !== 'num').map((k) => (LABEL[k] || k) + ': ' + c[k]).join(' · ') });
      }
      for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') walk(v, path.length || !/^(error_report|data)$/.test(k) ? (path.length ? path : [k]) : path, c);
    };
    walk(json, [], {});
    const by = new Map();
    for (const e of out) { const k = e.code + '|' + e.msg; by.set(k, (by.get(k) || { code: e.code, msg: e.msg, count: 0 })); by.get(k).count++; }
    return { rows: out, groups: [...by.values()].sort((a, b) => b.count - a.count) };
  }

  /* ---------- GSTR-1 JSON validator ---------- */
  const INUM = /^[A-Za-z0-9\/-]{1,16}$/;
  const DT = /^\d{2}-\d{2}-\d{4}$/;
  function validate(json) {
    const j = unwrap(json);
    const issues = [];
    const add = (level, section, ref, msg) => issues.push({ level, section, name: SECTION_NAME[section] || section, ref, msg });
    const gi = gstinInfo(j.gstin);
    if (!gi.valid) add('error', 'header', 'gstin', 'Supplier GSTIN invalid: ' + gi.reason);
    if (!/^(0[1-9]|1[0-2])\d{4}$/.test(str(j.fp))) add('error', 'header', 'fp', 'Return period "fp" must be MMYYYY');
    const home = str(j.gstin).slice(0, 2);
    const fpM = +str(j.fp).slice(0, 2), fpY = +str(j.fp).slice(2);
    const fpN = fpM && fpY ? fpY * 100 + fpM : 0;
    const end = fpM && fpY ? { y: fpY, m: fpM, d: lastDay(fpM, fpY) } : null;
    const limit = fpM && fpY ? G.b2clLimit(fpM, fpY) : 100000;
    const checkDate = (section, ref, v) => {
      if (!DT.test(str(v))) { add('error', section, ref, 'Date "' + v + '" must be dd-mm-yyyy'); return; }
      const d = parseDate(v);
      if (!d) add('error', section, ref, 'Date "' + v + '" is not a real date');
      else if (end && dateKey(d) > dateKey(end)) add('error', section, ref, 'Date ' + v + ' is after the return period');
    };
    const checkItem = (section, ref, d, inter, ctx) => {
      const rt = num(d.rt);
      if (!RATES.includes(rt)) add('error', section, ref, 'Rate ' + d.rt + '% is not a GST rate');
      if (num(d.txval) < 0) add('warn', section, ref, 'Negative taxable value');
      const tax = num(d.iamt) + num(d.camt) + num(d.samt);
      const exp = num(d.txval) * rt / 100;
      if (Math.abs(tax - exp) > Math.max(1, Math.abs(exp) * 0.01)) add('warn', section, ref, 'Tax ' + r2(tax) + ' differs from taxable × rate (' + r2(exp) + ')');
      if (ctx !== 'b2cl' && ctx !== 'cdnur') {
        if (inter && (num(d.camt) || num(d.samt))) add('error', section, ref, 'Inter-state supply must carry IGST, not CGST/SGST');
        if (!inter && num(d.iamt)) add('error', section, ref, 'Intra-state supply must carry CGST+SGST, not IGST');
      }
      if (!inter && Math.abs(num(d.camt) - num(d.samt)) > 0.01) add('error', section, ref, 'CGST and SGST must be equal');
    };
    const seen = new Map();
    const dup = (section, no) => { const k = upper(no); if (seen.has(k)) add('error', section, no, 'Duplicate document number (also in ' + seen.get(k) + ')'); else seen.set(k, section); };
    for (const c of j.b2b || []) {
      const ci = gstinInfo(c.ctin);
      if (!ci.valid) add('error', 'b2b', c.ctin, 'Recipient GSTIN invalid: ' + ci.reason);
      if (upper(c.ctin) === upper(j.gstin)) add('error', 'b2b', c.ctin, 'Recipient GSTIN is your own GSTIN');
      for (const inv of c.inv || []) {
        const ref = c.ctin + ' / ' + inv.inum;
        if (!INUM.test(str(inv.inum))) add('error', 'b2b', ref, 'Invoice number must be 1-16 letters, digits, / or -');
        dup('b2b', inv.inum); checkDate('b2b', ref, inv.idt);
        if (!STATE_NAME[str(inv.pos)]) add('error', 'b2b', ref, 'Invalid place of supply ' + inv.pos);
        if (!(num(inv.val) > 0)) add('error', 'b2b', ref, 'Invoice value must be positive');
        let tx = 0;
        for (const it of inv.itms || []) { checkItem('b2b', ref, it.itm_det || {}, str(inv.pos) !== home, 'b2b'); tx += num((it.itm_det || {}).txval); }
        if (tx > num(inv.val) + 1) add('warn', 'b2b', ref, 'Taxable value is more than the invoice value');
      }
    }
    for (const c of j.b2cl || []) {
      if (str(c.pos) === home) add('error', 'b2cl', c.pos, 'B2CL is only for inter-state supplies');
      for (const inv of c.inv || []) {
        const ref = inv.inum;
        dup('b2cl', inv.inum); checkDate('b2cl', ref, inv.idt);
        if (!INUM.test(str(inv.inum))) add('error', 'b2cl', ref, 'Invoice number must be 1-16 letters, digits, / or -');
        if (num(inv.val) <= limit) add('error', 'b2cl', ref, 'B2CL needs invoice value above ₹' + limit.toLocaleString('en-IN') + ' (move to B2CS)');
        for (const it of inv.itms || []) checkItem('b2cl', ref, it.itm_det || {}, true, 'b2cl');
      }
    }
    for (const b of j.b2cs || []) {
      const ref = b.pos + ' @ ' + b.rt + '%';
      const inter = str(b.pos) !== home;
      if (!STATE_NAME[str(b.pos)]) add('error', 'b2cs', ref, 'Invalid place of supply');
      if ((b.sply_ty === 'INTER') !== inter) add('error', 'b2cs', ref, 'Supply type ' + b.sply_ty + ' does not match place of supply');
      if (b.typ === 'E' && !gstinInfo(b.etin).valid) add('error', 'b2cs', ref, 'E-commerce GSTIN invalid');
      checkItem('b2cs', ref, b, inter, 'b2cs');
    }
    for (const c of j.cdnr || []) {
      if (!gstinInfo(c.ctin).valid) add('error', 'cdnr', c.ctin, 'Recipient GSTIN invalid');
      for (const n of c.nt || []) {
        const ref = c.ctin + ' / ' + n.nt_num;
        if (!INUM.test(str(n.nt_num))) add('error', 'cdnr', ref, 'Note number must be 1-16 letters, digits, / or -');
        if (!/^[CD]$/.test(str(n.ntty))) add('error', 'cdnr', ref, 'Note type must be C or D');
        dup('cdnr', n.nt_num); checkDate('cdnr', ref, n.nt_dt);
        for (const it of n.itms || []) checkItem('cdnr', ref, it.itm_det || {}, str(n.pos) !== home, 'cdnr');
      }
    }
    for (const n of j.cdnur || []) {
      dup('cdnur', n.nt_num); checkDate('cdnur', n.nt_num, n.nt_dt);
      for (const it of n.itms || []) checkItem('cdnur', n.nt_num, it.itm_det || {}, true, 'cdnur');
    }
    const hsnRows = j.hsn ? [].concat(j.hsn.data || [], j.hsn.hsn_b2b || [], j.hsn.hsn_b2c || []) : [];
    const uqcs = new Set(G.gstr1.UQC.map((u) => u[0]));
    let hsnTx = 0;
    for (const h of hsnRows) {
      const ref = h.hsn_sc + ' @ ' + h.rt + '%';
      if (!/^\d{4,8}$/.test(str(h.hsn_sc))) add('error', 'hsn', ref, 'HSN must be 4 to 8 digits');
      if (!uqcs.has(str(h.uqc))) add('error', 'hsn', ref, 'Unknown UQC ' + h.uqc);
      if (h.rt != null && !RATES.includes(num(h.rt))) add('error', 'hsn', ref, 'Rate ' + h.rt + '% is not a GST rate');
      // 22 September 2025: 12% and 28% removed for most goods (tobacco and pan masala stay at 28%)
      if (fpN >= 202510 && (num(h.rt) === 12 || num(h.rt) === 28) && !/^(24|210690)/.test(str(h.hsn_sc))) add('warn', 'hsn', ref, 'Rate ' + h.rt + '% after September 2025, when most goods moved to 5%, 18% or 40%. Check the rate');
      hsnTx += num(h.txval);
    }
    if (j.hsn && fpM && fpY && fpY * 100 + fpM >= 202505 && j.hsn.data) add('warn', 'hsn', 'layout', 'From May 2025 the HSN summary must be split into hsn_b2b and hsn_b2c');
    let secTx = 0;
    (j.b2b || []).forEach((c) => (c.inv || []).forEach((i) => (i.itms || []).forEach((t) => { secTx += num((t.itm_det || {}).txval); })));
    (j.b2cl || []).forEach((c) => (c.inv || []).forEach((i) => (i.itms || []).forEach((t) => { secTx += num((t.itm_det || {}).txval); })));
    (j.b2cs || []).forEach((b) => { secTx += num(b.txval); });
    (j.cdnr || []).forEach((c) => (c.nt || []).forEach((n) => (n.itms || []).forEach((t) => { secTx += (n.ntty === 'D' ? 1 : -1) * num((t.itm_det || {}).txval); })));
    (j.cdnur || []).forEach((n) => (n.itms || []).forEach((t) => { secTx += (n.ntty === 'D' ? 1 : -1) * num((t.itm_det || {}).txval); }));
    ((j.nil && j.nil.inv) || []).forEach((x) => { secTx += num(x.nil_amt) + num(x.expt_amt) + num(x.ngsup_amt); });
    (j.exp || []).forEach((e) => (e.inv || []).forEach((i) => (i.itms || []).forEach((t) => { secTx += num(t.txval); })));
    if (hsnRows.length && Math.abs(hsnTx - secTx) > 1) add('warn', 'hsn', 'totals', 'HSN taxable total ₹' + r2(hsnTx).toLocaleString('en-IN') + ' differs from the invoice tables (₹' + r2(secTx).toLocaleString('en-IN') + ')');
    for (const d of (j.doc_issue && j.doc_issue.doc_det) || []) for (const r of d.docs || []) {
      if (num(r.cancel) > num(r.totnum)) add('error', 'doc_issue', r.from + '–' + r.to, 'Cancelled cannot exceed total');
      if (r.net_issue != null && num(r.net_issue) !== num(r.totnum) - num(r.cancel)) add('error', 'doc_issue', r.from + '–' + r.to, 'Net issued must equal total minus cancelled');
    }
    for (const e of (j.supeco && j.supeco.clttx) || []) {
      const ei = gstinInfo(e.etin);
      if (!ei.valid) add('error', 'supeco', e.etin, 'Operator GSTIN invalid: ' + ei.reason);
      else if (str(e.etin)[13] !== 'C') add('warn', 'supeco', e.etin, 'Operator GSTIN is not a TCS registration (14th character is not C)');
    }
    // From the May 2025 return period: Table 13 must be filled, and B2B invoices need the B2B HSN tab (GSTN advisory, 1 May 2025)
    const docRows = ((j.doc_issue && j.doc_issue.doc_det) || []).reduce((a, d) => a + (d.docs || []).length, 0);
    const anySupply = [j.b2b, j.b2cl, j.b2cs, j.cdnr, j.cdnur, j.exp, j.nil && j.nil.inv].some((x) => Array.isArray(x) && x.length);
    if (fpN >= 202505 && anySupply && !docRows) add('error', 'doc_issue', 'Table 13', 'Table 13 (documents issued) is mandatory from May 2025 and is empty. Add your invoice series');
    if (fpN >= 202505 && (j.b2b || []).length && j.hsn && !j.hsn.data && !(j.hsn.hsn_b2b || []).length) add('error', 'hsn', 'B2B tab', 'B2B invoices are reported, so the B2B tab of the HSN summary cannot be empty');
    const stats = { b2b: (j.b2b || []).reduce((a, c) => a + (c.inv || []).length, 0), b2cl: (j.b2cl || []).reduce((a, c) => a + (c.inv || []).length, 0), b2cs: (j.b2cs || []).length, cdnr: (j.cdnr || []).reduce((a, c) => a + (c.nt || []).length, 0), cdnur: (j.cdnur || []).length, hsn: hsnRows.length, taxable: secTx };
    return { issues, stats, errors: issues.filter((i) => i.level === 'error').length, warnings: issues.filter((i) => i.level === 'warn').length };
  }

  /* ---------- GSTIN bulk ---------- */
  function gstinBulk(text) {
    const seen = new Set();
    return String(text || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).filter((s) => { const k = s.toUpperCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5000).map((g) => gstinInfo(g));
  }

  /* ---------- calculators ---------- */
  const calc = {
    gst(amount, rate, mode, inter) {
      const a = num(amount), r = num(rate) / 100;
      const base = mode === 'incl' ? a / (1 + r) : a;
      const tax = base * r;
      return { base, tax, total: base + tax, igst: inter ? tax : 0, cgst: inter ? 0 : tax / 2, sgst: inter ? 0 : tax / 2 };
    },
    tcs(net, inter) { const t = num(net) * 0.005; return { tcs: t, igst: inter ? t : 0, cgst: inter ? 0 : t / 2, sgst: inter ? 0 : t / 2 }; },
    tds194o(gross, hasPan) { return num(gross) * (hasPan === false ? 0.05 : 0.001); },
    interest(tax, days, rate) { return num(tax) * (num(rate) || 18) / 100 * Math.max(0, num(days)) / 365; }
  };

  /* ---------- due dates ---------- */
  function dueList(from, p, months) {
    const out = [];
    const st = (p && p.gstin ? p.gstin : '27').slice(0, 2);
    const q = p && p.freq === 'Q';
    const catX = G.reco ? G.reco.CAT_X.includes(st) : true;
    for (let k = -1; k <= (months || 3); k++) {
      let m = from.m + k, y = from.y;
      while (m < 1) { m += 12; y--; }
      while (m > 12) { m -= 12; y++; }
      const per = MONTHS[(m + 10) % 12] + ' ' + (m === 1 ? y - 1 : y);
      const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
      const qEnd = [4, 7, 10, 1].includes(m);
      // extensions notified by the government, entered in the admin panel
      const push = (d, form, what, oy, om) => {
        const o = G.site && G.site.dueOverride ? G.site.dueOverride(form, oy || py, om || pm, p && p.gstin) : null;
        out.push(o ? { d: { y: o.y, m: o.m, d: o.d }, form, what, ext: o.note || 'Extended' } : { d, form, what });
      };
      if (!q) {
        push({ y, m, d: 11 }, 'GSTR-1', 'Outward supplies for ' + per);
        push({ y, m, d: 20 }, 'GSTR-3B', 'Summary return and tax payment for ' + per);
      } else if (qEnd) {
        push({ y, m, d: 13 }, 'GSTR-1 (QRMP)', 'Quarterly outward supplies for the quarter ending ' + per);
        push({ y, m, d: catX ? 22 : 24 }, 'GSTR-3B (QRMP)', 'Quarterly return for the quarter ending ' + per);
      } else {
        push({ y, m, d: 13 }, 'IFF (optional)', 'B2B invoices for ' + per);
        push({ y, m, d: 25 }, 'PMT-06', 'Monthly tax payment for ' + per);
      }
      if (m === 12) push({ y, m, d: 31 }, 'GSTR-9 / 9C', 'Annual return for FY ' + (y - 1) + '-' + String(y % 100).padStart(2, '0') + ' (optional up to ₹2 crore turnover)', y, 3);
    }
    return out.filter((x) => dateKey(x.d) >= dateKey(G.addDays(from, -10))).sort((a, b) => dateKey(a.d) - dateKey(b.d)).slice(0, 12);
  }

  G.tools = { jsonSections, jsonWorkbook, flatten, excelToJson, errorReport, validate, gstinBulk, calc, dueList, LABEL, SECTION_NAME };
})(typeof window !== 'undefined' ? window : globalThis);
