/* Milaan GST — reading marketplace reports and turning rows into normalised sales lines. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { num, str, upper, normH, stateCode, parseDate, snapRate } = G;

  /* ---------- platforms ---------- */
  const PLATFORMS = [
    { id: 'amazon', name: 'Amazon', eco: true, report: 'MTR B2C + MTR B2B (CSV)', kw: ['amazon', 'mtr'] },
    { id: 'flipkart', name: 'Flipkart', eco: true, report: 'Sales Report (XLSX), Shopsy included', kw: ['flipkart', 'shopsy'] },
    { id: 'meesho', name: 'Meesho', eco: true, report: 'GST report ZIP (tcs_sales, tcs_sales_return)', kw: ['meesho', 'tcs_sales'] },
    { id: 'myntra', name: 'Myntra', eco: true, report: 'Seller sales / GST report', kw: ['myntra'] },
    { id: 'jiomart', name: 'JioMart', eco: true, report: 'Seller GST / sales report', kw: ['jiomart', 'jio mart'] },
    { id: 'ajio', name: 'Ajio', eco: true, report: 'Sales / GST report', kw: ['ajio'] },
    { id: 'snapdeal', name: 'Snapdeal', eco: true, report: 'GST sales report', kw: ['snapdeal'] },
    { id: 'glowroad', name: 'GlowRoad', eco: true, report: 'GST report', kw: ['glowroad'] },
    { id: 'limeroad', name: 'LimeRoad', eco: true, report: 'GST report', kw: ['limeroad'] },
    { id: 'tatacliq', name: 'Tata CLiQ', eco: true, report: 'GST / sales report', kw: ['tatacliq', 'tata cliq', 'cliq'] },
    { id: 'nykaa', name: 'Nykaa', eco: true, report: 'GST / sales report', kw: ['nykaa'] },
    { id: 'citymall', name: 'CityMall', eco: true, report: 'Sales report', kw: ['citymall'] },
    { id: 'firstcry', name: 'FirstCry', eco: true, report: 'Sales report', kw: ['firstcry'] },
    { id: 'pepperfry', name: 'Pepperfry', eco: true, report: 'Sales report', kw: ['pepperfry'] },
    { id: 'snapmint', name: 'Snapmint', eco: true, report: 'Sales report', kw: ['snapmint'] },
    { id: 'roposo', name: 'Roposo Clout', eco: true, report: 'Sales report', kw: ['roposo', 'clout'] },
    { id: 'shopdeck', name: 'ShopDeck', eco: false, report: 'Orders / sales export', kw: ['shopdeck'] },
    { id: 'shopify', name: 'Shopify store', eco: false, report: 'Orders export (CSV)', kw: ['shopify'] },
    { id: 'woocommerce', name: 'WooCommerce store', eco: false, report: 'Orders export', kw: ['woocommerce', 'woo'] },
    { id: 'offline', name: 'Offline / direct sales', eco: false, report: 'Sales register (Tally, Busy, Excel)', kw: ['offline', 'tally', 'busy', 'sales register'] },
    { id: 'custom', name: 'Other (custom Excel)', eco: false, report: 'Any sales Excel or CSV', kw: [] }
  ];
  const PLAT = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

  /* ---------- canonical fields ---------- */
  const FIELDS = [
    ['invNo', 'Invoice number'], ['invDate', 'Invoice date'], ['txnType', 'Transaction type'], ['orderId', 'Order ID'],
    ['sellerGstin', 'Seller GSTIN'], ['buyerGstin', 'Buyer GSTIN (B2B)'], ['buyerName', 'Buyer name'],
    ['state', 'Delivery state (place of supply)'], ['sku', 'SKU'], ['desc', 'Product description'], ['hsn', 'HSN code'], ['qty', 'Quantity'],
    ['taxable', 'Taxable value'], ['invValue', 'Invoice value incl. GST'], ['rate', 'GST rate %'],
    ['igstRate', 'IGST rate'], ['cgstRate', 'CGST rate'], ['sgstRate', 'SGST/UTGST rate'],
    ['totalTax', 'Total tax'], ['igst', 'IGST amount'], ['cgst', 'CGST amount'], ['sgst', 'SGST/UTGST amount'], ['cess', 'Cess amount'],
    ['tcsIgst', 'TCS IGST'], ['tcsCgst', 'TCS CGST'], ['tcsSgst', 'TCS SGST'], ['tcsTotal', 'TCS total'], ['tds', 'Income-tax TDS (194-O / 393)'],
    ['noteNo', 'Credit note number'], ['noteDate', 'Credit note date'], ['shipping', 'Taxable shipping']
  ];
  const FIELD_LABEL = Object.fromEntries(FIELDS);

  // Generic header synonyms (normalised, most specific first)
  const SYN = {
    invNo: ['invoice number', 'invoice no', 'invoice id', 'buyer invoice id', 'seller invoice number', 'invoice num', 'inv no', 'bill no', 'bill number', 'document number', 'doc no', 'voucher no', 'invoice'],
    invDate: ['invoice date', 'buyer invoice date', 'inv date', 'bill date', 'document date', 'voucher date', 'transaction date', 'shipment date', 'order date', 'date'],
    txnType: ['transaction type', 'event sub type', 'event type', 'txn type', 'order type', 'document type', 'invoice type', 'voucher type', 'sale type', 'type', 'order status', 'status'],
    orderId: ['order id', 'sub order no', 'sub order num', 'suborder id', 'order item id', 'order number', 'order no', 'order'],
    sellerGstin: ['seller gstin', 'supplier gstin', 'gstin of supplier', 'seller gst number', 'seller gst', 'warehouse gstin', 'gstin'],
    buyerGstin: ['customer bill to gstid', 'buyer gstin', 'customer gstin', 'gstin uin of recipient', 'gstin of recipient', 'recipient gstin', 'business gst number', 'customer gst number', 'bill to gstin', 'party gstin', 'ctin'],
    buyerName: ['buyer name', 'customer name', 'receiver name', 'business name', 'party name', 'recipient name'],
    state: ['ship to state', 'customer s delivery state', 'delivery state', 'shipping state', 'shipping province name', 'end customer state new', 'end customer state', 'customer state', 'buyer state', 'destination state', 'consignee state', 'place of supply', 'pos', 'state name', 'state', 'bill to state', 'billing state', 'customer s billing state', 'billing province name'],
    sku: ['sku', 'seller sku', 'sku code', 'sku id', 'supplier sku', 'lineitem sku', 'style id', 'item code', 'product id', 'article id'],
    desc: ['item description', 'product title description', 'product name', 'product title', 'lineitem name', 'item name', 'product description', 'description', 'product', 'title'],
    hsn: ['hsn sac', 'hsn code', 'hsn sac code', 'hsn sc', 'hsncode', 'hsn no', 'hsn'],
    qty: ['quantity', 'item quantity', 'qty', 'lineitem quantity', 'units', 'no of units', 'quantity sold'],
    taxable: ['tax exclusive gross', 'taxable value final invoice amount taxes', 'total taxable sale value', 'tcs taxable amount', 'taxable value', 'taxable amount', 'net taxable value', 'assessable value', 'base value', 'base amount', 'amount excluding tax', 'value excluding tax', 'taxable'],
    invValue: ['invoice amount', 'invoice value', 'total invoice value', 'final invoice amount price after discount shipping charges', 'buyer invoice amount', 'grand total', 'total amount', 'order value', 'gross amount', 'total value', 'sale amount', 'total'],
    rate: ['gst rate', 'tax rate', 'gst', 'rate', 'applicable gst rate', 'gst percentage', 'tax percentage', 'product gst', 'gst slab'],
    igstRate: ['igst rate'], cgstRate: ['cgst rate'], sgstRate: ['sgst rate or utgst as applicable', 'sgst rate', 'utgst rate'],
    totalTax: ['total tax amount', 'tax amount', 'total tax', 'gst amount', 'total gst', 'taxes', 'tax'],
    igst: ['igst amount', 'igst tax', 'igst amt', 'integrated tax amount', 'integrated tax', 'igst'],
    cgst: ['cgst amount', 'cgst tax', 'cgst amt', 'central tax amount', 'central tax', 'cgst'],
    sgst: ['sgst amount or utgst as applicable', 'sgst amount', 'sgst tax', 'sgst amt', 'sgst utgst amount', 'state ut tax amount', 'state ut tax', 'utgst amount', 'sgst'],
    cess: ['compensatory cess tax', 'cess amount', 'luxury cess amount', 'cess'],
    tcsIgst: ['tcs igst amount', 'tcs igst'], tcsCgst: ['tcs cgst amount', 'tcs cgst'], tcsSgst: ['tcs sgst amount', 'tcs sgst', 'tcs utgst amount'],
    tcsTotal: ['total tcs deducted', 'tcs amount', 'tcs'], tds: ['tds amount', 'tds 194o', 'tds'],
    noteNo: ['credit note no', 'credit note number', 'credit note id', 'cn number', 'note number'],
    noteDate: ['credit note date', 'cn date', 'note date'],
    shipping: ['taxable shipping']
  };

  /* ---------- dedicated adapters ---------- */
  const has = (keys, k) => keys.indexOf(k) >= 0;
  const ADAPTERS = {
    amazon: {
      id: 'amazon', platform: 'amazon',
      detect(keys) {
        const c = ['seller gstin', 'transaction type', 'tax exclusive gross', 'ship to state', 'total tax amount', 'invoice amount', 'hsn sac'].filter((k) => has(keys, k)).length;
        return c >= 4 ? 100 + c : 0;
      },
      report: (keys) => (has(keys, 'customer bill to gstid') || has(keys, 'customer ship to gstid') || has(keys, 'buyer name') ? 'Amazon MTR B2B' : 'Amazon MTR B2C'),
      fields: {
        sellerGstin: ['seller gstin'], invNo: ['invoice number'], invDate: ['invoice date'], txnType: ['transaction type'], orderId: ['order id'],
        qty: ['quantity'], desc: ['item description'], sku: ['sku'], hsn: ['hsn sac'], state: ['ship to state', 'bill to state'],
        taxable: ['tax exclusive gross'], totalTax: ['total tax amount'], invValue: ['invoice amount'],
        igstRate: ['igst rate'], cgstRate: ['cgst rate'], sgstRate: ['sgst rate', 'utgst rate'],
        igst: ['igst tax'], cgst: ['cgst tax'], sgst: ['sgst tax', 'utgst tax'], cess: ['compensatory cess tax'],
        tcsIgst: ['tcs igst amount'], tcsCgst: ['tcs cgst amount'], tcsSgst: ['tcs sgst amount', 'tcs utgst amount'],
        buyerGstin: ['customer bill to gstid', 'customer ship to gstid'], buyerName: ['buyer name'],
        noteNo: ['credit note no', 'credit note number'], noteDate: ['credit note date']
      },
      multi(keys) {
        const pick = (re) => keys.map((k, i) => (re.test(k) ? i : -1)).filter((i) => i >= 0);
        return {
          igst: pick(/^(shipping |gift wrap )?igst tax$/), cgst: pick(/^(shipping |gift wrap )?cgst tax$/),
          sgst: pick(/^(shipping |gift wrap )?(sgst|utgst) tax$/), cess: pick(/^(shipping |gift wrap )?(compensatory )?cess tax( amount)?$/),
          tcsSgst: pick(/^tcs (sgst|utgst) amount$/)
        };
      }
    },
    flipkart: {
      id: 'flipkart', platform: 'flipkart',
      detect(keys) {
        const c = ['event type', 'event sub type', 'order item id', 'customer s delivery state', 'buyer invoice id', 'fsn', 'item quantity'].filter((k) => has(keys, k)).length;
        return c >= 3 && keys.some((k) => k.startsWith('taxable value')) ? 100 + c : 0;
      },
      report: () => 'Flipkart Sales Report',
      fields: {
        sellerGstin: ['seller gstin'], orderId: ['order id'], desc: ['product title description', 'product title'], sku: ['sku'], hsn: ['hsn code'],
        txnType: ['event sub type'], txnType2: ['event type'], qty: ['item quantity'],
        invValue: ['final invoice amount price after discount shipping charges', 'buyer invoice amount'],
        taxable: ['taxable value final invoice amount taxes', 'taxable value'],
        igstRate: ['igst rate'], igst: ['igst amount'], cgstRate: ['cgst rate'], cgst: ['cgst amount'],
        sgstRate: ['sgst rate or utgst as applicable', 'sgst rate'], sgst: ['sgst amount or utgst as applicable', 'sgst amount'],
        cess: ['luxury cess amount'], tcsIgst: ['tcs igst amount'], tcsCgst: ['tcs cgst amount'], tcsSgst: ['tcs sgst amount'], tcsTotal: ['total tcs deducted'],
        invNo: ['buyer invoice id'], invDate: ['buyer invoice date', 'order date'], state: ['customer s delivery state', 'customer s billing state'],
        tds: ['tds amount'], buyerGstin: ['business gst number'], buyerName: ['business name']
      }
    },
    flipkartCashback: {
      id: 'flipkartCashback', platform: 'flipkart',
      detect(keys) {
        return has(keys, 'document type') && keys.some((k) => k.includes('credit note id')) && keys.some((k) => k.startsWith('taxable value')) ? 90 : 0;
      },
      report: () => 'Flipkart Cash Back Report',
      fields: { invNo: ['credit note id debit note id', 'credit note id'], txnType: ['document type'] }
    },
    meesho: {
      id: 'meesho', platform: 'meesho',
      detect(keys) {
        const st = keys.some((k) => k.startsWith('end customer state'));
        const tv = has(keys, 'total taxable sale value') || has(keys, 'tcs taxable amount');
        return st && tv && has(keys, 'gst rate') ? 110 : 0;
      },
      report: (keys, name) => (/return/i.test(name) ? 'Meesho tcs_sales_return' : 'Meesho tcs_sales'),
      fields: {
        sellerGstin: ['gstin'], orderId: ['sub order num', 'sub order no', 'suborder num'], invDate: ['order date'], hsn: ['hsn code'], qty: ['quantity'],
        rate: ['gst rate'], taxable: ['total taxable sale value', 'tcs taxable amount'], totalTax: ['tax amount'], invValue: ['total invoice value'],
        shipping: ['taxable shipping'], state: ['end customer state new', 'end customer state'], desc: ['product name'], sku: ['sku', 'supplier sku'],
        invNo: ['invoice no', 'invoice number']
      }
    }
  };

  // Signatures of files that belong to other modules (helpful hints)
  const OTHER_KINDS = [
    { kind: 'tcs', label: 'TCS credit statement (use TCS reconciliation)', test: (k) => k.some((x) => x.includes('liable for tcs') || x.includes('gross value of supplies')) && k.some((x) => x.includes('gstin')) },
    { kind: 'gstr2b', label: 'GSTR-2B / 2A purchase data (use ITC reconciliation)', test: (k) => k.some((x) => x.includes('gstin of supplier')) && k.some((x) => x.includes('itc availability') || x.includes('trade legal name')) },
    { kind: 'payment', label: 'Payment / settlement report (use Payment checker)', test: (k) => k.some((x) => /final settlement amount|settlement value|settlement amount|bank settlement/.test(x)) }
  ];

  /* ---------- reading files ---------- */
  function need(name) {
    if (name === 'xlsx' && root.XLSX) return Promise.resolve(root.XLSX);
    if (G.loadScript) return G.loadScript(name);
    return Promise.reject(new Error(name + ' library not loaded'));
  }
  function decodeText(buf) {
    let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { t = new TextDecoder('windows-1252').decode(buf); }
    return t.replace(/^﻿/, '');
  }
  function sniffDelimiter(text) {
    const first = text.split(/\r?\n/).slice(0, 5).join('\n');
    const counts = { ',': 0, '\t': 0, ';': 0, '|': 0 };
    for (const ch of first) if (ch in counts) counts[ch]++;
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  }
  // RFC4180-ish CSV parser (keeps every value as text)
  function parseCSV(text, delim) {
    const rows = []; let row = [], f = '', q = false, i = 0;
    const n = text.length;
    while (i < n) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
        f += ch; i++; continue;
      }
      if (ch === '"' && f === '') { q = true; i++; continue; }
      if (ch === delim) { row.push(f); f = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; continue; }
      f += ch; i++;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  async function readOne(name, buf, out) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const u8 = new Uint8Array(buf);
    const isZip = u8[0] === 0x50 && u8[1] === 0x4b;
    if (ext === 'json') {
      out.push({ name, json: JSON.parse(decodeText(u8)) });
      return;
    }
    if (ext === 'csv' || ext === 'txt' || ext === 'tsv') {
      const text = decodeText(u8);
      out.push({ name, sheets: [{ name: 'CSV', rows: parseCSV(text, ext === 'tsv' ? '\t' : sniffDelimiter(text)) }] });
      return;
    }
    const X = await need('xlsx');
    if (isZip && ext === 'zip') {
      const c = X.CFB.read(u8, { type: 'array' });
      for (let i = 0; i < c.FileIndex.length; i++) {
        const fi = c.FileIndex[i], p = c.FullPaths[i];
        if (fi.type !== 2 || !fi.content || !/\.(xlsx|xls|csv|json|txt)$/i.test(fi.name) || /__MACOSX/.test(p)) continue;
        const content = fi.content instanceof Uint8Array ? fi.content : new Uint8Array(fi.content);
        await readOne(fi.name, content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength), out);
      }
      return;
    }
    const wb = X.read(u8, { type: 'array', cellDates: false, cellText: false, cellNF: false });
    const sheets = wb.SheetNames.map((sn) => ({ name: sn, rows: X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '', blankrows: false }) }));
    out.push({ name, sheets });
  }
  async function readFiles(files) {
    const out = [];
    for (const f of files) {
      const buf = f.buffer || (await f.arrayBuffer());
      try { await readOne(f.name, buf, out); } catch (e) {
        const m = e.message || String(e);
        out.push({ name: f.name, error: /password|encrypt/i.test(m) ? 'This file is password-protected. Open it in Excel, save a copy without a password, and add that copy.' : m });
      }
    }
    return out;
  }

  /* ---------- header detection ---------- */
  const KNOWN = new Set();
  Object.values(SYN).forEach((a) => a.forEach((k) => KNOWN.add(k)));
  Object.values(ADAPTERS).forEach((a) => Object.values(a.fields).forEach((arr) => arr.forEach((k) => KNOWN.add(k))));
  ['transaction type', 'gross value of supplies', 'net amount liable for tcs', 'gstin of supplier', 'trade legal name', 'invoice details', 'tax amount', 'integrated tax', 'central tax', 'state ut tax', 'invoice type', 'itc availability', 'sub order no', 'final settlement amount', 'payment date'].forEach((k) => KNOWN.add(k));
  const TOKENS = ['gstin', 'invoice', 'taxable', 'igst', 'cgst', 'sgst', 'state', 'hsn', 'quantity', 'amount', 'rate', 'order', 'value', 'date', 'tax', 'sku', 'supply'];

  function scoreRow(row) {
    let s = 0, filled = 0;
    for (const cell of row) {
      if (cell === '' || cell == null) continue;
      filled++;
      if (typeof cell !== 'string') continue;
      const k = normH(cell);
      if (!k) continue;
      if (KNOWN.has(k)) s += 2;
      else if (TOKENS.some((t) => k.includes(t))) s += 0.5;
    }
    return filled >= 2 ? s : 0;
  }
  function extractTable(rows) {
    if (!rows || !rows.length) return null;
    let best = -1, bs = 0;
    const lim = Math.min(rows.length, 40);
    for (let r = 0; r < lim; r++) {
      const s = scoreRow(rows[r] || []);
      if (s > bs) { bs = s; best = r; }
    }
    if (best < 0) { best = rows.findIndex((r) => r && r.filter((c) => c !== '').length >= 2); if (best < 0) return null; }
    const top = rows[best].map((c) => str(c));
    let headers = top.slice();
    let start = best + 1;
    const next = rows[best + 1] || [];
    const nextStrings = next.filter((c) => typeof c === 'string' && c.trim() && !/^[-\d.,\s₹]+$/.test(c)).length;
    const nextKnown = next.filter((c) => typeof c === 'string' && KNOWN.has(normH(c))).length;
    if (nextKnown >= 2 && nextStrings >= 2) {
      let lastTop = '';
      headers = [];
      const w = Math.max(top.length, next.length);
      for (let c = 0; c < w; c++) {
        const t = str(top[c]); const sub = str(next[c]);
        if (t) lastTop = t;
        const prefix = t || lastTop;
        headers.push(sub ? (prefix ? prefix + ' ' + sub : sub) : t);
      }
      headers = headers.map((h) => h.replace(/\s+/g, ' ').trim());
      start = best + 2;
    }
    const subKeys = (start === best + 2 ? next : top).map((c) => normH(c));
    const keys = headers.map((h) => normH(h));
    const data = [];
    for (let r = start; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row.some((c) => c !== '' && c != null)) continue;
      const first = normH(row.find((c) => c !== '' && c != null));
      if ((first === 'total' || first === 'grand total') && row.filter((c) => c !== '').length < keys.length / 2) continue;
      data.push(row);
    }
    return { headers, keys, subKeys, data, headerRow: best };
  }

  /* ---------- column resolution ---------- */
  function resolveCol(keys, cands, used, subKeys) {
    for (const c of cands) { const i = keys.indexOf(c); if (i >= 0 && !used.has(i)) return i; }
    if (subKeys) for (const c of cands) { const i = subKeys.indexOf(c); if (i >= 0 && !used.has(i)) return i; }
    return -1;
  }
  function genericMap(keys, subKeys) {
    const map = {}; const used = new Set();
    const order = ['sellerGstin', 'buyerGstin', 'tcsIgst', 'tcsCgst', 'tcsSgst', 'tcsTotal', 'tds', 'igstRate', 'cgstRate', 'sgstRate', 'igst', 'cgst', 'sgst', 'cess', 'taxable', 'invValue', 'totalTax', 'rate', 'noteNo', 'noteDate', 'invNo', 'invDate', 'txnType', 'orderId', 'state', 'sku', 'desc', 'hsn', 'qty', 'buyerName', 'shipping'];
    for (const f of order) {
      let i = resolveCol(keys, SYN[f], used, subKeys);
      if (i < 0 && f !== 'rate' && f !== 'tds' && f !== 'tcsTotal') {
        // relaxed: header contains a multi-word synonym as whole words, avoiding rate/tcs/shipping columns
        const bad = /\b(rate|tcs|shipping|gift|promo|percentage)\b/;
        const notState = /\b(from|seller|warehouse|supplier|origin)\b/;
        for (const s of SYN[f]) {
          if (s.indexOf(' ') < 0) continue;
          const j = keys.findIndex((k, idx) => !used.has(idx) && (' ' + k + ' ').includes(' ' + s + ' ') && !(bad.test(k) && !bad.test(s)) && !(f === 'state' && notState.test(k)));
          if (j >= 0) { i = j; break; }
        }
      }
      if (i >= 0) { map[f] = i; used.add(i); }
    }
    return map;
  }
  function adapterMap(ad, keys, subKeys) {
    const map = genericMap(keys, subKeys);
    const used = new Set();
    for (const f in ad.fields) {
      const i = resolveCol(keys, ad.fields[f], used);
      if (i >= 0) {
        for (const g in map) if (map[g] === i && g !== f) delete map[g];
        map[f] = i; used.add(i);
      }
    }
    return map;
  }
  function detectPlatformByName(name) {
    const n = name.toLowerCase();
    for (const p of PLATFORMS) if (p.kw.some((k) => n.includes(k))) return p.id;
    return '';
  }

  // Turn one logical file (possibly several sheets) into analysable sources
  let SRC_ID = 0;
  function analyze(file) {
    const sources = [];
    if (file.error) {
      sources.push({ id: 's' + ++SRC_ID, fileName: file.name, sheet: '', error: file.error, include: false });
      return sources;
    }
    if (file.json) {
      sources.push({ id: 's' + ++SRC_ID, fileName: file.name, sheet: 'JSON', json: file.json, error: 'JSON files belong to the free tools (GSTR-1 JSON to Excel, validator, error report).', include: false });
      return sources;
    }
    for (const sh of file.sheets) {
      const t = extractTable(sh.rows);
      if (!t || !t.data.length) continue;
      const src = { id: 's' + ++SRC_ID, fileName: file.name, sheet: sh.name, table: t, rows: t.data.length, include: true, sign: 'auto', platform: '', adapter: 'generic', report: '' };
      let best = null, bs = 0;
      for (const k in ADAPTERS) { const s = ADAPTERS[k].detect(t.keys, file.name); if (s > bs) { bs = s; best = ADAPTERS[k]; } }
      if (best) {
        src.adapter = best.id; src.platform = best.platform; src.report = best.report(t.keys, file.name);
        src.map = adapterMap(best, t.keys, t.subKeys);
        if (best.multi) src.multi = best.multi(t.keys);
      } else {
        src.map = genericMap(t.keys, t.subKeys);
        src.platform = detectPlatformByName(file.name + ' ' + sh.name) || 'custom';
        src.report = 'Generic sales sheet';
        const other = OTHER_KINDS.find((o) => o.test(t.keys));
        if (other) { src.include = false; src.otherKind = other.kind; src.note = 'Looks like a ' + other.label + '.'; }
      }
      src.need = missingRequired(src);
      // A list of invoice numbers by order (for example Meesho's tax invoice report): it fills Table 13, it is not a sales report
      // (a full sales report that happens to be called "invoice report", as on JioMart, stays a sales report)
      const named = /tax[\s_-]*invoice[\s_-]*details/i.test(file.name + ' ' + sh.name) && t.keys.some((k) => /\bsub ?order\b/.test(k));
      if (src.adapter === 'generic' && !src.otherKind && (src.need.length || named) && invoiceCols(src.map)) {
        const c = invoiceCols(src.map);
        src.otherKind = 'invoices'; src.invCols = c; src.include = false; src.need = [];
        src.report = 'Invoice numbers';
        src.note = invNote(t.data, c);
      }
      if (src.need.length && src.adapter === 'generic' && !src.otherKind) {
        src.include = false;
        src.note = 'Map the columns to include this sheet.';
      }
      if (src.adapter === 'generic' && !src.otherKind && file.sheets.length > 1 && src.need.length) src.include = false;
      sources.push(src);
    }
    if (!sources.length) sources.push({ id: 's' + ++SRC_ID, fileName: file.name, sheet: '', error: 'No table with headers found in this file.', include: false });
    return sources;
  }
  const int0 = (n) => Number(n).toLocaleString('en-IN');
  function invNote(data, c) {
    let inv = 0, cn = 0;
    for (const r of data) {
      if (!str(r[c.order]) || !str(r[c.inv])) continue;
      if (c.type >= 0 && /credit|return|refund/i.test(str(r[c.type]))) cn++; else inv++;
    }
    return int0(inv) + ' invoice number' + (inv === 1 ? '' : 's') + (cn ? ' and ' + int0(cn) + ' credit note number' + (cn === 1 ? '' : 's') : '') +
      '. They are matched to your sales by order ID, so those sales count in Table 13 (documents issued).';
  }
  function invoiceCols(map) {
    if (!map || map.orderId === undefined || map.invNo === undefined || map.orderId === map.invNo) return null;
    return { order: map.orderId, inv: map.invNo, date: map.invDate !== undefined ? map.invDate : -1, type: map.txnType !== undefined ? map.txnType : -1 };
  }
  // order ID → invoice (or credit note) number, from every invoice list added
  function invoiceIndex(sources) {
    const inv = new Map(), notes = new Map();
    for (const s of sources) {
      if (s.otherKind !== 'invoices' || !s.table || !s.invCols) continue;
      const c = s.invCols;
      for (const r of s.table.data) {
        const o = upper(r[c.order]), n = str(r[c.inv]).trim();
        if (!o || !n) continue;
        const note = c.type >= 0 && /credit|return|refund/i.test(str(r[c.type]));
        (note ? notes : inv).set(o, { no: n, date: c.date >= 0 ? parseDate(r[c.date]) : null });
      }
    }
    return { inv, notes, size: inv.size + notes.size };
  }
  // a sheet added as "invoice numbers" by the person: use it as an invoice list if it has the two columns
  function asInvoiceList(src) {
    if (!src.table || src.otherKind === 'invoices') return !!src.table;
    const c = invoiceCols(src.map);
    if (!c) { src.include = false; src.note = 'This sheet has no order ID and invoice number columns, so it cannot fill Table 13.'; return false; }
    src.otherKind = 'invoices'; src.invCols = c; src.include = false; src.need = [];
    src.report = 'Invoice numbers';
    src.note = invNote(src.table.data, c);
    delete src.multi;
    return true;
  }
  function applyInvoices(lines, idx) {
    let matched = 0, missing = 0;
    for (const l of lines) {
      if (!l.orderId) continue;
      if (l.kind === 'sale' && !l.invNo) {
        const x = idx.inv.get(upper(l.orderId));
        if (x) { l.invNo = x.no; if (!l.invDate && x.date) l.invDate = x.date; matched++; } else missing++;
      } else if (l.kind === 'return' && !l.noteNo) {
        const x = idx.notes.get(upper(l.orderId));
        if (x) { l.noteNo = x.no; if (!l.noteDate && x.date) l.noteDate = x.date; }
      }
    }
    return { matched, missing };
  }
  function missingRequired(src) {
    const m = src.map || {};
    const miss = [];
    const has = (f) => m[f] !== undefined && m[f] >= 0;
    if (!has('taxable') && !has('invValue')) miss.push('Taxable value or invoice value');
    if (!has('rate') && !has('igstRate') && !has('cgstRate') && !has('totalTax') && !has('igst') && !has('cgst')) miss.push('GST rate or tax amount');
    if (!has('state')) miss.push('Delivery state');
    return miss;
  }

  /* ---------- rows to lines ---------- */
  function classify(v, adapter, v2) {
    const s = str(v).toLowerCase();
    const s2 = str(v2).toLowerCase();
    if (adapter === 'flipkartCashback') {
      if (/debit/.test(s)) return { kind: 'sale', sign: 1 };
      return { kind: 'return', sign: -1 };
    }
    if (adapter === 'meesho') return null; // decided per file
    const t = s || s2;
    if (!t) return { kind: 'sale', sign: 0 };
    if (/(return|rto|refund)[\s_-]*cancel/.test(t) || /cancel[a-z]*[\s_-]*(of[\s_-]*)?(return|rto)/.test(t)) return { kind: 'sale', sign: 1 };
    if (/cancel/.test(t)) return { kind: 'cancel', sign: -1 };
    if (/return|refund|rto|credit/.test(t)) return { kind: 'return', sign: -1 };
    if (/ship|sale|sold|invoice|forward|deliver|replacement|order|debit|complete|paid|fulfil/.test(t)) return { kind: 'sale', sign: 1 };
    return { kind: 'sale', sign: 0 };
  }
  function rateScale(table, idx) {
    if (idx === undefined || idx < 0) return 1;
    let mx = 0;
    const lim = Math.min(table.data.length, 3000);
    for (let r = 0; r < lim; r++) { const v = Math.abs(num(table.data[r][idx])); if (v > mx) mx = v; }
    return mx > 0 && mx <= 1 ? 100 : 1;
  }
  function cleanHsn(v) {
    let h = str(typeof v === 'number' ? Math.round(v) : v).replace(/\.0+$/, '').replace(/^hsn[:\s-]*/i, '').replace(/[^0-9]/g, '');
    if (h.length % 2 === 1 && h.length < 8) h = '0' + h;
    return h;
  }
  function cleanGstin(v) {
    const g = upper(v).replace(/[^0-9A-Z]/g, '');
    return g.length === 15 ? g : '';
  }

  function toLines(src, ctx) {
    const out = [];
    const t = src.table, m = src.map, mu = src.multi || {};
    const ad = src.adapter;
    const at = (row, f) => (m[f] !== undefined && m[f] >= 0 ? row[m[f]] : undefined);
    const has = (f) => m[f] !== undefined && m[f] >= 0;
    const sc = { rate: rateScale(t, m.rate), igstRate: rateScale(t, m.igstRate), cgstRate: rateScale(t, m.cgstRate), sgstRate: rateScale(t, m.sgstRate) };
    const sumCols = (row, cols) => cols.reduce((a, i) => a + num(row[i]), 0);
    let fileSign = 0;
    if (src.sign === 'sale') fileSign = 1;
    else if (src.sign === 'return') fileSign = -1;
    else if (ad === 'meesho') fileSign = /return/i.test(src.fileName + ' ' + src.sheet) || t.keys.some((k) => /cancel return date|return created date|return date/.test(k)) ? -1 : 1;
    const platform = src.platform || 'custom';
    for (let r = 0; r < t.data.length; r++) {
      const row = t.data[r];
      let cls = fileSign ? { kind: fileSign < 0 ? 'return' : 'sale', sign: fileSign } : classify(at(row, 'txnType'), ad, at(row, 'txnType2'));
      if (!cls) cls = { kind: 'sale', sign: 1 };
      const sg = cls.sign;
      const S = (x) => (sg === 0 ? x : sg * Math.abs(x));

      // amounts
      let taxable = has('taxable') ? num(at(row, 'taxable')) : NaN;
      const invValueRaw = has('invValue') ? num(at(row, 'invValue')) : NaN;
      let igst, cgst, sgst, cess;
      if (mu.igst) {
        igst = sumCols(row, mu.igst); cgst = sumCols(row, mu.cgst); sgst = sumCols(row, mu.sgst); cess = sumCols(row, mu.cess);
      } else {
        igst = has('igst') ? num(at(row, 'igst')) : 0; cgst = has('cgst') ? num(at(row, 'cgst')) : 0;
        sgst = has('sgst') ? num(at(row, 'sgst')) : 0; cess = has('cess') ? num(at(row, 'cess')) : 0;
      }
      const hint = Math.abs(igst) > 0.005 ? 'INTER' : Math.abs(cgst) + Math.abs(sgst) > 0.005 ? 'INTRA' : '';
      // rate
      let rate = 0;
      const ir = has('igstRate') ? num(at(row, 'igstRate')) * sc.igstRate : 0;
      const cr = has('cgstRate') ? num(at(row, 'cgstRate')) * sc.cgstRate : 0;
      const sr = has('sgstRate') ? num(at(row, 'sgstRate')) * sc.sgstRate : 0;
      if (ir > 0) rate = ir; else if (cr + sr > 0) rate = cr + sr;
      else if (has('rate')) rate = num(at(row, 'rate')) * sc.rate;
      // tax total
      let tax;
      if (ad === 'amazon' && has('totalTax')) tax = num(at(row, 'totalTax')) - cess;
      else if (has('igst') || has('cgst') || has('sgst') || mu.igst) tax = igst + cgst + sgst;
      else if (has('totalTax')) tax = num(at(row, 'totalTax')) - cess;
      else tax = NaN;
      if (isNaN(taxable)) {
        if (!isNaN(invValueRaw)) taxable = !isNaN(tax) ? invValueRaw - tax - cess : invValueRaw / (1 + rate / 100);
        else taxable = 0;
      }
      if (ad === 'meesho' && has('shipping')) {
        const ship = num(at(row, 'shipping'));
        if (ship) {
          const withShip = Math.abs(invValueRaw - (taxable + ship + (isNaN(tax) ? 0 : tax)));
          const noShip = Math.abs(invValueRaw - (taxable + (isNaN(tax) ? 0 : tax)));
          if (!isNaN(invValueRaw) && withShip < noShip) taxable += ship;
        }
      }
      if (isNaN(tax)) tax = taxable * rate / 100;
      let odd = false;
      if (!rate && Math.abs(taxable) > 0.5 && Math.abs(tax) > 0.005) rate = Math.abs(tax / taxable) * 100;
      if (rate) { const sr2 = snapRate(rate); rate = sr2.rate; odd = sr2.odd; }
      const taxDiff = Math.abs(Math.abs(taxable) * rate / 100 - Math.abs(tax));
      const flags = [];
      if (odd) flags.push('odd-rate');
      if (taxDiff > Math.max(1, Math.abs(tax) * 0.02) && Math.abs(taxable) > 1) flags.push('tax-mismatch');

      const posRaw = at(row, 'state');
      const pos = stateCode(posRaw);
      const buyerGstin = cleanGstin(at(row, 'buyerGstin'));
      const line = {
        src: src.id, file: src.fileName, sheet: src.sheet, row: r + t.headerRow + 2, platform, adapter: ad,
        sellerGstin: cleanGstin(at(row, 'sellerGstin')),
        kind: cls.kind, sign: sg,
        invNo: str(at(row, 'invNo')), invDate: parseDate(at(row, 'invDate')),
        noteNo: str(at(row, 'noteNo')), noteDate: parseDate(at(row, 'noteDate')),
        orderId: str(at(row, 'orderId')), sku: str(at(row, 'sku')), desc: str(at(row, 'desc')).slice(0, 120),
        hsn: cleanHsn(at(row, 'hsn')), qty: S(num(at(row, 'qty'))),
        buyerGstin, buyerName: str(at(row, 'buyerName')).slice(0, 99),
        pos, posRaw: str(posRaw), rate,
        taxable: S(taxable), tax: S(tax), cess: S(cess),
        invValue: !isNaN(invValueRaw) ? S(invValueRaw) : S(taxable + tax + cess),
        tcsI: S(has('tcsIgst') ? num(at(row, 'tcsIgst')) : 0),
        tcsC: S(has('tcsCgst') ? num(at(row, 'tcsCgst')) : 0),
        tcsS: S(has('tcsSgst') ? (mu.tcsSgst && mu.tcsSgst.length ? sumCols(row, mu.tcsSgst) : num(at(row, 'tcsSgst'))) : 0),
        tcsT: S(has('tcsTotal') ? num(at(row, 'tcsTotal')) : 0),
        tds: S(has('tds') ? num(at(row, 'tds')) : 0),
        hint, flags
      };
      if (!line.tcsT) line.tcsT = line.tcsI + line.tcsC + line.tcsS;
      if (!line.qty && line.kind !== 'cancel' && Math.abs(line.taxable) > 0) {
        line.qty = line.taxable < 0 ? -1 : 1;
        line.flags.push('qty-missing');
      }
      out.push(line);
    }
    return out;
  }

  G.ingest = { PLATFORMS, PLAT, FIELDS, FIELD_LABEL, SYN, ADAPTERS, readFiles, readOne, parseCSV, extractTable, analyze, toLines, genericMap, missingRequired, classify, cleanHsn, cleanGstin, detectPlatformByName, invoiceIndex, applyInvoices, asInvoiceList };
})(typeof window !== 'undefined' ? window : globalThis);
