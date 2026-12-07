/* Milaan GST — realistic sample files for the demo and for tests (all names and numbers are fictitious). */
(function (root) {
  'use strict';
  const G = root.GST;
  const { r2, makeGstin, pad2, lastDay, STATE_NAME, rng } = G;

  const SELLER = { name: 'Sample Traders', pan: 'ABCDE1234F', state: '27' };
  SELLER.gstin = makeGstin(SELLER.state, SELLER.pan, '1', 'Z');
  const ECO = { amazon: makeGstin('27', 'AMZNS0001E', '1', 'C'), flipkart: makeGstin('27', 'FLPKT0002E', '1', 'C'), meesho: makeGstin('27', 'MSHOP0003E', '1', 'C') };
  const PRODUCTS = [
    { sku: 'KUR-COT-BLU-M', desc: 'Cotton printed kurta, blue', hsn: '621142', rate: 5, price: [499, 899], cost: 260 },
    { sku: 'TSH-RN-BLK-L', desc: "Men's round-neck T-shirt, black", hsn: '610910', rate: 5, price: [299, 549], cost: 140 },
    { sku: 'BED-DBL-FLR', desc: 'Cotton double bedsheet, floral', hsn: '630231', rate: 5, price: [649, 999], cost: 380 },
    { sku: 'SAR-SLK-RED', desc: 'Banarasi silk saree, red', hsn: '500720', rate: 5, price: [2999, 3999], cost: 1650 },
    { sku: 'EAR-BT-X2', desc: 'Bluetooth earbuds X2', hsn: '851762', rate: 18, price: [999, 1499], cost: 610 },
    { sku: 'CASE-IP15-CLR', desc: 'Phone back cover, clear', hsn: '392690', rate: 18, price: [199, 349], cost: 55 },
    { sku: 'LAMP-LED-DSK', desc: 'LED desk lamp', hsn: '940520', rate: 18, price: [799, 1299], cost: 420 },
    { sku: 'BOOK-KIDS-01', desc: 'Illustrated story book', hsn: '490199', rate: 0, price: [249, 399], cost: 120 }
  ];
  const TV = { sku: 'TV-55-4K', desc: '55 inch 4K smart LED TV', hsn: '852872', rate: 18, price: [118000, 118000], cost: 86000 };
  const STATE_W = [['27', 30], ['29', 9], ['07', 9], ['33', 7], ['09', 8], ['24', 6], ['19', 5], ['36', 5], ['08', 4], ['32', 4], ['06', 4], ['23', 3], ['21', 2], ['30', 1], ['18', 2], ['10', 2], ['03', 1]];
  const BUYERS = [
    { gstin: makeGstin('29', 'BUYRA0001B', '1', 'Z'), name: 'Lakeview Hotels Pvt Ltd' },
    { gstin: makeGstin('27', 'BUYRB0002C', '1', 'Z'), name: 'Pune Office Supplies LLP' },
    { gstin: makeGstin('07', 'BUYRC0003D', '1', 'Z'), name: 'Capital Corporate Gifting' }
  ];
  const upperName = (c) => STATE_NAME[c].toUpperCase().replace(/&/g, 'AND');

  function split(price, qty, rate) {
    const gross = price * qty;
    const taxable = r2(gross / (1 + rate / 100));
    return { gross: r2(gross), taxable, tax: r2(gross - taxable) };
  }
  function dates(m, y, R) { const d = R.int(1, lastDay(m, y)); return { d, s: y + '-' + pad2(m) + '-' + pad2(d), dmy: pad2(d) + '-' + pad2(m) + '-' + y }; }

  function amazon(m, y, R) {
    const H = ['Seller Gstin', 'Invoice Number', 'Invoice Date', 'Transaction Type', 'Order Id', 'Shipment Id', 'Shipment Date', 'Order Date', 'Quantity', 'Item Description', 'Asin', 'Hsn/sac', 'Sku', 'Ship From State', 'Ship To City', 'Ship To State', 'Ship To Postal Code', 'Invoice Amount', 'Tax Exclusive Gross', 'Total Tax Amount', 'Cgst Rate', 'Sgst Rate', 'Utgst Rate', 'Igst Rate', 'Principal Amount', 'Cgst Tax', 'Sgst Tax', 'Utgst Tax', 'Igst Tax', 'Shipping Amount', 'Shipping Cgst Tax', 'Shipping Sgst Tax', 'Shipping Igst Tax', 'Item Promo Discount', 'Item Promo Tax', 'Tcs Cgst Rate', 'Tcs Cgst Amount', 'Tcs Sgst Rate', 'Tcs Sgst Amount', 'Tcs Igst Rate', 'Tcs Igst Amount', 'Fulfillment Channel', 'Payment Method Code', 'Credit Note No', 'Credit Note Date'];
    const HB = H.slice(0, 5).concat(['Customer Bill To Gstid', 'Customer Ship To Gstid', 'Buyer Name']).concat(H.slice(5));
    const b2c = [H], b2b = [HB];
    let inv = 4200 + R.int(0, 300), cn = 310;
    const rowFor = (o, type, prod, qty, st, date, invNo, cnNo, cnDate, buyer) => {
      const p = split(o.price, qty, prod.rate);
      const sg = type === 'Refund' ? -1 : 1;
      const zero = type === 'Cancel';
      const inter = st !== SELLER.state;
      const tax = zero ? 0 : sg * p.tax, tx = zero ? 0 : sg * p.taxable, gr = zero ? 0 : sg * p.gross;
      const rt = prod.rate / 100;
      const tcs = zero ? 0 : r2(sg * p.taxable * 0.005);
      const base = [SELLER.gstin, invNo, date, type, o.id];
      const rest = ['S' + o.id.slice(-7), date, date, zero ? 0 : sg * qty, prod.desc, 'B0' + prod.sku.length + 'XQ' + prod.hsn.slice(0, 4), prod.hsn, prod.sku,
        upperName(SELLER.state), o.city, upperName(st), o.pin, gr, tx, tax,
        inter ? 0 : rt / 2, inter ? 0 : rt / 2, 0, inter ? rt : 0, gr,
        inter ? 0 : r2(tax / 2), inter ? 0 : r2(tax / 2), 0, inter ? tax : 0, 0, 0, 0, 0, 0, 0,
        inter ? 0 : 0.0025, inter ? 0 : r2(tcs / 2), inter ? 0 : 0.0025, inter ? 0 : r2(tcs / 2), inter ? 0.005 : 0, inter ? tcs : 0,
        'MFN', R.pick(['COD', 'Prepaid', 'Prepaid', 'UPI']), cnNo || '', cnDate || ''];
      return buyer ? base.concat([buyer.gstin, buyer.gstin, buyer.name]).concat(rest) : base.concat(rest);
    };
    for (let i = 0; i < 150; i++) {
      const prod = R.wpick(PRODUCTS, [14, 18, 10, 4, 9, 16, 6, 5]);
      const st = R.wpick(STATE_W.map((x) => x[0]), STATE_W.map((x) => x[1]));
      const o = { id: '40' + R.int(2, 8) + '-' + R.int(1000000, 9999999) + '-' + R.int(1000000, 9999999), price: R.int(prod.price[0], prod.price[1]), city: 'City' + R.int(1, 40), pin: String(R.int(110001, 799999)) };
      const qty = R.wpick([1, 2, 3], [86, 11, 3]);
      const d = dates(m, y, R);
      const invNo = 'AMZ27-' + String(++inv).padStart(6, '0');
      const t = R.wpick(['Shipment', 'Refund', 'Cancel'], [88, 9, 3]);
      if (t === 'Cancel') { b2c.push(rowFor(o, 'Cancel', prod, qty, st, d.s, invNo)); continue; }
      b2c.push(rowFor(o, 'Shipment', prod, qty, st, d.s, invNo));
      if (t === 'Refund') { const rd = Math.min(lastDay(m, y), d.d + R.int(2, 9)); b2c.push(rowFor(o, 'Refund', prod, qty, st, y + '-' + pad2(m) + '-' + pad2(rd), invNo, 'CN-AMZ27-' + String(++cn).padStart(5, '0'), y + '-' + pad2(m) + '-' + pad2(rd))); }
    }
    // a refund this month for a sale made last month
    const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    b2c.push(rowFor({ id: '408-5551234-7654321', price: 1299, city: 'Bengaluru', pin: '560034' }, 'Refund', PRODUCTS[6], 1, '29', y + '-' + pad2(m) + '-04', 'AMZ27-' + String(inv - 160).padStart(6, '0'), 'CN-AMZ27-' + String(++cn).padStart(5, '0'), y + '-' + pad2(m) + '-04'));
    // a large inter-state B2C invoice (goes to B2CL)
    b2c.push(rowFor({ id: '402-7788990-1122334', price: TV.price[0], city: 'Bengaluru', pin: '560001' }, 'Shipment', TV, 1, '29', y + '-' + pad2(m) + '-18', 'AMZ27-' + String(++inv).padStart(6, '0')));
    void py; void pm;
    // B2B invoices
    for (let i = 0; i < 7; i++) {
      const prod = R.pick([PRODUCTS[4], PRODUCTS[6], PRODUCTS[2], PRODUCTS[1]]);
      const b = BUYERS[i % BUYERS.length];
      const o = { id: '171-' + R.int(1000000, 9999999) + '-' + R.int(1000000, 9999999), price: R.int(prod.price[0], prod.price[1]), city: 'Corporate', pin: '400001' };
      const d = dates(m, y, R);
      const invNo = 'AMZ27-' + String(++inv).padStart(6, '0');
      const qty = R.int(4, 20);
      b2b.push(rowFor(o, 'Shipment', prod, qty, b.gstin.slice(0, 2), d.s, invNo, '', '', b));
      if (i === 2) b2b.push(rowFor(o, 'Refund', prod, 2, b.gstin.slice(0, 2), d.s, invNo, 'CN-AMZ27-B' + String(++cn).padStart(4, '0'), d.s, b));
    }
    return [
      { name: 'Amazon_MTR_B2C_' + pad2(m) + y + '.csv', sheets: [{ name: 'CSV', rows: b2c }] },
      { name: 'Amazon_MTR_B2B_' + pad2(m) + y + '.csv', sheets: [{ name: 'CSV', rows: b2b }] }
    ];
  }

  function flipkart(m, y, R) {
    const H = ['Seller GSTIN', 'Order ID', 'Order Item ID', 'Product Title/Description', 'FSN', 'SKU', 'HSN Code', 'Event Type', 'Event Sub Type', 'Order Type', 'Fulfilment Type', 'Order Date', 'Order Approval Date ', 'Item Quantity', 'Order Shipped From (State)', 'Price before discount', 'Total Discount', 'Price after discount (Price before discount-Total discount)', 'Shipping Charges', 'Final Invoice Amount (Price after discount+Shipping Charges)', 'Type of tax', 'Taxable Value (Final Invoice Amount -Taxes)', 'IGST Rate', 'IGST Amount', 'CGST Rate', 'CGST Amount', 'SGST Rate (or UTGST as applicable)', 'SGST Amount (Or UTGST as applicable)', 'TCS IGST Rate', 'TCS IGST Amount', 'TCS CGST Rate', 'TCS CGST Amount', 'TCS SGST Rate', 'TCS SGST Amount', 'Total TCS Deducted', 'Buyer Invoice ID', 'Buyer Invoice Date', 'Buyer Invoice Amount ', "Customer's Billing Pincode", "Customer's Billing State", "Customer's Delivery Pincode", "Customer's Delivery State", 'Is Shopsy Order?', 'TDS Rate', 'TDS Amount', 'Business Name', 'Business GST Number'];
    const rows = [H];
    let inv = 88000 + R.int(0, 900);
    const row = (o, ev, sub, prod, qty, st, date, invNo, buyer) => {
      const p = split(o.price, qty, prod.rate);
      const sg = /Return|Cancellation/.test(sub) && sub !== 'Return Cancellation' ? -1 : 1;
      const inter = st !== SELLER.state;
      const tcs = r2(sg * p.taxable * 0.005);
      const sn = STATE_NAME[st];
      return [SELLER.gstin, 'OD4' + o.id, 'OI' + o.id.slice(-9), prod.desc, 'FSN' + prod.sku.replace(/-/g, '').slice(0, 9), prod.sku, prod.sku === 'LAMP-LED-DSK' ? '' : prod.hsn, ev, sub, 'Prepaid', 'NON_FBF', date, date, sg * qty, STATE_NAME[SELLER.state],
        sg * r2(p.gross * 1.1), sg * r2(p.gross * 0.1), sg * p.gross, 0, sg * p.gross, inter ? 'IGST' : 'CGST+SGST', sg * p.taxable,
        inter ? prod.rate : 0, inter ? sg * p.tax : 0, inter ? 0 : prod.rate / 2, inter ? 0 : r2(sg * p.tax / 2), inter ? 0 : prod.rate / 2, inter ? 0 : r2(sg * p.tax / 2),
        inter ? 0.5 : 0, inter ? tcs : 0, inter ? 0 : 0.25, inter ? 0 : r2(tcs / 2), inter ? 0 : 0.25, inter ? 0 : r2(tcs / 2), tcs,
        invNo, date, sg * p.gross, o.pin, sn, o.pin, sn, R() < 0.12 ? 'true' : 'false', 0.1, r2(sg * p.gross * 0.001), buyer ? buyer.name : '', buyer ? buyer.gstin : ''];
    };
    for (let i = 0; i < 115; i++) {
      const prod = R.wpick(PRODUCTS, [16, 20, 12, 3, 8, 14, 5, 4]);
      const st = R.wpick(STATE_W.map((x) => x[0]), STATE_W.map((x) => x[1]));
      const o = { id: String(R.int(100000000000, 999999999999)), price: R.int(prod.price[0], prod.price[1]), pin: String(R.int(110001, 799999)) };
      const qty = R.wpick([1, 2], [92, 8]);
      const d = dates(m, y, R);
      const invNo = 'FKMH27' + String(++inv).padStart(7, '0');
      rows.push(row(o, 'Sale', 'Sale', prod, qty, st, d.dmy, invNo));
      const ev = R.wpick(['none', 'Return', 'Cancellation', 'ReturnCancel'], [80, 12, 4, 4]);
      if (ev === 'Return') rows.push(row(o, 'Return', 'Return', prod, qty, st, d.dmy, invNo));
      if (ev === 'Cancellation') rows.push(row(o, 'Sale', 'Cancellation', prod, qty, st, d.dmy, invNo));
      if (ev === 'ReturnCancel') { rows.push(row(o, 'Return', 'Return', prod, qty, st, d.dmy, invNo)); rows.push(row(o, 'Return', 'Return Cancellation', prod, qty, st, d.dmy, invNo)); }
    }
    const b = BUYERS[0];
    rows.push(row({ id: '771122334455', price: 1199, pin: '560001' }, 'Sale', 'Sale', PRODUCTS[6], 6, b.gstin.slice(0, 2), '12-' + pad2(m) + '-' + y, 'FKMH27' + String(++inv).padStart(7, '0'), b));
    return [{ name: 'Flipkart_Sales_Report_' + G.MONTHS[m - 1] + '_' + y + '.xlsx', sheets: [{ name: 'Sales Report', rows }, { name: 'Help', rows: [['This sheet explains the columns of the report.'], ['Each row is one event on one order item.']] }] }];
  }

  function meesho(m, y, R) {
    const H = ['identifier', 'sup_name', 'gstin', 'sub_order_num', 'order_date', 'hsn_code', 'quantity', 'gst_rate', 'total_taxable_sale_value', 'tax_amount', 'total_invoice_value', 'taxable_shipping', 'end_customer_state_new', 'enrollment_no', 'financial_year', 'month_number', 'supplier_id'];
    const sales = [H], ret = [H];
    const fy = m >= 4 ? y : y - 1;
    const made = [];
    for (let i = 0; i < 95; i++) {
      const prod = R.wpick(PRODUCTS.slice(0, 6), [22, 24, 14, 2, 4, 18]);
      const st = R.wpick(STATE_W.map((x) => x[0]), STATE_W.map((x) => x[1]));
      const qty = 1;
      const p = split(R.int(prod.price[0] - 100, prod.price[1] - 150), qty, prod.rate);
      const d = dates(m, y, R);
      const so = R.int(100000000, 999999999) + '_' + R.int(1, 3);
      const r = ['Sales', SELLER.name, SELLER.gstin, so, d.s + ' 1' + R.int(0, 9) + ':' + R.int(10, 59) + ':00', prod.hsn, qty, prod.rate, p.taxable, p.tax, p.gross, 0, STATE_NAME[st].toUpperCase(), 'ENR' + R.int(10000, 99999), fy + '-' + String((fy + 1) % 100).padStart(2, '0'), m, 2087654];
      sales.push(r); made.push(r);
    }
    const usedRet = new Set();
    for (let i = 0; i < 14; i++) {
      let k = R.int(0, made.length - 1);
      while (usedRet.has(k)) k = (k + 1) % made.length;
      usedRet.add(k);
      const r = made[k].slice();
      r[0] = 'Sales Return';
      ret.push(r);
    }
    // Meesho's GST report has no invoice numbers; its tax invoice list gives them by sub-order, for Table 13
    const fys = String(fy % 100).padStart(2, '0') + String((fy + 1) % 100).padStart(2, '0');
    const inv = [['Sub Order No', 'Order Date', 'Invoice No', 'Invoice Date', 'Invoice Type']];
    made.slice().sort((a, b) => (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0)).forEach((r, i) => inv.push([r[3], r[4].slice(0, 10), 'MSH' + fys + '-' + String(i + 1).padStart(5, '0'), r[4].slice(0, 10), 'Sales']));
    ret.slice(1).sort((a, b) => (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0)).forEach((r, i) => inv.push([r[3], r[4].slice(0, 10), 'MSHCN' + fys + '-' + String(i + 1).padStart(4, '0'), r[4].slice(0, 10), 'Credit Note']));
    return [{ name: 'meesho_gst_report_' + pad2(m) + '_' + y + '.zip / tcs_sales.xlsx', sheets: [{ name: 'tcs_sales', rows: sales }] },
      { name: 'meesho_gst_report_' + pad2(m) + '_' + y + '.zip / tcs_sales_return.xlsx', sheets: [{ name: 'tcs_sales_return', rows: ret }] },
      { name: 'meesho_tax_invoice_details_' + pad2(m) + '_' + y + '.xlsx', sheets: [{ name: 'Tax Invoice Details', rows: inv }] }];
  }

  function salesFiles(m, y) {
    const R = rng(y * 100 + m);
    return [].concat(amazon(m, y, R), flipkart(m, y, R), meesho(m, y, R));
  }

  // TCS credit statement as an operator would report it (Meesho deliberately differs)
  function tcsStatement(res) {
    const H = ['GSTIN of E-commerce Operator', 'Trade Name', 'Tax Period', 'Gross Value of Supplies (₹)', 'Value of Supplies Returned (₹)', 'Net Amount Liable for TCS (₹)', 'Integrated Tax (₹)', 'Central Tax (₹)', 'State/UT Tax (₹)'];
    const names = { amazon: 'AMAZON SELLER SERVICES (SAMPLE)', flipkart: 'FLIPKART INTERNET (SAMPLE)', meesho: 'FASHNEAR TECHNOLOGIES (SAMPLE)' };
    const rows = [['TDS and TCS credit received — sample statement'], [], H];
    const agg = {};
    for (const l of res.lines) {
      if (!ECO[l.platform] || !l.rate) continue;
      const a = agg[l.platform] || (agg[l.platform] = { platform: l.platform, sales: 0, returns: 0, iamt: 0, camt: 0, samt: 0 });
      if (l.kind === 'sale') a.sales += l.taxable; else a.returns += l.taxable;
      a.iamt += l.iamt; a.camt += l.camt; a.samt += l.samt;
    }
    for (const p of Object.values(agg)) {
      let gross = p.sales, retn = -p.returns;
      if (p.platform === 'meesho') { gross += 1840; retn = Math.max(0, retn - 655); }
      const net = gross - retn;
      const inter = p.iamt / (p.iamt + p.camt + p.samt || 1);
      rows.push([ECO[p.platform], names[p.platform], G.MONTHS[res.profile.m - 1] + '-' + res.profile.y, r2(gross), r2(retn), r2(net), r2(net * 0.005 * inter), r2(net * 0.0025 * (1 - inter)), r2(net * 0.0025 * (1 - inter))]);
    }
    return { name: 'TCS_credit_received_sample.xlsx', sheets: [{ name: 'TCS', rows }] };
  }

  // Purchase register + GSTR-2B JSON
  function purchase(m, y) {
    const R = rng(y * 7 + m * 3);
    const sup = [
      ['24', 'TEXWE0101K', 'Surat Textile Weavers'], ['27', 'PACKG0202L', 'Mumbai Packaging Co'], ['07', 'ELECT0303M', 'Delhi Electronics Hub'],
      ['33', 'COTTN0404N', 'Tiruppur Cotton Mills'], ['27', 'LOGIS0505P', 'Swift Logistics'], ['29', 'PRINT0606Q', 'Bengaluru Print House'],
      ['08', 'HANDL0707R', 'Jaipur Handloom Works'], ['27', 'ADVTS0808S', 'Ad Agency Pune'], ['09', 'ACCSR0909T', 'Noida Accessories']
    ].map(([st, pan, n]) => ({ gstin: makeGstin(st, pan, '1', 'Z'), name: n }));
    const books = [['Supplier GSTIN', 'Supplier Name', 'Invoice No', 'Invoice Date', 'Invoice Value', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess']];
    const b2b = new Map();
    const add2b = (s, inum, dt, val, tx, rt, ig, cg, sg) => {
      if (!b2b.has(s.gstin)) b2b.set(s.gstin, { ctin: s.gstin, trdnm: s.name, supfildt: '11-' + pad2(m === 12 ? 1 : m + 1) + '-' + (m === 12 ? y + 1 : y), supprd: pad2(m) + y, inv: [] });
      b2b.get(s.gstin).inv.push({ inum, dt, val, pos: SELLER.state, rev: 'N', itcavl: 'Y', rsn: '', diffprcnt: 1, srctyp: 'Upload', typ: 'R', items: [{ num: 1, rt, txval: tx, igst: ig, cgst: cg, sgst: sg, cess: 0 }] });
    };
    let n = 0;
    for (const s of sup) {
      const k = R.int(2, 4);
      for (let i = 0; i < k; i++) {
        n++;
        const rt = s.name.includes('Electronics') || s.name.includes('Ad') || s.name.includes('Logistics') ? 18 : 5;
        const tx = R.int(8, 160) * 250;
        const inter = s.gstin.slice(0, 2) !== SELLER.state;
        const tax = r2(tx * rt / 100);
        const ig = inter ? tax : 0, cg = inter ? 0 : r2(tax / 2), sg = inter ? 0 : r2(tax / 2);
        const dd = R.int(1, 25);
        const inum = s.name.split(' ')[0].slice(0, 3).toUpperCase() + '/' + (y % 100) + '-' + ((y + 1) % 100) + '/' + String(100 + n * 7).padStart(4, '0');
        const dt = pad2(dd) + '-' + pad2(m) + '-' + y;
        const val = r2(tx + tax);
        const scenario = n % 9;
        if (scenario !== 4) books.push([s.gstin, s.name, scenario === 6 ? inum.replace(/\//g, '-').replace(/-0+(\d)/, '-$1') : inum, dt, val, tx, ig, cg, sg, 0]);
        if (scenario === 3) add2b(s, inum, dt, r2(val + 590), tx + 500, rt, inter ? r2(ig + 90) : 0, inter ? 0 : r2(cg + 45), inter ? 0 : r2(sg + 45));
        else if (scenario !== 7) add2b(s, inum, dt, val, tx, rt, ig, cg, sg);
      }
    }
    const twoB = { chksum: 'sample', data: { gstin: SELLER.gstin, rtnprd: pad2(m) + y, version: '1.0', gendt: '14-' + pad2(m === 12 ? 1 : m + 1) + '-' + (m === 12 ? y + 1 : y), docdata: { b2b: [...b2b.values()] } } };
    return { books: { name: 'Purchase_register_sample.xlsx', sheets: [{ name: 'Purchases', rows: books }] }, twoB: { name: 'GSTR2B_' + SELLER.gstin + '_' + pad2(m) + y + '_sample.json', json: twoB } };
  }

  // Meesho-style payment report built from the Meesho sales of the period
  function payments(res) {
    const R = rng(4242);
    const H = ['Sub Order No', 'Order Date', 'Dispatch Date', 'Product Name', 'Supplier SKU', 'Live Order Status', 'Product GST %', 'Listing Price (Incl. taxes)', 'Quantity', 'Transaction ID', 'Payment Date', 'Final Settlement Amount', 'Total Sale Amount (Incl. Shipping & GST)', 'Meesho Commission (Incl. GST)', 'Fixed Fee (Incl. GST)', 'Shipping Charge (Incl. GST)', 'Return Shipping Charge (Incl. GST)', 'TCS', 'TDS'];
    const rows = [H];
    const ml = res.lines.filter((l) => l.platform === 'meesho' && l.kind === 'sale');
    const returned = new Set(res.lines.filter((l) => l.platform === 'meesho' && l.kind === 'return').map((l) => l.orderId));
    ml.forEach((l, i) => {
      if (i % 11 === 5) return; // not paid yet
      const gross = r2(l.invValue);
      const ret = returned.has(l.orderId);
      const comm = r2(gross * 0.02), fee = 11.8, ship = r2(R.int(55, 85)), rship = ret ? r2(R.int(60, 90)) : 0;
      const tcs = r2(l.taxable * 0.005), tds = r2(gross * 0.001);
      const settle = ret ? r2(-rship) : r2(gross - comm - fee - ship - tcs - tds);
      const pd = Math.min(28, (l.invDate ? l.invDate.d : 10) + 7);
      const prod = PRODUCTS.find((x) => x.hsn === l.hsn) || {};
      rows.push([l.orderId, G.isoDate(l.invDate), G.isoDate(l.invDate), l.desc || prod.desc || 'Product', l.sku || prod.sku || '', ret ? 'Return' : 'Delivered', l.rate, gross, Math.abs(l.qty), 'TXN' + (900000 + i), res.profile.y + '-' + pad2(res.profile.m) + '-' + pad2(pd), settle, ret ? 0 : gross, comm, fee, ship, rship, tcs, tds]);
    });
    rows.push(['999888777_1', G.isoDate(res.range.from), '', 'Unknown order', '', 'Delivered', 5, 499, 1, 'TXN1', G.isoDate(res.range.to), 412.4, 499, 10, 11.8, 60, 0, 2.38, 0.5]);
    return { name: 'Meesho_payments_sample.xlsx', sheets: [{ name: 'Order Payments', rows }] };
  }

  function skuCosts() {
    return [['SKU', 'Product', 'Cost per unit', 'Packaging per order']].concat(PRODUCTS.concat([TV]).map((p) => [p.sku, p.desc, p.cost, p.price[0] > 50000 ? 450 : 18]));
  }

  function orders() {
    const R = rng(99);
    const rows = [['Reason for Credit Entry', 'Sub Order No', 'Order Date', 'Customer State', 'Product Name', 'SKU', 'Size', 'Quantity', 'Supplier Listed Price (Incl. GST + Commission)', 'Supplier Discounted Price (Incl GST and Commision)', 'Packet Id']];
    for (let i = 0; i < 46; i++) {
      const p = R.wpick(PRODUCTS.slice(0, 6), [24, 26, 12, 2, 4, 20]);
      const size = p.sku.startsWith('KUR') || p.sku.startsWith('TSH') ? R.pick(['S', 'M', 'L', 'XL']) : 'Free Size';
      rows.push([R.wpick(['READY_TO_SHIP', 'PENDING'], [80, 20]), R.int(100000000, 999999999) + '_1', 'Today', STATE_NAME[R.pick(STATE_W)[0]], p.desc, p.sku, size, R.wpick([1, 2], [90, 10]), p.price[1], p.price[0] + 40, 'PKT' + R.int(10000, 99999)]);
    }
    return { name: 'Meesho_orders_sample.csv', sheets: [{ name: 'CSV', rows }] };
  }

  G.sample = { SELLER, ECO, PRODUCTS, salesFiles, tcsStatement, purchase, payments, skuCosts, orders,
    profile(m, y) { return { id: 'sample', gstin: SELLER.gstin, name: SELLER.name + ' (sample)', m, y, freq: 'M', aato5cr: false, eco: Object.assign({}, ECO), ecoOn: {}, hsnFix: {}, uqc: {}, sample: true }; } };
})(typeof window !== 'undefined' ? window : globalThis);
