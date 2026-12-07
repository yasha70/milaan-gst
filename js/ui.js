/* Milaan GST — app shell: libraries, downloads, dialogs, routing, business profiles and shared widgets. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { esc, money, amt, int, store, MONTHS, gstinInfo } = G;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const UI = (G.ui = { $, $$ });

  /* ---------- libraries (loaded on first use; exact versions, checked with integrity hashes) ---------- */
  // To host the libraries yourself, copy each file to the same path under your own folder (for example
  // lib/xlsx@0.18.5/dist/xlsx.full.min.js) and set LIB_BASE to 'lib/'. The hashes stay valid for identical files.
  const LIB_BASE = 'https://cdn.jsdelivr.net/npm/';
  const LIBS = {
    xlsx: { src: 'xlsx@0.18.5/dist/xlsx.full.min.js', sri: 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw', global: 'XLSX' },
    pdfworker: { src: 'pdfjs-dist@3.11.174/build/pdf.worker.min.js', sri: 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2', global: 'pdfjsWorker' },
    pdfjs: { src: 'pdfjs-dist@3.11.174/build/pdf.min.js', sri: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e', global: 'pdfjsLib', needs: 'pdfworker' },
    pdflib: { src: 'pdf-lib@1.17.1/dist/pdf-lib.min.js', sri: 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI', global: 'PDFLib' }
  };
  const loading = {};
  function inject(name) {
    const lib = LIBS[name];
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = LIB_BASE + lib.src;
      s.integrity = lib.sri;
      s.crossOrigin = 'anonymous';
      s.onload = () => res();
      s.onerror = () => { s.remove(); rej(new Error('Could not load the ' + name + ' library. Check the internet connection and try again.')); };
      document.head.appendChild(s);
    });
  }
  G.loadScript = function (name) {
    const lib = LIBS[name];
    if (!lib) return Promise.reject(new Error('Unknown library ' + name));
    if (root[lib.global]) return Promise.resolve(root[lib.global]);
    if (!loading[name]) {
      loading[name] = (async () => {
        // pdf.js parses on the page itself: its worker code is loaded first, as an ordinary script
        if (lib.needs) await G.loadScript(lib.needs);
        await inject(name);
        let g = root[lib.global];
        if (name === 'pdfjs') {
          g = g || root['pdfjs-dist/build/pdf'];
          if (g) { g.GlobalWorkerOptions.workerSrc = LIB_BASE + LIBS.pdfworker.src; root.pdfjsLib = g; }
        }
        if (name === 'pdfworker') g = g || root['pdfjs-dist/build/pdf.worker'];
        if (!g) throw new Error('Could not start the ' + name + ' library.');
        return g;
      })().catch((e) => { delete loading[name]; throw e; });
    }
    return loading[name];
  };

  /* ---------- downloads ---------- */
  // Inside the Claude artifact viewer, files are saved through its `downloads` capability (ordinary downloads are
  // blocked there). Anywhere else (your own hosting, a file opened locally) a normal browser download is used.
  const inViewer = () => !!(root.claude && typeof root.claude.use === 'function');
  let dlP = null;
  function dlCap() {
    if (!dlP && inViewer()) dlP = Promise.resolve().then(() => root.claude.use('downloads')).then((x) => x || null, () => null);
    return dlP || Promise.resolve(null);
  }
  const DL_MSG = {
    declined: 'Download cancelled',
    rate_limited: 'A save prompt is already open, or there were too many in a row. Try again in a moment.',
    too_large: 'This file is too large to save here.',
    extension_not_enabled: 'This kind of file cannot be saved in this view.',
    host_unavailable: 'This app cannot save files. Open the page in a browser or on a computer to save it.'
  };
  const MIME = { json: 'application/json', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip', html: 'text/html' };
  async function save(filename, data) {
    const ext = filename.split('.').pop().toLowerCase();
    const dl = await dlCap();
    if (dl) {
      try { await dl.save({ filename, data }); toast('Saved ' + filename); return true; } catch (e) {
        const code = (e && e.code) || 'unavailable';
        if (DL_MSG[code]) { toast(DL_MSG[code], code !== 'declined'); return false; }
        // any other code: saving is not usable in this view
      }
    }
    if (inViewer()) {
      if (typeof data === 'string') { offerCopy(filename, data); return false; }
      toast('Saving files is not available in this view.', true);
      return false;
    }
    try {
      const blob = data instanceof Blob ? data : new Blob([data], { type: MIME[ext] || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      toast('Download started: ' + filename);
      return true;
    } catch (e) { toast('The browser blocked the download.', true); return false; }
  }
  function offerCopy(filename, text) {
    modal('<h3>Copy instead of saving</h3><p class="muted">This view cannot save files. Copy the contents of ' + esc(filename) + ', paste them into a text editor and save the file under that name.</p><div class="row end" style="margin-top:20px"><button class="btn ghost" data-close>Close</button><button class="btn" data-cp>Copy</button></div>',
      (box, close) => {
        box.querySelector('[data-close]').onclick = close;
        box.querySelector('[data-cp]').onclick = async () => { await copy(text); close(); };
      });
  }
  async function saveBook(filename, make) {
    busy('Preparing the Excel file…');
    try {
      const X = await G.loadScript('xlsx');
      await tick();
      const wb = make(X);
      const out = X.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
      done();
      return save(filename, new Blob([out], { type: MIME.xlsx }));
    } catch (e) { done(); toast('Could not make the Excel file: ' + e.message, true); return false; }
  }
  // quick workbook from [{name, aoa, cols}]
  function book(X, sheets) {
    const wb = X.utils.book_new();
    for (const s of sheets) {
      const ws = X.utils.aoa_to_sheet(s.aoa);
      ws['!cols'] = (s.cols || (s.aoa[0] || []).map((h) => Math.max(10, Math.min(42, String(h == null ? '' : h).length + 2)))).map((w) => ({ wch: w }));
      X.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    }
    return wb;
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied to the clipboard'); return; } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    toast(ok ? 'Copied to the clipboard' : 'Copying was blocked. Select the text and copy it.', !ok);
  }

  /* ---------- toast, busy, dialogs ---------- */
  function toast(msg, bad) {
    const box = $('#toast');
    if (!box) return;
    const d = document.createElement('div');
    if (bad) d.className = 'bad';
    d.setAttribute('role', 'status');
    d.textContent = msg;
    box.appendChild(d);
    setTimeout(() => d.remove(), bad ? 6500 : 3200);
  }
  let busyEl = null;
  function busy(msg) {
    if (!busyEl) { busyEl = document.createElement('div'); busyEl.className = 'busy'; busyEl.innerHTML = '<div role="status"></div>'; document.body.appendChild(busyEl); }
    busyEl.firstChild.textContent = msg || 'Working…';
  }
  function done() { if (busyEl) { busyEl.remove(); busyEl = null; } }
  const tick = () => new Promise((r) => setTimeout(r, 30));
  let closeModal = null;
  function modal(html, bind, onClose) {
    if (closeModal) closeModal();
    const m = $('#modal');
    m.innerHTML = '<div class="box" role="dialog" aria-modal="true">' + html + '</div>';
    m.hidden = false;
    const prev = document.activeElement;
    const close = () => {
      if (closeModal !== close) return;
      closeModal = null;
      m.hidden = true; m.innerHTML = '';
      document.removeEventListener('keydown', onKey);
      if (onClose) onClose();
      if (prev && prev.focus) prev.focus();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeModal = close;
    document.addEventListener('keydown', onKey);
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); };
    if (bind) bind(m.firstChild, close);
    const f = m.querySelector('input:not([type=hidden]),select,textarea,button:not([data-close])');
    if (f) f.focus();
    return close;
  }
  function ask(title, body, okLabel) {
    return new Promise((res) => {
      let ok = false;
      modal('<h3>' + esc(title) + '</h3><p class="muted">' + body + '</p><div class="row end" style="margin-top:20px"><button class="btn ghost" data-close>Cancel</button><button class="btn" data-ok>' + esc(okLabel || 'OK') + '</button></div>',
        (box, close) => { $('[data-ok]', box).onclick = () => { ok = true; close(); }; },
        () => res(ok));
    });
  }

  /* ---------- state & business profiles ---------- */
  const S = (G.state = {
    profiles: store.get('profiles', []), pid: store.get('pid', ''),
    sources: [], lines: [], res: null, dirty: false,
    opt: Object.assign({ b2csNegative: 'exclude', table14: true, ecoTag: false, excludeOutOfPeriod: false }, store.get('opt', {})),
    docs: null, tab: 'summary', page: {}, filt: {},
    tcsRows: null, itcBooks: null, itcTwoB: null, payFiles: null, pickFiles: null,
    pnlOpt: store.get('pnlOpt', { feePct: {}, other: {}, itcOnFees: true })
  });
  if (!S.profiles.find((p) => p.id === S.pid)) S.pid = S.profiles[0] ? S.profiles[0].id : '';
  const profile = () => S.profiles.find((p) => p.id === S.pid) || null;
  function saveProfiles() { store.set('profiles', S.profiles); store.set('pid', S.pid); }
  function defaultPeriod(freq) {
    const t = G.todayLocal();
    let m = t.m - 1, y = t.y;
    if (m < 1) { m = 12; y--; }
    if (freq === 'Q') { m = Math.floor(m / 3) * 3; if (m < 3) { m = 12; y--; } }
    return { m, y };
  }
  function newProfile(gstin, name) {
    const d = defaultPeriod('M');
    const gi = gstinInfo(gstin);
    return { id: 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), gstin: gi.gstin, name: name || '', m: d.m, y: d.y, freq: 'M', slab: 'a', aato5cr: false, eco: {}, ecoOn: {}, hsnFix: {}, hsnMap: {}, uqc: {} };
  }
  function costsKey() { const p = profile(); return 'costs:' + (p ? p.gstin : ''); }

  // read every included sheet into lines and build GSTR-1 for the active business
  function rebuild() {
    const p = profile();
    if (!p || !p.gstin) return false;
    const lines = [];
    for (const s of S.sources) {
      if (!s.include || !s.table) continue;
      for (const l of G.ingest.toLines(s, {})) lines.push(l);
    }
    // invoice numbers from separate invoice reports (Meesho tax invoice details and the like)
    const idx = G.ingest.invoiceIndex(S.sources);
    S.invMatch = idx.size ? G.ingest.applyInvoices(lines, idx) : null;
    S.lines = lines;
    S.res = lines.length ? G.gstr1.build(lines, p, S.opt) : null;
    S.dirty = false;
    S.docs = null;
    S.page = {};
    updateRail();
    return !!S.res;
  }
  function ensureBuilt() {
    if (S.dirty || (!S.res && S.sources.some((s) => s.include))) rebuild();
    return S.res;
  }
  function sellerGstins() {
    const m = new Map();
    for (const s of S.sources) {
      if (!s.include || !s.table || s.map.sellerGstin === undefined || s.map.sellerGstin < 0) continue;
      const i = s.map.sellerGstin;
      for (const r of s.table.data) { const g = G.ingest.cleanGstin(r[i]); if (g) m.set(g, (m.get(g) || 0) + 1); }
    }
    return [...m.entries()].map(([gstin, rows]) => ({ gstin, rows, valid: gstinInfo(gstin).valid })).sort((a, b) => b.rows - a.rows);
  }
  function loadSample() {
    let p = S.profiles.find((x) => x.id === 'sample');
    if (!p) { p = G.sample.profile(11, 2026); S.profiles.push(p); }
    p.m = 11; p.y = 2026; p.freq = 'M';
    S.pid = 'sample';
    saveProfiles();
    S.sources = [];
    for (const f of G.sample.salesFiles(11, 2026)) for (const s of G.ingest.analyze(f)) S.sources.push(s);
    S.tcsRows = null; S.itcBooks = null; S.itcTwoB = null; S.payFiles = null; S.pickFiles = null;
    rebuild();
  }

  /* ---------- business dialog ---------- */
  function editBusiness(id, after) {
    const isNew = !id;
    const p = isNew ? newProfile('', '') : JSON.parse(JSON.stringify(S.profiles.find((x) => x.id === id)));
    const ecoPl = G.ingest.PLATFORMS.filter((x) => x.eco);
    const slabOpts = [['a', 'Up to ₹1.5 crore'], ['b', '₹1.5 crore to ₹5 crore'], ['c', 'Above ₹5 crore']];
    const html = '<h3>' + (isNew ? 'Add a business' : 'Edit business') + '</h3>' +
      '<div class="form">' +
      '<label class="field" id="fG"><span>GSTIN</span><input id="bG" value="' + esc(p.gstin) + '" maxlength="15" autocomplete="off" spellcheck="false" placeholder="27ABCDE1234F1Z5" style="text-transform:uppercase"><small id="bGi">15 characters, as on your registration certificate</small></label>' +
      '<label class="field"><span>Legal or trade name</span><input id="bN" value="' + esc(p.name) + '" placeholder="Your business name"></label>' +
      '<label class="field"><span>Filing frequency</span><select id="bF"><option value="M"' + (p.freq !== 'Q' ? ' selected' : '') + '>Monthly</option><option value="Q"' + (p.freq === 'Q' ? ' selected' : '') + '>Quarterly (QRMP)</option></select></label>' +
      '<label class="field"><span>Aggregate turnover last year</span><select id="bS">' + slabOpts.map(([v, l]) => '<option value="' + v + '"' + ((p.slab || 'a') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><small>Sets HSN digits (4 or 6) and the late-fee cap</small></label>' +
      '</div>' +
      '<details class="qa" style="margin-top:18px"><summary>E-commerce operator GSTINs (Table 14 and TCS)</summary>' +
      '<p>Each marketplace collects TCS under its GSTIN for your state. You will find them in the TCS credit statement on the GST portal; the TCS check can fill them for you.</p>' +
      '<div class="scroll" style="margin-top:10px"><table class="tbl"><thead><tr><th>Collects TCS</th><th>Platform</th><th>Operator GSTIN in your state</th></tr></thead><tbody>' +
      ecoPl.map((x) => {
        const on = p.ecoOn && x.id in p.ecoOn ? p.ecoOn[x.id] : true;
        return '<tr><td><input type="checkbox" data-on="' + x.id + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(x.name) + ' collects TCS"></td><td>' + esc(x.name) + '</td><td><input class="inline" style="width:15em" data-eco="' + x.id + '" value="' + esc((p.eco && p.eco[x.id]) || '') + '" maxlength="15" spellcheck="false" aria-label="' + esc(x.name) + ' operator GSTIN"></td></tr>';
      }).join('') +
      '</tbody></table></div></details>' +
      '<p id="bErr" class="note bad" hidden style="margin-top:14px"></p>' +
      '<div class="row end" style="margin-top:20px"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="bSave">' + (isNew ? 'Add business' : 'Save') + '</button></div>';
    modal(html, (box, close) => {
      const gi = $('#bG', box), info = $('#bGi', box);
      const showInfo = () => {
        const v = gi.value.trim().toUpperCase();
        if (!v) { info.textContent = '15 characters, as on your registration certificate'; $('#fG', box).classList.remove('bad'); return; }
        const r = gstinInfo(v);
        $('#fG', box).classList.toggle('bad', !r.valid && v.length >= 15);
        info.textContent = r.valid ? '✓ ' + r.stateName + ' · PAN ' + r.pan + (r.panType ? ' · ' + r.panType : '') : v.length < 15 ? (15 - v.length) + ' more characters' : r.reason;
      };
      gi.addEventListener('input', showInfo); showInfo();
      $('#bSave', box).onclick = () => {
        const g = gi.value.trim().toUpperCase().replace(/\s+/g, '');
        const r = gstinInfo(g);
        const err = $('#bErr', box);
        if (!r.valid) { err.hidden = false; err.textContent = 'GSTIN: ' + r.reason; gi.focus(); return; }
        const dup = S.profiles.find((x) => x.gstin === g && x.id !== p.id);
        if (dup) { err.hidden = false; err.textContent = 'This GSTIN is already saved as ' + (dup.name || dup.gstin) + '.'; return; }
        const bad = [];
        p.eco = p.eco || {}; p.ecoOn = p.ecoOn || {};
        $$('[data-eco]', box).forEach((inp) => {
          const v = inp.value.trim().toUpperCase();
          if (v && !gstinInfo(v).valid) bad.push(G.ingest.PLAT[inp.dataset.eco].name);
          if (v) p.eco[inp.dataset.eco] = v; else delete p.eco[inp.dataset.eco];
        });
        if (bad.length) { err.hidden = false; err.textContent = 'Operator GSTIN not valid for ' + bad.join(', ') + '.'; return; }
        $$('[data-on]', box).forEach((c) => { p.ecoOn[c.dataset.on] = c.checked; });
        const freqChanged = p.freq !== $('#bF', box).value;
        p.gstin = g; p.name = $('#bN', box).value.trim(); p.freq = $('#bF', box).value; p.slab = $('#bS', box).value; p.aato5cr = p.slab === 'c';
        if (freqChanged || isNew) { const d = defaultPeriod(p.freq); p.m = d.m; p.y = d.y; }
        if (isNew) S.profiles.push(p); else S.profiles[S.profiles.findIndex((x) => x.id === p.id)] = p;
        S.pid = p.id;
        saveProfiles();
        close();
        if (S.sources.length) rebuild();
        toast(isNew ? 'Business added' : 'Saved');
        if (after) after(p); else refresh();
      };
    });
  }

  /* ---------- business bar ---------- */
  function periodOptions(p) {
    const out = [];
    const t = G.todayLocal();
    let m = t.m, y = t.y;
    for (let i = 0; i < 27; i++) {
      if (p.freq !== 'Q' || m % 3 === 0) out.push({ m, y });
      m--; if (m < 1) { m = 12; y--; }
    }
    if (!out.some((o) => o.m === p.m && o.y === p.y)) out.unshift({ m: p.m, y: p.y });
    return out.map((o) => Object.assign(o, { label: periodLabel(o.m, o.y, p.freq) }));
  }
  function periodLabel(m, y, freq) {
    return freq === 'Q' ? MONTHS[m - 3].slice(0, 3) + '–' + MONTHS[m - 1].slice(0, 3) + ' ' + y : MONTHS[m - 1] + ' ' + y;
  }
  function bizbar() {
    const p = profile();
    if (!p) {
      return '<div class="bizbar"><span>Add your GSTIN to make returns.</span><button class="btn sm" data-biz-new>Add a business</button><span class="muted small">or</span><button class="btn ghost sm" data-sample>Try the sample seller</button></div>';
    }
    return '<div class="bizbar">' +
      '<label class="sr" for="bizSel">Business</label><select id="bizSel">' + S.profiles.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === p.id ? ' selected' : '') + '>' + esc(x.name || x.gstin) + '</option>').join('') + '<option value="__new">+ Add a business</option></select>' +
      '<span class="g mono">' + esc(p.gstin) + '</span>' +
      '<label class="sr" for="perSel">Return period</label><select id="perSel">' + periodOptions(p).map((o) => '<option value="' + o.m + '-' + o.y + '"' + (o.m === p.m && o.y === p.y ? ' selected' : '') + '>' + o.label + '</option>').join('') + '</select>' +
      '<label class="sr" for="frqSel">Filing frequency</label><select id="frqSel"><option value="M"' + (p.freq !== 'Q' ? ' selected' : '') + '>Monthly</option><option value="Q"' + (p.freq === 'Q' ? ' selected' : '') + '>Quarterly</option></select>' +
      '<button class="btn ghost sm" data-biz-edit>Edit</button>' +
      '</div>';
  }
  function bindBizbar(el) {
    $$('[data-biz-new]', el).forEach((b) => { b.onclick = () => editBusiness(null); });
    $$('[data-sample]', el).forEach((b) => { b.onclick = () => sampleGo(current === 'dashboard' ? 'dashboard' : 'gstr1'); });
    const bs = $('#bizSel', el), ps = $('#perSel', el), fs = $('#frqSel', el), be = $('[data-biz-edit]', el);
    if (be) be.onclick = () => editBusiness(S.pid);
    if (bs) bs.onchange = () => {
      if (bs.value === '__new') { bs.value = S.pid; editBusiness(null); return; }
      S.pid = bs.value; saveProfiles(); if (S.sources.length) rebuild(); refresh();
    };
    if (ps) ps.onchange = () => {
      const [m, y] = ps.value.split('-').map(Number);
      const p = profile(); p.m = m; p.y = y; saveProfiles(); if (S.sources.length) rebuild(); refresh();
    };
    if (fs) fs.onchange = () => {
      const p = profile(); p.freq = fs.value;
      const d = defaultPeriod(p.freq); p.m = d.m; p.y = d.y;
      saveProfiles(); if (S.sources.length) rebuild(); refresh();
    };
  }

  /* ---------- widgets ---------- */
  const nm = (id) => (G.ingest.PLAT[id] ? G.ingest.PLAT[id].name : id || '—');
  const taxOf = (a) => (a.iamt || 0) + (a.camt || 0) + (a.samt || 0) + (a.csamt || 0);
  function kpis(items) {
    return '<div class="kpis">' + items.map((k) => '<div class="kpi' + (k.hi ? ' hi' : '') + (k.bad ? ' bad' : '') + '"><span>' + esc(k.l) + '</span><b>' + k.v + '</b>' + (k.s ? '<small>' + k.s + '</small>' : '') + '</div>').join('') + '</div>';
  }
  // cols: [{h, f(row) -> html, n (numeric), w}]; o: {foot, stack, empty, max, rowCls, id}
  function tbl(cols, rows, o) {
    o = o || {};
    if (!rows.length) return '<div class="empty">' + esc(o.empty || 'Nothing here') + '</div>';
    const lim = o.max && rows.length > o.max ? rows.slice(0, o.max) : rows;
    let h = '<div class="scroll"><table class="tbl' + (o.stack ? ' stack' : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><thead><tr>' + cols.map((c) => '<th' + (c.n ? ' class="n"' : '') + '>' + c.h + '</th>').join('') + '</tr></thead><tbody>';
    for (let i = 0; i < lim.length; i++) {
      const r = lim[i];
      const cls = o.rowCls ? o.rowCls(r) : '';
      h += '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' + cols.map((c) => '<td' + (c.n ? ' class="n"' : '') + ' data-l="' + esc(c.h.replace(/<[^>]+>/g, '')) + '">' + c.f(r, i) + '</td>').join('') + '</tr>';
    }
    h += '</tbody>';
    if (o.foot) h += '<tfoot><tr>' + o.foot.map((c, i) => '<td' + (cols[i] && cols[i].n ? ' class="n"' : '') + ' data-l="' + esc(cols[i] ? cols[i].h.replace(/<[^>]+>/g, '') : '') + '">' + c + '</td>').join('') + '</tr></tfoot>';
    h += '</table></div>';
    if (lim.length < rows.length) h += '<p class="more">Showing ' + int(lim.length) + ' of ' + int(rows.length) + '. The Excel download has every row.</p>';
    return h;
  }
  const CHIP = {
    matched: ['ok', 'Matched'], mismatch: ['bad', 'Mismatch'], probable: ['warn', 'Probable match'], 'books-only': ['bad', 'Not in 2B'], '2b-only': ['warn', 'Not in books'],
    'no-eco': ['warn', 'Not in statement'], 'no-books': ['warn', 'No sales in reports'],
    paid: ['ok', 'Paid'], unpaid: ['bad', 'Not paid'], 'high-deduction': ['bad', 'High deduction'], returned: ['info', 'Returned'], 'payment-only': ['warn', 'Payment without sale'],
    error: ['bad', 'Fix'], warn: ['warn', 'Check'], info: ['info', 'Note']
  };
  const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function chip(kind, text) {
    const c = CHIP[kind] || ['info', kind];
    return '<span class="chip ' + c[0] + '">' + (c[0] === 'ok' ? TICK : '') + esc(text || c[1]) + '</span>';
  }
  function bars(items, o) {
    o = o || {};
    const max = Math.max(1e-9, ...items.map((x) => Math.abs(x.value)));
    return '<div class="bars">' + items.map((x) => '<div class="bar"><span class="bl" title="' + esc(x.label) + '">' + esc(x.label) + '</span><span class="bt"><i class="' + (x.value < 0 ? 'neg' : '') + '" style="--w:' + (Math.abs(x.value) / max).toFixed(4) + '"></i><span class="bv">' + (o.fmt || G.short)(x.value) + '</span></span></div>').join('') + '</div>';
  }
  function tabs(list, active) {
    return '<div class="tabs" role="tablist">' + list.map((t) => '<button role="tab" data-tab="' + t.id + '" aria-selected="' + (t.id === active) + '" class="' + (t.id === active ? 'on' : '') + '">' + esc(t.label) + (t.cnt != null ? '<span class="cnt' + (t.bad ? ' bad' : '') + '">' + int(t.cnt) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0l-5 5m5-5l5 5M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function drop(id, title, hint, accept, sm) {
    return '<label class="drop' + (sm ? ' sm' : '') + '" id="' + id + '">' + UP + '<b>' + esc(title) + '</b><span>' + hint + '</span><input type="file" multiple' + (accept ? ' accept="' + accept + '"' : '') + ' aria-label="' + esc(title) + '"></label>';
  }
  function bindDrop(el, id, onFiles) {
    const z = $('#' + id, el);
    if (!z) return;
    const inp = $('input[type=file]', z);
    inp.onchange = () => { const f = [...inp.files]; inp.value = ''; if (f.length) onFiles(f); };
    z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('over'); const f = [...(e.dataTransfer.files || [])]; if (f.length) onFiles(f); });
  }
  async function readFiles(files, label) {
    busy(label || 'Reading ' + files.length + ' file' + (files.length > 1 ? 's' : '') + '…');
    await tick();
    try { return await G.ingest.readFiles(files); } finally { done(); }
  }
  function pager(key, total, size) {
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(S.page[key] || 0, pages - 1);
    S.page[key] = p;
    if (pages <= 1) return { from: 0, to: total, html: '' };
    return { from: p * size, to: Math.min(total, (p + 1) * size), html: '<div class="pager"><span>' + int(p * size + 1) + '–' + int(Math.min(total, (p + 1) * size)) + ' of ' + int(total) + '</span><button class="btn ghost sm" data-pg="' + key + '" data-d="-1"' + (p === 0 ? ' disabled' : '') + '>Previous</button><button class="btn ghost sm" data-pg="' + key + '" data-d="1"' + (p >= pages - 1 ? ' disabled' : '') + '>Next</button></div>' };
  }
  function bindPager(el) {
    $$('[data-pg]', el).forEach((b) => { b.onclick = () => { S.page[b.dataset.pg] = (S.page[b.dataset.pg] || 0) + Number(b.dataset.d); refresh(); }; });
  }
  function needRes(what) {
    return '<div class="empty"><p style="margin-bottom:14px">' + esc(what || 'This check uses your sales from the GSTR-1 step.') + ' Upload this period’s marketplace reports first, or load the sample seller.</p><div class="row" style="justify-content:center"><a class="btn" href="#upload">Upload reports</a><button class="btn ghost" data-sample>Load sample seller</button></div></div>';
  }
  function vhead(title, sub, actions) {
    return '<div class="vhead"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (actions ? '<div class="row">' + actions + '</div>' : '') + '</div>';
  }
  const posName = (c) => (c ? c + ' ' + (G.STATE_NAME[c] || '') : '—');

  /* ---------- routing ---------- */
  const VIEWS = {};
  let current = '';
  function view(name, def) { VIEWS[name] = def; }
  function go(name) {
    if (location.hash === '#' + name) show(name); else location.hash = name;
  }
  function route() {
    let h = decodeURIComponent(location.hash.slice(1));
    if (h === 'app') h = 'dashboard';
    if (VIEWS[h]) {
      document.body.dataset.mode = 'app';
      show(h);
      return;
    }
    document.body.dataset.mode = 'site';
    current = '';
    delete document.body.dataset.view;
    document.title = G.BRAND + ' GST reconciliation';
    const t = h && document.getElementById(h);
    if (t) requestAnimationFrame(() => t.scrollIntoView());
    else if (!h) window.scrollTo(0, 0);
  }
  function show(name, keep) {
    const v = VIEWS[name];
    const el = $('#view');
    const changed = current !== name;
    current = name;
    document.body.dataset.view = name;
    const y = window.scrollY;
    try {
      el.innerHTML = v.render();
      bindBizbar(el);
      $$('[data-sample]', el).forEach((b) => { if (!b.onclick) b.onclick = () => sampleGo(name === 'dashboard' ? 'dashboard' : 'gstr1'); });
      bindPager(el);
      if (v.bind) v.bind(el);
      fitFigures(el);
    } catch (e) {
      console.error(e);
      el.innerHTML = vhead('Something went wrong') + '<div class="note bad">' + esc(e.message) + '</div>';
    }
    document.title = v.title + ' · ' + G.BRAND;
    let sec = '', secNow = '';
    $$('.rail > *').forEach((a) => {
      if (a.tagName === 'H4') { sec = a.textContent; return; }
      const on = a.getAttribute('href') === '#' + name;
      a.classList.toggle('on', on);
      if (on) { a.setAttribute('aria-current', 'page'); secNow = sec; } else a.removeAttribute('aria-current');
    });
    const cr = $('#crumb'), cs = $('#crumbSec');
    if (cr) cr.textContent = v.title;
    if (cs) cs.textContent = secNow;
    nav(false);
    if (changed && !keep) { window.scrollTo(0, 0); el.focus({ preventScroll: true }); } else window.scrollTo(0, y);
  }
  function refresh() { if (current) show(current, true); }
  // shrink big figures that do not fit their box (long crore amounts on narrow screens)
  function fitFigures(el) {
    $$('.kpi b, .paper-foot b, .tile .tv, .herofig .big', el || document).forEach((b) => {
      b.style.fontSize = '';
      let fs = parseFloat(getComputedStyle(b).fontSize);
      let n = 0;
      while (b.scrollWidth > b.clientWidth + 1 && fs > 13 && n++ < 30) { fs -= 1; b.style.fontSize = fs + 'px'; }
    });
    // a part of a segmented bar too narrow for its share prints none (the legend, tooltip and table still give it)
    $$('.seg > span', el || document).forEach((sp) => {
      const b = sp.firstElementChild;
      if (!b) return;
      b.style.visibility = '';
      if (b.offsetWidth + 6 > sp.clientWidth) b.style.visibility = 'hidden';
    });
  }
  let rsz;
  window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => fitFigures(), 150); });
  function updateRail() {
    const b = $('[data-badge="gstr1"]');
    if (!b) return;
    const errs = S.res ? S.res.warnings.filter((w) => w.level === 'error').length : 0;
    b.textContent = errs ? String(errs) : '';
    b.className = 'badge' + (!errs && S.res ? ' ok' : '');
    if (errs) b.title = errs + ' to fix'; else if (S.res) b.title = 'Ready'; else b.removeAttribute('title');
  }
  // the sidebar is a drawer on narrow screens
  const wide = root.matchMedia ? root.matchMedia('(min-width: 901px)') : null;
  function nav(open) {
    const body = document.body, side = $('#side'), btn = $('.menu-btn'), main = $('#appMain'), scrim = $('.scrim');
    if (!side || !btn) return;
    if (open && wide && wide.matches) open = false;
    const was = body.classList.contains('nav-open');
    if (open === was) return;
    body.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (scrim) scrim.hidden = !open;
    if (main) main.inert = open;
    if (open) { const a = $('.rail a.on', side) || $('.rail a', side); if (a) a.focus(); }
    else if (side.contains(document.activeElement)) btn.focus();
  }
  function sampleGo(to) {
    busy('Loading the sample seller…');
    setTimeout(() => { loadSample(); done(); go(to); }, 30);
  }

  function init() {
    dlCap();
    window.addEventListener('hashchange', route);
    $$('[data-sample-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); sampleGo('dashboard'); }));
    const mb = $('.menu-btn');
    if (mb) mb.addEventListener('click', () => nav(!document.body.classList.contains('nav-open')));
    $$('[data-nav-close]').forEach((b) => b.addEventListener('click', () => nav(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) nav(false); });
    if (wide) { const f = () => { if (wide.matches) nav(false); }; if (wide.addEventListener) wide.addEventListener('change', f); else if (wide.addListener) wide.addListener(f); }
    updateRail();
    route();
    fitFigures();
  }

  Object.assign(UI, {
    save, saveBook, book, copy, toast, busy, done, tick, modal, ask,
    profile, saveProfiles, newProfile, defaultPeriod, editBusiness, rebuild, ensureBuilt, sellerGstins, loadSample, costsKey,
    bizbar, periodLabel, nm, taxOf, kpis, tbl, chip, bars, tabs, drop, bindDrop, readFiles, pager, needRes, vhead, posName,
    view, go, route, refresh, updateRail, init, TICK, money, amt, sampleGo, fitFigures, current: () => current
  });
  document.addEventListener('DOMContentLoaded', init);
})(window);
