/* Milaan GST — free tools: JSON and Excel, error report reader, validator, GSTIN checker, calculators, due dates. */
(function (root) {
  'use strict';
  const G = root.GST;
  const UI = G.ui, S = G.state;
  const { esc, money, amt, int, num, r2, fmtDate, gstinInfo } = G;
  const { $, $$, kpis, tbl, chip, tabs, drop, bindDrop, vhead, toast, refresh } = UI;
  const T = (S.tools = { tab: 'toxl' });

  async function readJson(files) {
    const raw = await UI.readFiles(files);
    const f = raw.find((x) => x.json);
    if (!f) { toast(raw[0] && raw[0].error ? 'Could not read: ' + raw[0].error : 'That is not a JSON file.', true); return null; }
    return f;
  }

  /* ======================= JSON ⇄ Excel ======================= */
  UI.view('json-excel', {
    title: 'GSTR-1 JSON and Excel',
    render() {
      let h = vhead('GSTR-1 JSON ⇄ Excel', 'Open any GSTR-1 JSON (downloaded from the portal, or made by another tool) as a readable Excel, or turn the GST offline-tool Excel into a JSON you can upload.');
      h += tabs([{ id: 'toxl', label: 'JSON to Excel' }, { id: 'tojson', label: 'Excel to JSON' }], T.tab);
      if (T.tab === 'toxl') {
        h += drop('jz', 'Drop a GSTR-1 JSON file', 'From the portal (GSTR-1 → Download → JSON) or any offline tool. Read in this browser.', '.json,.zip', true);
        if (T.info) {
          const i = T.info;
          h += '<div class="block">' + kpis([{ l: 'GSTIN', v: '<span class="mono" style="font-size:18px">' + esc(i.gstin || '—') + '</span>' }, { l: 'Return period', v: esc(i.fp || '—') }, { l: 'Taxable value in the file', v: money(i.sections.filter((s) => s.key !== 'hsn' && s.key !== 'supeco').reduce((a, s) => a + (/^cdn/.test(s.key) ? -s.txval : s.txval), 0)), hi: true }]) + '</div>';
          h += '<div class="block">' + tbl([{ h: 'Section', f: (s) => esc(s.name) }, { h: 'Rows', n: 1, f: (s) => int(s.rows.length) }, { h: 'Taxable value', n: 1, f: (s) => amt(s.txval) }, { h: 'Tax', n: 1, f: (s) => amt(s.tax) }], i.sections, { stack: true, empty: 'No sections with data in this file' }) + '</div>';
          h += '<div class="row" style="margin-top:16px"><button class="btn" data-jx>Download Excel</button><span class="muted small">' + esc(T.infoName) + '</span></div>';
        }
      } else {
        const p = UI.profile();
        h += '<p class="muted" style="margin-bottom:14px">Use the Excel template of the GST offline tool (sheets b2b, b2cl, b2cs, cdnr, cdnur, exemp, hsn, docs, eco). Tax is worked out from taxable value and rate, and the tax type from the place of supply.</p>';
        h += '<div class="form" style="max-width:640px;margin-bottom:16px"><label class="field"><span>Your GSTIN</span><input id="xG" maxlength="15" spellcheck="false" value="' + esc(T.gstin || (p ? p.gstin : '')) + '" style="text-transform:uppercase"></label><label class="field"><span>Return period (MMYYYY)</span><input id="xP" maxlength="6" inputmode="numeric" value="' + esc(T.fp || (p ? G.fpOf(p.m, p.y) : '')) + '"></label></div>';
        h += drop('xz', 'Drop the offline-tool Excel', 'The .xlsx with b2b, b2cs, hsn and other sheets filled in.', '.xlsx,.xls', true);
        if (T.conv) {
          const v = T.conv.v;
          h += '<div class="block">' + kpis([{ l: 'Sections read', v: int(T.conv.notes.length) }, { l: 'Taxable value', v: money(v.stats.taxable), hi: true }, { l: 'Errors', v: int(v.errors), bad: v.errors > 0 }, { l: 'Warnings', v: int(v.warnings) }]) + '</div>';
          h += '<div class="block">' + tbl([{ h: 'Section', f: (n) => esc(n[0]) }, { h: 'Read', f: (n) => esc(n[1]) }], T.conv.notes, { empty: 'No filled sheets were recognised' }) + '</div>';
          if (v.issues.length) h += '<div class="block"><h3 style="margin-bottom:10px">Fix before uploading</h3>' + tbl([{ h: '', f: (i) => chip(i.level === 'error' ? 'error' : 'warn') }, { h: 'Section', f: (i) => esc(i.name) }, { h: 'Record', f: (i) => esc(i.ref) }, { h: 'Issue', f: (i) => esc(i.msg) }], v.issues, { max: 200, stack: true }) + '</div>';
          h += '<div class="row" style="margin-top:16px"><button class="btn" data-xj>Download JSON</button><button class="btn ghost" data-xjc>Copy JSON</button></div>';
        }
      }
      return h;
    },
    bind(el) {
      $$('[data-tab]', el).forEach((b) => { b.onclick = () => { T.tab = b.dataset.tab; refresh(); }; });
      bindDrop(el, 'jz', async (files) => {
        const f = await readJson(files);
        if (!f) return;
        const info = G.tools.jsonSections(f.json);
        if (!info.sections.length) { toast('No GSTR-1 sections found in that JSON.', true); return; }
        T.info = info; T.infoName = f.name; refresh();
      });
      const jx = $('[data-jx]', el);
      if (jx) jx.onclick = () => UI.saveBook((T.infoName || 'GSTR1').replace(/\.json$/i, '') + '.xlsx', () => G.tools.jsonWorkbook(T.info));
      bindDrop(el, 'xz', async (files) => {
        const g = $('#xG', el).value.trim().toUpperCase(), fp = $('#xP', el).value.trim();
        if (!gstinInfo(g).valid) { toast('Enter a valid GSTIN first', true); return; }
        if (!/^(0[1-9]|1[0-2])20\d\d$/.test(fp)) { toast('Return period must be MMYYYY, for example 112026', true); return; }
        T.gstin = g; T.fp = fp;
        const raw = await UI.readFiles(files);
        const f = raw.find((x) => x.sheets);
        if (!f) { toast('Could not read that Excel file.', true); return; }
        const out = G.tools.excelToJson(f.sheets, g, fp);
        T.conv = { json: out.json, notes: out.notes, v: G.tools.validate(out.json), name: f.name };
        refresh();
      });
      const xj = $('[data-xj]', el);
      if (xj) xj.onclick = () => UI.save('GSTR1_' + T.gstin + '_' + T.fp + '.json', JSON.stringify(T.conv.json));
      const xc = $('[data-xjc]', el);
      if (xc) xc.onclick = () => UI.copy(JSON.stringify(T.conv.json));
    }
  });

  /* ======================= error report ======================= */
  const EXPLAIN = [
    [/gstin|ctin|recipient/i, 'The buyer GSTIN is wrong, cancelled or was not active on the invoice date. Search it on the GST portal; if it was not active, report the sale as B2C instead.'],
    [/duplicate|already (exist|been|uploaded|filed)|same invoice/i, 'This invoice or note number was already reported, in this upload or an earlier return. Give it its correct unique number or remove the repeated record.'],
    [/date/i, 'The date is in the wrong format (dd-mm-yyyy), falls after the return period, or a credit note is dated before its invoice.'],
    [/place of supply|\bpos\b|supply type|inter.?state|intra.?state/i, 'Place of supply and tax type disagree. Inter-state supplies carry IGST; supplies within your state carry CGST and SGST.'],
    [/hsn|uqc/i, 'The HSN code is missing, not in the master list, or shorter than required (4 digits up to ₹5 crore turnover, 6 above), or the unit (UQC) does not suit it.'],
    [/rate/i, 'The tax rate is not one the portal accepts for this section.'],
    [/b2cl|threshold|lakh|invoice value/i, 'B2C large is only for inter-state invoices above ₹1 lakh (₹2.5 lakh before August 2024). Smaller ones go in B2C others.'],
    [/amount|value|tax/i, 'Tax does not equal taxable value × rate, or a value is negative where only positive values are allowed.']
  ];
  const explain = (m) => { for (const [re, t] of EXPLAIN) if (re.test(m)) return t; return 'Correct this record in your report or Excel, then make and upload a fresh JSON.'; };
  UI.view('error-report', {
    title: 'Error report reader',
    render() {
      let h = vhead('GSTR-1 error report reader', 'When the portal says Processed with error, it offers an error report as JSON. Drop it here to see which records failed, why, and what to change.');
      h += drop('ez', 'Drop the error report JSON', 'GST portal → GSTR-1 → Prepare Offline → Upload history → Generate error report → Download.', '.json,.zip', true);
      const r = T.err;
      if (!r) return h;
      if (!r.rows.length) return h + '<div class="note" style="margin-top:16px">No error messages were found in this file. If the portal showed errors, make sure you downloaded the error report, not the uploaded JSON.</div>';
      h += '<div class="block">' + kpis([{ l: 'Records with errors', v: int(r.rows.length), bad: true }, { l: 'Kinds of error', v: int(r.groups.length) }, { l: 'Sections affected', v: int(new Set(r.rows.map((x) => x.section)).size) }]) + '</div>';
      h += '<div class="block"><h3 style="margin-bottom:10px">What went wrong</h3>' + tbl([{ h: 'Code', f: (g) => '<span class="mono">' + esc(g.code || '—') + '</span>' }, { h: 'Message from the portal', f: (g) => esc(g.msg) }, { h: 'Records', n: 1, f: (g) => int(g.count) }, { h: 'What it usually means', f: (g) => '<span class="small">' + esc(explain(g.msg)) + '</span>' }], r.groups, { stack: true }) + '</div>';
      const pg = UI.pager('err', r.rows.length, 80);
      h += '<div class="block"><h3 style="margin-bottom:10px">Every record</h3>' + tbl([{ h: 'Section', f: (x) => esc(x.name) }, { h: 'Record', f: (x) => '<span class="small">' + esc(x.ref) + '</span>' }, { h: 'Code', f: (x) => esc(x.code) }, { h: 'Message', f: (x) => esc(x.msg) }], r.rows.slice(pg.from, pg.to), { stack: true }) + pg.html + '</div>';
      h += '<div class="row" style="margin-top:16px"><button class="btn ghost" data-ex>Download Excel</button></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'ez', async (files) => { const f = await readJson(files); if (!f) return; T.err = G.tools.errorReport(f.json); T.errName = f.name; S.page.err = 0; refresh(); });
      const b = $('[data-ex]', el);
      if (b) b.onclick = () => UI.saveBook('GSTR1_error_report.xlsx', (X) => UI.book(X, [{ name: 'Errors', aoa: [['Section', 'Record', 'Code', 'Message', 'What it usually means']].concat(T.err.rows.map((x) => [x.name, x.ref, x.code, x.msg, explain(x.msg)])) }]));
    }
  });

  /* ======================= validator ======================= */
  UI.view('validator', {
    title: 'GSTR-1 JSON validator',
    render() {
      let h = vhead('GSTR-1 JSON validator', 'Check a GSTR-1 JSON against the portal’s format rules before you upload it: GSTINs and check digits, dates, rates, place of supply against tax type, the B2CL limit, notes and HSN.');
      h += drop('vz', 'Drop a GSTR-1 JSON file', 'Any GSTR-1 JSON, from this site or another tool.', '.json,.zip', true);
      if (S.res) h += '<div class="row" style="margin-top:12px"><button class="btn ghost sm" data-vme>Check the JSON built from my reports</button></div>';
      const v = T.val;
      if (!v) return h;
      const st = v.v.stats;
      h += '<div class="block">' + kpis([{ l: 'Result', v: v.v.errors ? v.v.errors + ' errors' : 'Ready to upload', hi: !v.v.errors, bad: !!v.v.errors }, { l: 'Warnings', v: int(v.v.warnings) }, { l: 'B2B invoices', v: int(st.b2b) }, { l: 'B2C others rows', v: int(st.b2cs) }, { l: 'HSN rows', v: int(st.hsn) }, { l: 'Taxable value', v: money(st.taxable) }]) + '</div>';
      h += '<p class="muted small" style="margin-top:8px">' + esc(v.name) + '</p>';
      h += v.v.issues.length ? '<div class="block">' + tbl([{ h: '', f: (i) => chip(i.level === 'error' ? 'error' : 'warn') }, { h: 'Section', f: (i) => esc(i.name) }, { h: 'Record', f: (i) => esc(i.ref) }, { h: 'Issue', f: (i) => esc(i.msg) }], v.v.issues, { max: 300, stack: true }) + '</div>' : '<div class="note" style="margin-top:16px">No problems found by these checks. The portal also checks things only it knows, such as whether a buyer GSTIN is active.</div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'vz', async (files) => { const f = await readJson(files); if (!f) return; T.val = { name: f.name, v: G.tools.validate(f.json) }; refresh(); });
      const b = $('[data-vme]', el);
      if (b) b.onclick = () => { T.val = { name: 'JSON built from your reports (' + S.res.gstin + ', ' + S.res.fp + ')', v: G.tools.validate(G.gstr1.toJSON(S.res, S.docs)) }; refresh(); };
    }
  });

  /* ======================= GSTIN checker ======================= */
  UI.view('gstin', {
    title: 'GSTIN checker',
    render() {
      let h = vhead('GSTIN checker', 'Paste one or thousands of GSTINs. Each is checked for format, state code and check digit, and broken into state, PAN and type. This does not tell you whether a registration is active; search the GST portal for that.');
      h += '<label class="field"><span>GSTINs, separated by spaces, commas or new lines</span><textarea id="gIn" spellcheck="false" placeholder="27ABCDE1234F1Z5">' + esc(T.gText || '') + '</textarea></label><div class="row" style="margin-top:12px"><button class="btn" data-gchk>Check</button>' + (T.gRes ? '<button class="btn ghost" data-gxl>Download Excel</button>' : '') + '</div>';
      const r = T.gRes;
      if (!r) return h;
      const ok = r.filter((x) => x.valid).length;
      h += '<div class="block">' + kpis([{ l: 'Checked', v: int(r.length) }, { l: 'Valid', v: int(ok), hi: true }, { l: 'Not valid', v: int(r.length - ok), bad: r.length - ok > 0 }]) + '</div>';
      h += '<div class="block">' + tbl([{ h: 'GSTIN', f: (x) => '<span class="mono">' + esc(x.gstin) + '</span>' }, { h: '', f: (x) => (x.valid ? chip('matched', 'Valid') : chip('bad', 'Not valid')) }, { h: 'State', f: (x) => esc(x.stateName || '') }, { h: 'PAN', f: (x) => '<span class="mono">' + esc(x.pan) + '</span>' }, { h: 'Holder', f: (x) => esc(x.panType || '') }, { h: 'Registration', f: (x) => esc(x.kind || '') }, { h: 'Problem', f: (x) => esc(x.valid ? '' : x.reason) }], r, { max: 500, stack: true }) + '</div>';
      return h;
    },
    bind(el) {
      const b = $('[data-gchk]', el);
      b.onclick = () => { T.gText = $('#gIn', el).value; T.gRes = G.tools.gstinBulk(T.gText); if (!T.gRes.length) toast('Paste at least one GSTIN', true); refresh(); };
      const x = $('[data-gxl]', el);
      if (x) x.onclick = () => UI.saveBook('GSTIN_check.xlsx', (X) => UI.book(X, [{ name: 'GSTINs', aoa: [['GSTIN', 'Valid', 'Problem', 'State code', 'State', 'PAN', 'Holder type', 'Registration type']].concat(T.gRes.map((r) => [r.gstin, r.valid ? 'Yes' : 'No', r.valid ? '' : r.reason, r.state, r.stateName, r.pan, r.panType, r.kind])) }]));
    }
  });

  /* ======================= calculators ======================= */
  const CALCS = [{ id: 'gst', label: 'GST' }, { id: 'tcs', label: 'TCS' }, { id: 'tds', label: 'Income-tax TDS' }, { id: 'int', label: 'Interest' }, { id: 'fee', label: 'Late fee' }];
  const rateOpts = (cur) => [0, 0.25, 3, 5, 12, 18, 28, 40].map((r) => '<option value="' + r + '"' + (r === cur ? ' selected' : '') + '>' + r + '%</option>').join('');
  function calcForm(id) {
    const f = (k, l, v, extra) => '<label class="field"><span>' + l + '</span><input inputmode="decimal" data-c="' + k + '" value="' + v + '"' + (extra || '') + '></label>';
    const supply = '<label class="field"><span>Supply</span><select data-c="inter"><option value="0">Within your state (CGST + SGST)</option><option value="1">To another state (IGST)</option></select></label>';
    if (id === 'gst') return f('amount', 'Amount (₹)', '1000') + '<label class="field"><span>GST rate</span><select data-c="rate">' + rateOpts(18) + '</select></label><label class="field"><span>The amount</span><select data-c="mode"><option value="excl">excludes GST</option><option value="incl">includes GST</option></select></label>' + supply;
    if (id === 'tcs') return f('net', 'Net taxable sales through the operator (₹)', '100000') + supply + '<p class="small muted">TCS is 0.5% of net taxable value (0.25% CGST + 0.25% SGST, or 0.5% IGST) since 10 July 2024; it was 1% before.</p>';
    if (id === 'tds') return f('gross', 'Gross amount of sales through the operator (₹)', '100000') + '<label class="field"><span>PAN or Aadhaar given to the operator</span><select data-c="pan"><option value="1">Yes (0.1%)</option><option value="0">No (5%)</option></select></label><p class="small muted">Income-tax TDS that the marketplace deducts: 0.1% from 1 October 2024 under section 194-O, which is section 393(1) of the Income-tax Act, 2025 from 1 April 2026. It is claimed in your income-tax return, not in GST.</p>';
    if (id === 'int') return f('tax', 'Tax paid late in cash (₹)', '25000') + f('days', 'Days late', '10') + '<label class="field"><span>Rate</span><select data-c="rate"><option value="18">18% a year (late payment)</option><option value="24">24% a year (excess ITC claimed and used)</option></select></label>';
    return f('days', 'Days late', '10') + '<label class="field"><span>Return</span><select data-c="nil"><option value="0">With tax or supplies</option><option value="1">Nil return</option></select></label><label class="field"><span>Turnover last year</span><select data-c="slab"><option value="a">Up to ₹1.5 crore</option><option value="b">₹1.5 crore to ₹5 crore</option><option value="c">Above ₹5 crore</option></select></label><p class="small muted">GSTR-1 and GSTR-3B each attract ₹50 a day (₹20 for nil returns), half CGST and half SGST, up to the cap for your turnover.</p>';
  }
  function calcOut(id, el) {
    const v = (k) => { const x = $('[data-c="' + k + '"]', el); return x ? x.value : ''; };
    const C = G.tools.calc;
    const kv = (rows, big) => '<div class="slab"><span class="small">' + big[0] + '</span><div class="result-big">' + big[1] + '</div></div><div class="kv">' + rows.map(([a, b]) => '<span>' + a + '</span><b>' + b + '</b>').join('') + '</div>';
    if (id === 'gst') {
      const r = C.gst(v('amount'), v('rate'), v('mode'), v('inter') === '1');
      return kv([['Taxable value', money(r.base)], ['GST', money(r.tax)], r.igst ? ['IGST', money(r.igst)] : ['CGST', money(r.cgst)], r.igst ? ['', ''] : ['SGST/UTGST', money(r.sgst)]].filter((x) => x[0]), [v('mode') === 'incl' ? 'Price before GST' : 'Price with GST', money(v('mode') === 'incl' ? r.base : r.total)]);
    }
    if (id === 'tcs') {
      const r = C.tcs(v('net'), v('inter') === '1');
      return kv(r.igst ? [['IGST', money(r.igst)]] : [['CGST', money(r.cgst)], ['SGST/UTGST', money(r.sgst)]], ['TCS the operator collects', money(r.tcs)]);
    }
    if (id === 'tds') return kv([['Rate', v('pan') === '0' ? '5%' : '0.1%']], ['Income-tax TDS', money(C.tds194o(v('gross'), v('pan') !== '0'))]);
    if (id === 'int') { const r = C.interest(v('tax'), v('days'), v('rate')); return kv([['Rate', v('rate') + '% a year'], ['Days', int(num(v('days')))]], ['Interest', money(r)]); }
    const fee = G.reco.lateFee(Math.round(num(v('days'))), v('nil') === '1', v('slab'));
    return kv([['CGST late fee', money(fee / 2)], ['SGST late fee', money(fee / 2)]], ['Late fee per return', money(fee)]);
  }
  UI.view('calculators', {
    title: 'GST calculators',
    render() {
      const id = T.calc || 'gst';
      return vhead('Calculators', 'GST on a price, TCS and TDS on marketplace sales, interest and late fee on a late return.') + tabs(CALCS, id) +
        '<div class="calc"><div class="form" style="grid-template-columns:1fr" id="cForm">' + calcForm(id) + '</div><div class="out" id="cOut" aria-live="polite"></div></div>';
    },
    bind(el) {
      $$('[data-tab]', el).forEach((b) => { b.onclick = () => { T.calc = b.dataset.tab; refresh(); }; });
      const id = T.calc || 'gst';
      const out = $('#cOut', el);
      const upd = () => { out.innerHTML = calcOut(id, el); };
      $$('[data-c]', el).forEach((x) => { x.addEventListener('input', upd); x.addEventListener('change', upd); });
      upd();
    }
  });

  /* ======================= due dates ======================= */
  UI.view('due-dates', {
    title: 'Due dates',
    render() {
      // without a business the state is unknown, so extensions for particular states are left out
      const p = UI.profile() || { gstin: '', freq: 'M' };
      const today = G.todayLocal();
      const list = G.tools.dueList(today, p, 4);
      let h = vhead('Due dates', 'The next returns and payments for ' + (UI.profile() ? esc(p.name || p.gstin) + ', filing ' + (p.freq === 'Q' ? 'quarterly (QRMP)' : 'monthly') : 'a monthly filer') + '. The government sometimes extends dates by notification; check the portal near the deadline.');
      h += UI.bizbar();
      h += tbl([
        { h: 'Date', f: (x) => '<b>' + fmtDate(x.d) + '</b>' }, { h: 'Return', f: (x) => esc(x.form) }, { h: 'For', f: (x) => esc(x.what) + (x.ext ? ' ' + chip('matched', 'Extended') + (x.ext !== 'Extended' ? '<br><span class="small muted">' + esc(x.ext) + '</span>' : '') : '') },
        { h: '', f: (x) => { const d = G.daysBetween(today, x.d); return d < 0 ? chip('info', 'Passed') : d === 0 ? chip('bad', 'Today') : d <= 5 ? chip('warn', 'In ' + d + ' day' + (d === 1 ? '' : 's')) : '<span class="muted small">In ' + d + ' days</span>'; } }
      ], list, { stack: true });
      if (!UI.profile() && ((G.cfg && G.cfg.dueDates) || []).some((d) => d.states.length)) h += '<p class="small muted" style="margin-top:10px">Some extensions apply to particular states only. Add your GSTIN to see them here.</p>';
      h += '<div class="panel soft" style="margin-top:22px"><h3>If you miss a date</h3><ul class="steps" style="margin-top:8px"><li>Late fee: ₹50 a day for each of GSTR-1 and GSTR-3B (₹20 for nil returns), capped by turnover.</li><li>Interest: 18% a year on tax paid late in cash, from the day after the due date.</li><li>GSTR-1 cannot be filed while the previous period’s GSTR-3B is pending, so one late return holds up the next.</li><li>Returns can no longer be filed once three years have passed from their due date.</li></ul><p class="small" style="margin-top:10px"><a href="#calculators">Work out late fee and interest</a></p></div>';
      return h;
    }
  });

  void r2; void tabs;
})(window);
