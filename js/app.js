/* Milaan GST — views: upload, GSTR-1 review, businesses, history. */
(function (root) {
  'use strict';
  const G = root.GST;
  const UI = G.ui, S = G.state;
  const { esc, money, amt, int, pct, r2, fmtDate, MONTHS, gstinInfo } = G;
  const { $, $$, kpis, tbl, chip, bars, tabs, drop, bindDrop, vhead, bizbar, nm, taxOf, toast, busy, done, tick, go, refresh, posName } = UI;
  const sel = (b) => (b ? ' selected' : '');

  /* ======================= upload ======================= */
  const sheetOf = (s) => (s.sheet && s.sheet !== 'CSV' ? ' <span class="muted">· ' + esc(s.sheet) + '</span>' : '');
  function srcRow(s) {
    if (!s.table) {
      return '<div class="file off"><div><div class="nm">' + esc(s.fileName) + '</div><div class="meta">' + esc(s.error || 'Could not read this file') + '</div></div><div></div><div class="acts"><button class="link bad" data-rm="' + s.id + '">Remove</button></div></div>';
    }
    if (s.otherKind === 'invoices') {
      return '<div class="file"><div><div class="nm">' + esc(s.fileName) + sheetOf(s) + '</div><div class="meta">' + int(s.rows) + ' rows · ' + esc(nm(s.platform)) + ' ' + chip('matched', 'Invoice numbers') + '</div><div class="meta">' + esc(s.note || '') + '</div></div><div></div><div class="acts"><button class="link bad" data-rm="' + s.id + '">Remove</button></div></div>';
    }
    const plats = G.ingest.PLATFORMS.map((x) => '<option value="' + x.id + '"' + sel(x.id === s.platform) + '>' + esc(x.name) + '</option>').join('');
    const status = s.otherKind ? chip('warn', 'Not a sales report') : s.need && s.need.length ? chip('bad', 'Columns missing') : s.adapter !== 'generic' ? chip('matched', 'Recognised') : chip('info', 'Columns matched');
    return '<div class="file' + (s.include ? '' : ' off') + '">' +
      '<div><div class="nm">' + esc(s.fileName) + (s.sheet && s.sheet !== 'CSV' ? ' <span class="muted">· ' + esc(s.sheet) + '</span>' : '') + '</div>' +
      '<div class="meta">' + int(s.rows) + ' rows · ' + esc(s.report) + ' ' + status + '</div>' +
      (s.note ? '<div class="meta">' + esc(s.note) + '</div>' : '') +
      (s.need && s.need.length ? '<div class="meta">Missing: ' + esc(s.need.join(', ')) + '</div>' : '') + '</div>' +
      '<div class="acts" style="justify-content:flex-start"><label class="sr" for="pl' + s.id + '">Platform</label><select id="pl' + s.id + '" data-pl="' + s.id + '">' + plats + '</select>' +
      '<label class="sr" for="sg' + s.id + '">Rows are</label><select id="sg' + s.id + '" data-sg="' + s.id + '"><option value="auto"' + sel(s.sign === 'auto') + '>Sales and returns</option><option value="sale"' + sel(s.sign === 'sale') + '>All sales</option><option value="return"' + sel(s.sign === 'return') + '>All returns</option></select></div>' +
      '<div class="acts"><label class="check"><input type="checkbox" data-inc="' + s.id + '"' + (s.include ? ' checked' : '') + '> Include</label><button class="btn ghost sm" data-map="' + s.id + '">Columns</button><button class="link bad" data-rm="' + s.id + '">Remove</button></div>' +
      '</div>';
  }
  function gstinNote() {
    const p = UI.profile();
    const list = UI.sellerGstins();
    if (!list.length || (p && list.length === 1 && list[0].gstin === p.gstin)) return '';
    const mine = p && list.some((x) => x.gstin === p.gstin);
    return '<div class="note' + (mine ? '' : ' warn') + '" style="margin-top:14px"><b>Seller GSTINs found in these files:</b> ' +
      list.map((x) => '<span class="mono">' + esc(x.gstin) + '</span> (' + int(x.rows) + ' rows)' + (p && x.gstin === p.gstin ? ', the selected business' : x.valid ? ' <button class="link" data-addg="' + esc(x.gstin) + '">' + (S.profiles.some((q) => q.gstin === x.gstin) ? 'switch to it' : 'add as a business') + '</button>' : ' (not a valid GSTIN)')).join(' · ') +
      '<br><span class="small">Rows of other GSTINs are set aside, so you can make one return per GSTIN from the same files.</span></div>';
  }
  function useGstin(g) {
    let p = S.profiles.find((x) => x.gstin === g);
    if (!p) {
      const cur = UI.profile();
      p = UI.newProfile(g, '');
      if (cur) { p.m = cur.m; p.y = cur.y; p.freq = cur.freq; }
      S.profiles.push(p);
      toast('Added ' + g + '. Add its name and operator GSTINs under Edit.');
    }
    S.pid = p.id;
    UI.saveProfiles();
    if (S.sources.length) UI.rebuild();
    refresh();
  }
  // column matches the user made are remembered by the sheet's set of headers
  function sigOf(t) { let h = 5381; const k = t.keys.join('|'); for (let i = 0; i < k.length; i++) h = ((h << 5) + h + k.charCodeAt(i)) | 0; return 'm' + (h >>> 0).toString(36) + k.length; }
  function applySaved(s) {
    if (!s.table) return;
    const saved = G.store.get('maps', {})[sigOf(s.table)];
    if (!saved || !saved.map || !Object.keys(saved.map).length) return;
    const test = Object.assign({}, s, { map: saved.map });
    if (G.ingest.missingRequired(test).length) return;
    s.map = saved.map; s.platform = saved.platform || s.platform; s.need = []; s.include = true; s.note = ''; s.otherKind = '';
    if (s.adapter === 'generic') s.report = 'Columns you matched before';
    delete s.multi;
  }
  // a file added under one marketplace's report takes that marketplace and that report's sign
  function presetSource(s, pr, moved) {
    if (!s.table) return;
    s.slot = pr.slot;
    if (pr.kind === 'invoices' && s.adapter === 'generic') { G.ingest.asInvoiceList(s); s.platform = pr.platform; return; }
    if (s.adapter !== 'generic') { if (s.platform !== pr.platform) { s.slot = ''; moved.push(s); } else if (pr.sign && pr.sign !== 'auto') s.sign = pr.sign; return; }
    if (s.otherKind) return;
    s.platform = pr.platform;
    if (pr.sign && pr.sign !== 'auto') s.sign = pr.sign;
  }
  async function addFiles(files, preset) {
    let raw;
    try { raw = await UI.readFiles(files); } catch (e) { toast('Could not read the files: ' + e.message, true); return; }
    let n = 0;
    const moved = [];
    for (const f of raw) for (const s of G.ingest.analyze(f)) { applySaved(s); if (preset) presetSource(s, preset, moved); S.sources.push(s); n++; }
    S.dirty = true;
    if (moved.length) { const pn = nm(moved[0].platform); toast(moved[0].fileName + ' is ' + (/^[aeiou]/i.test(pn) ? 'an ' : 'a ') + pn + ' report, so it is listed under ' + pn + '.'); }
    else toast(n + ' sheet' + (n === 1 ? '' : 's') + ' added');
    refresh();
  }
  async function build() {
    let p = UI.profile();
    if (!p) {
      const list = UI.sellerGstins().filter((x) => x.valid);
      if (!list.length) { UI.editBusiness(null, () => build()); return; }
      p = UI.newProfile(list[0].gstin, '');
      S.profiles.push(p); S.pid = p.id; UI.saveProfiles();
      toast('Added business ' + p.gstin + ' from the report');
    }
    busy('Building GSTR-1…');
    await tick();
    try { UI.rebuild(); } catch (e) { done(); console.error(e); toast('Could not build GSTR-1: ' + e.message, true); return; }
    done();
    if (!S.res) { toast('No sales rows were found in the included sheets.', true); return; }
    go('gstr1');
  }
  function mapper(id) {
    const s = S.sources.find((x) => x.id === id);
    if (!s || !s.table) return;
    const t = s.table;
    const opts = (cur) => '<option value="-1">Not in this file</option>' + t.headers.map((h, i) => '<option value="' + i + '"' + sel(cur === i) + '>' + esc(h || 'Column ' + (i + 1)) + '</option>').join('');
    const prev = t.data.slice(0, 3);
    const cols = t.headers.map((h, i) => ({ h: esc(h || 'Column ' + (i + 1)), f: (r) => esc(r[i] == null ? '' : String(r[i]).slice(0, 40)) }));
    const plats = G.ingest.PLATFORMS.map((x) => '<option value="' + x.id + '"' + sel(x.id === s.platform) + '>' + esc(x.name) + '</option>').join('');
    const html = '<h3>Match the columns</h3><p class="muted">' + esc(s.fileName) + (s.sheet ? ' · ' + esc(s.sheet) : '') + '. Needed: taxable value or invoice value, GST rate or tax amount, and the delivery state. Everything else improves the return.</p>' +
      '<label class="field" style="margin-top:14px;max-width:320px"><span>Platform</span><select id="mPl">' + plats + '</select></label>' +
      '<div class="form" style="margin-top:14px">' + G.ingest.FIELDS.map(([f, label]) => '<label class="field"><span>' + esc(label) + '</span><select data-f="' + f + '">' + opts(s.map[f] !== undefined ? s.map[f] : -1) + '</select></label>').join('') + '</div>' +
      '<h4 style="margin:18px 0 8px">First rows of the sheet</h4>' + tbl(cols, prev) +
      '<p id="mErr" class="note bad" hidden style="margin-top:12px"></p>' +
      '<div class="row end" style="margin-top:18px"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="mSave">Use these columns</button></div>';
    UI.modal(html, (box, close) => {
      $('#mSave', box).onclick = () => {
        const map = {};
        $$('[data-f]', box).forEach((x) => { const v = Number(x.value); if (v >= 0) map[x.dataset.f] = v; });
        const taxF = ['igst', 'cgst', 'sgst', 'cess', 'tcsSgst'];
        if (s.multi && taxF.some((f) => map[f] !== s.map[f])) delete s.multi;
        const test = Object.assign({}, s, { map });
        const need = G.ingest.missingRequired(test);
        if (need.length) { const e = $('#mErr', box); e.hidden = false; e.textContent = 'Still missing: ' + need.join(', ') + '.'; return; }
        s.map = map; s.need = []; s.include = true; s.note = ''; s.otherKind = '';
        s.platform = $('#mPl', box).value;
        const maps = G.store.get('maps', {});
        maps[sigOf(t)] = { map, platform: s.platform };
        const keys = Object.keys(maps);
        if (keys.length > 60) delete maps[keys[0]];
        G.store.set('maps', maps);
        if (s.adapter === 'generic') s.report = 'Columns matched by you';
        S.dirty = true;
        close(); refresh();
      };
    });
  }

  /* marketplace cards and panels */
  const ACCEPT = '.csv,.txt,.tsv,.xlsx,.xls,.xlsb,.ods,.zip';
  const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function marketCard(m) {
    const mine = S.sources.filter((s) => s.platform === m.id && s.table);
    const ok = mine.filter((s) => s.include || s.otherKind === 'invoices');
    const status = ok.length ? '<span class="ms ok">' + CHECK + int(ok.length) + ' file' + (ok.length === 1 ? '' : 's') + '</span>'
      : mine.length ? '<span class="ms warn">Needs a look</span>' : '<span class="ms">Add reports</span>';
    return '<button type="button" class="mcard' + (ok.length ? ' done' : '') + '" data-mkt="' + esc(m.id) + '" data-q="' + esc((m.name + ' ' + m.short).toLowerCase()) + '">' + G.markets.badge(m) +
      '<span class="mt"><b>' + esc(m.name) + (m.tag ? '<em class="mtag">' + esc(m.tag) + '</em>' : '') + '</b><span>' + esc(m.short) + '</span></span>' + status + '</button>';
  }
  function marketGrid() {
    const all = G.markets.list();
    const groups = [['Marketplaces', all.filter((m) => m.eco)], ['Your own website and offline sales', all.filter((m) => !m.eco)]];
    return '<div class="mtools"><div><h3>Choose where you sold</h3><p class="muted small">Each marketplace shows the reports to download, where to find them, and a place to add them.</p></div>' +
      '<label class="sr" for="mSearch">Find a marketplace</label><input type="search" id="mSearch" placeholder="Find a marketplace" autocomplete="off" spellcheck="false"></div>' +
      groups.filter(([, l]) => l.length).map(([t, l]) => '<div class="mgroup"><h4>' + esc(t) + '</h4><div class="mgrid">' + l.map(marketCard).join('') + '</div></div>').join('') +
      '<p class="muted small mnone" hidden>No marketplace matches. Use Other (custom Excel) for any sales sheet.</p>' +
      '<p class="tm-note">Marketplace names and logos belong to their owners and are shown only to say which reports Milaan reads.</p>';
  }
  function marketBody(id) {
    const m = G.markets.info(id);
    const p = UI.profile();
    const per = p ? UI.periodLabel(p.m, p.y, p.freq) : 'the return period';
    let h = '<div class="mhead">' + G.markets.badge(m, 52) + '<div class="mhead-t"><h3>' + esc(m.name) + '</h3><p>' +
      (m.auto ? chip('matched', 'Read automatically') : chip('info', 'Columns matched for you')) + (m.eco ? '<span class="small muted">Collects TCS, so its sales also go into Table 14</span>' : '') + '</p></div>' +
      '<button type="button" class="mx" data-close aria-label="Close">×</button></div>';
    h += '<p class="mlead">Add these reports for <b>' + esc(per) + '</b>:</p><ol class="reps">';
    m.reports.forEach((rep, i) => {
      const got = G.markets.slotFiles(m, rep, S.sources);
      h += '<li class="rep' + (got.length ? ' got' : '') + '"><div class="rep-h"><span class="rep-n">' + (got.length ? CHECK : i + 1) + '</span><div class="rep-t"><b>' + esc(rep.name) + '</b>' +
        '<span class="rep-m"><span class="ft">' + esc(rep.file) + '</span><span class="need' + (rep.need === 'Required' ? ' req' : '') + '">' + esc(rep.need) + '</span></span></div></div>' +
        '<div class="rep-b">' + G.markets.crumbs(rep.path) + '<p>' + esc(rep.text) + '</p>' +
        (got.length ? '<ul class="rep-files">' + got.map((s) => '<li>' + CHECK + '<span class="fn">' + esc(s.fileName) + sheetOf(s) + '</span><span class="small muted">' + int(s.rows || 0) + ' rows</span><button type="button" class="link bad" data-mrm="' + s.id + '">Remove</button></li>').join('') + '</ul>' : '') +
        drop('rz-' + rep.id, got.length ? 'Add another file' : 'Add ' + rep.name, 'Drop it here or choose the file', ACCEPT, true) + '</div></li>';
    });
    h += '</ol>';
    const loose = S.sources.filter((s) => s.platform === id && s.table && !m.reports.some((rep) => G.markets.slotFiles(m, rep, [s]).length));
    if (loose.length) h += '<div class="note" style="margin-top:14px"><b>Also added for ' + esc(m.name) + ':</b> ' + loose.map((s) => esc(s.fileName) + sheetOf(s)).join(', ') + '</div>';
    if (m.notes.length) h += '<div class="mnotes"><b>Good to know</b><ul>' + m.notes.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    h += '<p class="small muted" style="margin-top:12px">Seller panels rename menus from time to time. If a step looks different, look for the report by its name.</p>';
    h += '<div class="row end" style="margin-top:16px"><button type="button" class="btn" data-close>Done</button></div>';
    return h;
  }
  function openMarket(id) {
    if (!G.ingest.PLAT[id]) return;
    UI.modal('<div class="mbody">' + marketBody(id) + '</div>', (box) => bindMarket(box, id), () => refresh());
  }
  function bindMarket(box, id) {
    const m = G.markets.info(id);
    const again = () => { const t = $('.mbody', box); if (!t) return; t.innerHTML = marketBody(id); bindMarket(box, id); };
    m.reports.forEach((rep) => bindDrop(box, 'rz-' + rep.id, async (files) => { await addFiles(files, { platform: id, slot: rep.id, sign: rep.sign, kind: rep.kind }); again(); }));
    $$('[data-mrm]', box).forEach((b) => { b.onclick = () => { S.sources = S.sources.filter((s) => s.id !== b.dataset.mrm); S.dirty = true; if (!S.sources.length) S.res = null; again(); refresh(); }; });
  }
  UI.openMarket = (id) => { if (UI.current() !== 'upload') { G.store.set('openMarket', id); go('upload'); } else openMarket(id); };

  UI.view('upload', {
    title: 'Upload reports',
    render() {
      const srcs = S.sources;
      const inc = srcs.filter((s) => s.include && s.table);
      const plats = new Set(srcs.filter((s) => s.table && (s.include || s.otherKind === 'invoices')).map((s) => s.platform));
      let h = vhead('Upload sales reports', 'Add every report for the return period, marketplace by marketplace. Excel, CSV and ZIP files work. Files are read in this browser; nothing is uploaded.');
      h += bizbar();
      h += '<ol class="ustep"><li class="' + (plats.size ? 'done' : 'on') + '"><span>1</span>Choose a marketplace</li><li class="' + (plats.size ? 'done' : '') + '"><span>2</span>Add its reports</li><li class="' + (inc.length ? 'on' : '') + '"><span>3</span>Build GSTR-1</li></ol>';
      if (!srcs.length) h += '<div class="note sample"><span>No reports to hand? Load a sample seller with Amazon, Flipkart and Meesho sales for November 2026.</span><button class="btn sm" data-sample>Load sample seller</button></div>';
      h += '<div class="block mpick">' + marketGrid() + '</div>';
      h += '<div class="block">' + drop('dz', 'Not sure which marketplace? Drop any report here', 'Milaan recognises Amazon, Flipkart and Meesho reports by their columns and matches the columns of any other sales sheet.', ACCEPT, true) + '</div>';
      if (srcs.length) {
        h += '<div class="block"><div class="row" style="justify-content:space-between"><h3>Files added</h3><button class="link bad" data-clear>Remove all</button></div><p class="muted small" style="margin-top:4px">' + int(plats.size) + ' marketplace' + (plats.size === 1 ? '' : 's') + ' · ' + int(srcs.length) + ' sheet' + (srcs.length === 1 ? '' : 's') + '</p><div class="files">' + srcs.map(srcRow).join('') + '</div>' + gstinNote() + '</div>';
        h += '<div class="buildbar"><button class="btn" data-build' + (inc.length ? '' : ' disabled') + '>Build GSTR-1</button><span class="muted small">' + int(inc.reduce((a, s) => a + s.rows, 0)) + ' rows from ' + inc.length + ' sheet' + (inc.length === 1 ? '' : 's') + '</span></div>';
      }
      return h;
    },
    bind(el) {
      bindDrop(el, 'dz', (f) => addFiles(f));
      const find = (id) => S.sources.find((s) => s.id === id);
      $$('[data-mkt]', el).forEach((b) => { b.onclick = () => openMarket(b.dataset.mkt); });
      const q = $('#mSearch', el);
      if (q) q.oninput = () => {
        const t = q.value.trim().toLowerCase();
        let shown = 0;
        $$('[data-mkt]', el).forEach((b) => { const on = !t || b.dataset.q.includes(t); b.hidden = !on; if (on) shown++; });
        $$('.mgroup', el).forEach((g) => { g.hidden = !$$('[data-mkt]', g).some((b) => !b.hidden); });
        const none = $('.mnone', el); if (none) none.hidden = shown > 0;
      };
      $$('[data-pl]', el).forEach((x) => { x.onchange = () => { find(x.dataset.pl).platform = x.value; S.dirty = true; refresh(); }; });
      $$('[data-sg]', el).forEach((x) => { x.onchange = () => { find(x.dataset.sg).sign = x.value; S.dirty = true; }; });
      $$('[data-inc]', el).forEach((x) => {
        x.onchange = () => {
          const s = find(x.dataset.inc);
          if (x.checked && s.need && s.need.length) { x.checked = false; mapper(s.id); return; }
          s.include = x.checked; S.dirty = true; refresh();
        };
      });
      $$('[data-map]', el).forEach((x) => { x.onclick = () => mapper(x.dataset.map); });
      $$('[data-rm]', el).forEach((x) => { x.onclick = () => { S.sources = S.sources.filter((s) => s.id !== x.dataset.rm); S.dirty = true; if (!S.sources.length) S.res = null; refresh(); }; });
      $$('[data-addg]', el).forEach((x) => { x.onclick = () => useGstin(x.dataset.addg); });
      const c = $('[data-clear]', el);
      if (c) c.onclick = async () => { if (await UI.ask('Remove all sheets?', 'The files stay on your computer; only this list is cleared.', 'Remove all')) { S.sources = []; S.res = null; S.lines = []; UI.updateRail(); refresh(); } };
      const b = $('[data-build]', el);
      if (b) b.onclick = build;
      const want = G.store.get('openMarket', '');
      if (want) { G.store.del('openMarket'); setTimeout(() => openMarket(want), 0); }
    }
  });

  /* ======================= GSTR-1 review ======================= */
  const SEC_ROWS = [
    ['b2b', '4A · B2B invoices'], ['b2cl', '5 · B2C large invoices'], ['b2cs', '7 · B2C others'],
    ['cdnr', '9B · Credit notes to registered buyers', -1], ['cdnur', '9B · Credit notes, B2C large', -1]
  ];
  function money0(x) { return money(x); }
  function secTable(res) {
    const S1 = res.summary;
    const rows = SEC_ROWS.map(([k, label, sg]) => ({ label, k, count: S1[k].count, txval: (sg || 1) * S1[k].txval, iamt: (sg || 1) * S1[k].iamt, camt: (sg || 1) * S1[k].camt, samt: (sg || 1) * S1[k].samt, csamt: (sg || 1) * S1[k].csamt }));
    const L = res.liability;
    const cols = [
      { h: 'Table', f: (r) => esc(r.label) }, { h: 'Records', n: 1, f: (r) => int(r.count) },
      { h: 'Taxable value', n: 1, f: (r) => amt(r.txval) }, { h: 'IGST', n: 1, f: (r) => amt(r.iamt) }, { h: 'CGST', n: 1, f: (r) => amt(r.camt) }, { h: 'SGST/UTGST', n: 1, f: (r) => amt(r.samt) }, { h: 'Cess', n: 1, f: (r) => amt(r.csamt) }
    ];
    return tbl(cols, rows, { stack: true, rowCls: (r) => (r.txval < 0 ? 'neg' : ''), foot: ['Net outward supplies', '', amt(L.txval), amt(L.iamt), amt(L.camt), amt(L.samt), amt(L.csamt)] }) +
      '<div class="scroll" style="margin-top:10px"><table class="tbl stack"><tbody>' +
      '<tr><td data-l="Table">8 · Nil rated supplies</td><td class="n" data-l="Records">' + int(S1.nil.count) + '</td><td class="n" data-l="Value">' + amt(S1.nil.txval) + '</td></tr>' +
      '<tr><td data-l="Table">12 · HSN summary (includes nil rated)</td><td class="n" data-l="Records">' + int(S1.hsn.count) + '</td><td class="n" data-l="Taxable">' + amt(S1.hsn.txval) + '</td></tr>' +
      '<tr><td data-l="Table">13 · Documents issued</td><td class="n" data-l="Series">' + int(S1.docs.count) + ' series</td><td class="n" data-l="Issued">' + int(S1.docs.issued) + ' invoices, ' + int(S1.docs.cancelled) + ' cancelled</td></tr>' +
      '<tr><td data-l="Table">14 · Supplies through e-commerce operators</td><td class="n" data-l="Operators">' + int(S1.eco.count) + '</td><td class="n" data-l="Net value">' + amt(S1.eco.txval) + '</td></tr>' +
      '</tbody></table></div>';
  }
  function periodNote(res) {
    const p = res.profile;
    if (!res.months.length) return '';
    const inRange = (k) => { const m = k % 100, y = Math.floor(k / 100); const v = y * 12 + m, a = res.range.from.y * 12 + res.range.from.m, b = res.range.to.y * 12 + res.range.to.m; return v >= a && v <= b; };
    const tot = res.months.reduce((a, x) => a + Math.abs(x.txval), 0) || 1;
    const out = res.months.filter((x) => x.key && !inRange(x.key));
    const outShare = out.reduce((a, x) => a + Math.abs(x.txval), 0) / tot;
    if (outShare < 0.5) return '';
    const top = out.sort((a, b) => Math.abs(b.txval) - Math.abs(a.txval))[0];
    const m = top.key % 100, y = Math.floor(top.key / 100);
    const label = MONTHS[m - 1] + ' ' + y;
    return '<div class="note warn" style="margin-bottom:16px">Most invoices in these files are dated ' + esc(label) + ', but the return period is ' + esc(UI.periodLabel(p.m, p.y, p.freq)) + '. ' + (p.freq !== 'Q' ? '<button class="link" data-setper="' + m + '-' + y + '">Switch to ' + esc(label) + '</button>' : '') + '</div>';
  }
  function otherNote(res) {
    if (!res.otherGstins.length) return '';
    return '<div class="note" style="margin-bottom:16px">' + res.otherGstins.map((o) => int(o.rows) + ' rows belong to <span class="mono">' + esc(o.gstin) + '</span>' + (gstinInfo(o.gstin).valid ? ' (<button class="link" data-addg="' + esc(o.gstin) + '">' + (S.profiles.some((q) => q.gstin === o.gstin) ? 'make its return' : 'add it and make its return') + '</button>)' : '')).join('; ') + '. They are kept out of this return.</div>';
  }
  function errNote(res) {
    const errs = res.warnings.filter((w) => w.level === 'error');
    if (!errs.length) return '';
    return '<div class="note bad" style="margin-bottom:16px"><b>' + errs.length + ' thing' + (errs.length === 1 ? '' : 's') + ' to fix before upload:</b> ' + errs.map((w) => esc(w.msg) + ' (' + int(w.count) + ')').join('; ') + '. <button class="link" data-tabgo="' + (errs.some((w) => w.code === 'hsn-missing') ? 'hsn' : 'checks') + '">Fix now</button></div>';
  }

  function tabSummary(res) {
    const L = res.liability;
    const plats = res.platforms;
    let h = '<h3 style="margin-bottom:10px">Sections of the return</h3>' + secTable(res);
    h += '<div class="cols block"><div><h3 style="margin-bottom:10px">Net taxable value by platform</h3>' + bars(plats.map((p) => ({ label: nm(p.platform), value: p.txval }))) +
      '<div class="panel soft" style="margin-top:18px"><h4>Carried to GSTR-3B</h4><div class="kv" style="margin-top:8px"><span>3.1(a) Taxable value</span><b>' + money(L.txval) + '</b><span>Integrated tax</span><b>' + money(L.iamt) + '</b><span>Central tax</span><b>' + money(L.camt) + '</b><span>State/UT tax</span><b>' + money(L.samt) + '</b><span>3.1(c) Nil rated</span><b>' + money(res.nilTotal) + '</b></div><p class="small muted" style="margin-top:10px"><a href="#gstr3b">Open the GSTR-3B working</a> to set off ITC and TCS.</p></div></div>';
    h += optionsPanel();
    return h;
  }
  function optionsPanel() {
    const o = S.opt;
    return '<details class="panel" style="margin-top:22px"><summary style="cursor:pointer;font-weight:700">Return options</summary><div style="display:grid;gap:12px;margin-top:14px">' +
      '<label class="check"><input type="checkbox" data-opt="table14"' + (o.table14 ? ' checked' : '') + '> Fill Table 14 (supplies through e-commerce operators)</label>' +
      '<label class="check"><input type="checkbox" data-opt="ecoTag"' + (o.ecoTag ? ' checked' : '') + '> Tag B2C others rows with the operator GSTIN (type E)</label>' +
      '<label class="check"><input type="checkbox" data-opt="excludeOutOfPeriod"' + (o.excludeOutOfPeriod ? ' checked' : '') + '> Leave out sales dated outside the return period</label>' +
      '<label class="check"><input type="checkbox" data-opt="b2csNegative"' + (o.b2csNegative === 'include' ? ' checked' : '') + '> Keep negative B2C others rows in the JSON (the portal may reject them)</label>' +
      '</div></details>';
  }
  function tabPlatforms(res) {
    const cols = [
      { h: 'Platform', f: (p) => esc(nm(p.platform)) }, { h: 'Rows', n: 1, f: (p) => int(p.rows) }, { h: 'Orders', n: 1, f: (p) => int(p.orders) },
      { h: 'Sales', n: 1, f: (p) => amt(p.sales) }, { h: 'Returns', n: 1, f: (p) => amt(p.returns) }, { h: 'Net taxable', n: 1, f: (p) => '<b>' + amt(p.txval) + '</b>' },
      { h: 'GST', n: 1, f: (p) => amt(taxOf(p)) }, { h: 'TCS in report', n: 1, f: (p) => amt(p.tcsT) }, { h: 'Income-tax TDS', n: 1, f: (p) => amt(p.tds) }
    ];
    const T = res.platforms.reduce((a, p) => { a.rows += p.rows; a.orders += p.orders; a.sales += p.sales; a.returns += p.returns; a.txval += p.txval; a.tax += taxOf(p); a.tcs += p.tcsT; a.tds += p.tds; return a; }, { rows: 0, orders: 0, sales: 0, returns: 0, txval: 0, tax: 0, tcs: 0, tds: 0 });
    return tbl(cols, res.platforms, { stack: true, foot: ['Total', int(T.rows), int(T.orders), amt(T.sales), amt(T.returns), amt(T.txval), amt(T.tax), amt(T.tcs), amt(T.tds)] }) +
      '<p class="more">Returns are shown as negative taxable value. TCS and TDS are what each report says was collected; the TCS check compares them with the operator’s statement.</p>';
  }
  function tabStates(res) {
    const cols = [{ h: 'Place of supply', f: (s) => esc(posName(s.pos)) }, { h: 'Taxable value', n: 1, f: (s) => amt(s.txval) }, { h: 'IGST', n: 1, f: (s) => amt(s.iamt) }, { h: 'CGST', n: 1, f: (s) => amt(s.camt) }, { h: 'SGST/UTGST', n: 1, f: (s) => amt(s.samt) }];
    const rcols = [{ h: 'Rate', f: (s) => s.rate + '%' }, { h: 'Taxable value', n: 1, f: (s) => amt(s.txval) }, { h: 'IGST', n: 1, f: (s) => amt(s.iamt) }, { h: 'CGST', n: 1, f: (s) => amt(s.camt) }, { h: 'SGST/UTGST', n: 1, f: (s) => amt(s.samt) }];
    return '<div class="cols"><div><h3 style="margin-bottom:10px">Top states</h3>' + bars(res.states.slice(0, 10).map((s) => ({ label: G.STATE_NAME[s.pos] || s.pos, value: s.txval }))) + '<h3 style="margin:22px 0 10px">By rate</h3>' + tbl(rcols, res.rates, { stack: true }) + '</div><div><h3 style="margin-bottom:10px">Every state</h3>' + tbl(cols, res.states, { stack: true }) + '</div></div>';
  }
  function itemsTot(v) { const t = { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }; for (const a of v.items.values()) { t.txval += a.txval; t.iamt += a.iamt; t.camt += a.camt; t.samt += a.samt; t.csamt += a.csamt; } return t; }
  function tabB2B(res) {
    const rows = res.sec.b2b;
    const pg = UI.pager('b2b', rows.length, 50);
    const cols = [
      { h: 'Buyer GSTIN', f: (v) => '<span class="mono">' + esc(v.ctin) + '</span>' + (gstinInfo(v.ctin).valid ? '' : ' ' + chip('bad', 'Invalid')) + (v.name ? '<div class="small muted">' + esc(v.name) + '</div>' : '') },
      { h: 'Invoice', f: (v) => esc(v.inum) }, { h: 'Date', f: (v) => fmtDate(v.idt) }, { h: 'Place of supply', f: (v) => esc(posName(v.pos)) },
      { h: 'Invoice value', n: 1, f: (v) => amt(v.val) }, { h: 'Taxable', n: 1, f: (v) => amt(itemsTot(v).txval) }, { h: 'Tax', n: 1, f: (v) => amt(taxOf(itemsTot(v))) }, { h: 'Platform', f: (v) => esc(nm(v.platform)) }
    ];
    return '<p class="muted" style="margin-bottom:12px">Invoices to buyers who gave a GSTIN. They appear in your buyers’ GSTR-2B, so check the GSTIN and invoice number.</p>' + tbl(cols, rows.slice(pg.from, pg.to), { stack: true, empty: 'No B2B invoices this period' }) + pg.html;
  }
  function tabB2CL(res) {
    const cols = [{ h: 'Invoice', f: (v) => esc(v.inum) }, { h: 'Date', f: (v) => fmtDate(v.idt) }, { h: 'Place of supply', f: (v) => esc(posName(v.pos)) }, { h: 'Invoice value', n: 1, f: (v) => amt(v.val) }, { h: 'Taxable', n: 1, f: (v) => amt(itemsTot(v).txval) }, { h: 'IGST', n: 1, f: (v) => amt(itemsTot(v).iamt) }, { h: 'Platform', f: (v) => esc(nm(v.platform)) }];
    return '<p class="muted" style="margin-bottom:12px">Inter-state invoices to unregistered buyers above ' + money(res.limit, 0) + ' are reported one by one.</p>' + tbl(cols, res.sec.b2cl, { stack: true, empty: 'No B2C large invoices this period' });
  }
  function tabB2CS(res) {
    const cols = [{ h: 'Place of supply', f: (b) => esc(posName(b.pos)) }, { h: 'Rate', n: 1, f: (b) => b.rate + '%' }, { h: 'Type', f: (b) => (b.etin ? 'E · ' + esc(b.etin) : 'OE') }, { h: 'Taxable value', n: 1, f: (b) => amt(b.txval) }, { h: 'IGST', n: 1, f: (b) => amt(b.iamt) }, { h: 'CGST', n: 1, f: (b) => amt(b.camt) }, { h: 'SGST/UTGST', n: 1, f: (b) => amt(b.samt) }, { h: 'Cess', n: 1, f: (b) => amt(b.csamt) }];
    const S1 = res.summary.b2cs;
    let h = '<p class="muted" style="margin-bottom:12px">Sales to unregistered buyers, net of returns, by state and rate.</p>' + tbl(cols, res.sec.b2cs, { stack: true, empty: 'No B2C sales this period', rowCls: (b) => (b.txval < 0 ? 'neg' : ''), foot: ['Total', '', '', amt(S1.txval), amt(S1.iamt), amt(S1.camt), amt(S1.samt), amt(S1.csamt)] });
    if (res.sec.b2csNeg.length) h += '<div class="note warn" style="margin-top:16px"><b>Kept out of the JSON:</b> returns exceed sales for these state and rate pairs. Report them by amending B2C others (Table 10) for the month of the original sale.</div>' + tbl(cols, res.sec.b2csNeg, { stack: true, rowCls: () => 'neg' });
    return h;
  }
  function tabNotes(res) {
    const c1 = [{ h: 'Buyer GSTIN', f: (n) => '<span class="mono">' + esc(n.ctin) + '</span>' }, { h: 'Note', f: (n) => esc(n.nt_num) }, { h: 'Date', f: (n) => fmtDate(n.nt_dt) }, { h: 'Against invoice', f: (n) => esc(n.inum || '—') }, { h: 'Place of supply', f: (n) => esc(posName(n.pos)) }, { h: 'Note value', n: 1, f: (n) => amt(n.val) }, { h: 'Taxable', n: 1, f: (n) => amt(itemsTot(n).txval) }, { h: 'Tax', n: 1, f: (n) => amt(taxOf(itemsTot(n))) }];
    const c2 = [{ h: 'Note', f: (n) => esc(n.nt_num) }, { h: 'Date', f: (n) => fmtDate(n.nt_dt) }, { h: 'Against invoice', f: (n) => esc(n.inum || '—') }, { h: 'Place of supply', f: (n) => esc(posName(n.pos)) }, { h: 'Note value', n: 1, f: (n) => amt(n.val) }, { h: 'Taxable', n: 1, f: (n) => amt(itemsTot(n).txval) }, { h: 'IGST', n: 1, f: (n) => amt(itemsTot(n).iamt) }];
    return '<h3 style="margin-bottom:10px">Credit notes to registered buyers (CDNR)</h3>' + tbl(c1, res.sec.cdnr, { stack: true, empty: 'None this period' }) +
      '<h3 style="margin:22px 0 10px">Credit notes against B2C large invoices (CDNUR)</h3>' + tbl(c2, res.sec.cdnur, { stack: true, empty: 'None this period' }) +
      '<p class="more">Returns on ordinary B2C sales are netted inside B2C others, as the portal expects.</p>';
  }
  function hsnGroups(res) {
    const miss = new Map(), short = new Map();
    const minB2B = res.profile.aato5cr ? 6 : 4;
    for (const l of res.lines) {
      if (!l.hsn) {
        const k = l.sku || l.desc || '';
        const g = miss.get(k) || { key: k, sku: l.sku, desc: l.desc, rows: 0, txval: 0 };
        g.rows++; g.txval += l.taxable; miss.set(k, g);
      } else if (l.hsn.length < minB2B && (l.b2b || res.profile.aato5cr)) {
        const g = short.get(l.hsn) || { key: l.hsn, rows: 0, txval: 0, desc: l.desc };
        g.rows++; g.txval += l.taxable; short.set(l.hsn, g);
      }
    }
    return { miss: [...miss.values()], short: [...short.values()], minB2B };
  }
  function tabHsn(res) {
    const p = res.profile;
    const g = hsnGroups(res);
    let h = '';
    if (g.miss.length) {
      h += '<div class="panel" style="border-color:var(--bad)"><h3>HSN missing</h3><p class="muted" style="margin-bottom:12px">The portal rejects HSN rows without a code. Enter the HSN for each product once; it is remembered for this business.</p>' +
        tbl([{ h: 'Product', f: (x) => esc(x.sku || x.desc || 'Rows without SKU or description') + (x.sku && x.desc ? '<div class="small muted">' + esc(x.desc) + '</div>' : '') }, { h: 'Rows', n: 1, f: (x) => int(x.rows) }, { h: 'Taxable', n: 1, f: (x) => amt(x.txval) }, { h: 'HSN code', f: (x) => '<input class="inline" inputmode="numeric" maxlength="8" data-hfix="' + esc(x.key) + '" aria-label="HSN for ' + esc(x.sku || x.desc || 'rows') + '">' }], g.miss) +
        '<div class="row" style="margin-top:12px"><button class="btn sm" data-hsnsave>Apply HSN codes</button></div></div>';
    }
    if (g.short.length) {
      h += '<div class="panel"><h3>HSN shorter than ' + g.minB2B + ' digits</h3><p class="muted" style="margin-bottom:12px">' + (p.aato5cr ? 'Above ₹5 crore turnover, every supply needs a 6-digit HSN.' : 'B2B invoices need at least 4 digits.') + ' Map each short code to the full code.</p>' +
        tbl([{ h: 'Code in report', f: (x) => '<span class="mono">' + esc(x.key) + '</span>' }, { h: 'Rows', n: 1, f: (x) => int(x.rows) }, { h: 'Taxable', n: 1, f: (x) => amt(x.txval) }, { h: 'Full HSN', f: (x) => '<input class="inline" inputmode="numeric" maxlength="8" data-hmap="' + esc(x.key) + '" aria-label="Full HSN for ' + esc(x.key) + '">' }], g.short) +
        '<div class="row" style="margin-top:12px"><button class="btn sm" data-hsnsave>Apply HSN codes</button></div></div>';
    }
    const uqcOpts = (cur) => G.gstr1.UQC.map(([c, d]) => '<option value="' + c + '"' + sel(c === cur) + '>' + c + ' · ' + d.toLowerCase() + '</option>').join('');
    const cols = [
      { h: 'Table', f: (e) => (e.tab === 'ALL' ? '12' : e.tab) }, { h: 'HSN', f: (e) => (e.hsn ? '<span class="mono">' + esc(e.hsn) + '</span>' : chip('bad', 'Missing')) }, { h: 'Description', f: (e) => esc((e.desc || '').slice(0, 30)) },
      { h: 'UQC', f: (e) => (e.hsn ? '<select class="inline" style="width:11em" data-uqc="' + esc(e.hsn) + '" aria-label="Unit for ' + esc(e.hsn) + '">' + uqcOpts(e.uqc) + '</select>' : esc(e.uqc)) },
      { h: 'Quantity', n: 1, f: (e) => amt(e.qty, 0) }, { h: 'Rate', n: 1, f: (e) => e.rate + '%' }, { h: 'Taxable', n: 1, f: (e) => amt(e.txval) }, { h: 'IGST', n: 1, f: (e) => amt(e.iamt) }, { h: 'CGST', n: 1, f: (e) => amt(e.camt) }, { h: 'SGST', n: 1, f: (e) => amt(e.samt) }
    ];
    const S1 = res.summary.hsn;
    h += '<div class="block"><h3 style="margin-bottom:6px">HSN summary' + (res.split ? ' · B2B and B2C tabs' : '') + '</h3><p class="muted" style="margin-bottom:12px">' + (res.split ? 'From May 2025 the HSN table is split into B2B and B2C. ' : '') + 'Pick the unit (UQC) once per HSN; services (99…) use NA.</p>' +
      tbl(cols, res.sec.hsn, { foot: ['Total', '', '', '', '', '', amt(S1.txval), amt(S1.iamt), amt(S1.camt), amt(S1.samt)], rowCls: (e) => (!e.hsn ? 'neg' : e.txval < 0 ? 'neg' : '') }) + '</div>';
    return h;
  }
  function docsOf(res) {
    if (!S.docs) S.docs = JSON.parse(JSON.stringify(res.sec.docs));
    return S.docs;
  }
  function tabDocs(res) {
    const docs = docsOf(res);
    const rows = [];
    docs.forEach((d, di) => d.rows.forEach((r, ri) => rows.push({ d, di, r, ri })));
    const typeOpts = (cur) => Object.entries(G.gstr1.DOC_TYPES).map(([k, v]) => '<option value="' + k + '"' + sel(Number(k) === cur) + '>' + esc(v) + '</option>').join('');
    let h = '<p class="muted" style="margin-bottom:12px">Worked out from the invoice and credit note numbers in your reports. Edit or add series if you also issue invoices outside these platforms.</p>';
    h += '<div class="scroll"><table class="tbl"><thead><tr><th>Document type</th><th>From</th><th>To</th><th class="n">Total</th><th class="n">Cancelled</th><th class="n">Net issued</th><th></th></tr></thead><tbody>' +
      rows.map((x) => '<tr><td><select class="inline" style="width:16em" data-dt="' + x.di + '-' + x.ri + '" aria-label="Document type">' + typeOpts(x.d.doc_num) + '</select></td>' +
        '<td><input class="inline" data-dk="from" data-di="' + x.di + '-' + x.ri + '" value="' + esc(x.r.from) + '" aria-label="From"></td><td><input class="inline" data-dk="to" data-di="' + x.di + '-' + x.ri + '" value="' + esc(x.r.to) + '" aria-label="To"></td>' +
        '<td class="n"><input class="inline" style="width:6em;text-align:right" inputmode="numeric" data-dk="totnum" data-di="' + x.di + '-' + x.ri + '" value="' + x.r.totnum + '" aria-label="Total"></td><td class="n"><input class="inline" style="width:6em;text-align:right" inputmode="numeric" data-dk="cancel" data-di="' + x.di + '-' + x.ri + '" value="' + x.r.cancel + '" aria-label="Cancelled"></td>' +
        '<td class="n" data-net="' + x.di + '-' + x.ri + '">' + int(x.r.totnum - x.r.cancel) + '</td><td><button class="link bad" data-ddel="' + x.di + '-' + x.ri + '">Remove</button></td></tr>').join('') +
      '</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn ghost sm" data-dadd>Add a series</button><button class="link" data-dreset>Recalculate from reports</button></div>';
    return h;
  }
  function tabEco(res) {
    const p = res.profile;
    const rows = res.sec.eco;
    const cols = [
      { h: 'Operator', f: (e) => esc(nm(e.platform)) },
      { h: 'Operator GSTIN', f: (e) => '<input class="inline" style="width:15em" maxlength="15" spellcheck="false" data-ecog="' + esc(e.platform) + '" value="' + esc(e.etin || (p.eco && p.eco[e.platform]) || '') + '" aria-label="' + esc(nm(e.platform)) + ' GSTIN"> ' + (e.etin ? (gstinInfo(e.etin).valid ? chip('matched', 'Valid') : chip('bad', 'Invalid')) : chip('warn', 'Needed')) },
      { h: 'Net value', n: 1, f: (e) => amt(e.txval) }, { h: 'IGST', n: 1, f: (e) => amt(e.iamt) }, { h: 'CGST', n: 1, f: (e) => amt(e.camt) }, { h: 'SGST/UTGST', n: 1, f: (e) => amt(e.samt) }
    ];
    return '<p class="muted" style="margin-bottom:12px">Table 14 reports sales made through operators that collect TCS. It is for information and is not carried to GSTR-3B. The operator GSTIN is the one in your state; the TCS check can fill it from the statement.</p>' +
      tbl(cols, rows, { empty: 'No sales through TCS-collecting operators' }) +
      (rows.length ? '<div class="row" style="margin-top:12px"><button class="btn sm" data-ecosave>Save operator GSTINs</button><a class="link" href="#tcs">Fill them from the TCS statement</a></div>' : '') +
      (S.opt.table14 ? '' : '<div class="note warn" style="margin-top:14px">Table 14 is switched off in Return options, so it is left out of the JSON.</div>');
  }
  function validation(res) {
    if (!S.valid || S.valid.res !== res || S.valid.docs !== S.docs) {
      const j = G.gstr1.toJSON(res, S.docs);
      S.valid = { res, docs: S.docs, v: G.tools.validate(j) };
    }
    return S.valid.v;
  }
  function tabChecks(res) {
    const W = res.warnings;
    const v = validation(res);
    let h = '<h3 style="margin-bottom:10px">Checks on your reports</h3>';
    h += tbl([
      { h: '', f: (w) => chip(w.level) }, { h: 'What we found', f: (w) => esc(w.msg) }, { h: 'Rows', n: 1, f: (w) => int(w.count) }, { h: 'Value', n: 1, f: (w) => (w.amount ? amt(w.amount) : '') },
      { h: 'Examples', f: (w) => '<span class="small">' + w.samples.map((x) => esc([x.file, x.row ? 'row ' + x.row : '', x.ref].filter(Boolean).join(' · '))).join('<br>') + '</span>' }
    ], W, { empty: 'No problems found in the reports', stack: true });
    h += '<h3 style="margin:24px 0 10px">Checks on the JSON file</h3>';
    h += v.issues.length ? tbl([{ h: '', f: (i) => chip(i.level === 'error' ? 'error' : 'warn') }, { h: 'Section', f: (i) => esc(i.name) }, { h: 'Record', f: (i) => esc(i.ref) }, { h: 'Issue', f: (i) => esc(i.msg) }], v.issues, { max: 200, stack: true }) : '<div class="note">' + UI.TICK.replace('<svg', '<svg class="tick"') + ' The JSON passes the portal’s format rules we check: GSTINs, dates, rates, place of supply, tax split, B2CL limit and HSN.</div>';
    return h;
  }
  function tabRows(res) {
    const f = S.filt;
    const q = (f.q || '').toLowerCase();
    const rows = res.lines.filter((l) => (!f.pl || l.platform === f.pl) && (!f.sec || l.sec === f.sec) && (!f.kind || l.kind === f.kind) && (!f.flag || l.flags.length) &&
      (!q || [l.invNo, l.orderId, l.sku, l.hsn, l.buyerGstin, l.noteNo, l.desc].some((x) => x && String(x).toLowerCase().includes(q))));
    const pg = UI.pager('rows', rows.length, 50);
    const pls = [...new Set(res.lines.map((l) => l.platform))];
    let h = '<div class="filters"><label class="sr" for="fPl">Platform</label><select id="fPl"><option value="">All platforms</option>' + pls.map((x) => '<option value="' + x + '"' + sel(f.pl === x) + '>' + esc(nm(x)) + '</option>').join('') + '</select>' +
      '<label class="sr" for="fSec">Section</label><select id="fSec"><option value="">All sections</option>' + ['b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'nil'].map((x) => '<option value="' + x + '"' + sel(f.sec === x) + '>' + x.toUpperCase() + '</option>').join('') + '</select>' +
      '<label class="sr" for="fKind">Type</label><select id="fKind"><option value="">Sales, returns, cancels</option>' + ['sale', 'return', 'cancel'].map((x) => '<option value="' + x + '"' + sel(f.kind === x) + '>' + x[0].toUpperCase() + x.slice(1) + 's</option>').join('') + '</select>' +
      '<label class="check"><input type="checkbox" id="fFlag"' + (f.flag ? ' checked' : '') + '> Only rows with checks</label>' +
      '<label class="sr" for="fQ">Search</label><input type="search" id="fQ" placeholder="Invoice, order, SKU, HSN, GSTIN" value="' + esc(f.q || '') + '"></div>';
    h += tbl([
      { h: 'Source', f: (l) => '<span class="small">' + esc(l.file.length > 28 ? l.file.slice(0, 26) + '…' : l.file) + ' · ' + l.row + '</span>' }, { h: 'Platform', f: (l) => esc(nm(l.platform)) }, { h: 'Type', f: (l) => l.kind }, { h: 'Section', f: (l) => (l.sec || '').toUpperCase() },
      { h: 'Invoice', f: (l) => esc(l.invNo || l.noteNo || '') }, { h: 'Date', f: (l) => fmtDate(l.invDate) }, { h: 'Order', f: (l) => '<span class="small">' + esc(l.orderId) + '</span>' }, { h: 'State', f: (l) => esc(l.pos) },
      { h: 'SKU', f: (l) => '<span class="small">' + esc(l.sku) + '</span>' }, { h: 'HSN', f: (l) => esc(l.hsn) }, { h: 'Qty', n: 1, f: (l) => amt(l.qty, 0) }, { h: 'Rate', n: 1, f: (l) => l.rate + '%' },
      { h: 'Taxable', n: 1, f: (l) => amt(l.taxable) }, { h: 'Tax', n: 1, f: (l) => amt(l.tax) }, { h: 'Checks', f: (l) => '<span class="small">' + esc(l.flags.filter((x) => x !== 'dup').join(', ')) + '</span>' }
    ], rows.slice(pg.from, pg.to), { empty: 'No rows match', rowCls: (l) => (l.taxable < 0 ? 'neg' : '') }) + pg.html;
    return h;
  }

  function jsonOf(res) { return G.gstr1.toJSON(res, S.docs); }
  function fileBase(res) { return 'GSTR1_' + res.gstin + '_' + res.fp; }
  async function saveHistory(res) {
    const p = UI.profile();
    const json = jsonOf(res);
    const list = (await G.kv.get('history')) || [];
    const L = res.liability, S1 = res.summary;
    list.unshift({ id: 'h' + Date.now(), gstin: res.gstin, name: p ? p.name : '', fp: res.fp, m: res.profile.m, y: res.profile.y, freq: res.profile.freq, savedAt: new Date().toISOString(), txval: L.txval, tax: taxOf(L), counts: { b2b: S1.b2b.count, b2cl: S1.b2cl.count, b2cs: S1.b2cs.count, cdnr: S1.cdnr.count, cdnur: S1.cdnur.count, hsn: S1.hsn.count }, platforms: res.platforms.map((x) => ({ platform: x.platform, txval: x.txval })), json });
    await G.kv.set('history', list.slice(0, 40));
    toast('Saved to history on this device');
  }

  UI.view('gstr1', {
    title: 'GSTR-1 review',
    render() {
      const res = UI.ensureBuilt();
      const p = UI.profile();
      if (!res) return vhead('GSTR-1 review') + bizbar() + UI.needRes('GSTR-1 is made from your marketplace sales reports.');
      const L = res.liability;
      const W = res.warnings;
      const errs = W.filter((w) => w.level === 'error').length, warns = W.filter((w) => w.level === 'warn').length;
      const nSheets = new Set(res.lines.map((l) => l.src)).size;
      let h = vhead('GSTR-1 · ' + UI.periodLabel(p.m, p.y, p.freq), esc((p.name ? p.name + ' · ' : '') + res.gstin) + ' · ' + int(res.lines.length) + ' rows from ' + nSheets + ' sheet' + (nSheets === 1 ? '' : 's'),
        '<button class="btn" data-dl="json">Download JSON</button><button class="btn ghost" data-dl="xlsx">Excel</button><button class="btn ghost" data-hist>Save</button>');
      h += bizbar();
      h += periodNote(res) + otherNote(res) + errNote(res);
      h += kpis([
        { l: 'Net taxable value', v: money(L.txval), s: 'after returns', hi: true },
        { l: 'GST on outward supplies', v: money(taxOf(L)) },
        { l: 'IGST', v: money(L.iamt) }, { l: 'CGST', v: money(L.camt) }, { l: 'SGST/UTGST', v: money(L.samt) },
        { l: 'Checks', v: errs ? errs + ' to fix' : warns ? warns + ' to review' : 'All clear', bad: !!errs }
      ]);
      const S1 = res.summary;
      const T = [
        { id: 'summary', label: 'Summary' }, { id: 'platforms', label: 'Platforms', cnt: res.platforms.length }, { id: 'states', label: 'States' },
        { id: 'b2b', label: 'B2B', cnt: S1.b2b.count }, { id: 'b2cl', label: 'B2C large', cnt: S1.b2cl.count }, { id: 'b2cs', label: 'B2C others', cnt: S1.b2cs.count },
        { id: 'notes', label: 'Credit notes', cnt: S1.cdnr.count + S1.cdnur.count }, { id: 'hsn', label: 'HSN', cnt: S1.hsn.count, bad: W.some((w) => w.code === 'hsn-missing') },
        { id: 'docs', label: 'Documents', cnt: S1.docs.count }, { id: 'eco', label: 'Table 14', cnt: S1.eco.count, bad: W.some((w) => w.code === 'eco-missing') },
        { id: 'checks', label: 'Checks', cnt: errs + warns, bad: !!errs }, { id: 'rows', label: 'Rows', cnt: res.lines.length }
      ];
      if (!T.some((t) => t.id === S.tab)) S.tab = 'summary';
      h += tabs(T, S.tab);
      const fn = { summary: tabSummary, platforms: tabPlatforms, states: tabStates, b2b: tabB2B, b2cl: tabB2CL, b2cs: tabB2CS, notes: tabNotes, hsn: tabHsn, docs: tabDocs, eco: tabEco, checks: tabChecks, rows: tabRows }[S.tab];
      h += '<div role="tabpanel">' + fn(res) + '</div>';
      h += '<div class="panel soft" style="margin-top:28px"><h3>Upload to the GST portal</h3><ol class="steps" style="margin-top:8px"><li>Log in at the GST portal and open Returns Dashboard for ' + esc(UI.periodLabel(p.m, p.y, p.freq)) + '.</li><li>In GSTR-1, choose Prepare Offline, then Upload, and select the JSON file.</li><li>When the status shows Processed, check the summary against the figures above and file with DSC or EVC.</li><li>If it shows Processed with error, download the error report and open it in the <a href="#error-report">error report reader</a>.</li></ol>' +
        '<div class="row" style="margin-top:12px"><button class="btn ghost sm" data-copy>Copy JSON</button><span class="small muted">If downloads are blocked, paste the copied text into a file named ' + esc(fileBase(res)) + '.json</span></div></div>';
      return h;
    },
    bind(el) {
      const res = S.res;
      if (!res) return;
      const p = UI.profile();
      $$('[data-tab]', el).forEach((b) => { b.onclick = () => { S.tab = b.dataset.tab; refresh(); }; });
      $$('[data-tabgo]', el).forEach((b) => { b.onclick = () => { S.tab = b.dataset.tabgo; refresh(); }; });
      $$('[data-addg]', el).forEach((b) => { b.onclick = () => useGstin(b.dataset.addg); });
      $$('[data-setper]', el).forEach((b) => { b.onclick = () => { const [m, y] = b.dataset.setper.split('-').map(Number); p.m = m; p.y = y; UI.saveProfiles(); UI.rebuild(); refresh(); }; });
      $$('[data-dl]', el).forEach((b) => {
        b.onclick = () => {
          if (b.dataset.dl === 'json') {
            const v = validation(res);
            const go2 = () => UI.save(fileBase(res) + '.json', JSON.stringify(jsonOf(res)));
            if (v.errors) UI.ask('The JSON has ' + v.errors + ' error' + (v.errors === 1 ? '' : 's'), 'The portal is likely to reject it. See the Checks tab for what to fix. Download anyway?', 'Download anyway').then((ok) => { if (ok) go2(); else { S.tab = 'checks'; refresh(); } });
            else go2();
          } else UI.saveBook(fileBase(res) + '.xlsx', () => G.gstr1.workbook(res, S.docs));
        };
      });
      const hb = $('[data-hist]', el); if (hb) hb.onclick = () => saveHistory(res);
      const cp = $('[data-copy]', el); if (cp) cp.onclick = () => UI.copy(JSON.stringify(jsonOf(res)));
      $$('[data-opt]', el).forEach((c) => {
        c.onchange = () => {
          const k = c.dataset.opt;
          if (k === 'b2csNegative') S.opt.b2csNegative = c.checked ? 'include' : 'exclude'; else S.opt[k] = c.checked;
          G.store.set('opt', S.opt); UI.rebuild(); refresh();
        };
      });
      // HSN fixes
      $$('[data-hsnsave]', el).forEach((b) => {
        b.onclick = () => {
          let n = 0, bad = 0;
          p.hsnFix = p.hsnFix || {}; p.hsnMap = p.hsnMap || {};
          $$('[data-hfix]', el).forEach((i) => { const v = i.value.replace(/\D/g, ''); if (!v) return; if (v.length < 4 || v.length > 8) { bad++; return; } if (i.dataset.hfix) p.hsnFix[i.dataset.hfix] = v; else p.hsnMap[''] = v; n++; });
          $$('[data-hmap]', el).forEach((i) => { const v = i.value.replace(/\D/g, ''); if (!v) return; if (v.length < 4 || v.length > 8) { bad++; return; } p.hsnMap[i.dataset.hmap] = v; n++; });
          if (bad) { toast('HSN codes have 4 to 8 digits', true); return; }
          if (!n) { toast('Enter at least one HSN code', true); return; }
          UI.saveProfiles(); UI.rebuild(); toast(n + ' HSN code' + (n === 1 ? '' : 's') + ' applied'); refresh();
        };
      });
      $$('[data-uqc]', el).forEach((s) => { s.onchange = () => { p.uqc = p.uqc || {}; p.uqc[s.dataset.uqc] = s.value; UI.saveProfiles(); UI.rebuild(); S.tab = 'hsn'; refresh(); }; });
      // documents
      const cell = (key) => { const [di, ri] = key.split('-').map(Number); return { d: S.docs[di], r: S.docs[di].rows[ri], di, ri }; };
      $$('[data-dk]', el).forEach((i) => {
        i.oninput = () => {
          const c = cell(i.dataset.di);
          const k = i.dataset.dk;
          c.r[k] = k === 'totnum' || k === 'cancel' ? Math.max(0, parseInt(i.value, 10) || 0) : i.value.trim();
          const n = $('[data-net="' + i.dataset.di + '"]', el); if (n) n.textContent = int(c.r.totnum - c.r.cancel);
        };
      });
      $$('[data-dt]', el).forEach((s) => {
        s.onchange = () => {
          const c = cell(s.dataset.dt);
          const num = Number(s.value);
          c.d.rows.splice(c.ri, 1);
          let t = S.docs.find((d) => d.doc_num === num);
          if (!t) { t = { doc_num: num, doc_typ: G.gstr1.DOC_TYPES[num], rows: [] }; S.docs.push(t); S.docs.sort((a, b) => a.doc_num - b.doc_num); }
          t.rows.push(c.r);
          S.docs = S.docs.filter((d) => d.rows.length);
          refresh();
        };
      });
      $$('[data-ddel]', el).forEach((b) => { b.onclick = () => { const c = cell(b.dataset.ddel); c.d.rows.splice(c.ri, 1); S.docs = S.docs.filter((d) => d.rows.length); refresh(); }; });
      const da = $('[data-dadd]', el);
      if (da) da.onclick = () => { docsOf(res); let t = S.docs.find((d) => d.doc_num === 1); if (!t) { t = { doc_num: 1, doc_typ: G.gstr1.DOC_TYPES[1], rows: [] }; S.docs.unshift(t); } t.rows.push({ from: '', to: '', totnum: 0, cancel: 0 }); refresh(); };
      const dr = $('[data-dreset]', el);
      if (dr) dr.onclick = () => { S.docs = null; refresh(); };
      // Table 14 GSTINs
      const es = $('[data-ecosave]', el);
      if (es) es.onclick = () => {
        const bad = [];
        p.eco = p.eco || {};
        $$('[data-ecog]', el).forEach((i) => { const v = i.value.trim().toUpperCase(); if (v && !gstinInfo(v).valid) bad.push(nm(i.dataset.ecog)); else if (v) p.eco[i.dataset.ecog] = v; });
        if (bad.length) { toast('Not a valid GSTIN for ' + bad.join(', '), true); return; }
        UI.saveProfiles(); UI.rebuild(); toast('Operator GSTINs saved'); refresh();
      };
      // filters
      const ff = { fPl: 'pl', fSec: 'sec', fKind: 'kind' };
      for (const id in ff) { const x = $('#' + id, el); if (x) x.onchange = () => { S.filt[ff[id]] = x.value; S.page.rows = 0; refresh(); }; }
      const fl = $('#fFlag', el); if (fl) fl.onchange = () => { S.filt.flag = fl.checked; S.page.rows = 0; refresh(); };
      const fq = $('#fQ', el);
      if (fq) {
        let t;
        fq.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.filt.q = fq.value; S.page.rows = 0; refresh(); const n = $('#fQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 350); };
      }
    }
  });

  /* ======================= businesses ======================= */
  UI.view('business', {
    title: 'Businesses',
    render() {
      let h = vhead('Businesses', 'Every GSTIN you file for, with its filing frequency, turnover band and the operator GSTINs used in Table 14. Saved in this browser only.', '<button class="btn" data-new>Add a business</button>');
      h += tbl([
        { h: 'Name', f: (p) => esc(p.name || '—') + (p.sample ? ' ' + chip('info', 'Sample') : '') + (p.id === S.pid ? ' ' + chip('hi', 'Selected') : '') },
        { h: 'GSTIN', f: (p) => '<span class="mono">' + esc(p.gstin) + '</span>' }, { h: 'State', f: (p) => esc(G.STATE_NAME[p.gstin.slice(0, 2)] || '') },
        { h: 'Filing', f: (p) => (p.freq === 'Q' ? 'Quarterly' : 'Monthly') }, { h: 'Operator GSTINs', n: 1, f: (p) => int(Object.keys(p.eco || {}).length) },
        { h: '', f: (p) => '<div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn ghost sm" data-use="' + esc(p.id) + '">Use</button><button class="btn ghost sm" data-edit="' + esc(p.id) + '">Edit</button><button class="link bad" data-del="' + esc(p.id) + '">Delete</button></div>' }
      ], S.profiles, { empty: 'No businesses yet. Add your GSTIN to start.', stack: true });
      h += '<div class="panel soft" style="margin-top:24px"><h3>Back up or move to another computer</h3><p class="muted">Businesses, HSN codes, units, product costs and settings live in this browser. Download a backup file and open it on another computer to carry them over.</p><div class="row" style="margin-top:12px"><button class="btn ghost sm" data-backup>Download backup</button><label class="btn ghost sm" style="position:relative">Restore from backup<input type="file" accept=".json" data-restore style="position:absolute;inset:0;opacity:0;cursor:pointer" aria-label="Restore from backup"></label></div></div>';
      return h;
    },
    bind(el) {
      $('[data-new]', el).onclick = () => UI.editBusiness(null);
      $$('[data-edit]', el).forEach((b) => { b.onclick = () => UI.editBusiness(b.dataset.edit); });
      $$('[data-use]', el).forEach((b) => { b.onclick = () => { S.pid = b.dataset.use; UI.saveProfiles(); if (S.sources.length) UI.rebuild(); toast('Selected'); refresh(); }; });
      $$('[data-del]', el).forEach((b) => {
        b.onclick = async () => {
          const p = S.profiles.find((x) => x.id === b.dataset.del);
          if (!(await UI.ask('Delete ' + (p.name || p.gstin) + '?', 'Its saved HSN codes, units and operator GSTINs are removed from this browser. Saved returns in History stay.', 'Delete'))) return;
          S.profiles = S.profiles.filter((x) => x.id !== p.id);
          if (S.pid === p.id) { S.pid = S.profiles[0] ? S.profiles[0].id : ''; S.res = null; }
          UI.saveProfiles(); if (S.sources.length && S.pid) UI.rebuild(); UI.updateRail(); refresh();
        };
      });
      $('[data-backup]', el).onclick = () => {
        const costs = {};
        for (const p of S.profiles) { const c = G.store.get('costs:' + p.gstin, null); if (c) costs[p.gstin] = c; }
        UI.save(G.BRAND.toLowerCase() + '-backup-' + G.isoDate(G.todayLocal()) + '.json', JSON.stringify({ app: G.BRAND, version: G.VERSION, savedAt: new Date().toISOString(), profiles: S.profiles, opt: S.opt, pnlOpt: S.pnlOpt, costs }, null, 1));
      };
      const r = $('[data-restore]', el);
      r.onchange = async () => {
        const f = r.files[0]; r.value = '';
        if (!f) return;
        try {
          const j = JSON.parse(await f.text());
          if (!Array.isArray(j.profiles)) throw new Error('This is not a backup file');
          let n = 0;
          for (const p of j.profiles) {
            if (!p || !gstinInfo(p.gstin).valid) continue;
            const i = S.profiles.findIndex((x) => x.gstin === p.gstin);
            if (i >= 0) S.profiles[i] = Object.assign({}, p, { id: S.profiles[i].id }); else S.profiles.push(p);
            n++;
          }
          if (j.costs) for (const g in j.costs) G.store.set('costs:' + g, j.costs[g]);
          if (j.pnlOpt) { S.pnlOpt = j.pnlOpt; G.store.set('pnlOpt', S.pnlOpt); }
          if (!S.pid && S.profiles[0]) S.pid = S.profiles[0].id;
          UI.saveProfiles(); toast(n + ' business' + (n === 1 ? '' : 'es') + ' restored'); refresh();
        } catch (e) { toast('Could not restore: ' + e.message, true); }
      };
    }
  });

  /* ======================= history ======================= */
  UI.view('history', {
    title: 'History',
    render() {
      return vhead('Saved returns', 'GSTR-1 files you saved with the Save button, kept in this browser. Download a JSON again or compare months.') + '<div id="histBox"><div class="empty">Loading…</div></div>';
    },
    async bind(el) {
      const list = (await G.kv.get('history')) || [];
      const box = $('#histBox', el);
      if (!box) return;
      if (!list.length) { box.innerHTML = '<div class="empty">Nothing saved yet. After building a GSTR-1, press Save.</div>'; return; }
      const byG = new Map();
      for (const x of list) { if (!byG.has(x.gstin)) byG.set(x.gstin, []); byG.get(x.gstin).push(x); }
      let h = '';
      for (const [g, arr] of byG) {
        const months = arr.slice().sort((a, b) => (a.y * 100 + a.m) - (b.y * 100 + b.m)).slice(-12);
        h += '<div class="block"><h3 style="margin-bottom:10px">' + esc(arr[0].name || g) + ' <span class="mono muted small">' + esc(g) + '</span></h3>';
        if (months.length > 1) h += '<div style="margin-bottom:14px">' + bars(months.map((x) => ({ label: UI.periodLabel(x.m, x.y, x.freq), value: x.txval })), { top: false }) + '</div>';
        h += tbl([
          { h: 'Period', f: (x) => esc(UI.periodLabel(x.m, x.y, x.freq)) }, { h: 'Saved', f: (x) => esc(new Date(x.savedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })) },
          { h: 'Net taxable', n: 1, f: (x) => amt(x.txval) }, { h: 'Tax', n: 1, f: (x) => amt(x.tax) }, { h: 'B2B', n: 1, f: (x) => int(x.counts.b2b) }, { h: 'B2C others', n: 1, f: (x) => int(x.counts.b2cs) },
          { h: '', f: (x) => '<div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn ghost sm" data-hdl="' + x.id + '">JSON</button><button class="link bad" data-hdel="' + x.id + '">Delete</button></div>' }
        ], arr, { stack: true }) + '</div>';
      }
      box.innerHTML = h;
      $$('[data-hdl]', box).forEach((b) => { b.onclick = () => { const x = list.find((y) => y.id === b.dataset.hdl); UI.save('GSTR1_' + x.gstin + '_' + x.fp + '.json', JSON.stringify(x.json)); }; });
      $$('[data-hdel]', box).forEach((b) => { b.onclick = async () => { if (!(await UI.ask('Delete this saved return?', 'Only the copy in this browser is removed.', 'Delete'))) return; await G.kv.set('history', list.filter((y) => y.id !== b.dataset.hdel)); refresh(); }; });
    }
  });

  void pct; void r2; void money0;
})(window);
