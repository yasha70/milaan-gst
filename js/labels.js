/* Milaan GST — shipping label cropper: crop marketplace label PDFs to thermal-printer size, in the browser. */
(function (root) {
  'use strict';
  const G = root.GST;
  const UI = G.ui, S = G.state;
  const { esc, int } = G;
  const { $, $$, drop, bindDrop, vhead, toast, refresh } = UI;

  // crop boxes as fractions of the page as you see it (top-left origin)
  const PRESETS = {
    meesho: { name: 'Meesho', rect: { x: 0.02, y: 0.015, w: 0.96, h: 0.44 } },
    flipkart: { name: 'Flipkart', rect: { x: 0.28, y: 0.02, w: 0.44, h: 0.43 } },
    amazon: { name: 'Amazon', rect: { x: 0.03, y: 0.02, w: 0.94, h: 0.47 } },
    other: { name: 'Other / whole page', rect: { x: 0, y: 0, w: 1, h: 1 } }
  };
  const SIZES = { '4x6': [288, 432, '4 × 6 in (thermal)'], '100x150': [283.46, 425.2, '100 × 150 mm (thermal)'], a6: [297.64, 419.53, 'A6'], crop: [0, 0, 'Same as the crop box'] };
  const L = (S.labels = Object.assign({ files: [], preset: 'meesho', size: '4x6', pages: 'all', rotate: true, invoice: false, fi: 0, pi: 0 }, G.store.get('labelOpt', {}), { files: [], fi: 0, pi: 0 }));
  L.rects = G.store.get('labelRects', {});
  const saveOpt = () => G.store.set('labelOpt', { preset: L.preset, size: L.size, pages: L.pages, rotate: L.rotate, invoice: L.invoice });
  const rectOf = () => Object.assign({}, L.rects[L.preset] || PRESETS[L.preset].rect);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function invoiceRect(r) {
    const below = { x: 0, y: r.y + r.h, w: 1, h: 1 - r.y - r.h }, above = { x: 0, y: 0, w: 1, h: r.y };
    const best = below.h >= above.h ? below : above;
    return best.h > 0.05 ? best : null;
  }

  /* ---------- reading ---------- */
  const docs = new Map();
  async function pdfDoc(i) {
    const f = L.files[i];
    if (!f) return null;
    if (!docs.has(f)) {
      const lib = await G.loadScript('pdfjs');
      docs.set(f, lib.getDocument({ data: f.bytes.slice(), isEvalSupported: false }).promise);
    }
    return docs.get(f);
  }
  async function addFiles(list) {
    const pdfs = list.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) { toast('Choose PDF label files', true); return; }
    UI.busy('Opening ' + pdfs.length + ' PDF' + (pdfs.length > 1 ? 's' : '') + '…');
    try {
      for (const f of pdfs) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const item = { name: f.name, bytes, pages: 0 };
        L.files.push(item);
        try { const d = await pdfDoc(L.files.length - 1); item.pages = d.numPages; } catch (e) { L.files.pop(); toast(f.name + ': ' + (e.message || 'not a readable PDF'), true); }
      }
    } finally { UI.done(); }
    refresh();
  }
  // a three-page sample so the tool can be tried without real labels
  async function sampleFile() {
    const PL = await G.loadScript('pdflib');
    const doc = await PL.PDFDocument.create();
    const f = await doc.embedFont(PL.StandardFonts.Helvetica), b = await doc.embedFont(PL.StandardFonts.HelveticaBold);
    const people = [['Asha Verma', 'Flat 12, Lake Road', 'Pune, Maharashtra 411001', 'KUR-COT-BLU-M  x1'], ['Rahul Nair', '44 MG Road', 'Kochi, Kerala 682011', 'TSH-RN-BLK-L  x2'], ['Fatima Khan', 'B-7 Civil Lines', 'Jaipur, Rajasthan 302006', 'BED-DBL-FLR  x1']];
    const R = G.rng(7);
    people.forEach((p, i) => {
      const pg = doc.addPage([595.28, 841.89]);
      const top = 841.89 - 18;
      pg.drawRectangle({ x: 22, y: top - 360, width: 551, height: 360, borderWidth: 1.5, borderColor: PL.rgb(0, 0, 0) });
      pg.drawText('SAMPLE LABEL ' + (i + 1) + ' of 3  -  not a real shipment', { x: 34, y: top - 24, size: 10, font: f });
      pg.drawText('Deliver to:', { x: 34, y: top - 56, size: 11, font: b });
      p.slice(0, 3).forEach((t, k) => pg.drawText(t, { x: 34, y: top - 76 - k * 17, size: 13, font: k ? f : b }));
      pg.drawText('COD: Rs. ' + (399 + i * 150), { x: 380, y: top - 56, size: 16, font: b });
      pg.drawText('Sample Express', { x: 380, y: top - 80, size: 12, font: f });
      let x = 60;
      for (let k = 0; k < 70; k++) { const w = 1 + Math.floor(R() * 3); pg.drawRectangle({ x, y: top - 270, width: w, height: 90, color: PL.rgb(0, 0, 0) }); x += w + 1 + Math.floor(R() * 3); }
      pg.drawText('AWB SX' + (8800120 + i * 37), { x: 200, y: top - 290, size: 12, font: b });
      pg.drawText('Product: ' + p[3], { x: 34, y: top - 330, size: 11, font: f });
      pg.drawText('Return to: Sample Traders, Pune 411014', { x: 34, y: top - 348, size: 9, font: f });
      pg.drawText('TAX INVOICE (sample)', { x: 34, y: top - 400, size: 14, font: b });
      ['Invoice no: SMP/26-27/' + (101 + i), 'Sold by: Sample Traders, GSTIN ' + G.sample.SELLER.gstin, 'Bill to: ' + p[0] + ', ' + p[2], 'Item: ' + p[3] + '   Taxable value Rs. ' + (380 + i * 143) + '   GST 5%'].forEach((t, k) => pg.drawText(t, { x: 34, y: top - 428 - k * 18, size: 10.5, font: f }));
      pg.drawLine({ start: { x: 22, y: top - 372 }, end: { x: 573, y: top - 372 }, thickness: 0.6, dashArray: [4, 3] });
    });
    const bytes = await doc.save();
    return { name: 'sample_labels.pdf', bytes: new Uint8Array(bytes), pages: 3 };
  }

  /* ---------- cropping ---------- */
  async function place(PL, out, page, fr) {
    const box = page.getCropBox ? page.getCropBox() : page.getMediaBox();
    const rot = (((page.getRotation().angle || 0) % 360) + 360) % 360;
    const W = box.width, H = box.height;
    const dW = rot % 180 ? H : W, dH = rot % 180 ? W : H;
    const dx0 = fr.x * dW, dx1 = (fr.x + fr.w) * dW, dy0 = fr.y * dH, dy1 = (fr.y + fr.h) * dH;
    let l, r, b, t;
    if (rot === 0) { l = dx0; r = dx1; t = H - dy0; b = H - dy1; }
    else if (rot === 90) { l = dy0; r = dy1; b = dx0; t = dx1; }
    else if (rot === 180) { l = W - dx1; r = W - dx0; b = dy0; t = dy1; }
    else { l = W - dy1; r = W - dy0; b = H - dx1; t = H - dx0; }
    const emb = await out.embedPage(page, { left: box.x + l, right: box.x + r, bottom: box.y + b, top: box.y + t });
    const bw = r - l, bh = t - b;
    const cw = rot % 180 ? bh : bw, ch = rot % 180 ? bw : bh;
    let [OW, OH] = SIZES[L.size];
    let extra = 0;
    if (!OW) { OW = cw; OH = ch; } else if (L.rotate && (cw > ch) !== (OW > OH)) extra = 90;
    const turn = (rot + extra) % 360;
    const dispW = extra ? ch : cw, dispH = extra ? cw : ch;
    const m = SIZES[L.size][0] ? 6 : 0;
    const s = Math.min((OW - 2 * m) / dispW, (OH - 2 * m) / dispH);
    const w = bw * s, h = bh * s;
    const ox = (OW - dispW * s) / 2, oy = (OH - dispH * s) / 2;
    const pos = turn === 0 ? [ox, oy] : turn === 90 ? [ox, oy + w] : turn === 180 ? [ox + w, oy + h] : [ox + h, oy];
    const p = out.addPage([OW, OH]);
    p.drawPage(emb, { x: pos[0], y: pos[1], xScale: s, yScale: s, rotate: PL.degrees(-turn) });
  }
  async function crop() {
    if (!L.files.length) return;
    UI.busy('Cropping labels…');
    await UI.tick();
    try {
      const PL = await G.loadScript('pdflib');
      const out = await PL.PDFDocument.create();
      const rect = rectOf();
      const inv = L.invoice ? invoiceRect(rect) : null;
      let n = 0;
      for (const f of L.files) {
        const src = await PL.PDFDocument.load(f.bytes, { ignoreEncryption: true });
        const count = src.getPageCount();
        for (let i = 0; i < count; i++) {
          if ((L.pages === 'odd' && i % 2) || (L.pages === 'even' && !(i % 2))) continue;
          const page = src.getPage(i);
          await place(PL, out, page, rect); n++;
          if (inv) await place(PL, out, page, inv);
        }
      }
      if (!n) { UI.done(); toast('No pages match the page choice', true); return; }
      out.setTitle('Cropped labels');
      const bytes = await out.save();
      UI.done();
      UI.save('labels_' + L.preset + '_' + G.isoDate(G.todayLocal()) + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
      toast(n + ' label' + (n === 1 ? '' : 's') + ' ready');
    } catch (e) { UI.done(); console.error(e); toast('Could not crop: ' + (e.message || e), true); }
  }

  /* ---------- preview with a draggable crop box ---------- */
  let renderTask = null;
  async function drawPreview(el) {
    const cv = $('#lblCanvas', el);
    if (!cv) return;
    try {
      const d = await pdfDoc(L.fi);
      if (!d) return;
      L.pi = clamp(L.pi, 0, d.numPages - 1);
      const page = await d.getPage(L.pi + 1);
      const v1 = page.getViewport({ scale: 1 });
      const want = Math.min(900, Math.max(320, (cv.parentElement.parentElement.clientWidth || 600)));
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      const vp = page.getViewport({ scale: (want / v1.width) * dpr });
      cv.width = vp.width; cv.height = vp.height;
      cv.style.width = want + 'px';
      if (renderTask) { try { renderTask.cancel(); } catch (e) { /* ignore */ } }
      renderTask = page.render({ canvasContext: cv.getContext('2d'), viewport: vp });
      await renderTask.promise;
      const info = $('#lblPg', el);
      if (info) info.textContent = 'Page ' + (L.pi + 1) + ' of ' + d.numPages;
    } catch (e) { if (e && e.name !== 'RenderingCancelledException') toast('Preview failed: ' + (e.message || e), true); }
  }
  function placeBox(el) {
    const r = rectOf();
    const b = $('#lblBox', el);
    if (!b) return;
    Object.assign(b.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    const iv = $('#lblInv', el);
    if (iv) {
      const ir = L.invoice ? invoiceRect(r) : null;
      iv.hidden = !ir;
      if (ir) Object.assign(iv.style, { left: ir.x * 100 + '%', top: ir.y * 100 + '%', width: ir.w * 100 + '%', height: ir.h * 100 + '%' });
    }
    $$('[data-rk]', el).forEach((i) => { if (document.activeElement !== i) i.value = (r[i.dataset.rk] * 100).toFixed(1); });
  }
  function setRect(r, el, persist) {
    r.w = clamp(r.w, 0.03, 1); r.h = clamp(r.h, 0.03, 1);
    r.x = clamp(r.x, 0, 1 - r.w); r.y = clamp(r.y, 0, 1 - r.h);
    L.rects[L.preset] = r;
    placeBox(el);
    if (persist) G.store.set('labelRects', L.rects);
  }
  function bindBox(el) {
    const wrap = $('#lblWrap', el), box = $('#lblBox', el);
    if (!wrap || !box) return;
    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const rr = wrap.getBoundingClientRect();
      drag = { h: (e.target.dataset && e.target.dataset.h) || 'move', sx: e.clientX, sy: e.clientY, st: rectOf(), W: rr.width, H: rr.height };
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.sx) / drag.W, dy = (e.clientY - drag.sy) / drag.H;
      let { x, y, w, h } = drag.st;
      if (drag.h === 'move') { x += dx; y += dy; } else {
        if (drag.h.includes('w')) { const nx = clamp(x + dx, 0, x + w - 0.03); w += x - nx; x = nx; }
        if (drag.h.includes('e')) w = clamp(w + dx, 0.03, 1 - x);
        if (drag.h.includes('n')) { const ny = clamp(y + dy, 0, y + h - 0.03); h += y - ny; y = ny; }
        if (drag.h.includes('s')) h = clamp(h + dy, 0.03, 1 - y);
      }
      setRect({ x, y, w, h }, el, false);
    });
    const end = () => { if (drag) { drag = null; G.store.set('labelRects', L.rects); } };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      e.preventDefault();
      const r = rectOf(), st = 0.005;
      if (e.shiftKey) { r.w += k[0] * st; r.h += k[1] * st; } else { r.x += k[0] * st; r.y += k[1] * st; }
      setRect(r, el, true);
    });
  }

  UI.view('labels', {
    title: 'Label cropper',
    render() {
      let h = vhead('Shipping label cropper', 'Crop Meesho, Flipkart and Amazon label PDFs to 4 × 6 inch thermal labels. Merge many files into one print-ready PDF. Labels stay sharp because pages are cropped, not photographed.');
      h += drop('lz', L.files.length ? 'Add more label PDFs' : 'Drop label PDFs here', 'Download the labels from the seller panel as usual and drop them here. Several files are merged in order.', '.pdf,application/pdf', !!L.files.length);
      if (!L.files.length) {
        h += '<div class="note sample" style="margin-top:14px"><span>No labels to hand? Try it on a three-page sample label file.</span><button class="btn sm" data-lsample>Load sample labels</button></div>';
        h += '<div class="panel soft" style="margin-top:22px"><h3>How it works</h3><ol class="steps" style="margin-top:8px"><li>Pick the marketplace; the crop box starts where its label usually sits.</li><li>Drag the box or its corners to fit your label once. It is remembered for next time.</li><li>Choose the label size and press Crop. Print the PDF at 100% scale on your thermal printer.</li></ol></div>';
        return h;
      }
      const total = L.files.reduce((a, f) => a + f.pages, 0);
      const r = rectOf();
      h += '<div class="labels-layout block"><div>' +
        '<div class="row" style="justify-content:space-between;margin-bottom:10px"><div class="row" style="gap:8px"><label class="sr" for="lFile">File</label><select id="lFile">' + L.files.map((f, i) => '<option value="' + i + '"' + (i === L.fi ? ' selected' : '') + '>' + esc(f.name) + ' (' + f.pages + ')</option>').join('') + '</select></div>' +
        '<div class="pager" style="margin:0"><span id="lblPg"></span><button class="btn ghost sm" data-lpg="-1">Previous</button><button class="btn ghost sm" data-lpg="1">Next</button></div></div>' +
        '<div class="crop-wrap" id="lblWrap"><canvas id="lblCanvas" aria-label="Preview of the label page"></canvas><div class="crop-box" id="lblInv" hidden style="border-style:dashed;border-color:#1b66d2;background:rgba(27,102,210,.08);pointer-events:none"></div>' +
        '<div class="crop-box" id="lblBox" tabindex="0" role="slider" aria-label="Crop box. Arrow keys move it, Shift with arrows resizes it." aria-valuetext="Crop box"><i class="nw" data-h="nw"></i><i class="ne" data-h="ne"></i><i class="sw" data-h="sw"></i><i class="se" data-h="se"></i></div></div>' +
        '<p class="more">Red box: the label. ' + (L.invoice ? 'Blue dashed box: the invoice, added as its own page.' : '') + '</p></div>';
      h += '<div class="panel"><h3>Settings</h3><div class="form" style="grid-template-columns:1fr;margin-top:10px">' +
        '<label class="field"><span>Marketplace layout</span><select id="lPre">' + Object.entries(PRESETS).map(([k, p]) => '<option value="' + k + '"' + (k === L.preset ? ' selected' : '') + '>' + p.name + '</option>').join('') + '</select></label>' +
        '<label class="field"><span>Label size</span><select id="lSize">' + Object.entries(SIZES).map(([k, s]) => '<option value="' + k + '"' + (k === L.size ? ' selected' : '') + '>' + s[2] + '</option>').join('') + '</select></label>' +
        '<label class="field"><span>Pages</span><select id="lPages"><option value="all"' + (L.pages === 'all' ? ' selected' : '') + '>Every page</option><option value="odd"' + (L.pages === 'odd' ? ' selected' : '') + '>Odd pages (1, 3, 5…)</option><option value="even"' + (L.pages === 'even' ? ' selected' : '') + '>Even pages (2, 4, 6…)</option></select></label>' +
        '<label class="check"><input type="checkbox" id="lRot"' + (L.rotate ? ' checked' : '') + '> Turn sideways labels to fill the page</label>' +
        '<label class="check"><input type="checkbox" id="lInv"' + (L.invoice ? ' checked' : '') + '> Keep the invoice as a separate page</label>' +
        '<div><span class="small" style="font-weight:600">Crop box, % of the page</span><div class="grid2" style="margin-top:6px;gap:8px">' + [['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']].map(([k, lb]) => '<label class="field"><span class="small">' + lb + '</span><input inputmode="decimal" data-rk="' + k + '" value="' + (r[k] * 100).toFixed(1) + '"></label>').join('') + '</div></div>' +
        '<button class="link" data-lreset>Reset the box for ' + esc(PRESETS[L.preset].name) + '</button>' +
        '</div><div style="margin-top:18px;display:grid;gap:10px"><button class="btn" data-lcrop>Crop ' + int(L.pages === 'all' ? total : L.files.reduce((a, f) => a + (L.pages === 'odd' ? Math.ceil(f.pages / 2) : Math.floor(f.pages / 2)), 0)) + ' labels</button><button class="link bad" data-lclear>Remove all files</button></div></div></div>';
      return h;
    },
    bind(el) {
      bindDrop(el, 'lz', addFiles);
      const sb = $('[data-lsample]', el);
      if (sb) sb.onclick = async () => { UI.busy('Making sample labels…'); try { const f = await sampleFile(); L.files.push(f); L.preset = 'meesho'; } catch (e) { toast('Could not make the sample: ' + e.message, true); } UI.done(); refresh(); };
      if (!L.files.length) return;
      placeBox(el);
      bindBox(el);
      drawPreview(el);
      const on = (id, ev, fn) => { const x = $('#' + id, el); if (x) x.addEventListener(ev, () => fn(x)); };
      on('lFile', 'change', (x) => { L.fi = Number(x.value); L.pi = 0; refresh(); });
      on('lPre', 'change', (x) => { L.preset = x.value; saveOpt(); refresh(); });
      on('lSize', 'change', (x) => { L.size = x.value; saveOpt(); });
      on('lPages', 'change', (x) => { L.pages = x.value; saveOpt(); refresh(); });
      on('lRot', 'change', (x) => { L.rotate = x.checked; saveOpt(); });
      on('lInv', 'change', (x) => { L.invoice = x.checked; saveOpt(); refresh(); });
      $$('[data-lpg]', el).forEach((b) => { b.onclick = () => { L.pi += Number(b.dataset.lpg); const f = L.files[L.fi]; L.pi = clamp(L.pi, 0, (f ? f.pages : 1) - 1); drawPreview(el); }; });
      $$('[data-rk]', el).forEach((i) => { i.onchange = () => { const r = rectOf(); r[i.dataset.rk] = clamp((parseFloat(i.value) || 0) / 100, 0, 1); setRect(r, el, true); }; });
      const rs = $('[data-lreset]', el);
      if (rs) rs.onclick = () => { delete L.rects[L.preset]; G.store.set('labelRects', L.rects); placeBox(el); };
      const cb = $('[data-lcrop]', el);
      if (cb) cb.onclick = crop;
      const cl = $('[data-lclear]', el);
      if (cl) cl.onclick = () => { L.files = []; docs.clear(); L.fi = 0; L.pi = 0; refresh(); };
    }
  });
})(window);
