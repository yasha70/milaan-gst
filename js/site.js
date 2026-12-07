/* Milaan GST — site settings published from the admin panel (config/site.json):
   notice bar, due-date extensions, plans, FAQ, marketplace cards and contact link.
   Everything is checked and trimmed before use; without the file the built-in content stays. */
(function (root) {
  'use strict';
  const G = root.GST;
  const { esc } = G;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  const FORMS = ['GSTR-1', 'GSTR-1 (QRMP)', 'IFF', 'GSTR-3B', 'GSTR-3B (QRMP)', 'PMT-06', 'GSTR-9 / 9C'];
  const T = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
  // links may go to another https site, a part of this site (#pricing) or an email address
  const href = (h) => { h = T(h, 300); return /^https:\/\/[^\s"'<>]+$/i.test(h) || /^#[A-Za-z0-9_-]*$/.test(h) || /^mailto:[^\s"'<>@]+@[^\s"'<>@]+$/i.test(h) ? h : ''; };
  const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  const ym = (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || '')) ? String(v) : '');
  const SAFE_LOGO = /^assets\/logos\/[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/;
  const PREVIEW_IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const arr = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []);

  function clean(c) {
    c = c && typeof c === 'object' ? c : {};
    const out = { version: 1 };
    const a = c.announcement || {};
    out.announcement = { on: !!a.on, text: T(a.text, 220), link: href(a.link), linkText: T(a.linkText, 40), tone: ['info', 'warn', 'ok'].includes(a.tone) ? a.tone : 'info', from: ymd(a.from), to: ymd(a.to) };
    out.dueDates = arr(c.dueDates, 100).map((d) => ({
      form: FORMS.includes(d && d.form) ? d.form : '', period: ym(d && d.period), date: ymd(d && d.date),
      states: Array.isArray(d && d.states) ? d.states.map((s) => T(s, 2)).filter((s) => /^\d{2}$/.test(s)).slice(0, 40) : [],
      note: T(d && d.note, 200)
    })).filter((d) => d.form && d.period && d.date);
    out.plans = Array.isArray(c.plans) && c.plans.length ? arr(c.plans, 4).map((p) => ({
      name: T(p && p.name, 40), tag: T(p && p.tag, 24), price: T(p && p.price, 24), period: T(p && p.period, 30),
      features: arr(p && p.features, 10).map((f) => T(f, 120)).filter(Boolean), button: T(p && p.button, 30), link: href(p && p.link),
      status: p && p.status === 'soon' ? 'soon' : 'live', note: T(p && p.note, 160), pick: !!(p && p.pick)
    })).filter((p) => p.name) : null;
    if (out.plans && !out.plans.length) out.plans = null;
    out.markets = {};
    const mk = c.markets && typeof c.markets === 'object' ? c.markets : {};
    for (const id of Object.keys(mk).slice(0, 80)) {
      if (!/^[a-z0-9]{1,24}$/.test(id)) continue;
      const x = mk[id] || {};
      const o = {};
      if (x.hide) o.hide = true;
      if (Number.isFinite(+x.order) && x.order !== '' && x.order != null) o.order = Math.max(0, Math.min(999, Math.round(+x.order)));
      if (x.tag) o.tag = T(x.tag, 14);
      if (x.note) o.note = T(x.note, 240);
      if (x.logo && SAFE_LOGO.test(x.logo)) o.logo = x.logo;
      if (Object.keys(o).length) out.markets[id] = o;
    }
    out.extraMarkets = arr(c.extraMarkets, 20).map((x) => ({
      id: T(x && x.id, 24).toLowerCase().replace(/[^a-z0-9]/g, ''), name: T(x && x.name, 40), eco: !(x && x.eco === false),
      report: T(x && x.report, 60), path: arr(x && x.path, 6).map((s) => T(s, 40)).filter(Boolean), steps: T(x && x.steps, 300),
      bg: /^#[0-9a-f]{6}$/i.test((x && x.bg) || '') ? x.bg : '#475467', mark: T(x && x.mark, 2)
    })).filter((x) => x.id && x.name);
    out.faq = Array.isArray(c.faq) && c.faq.length ? arr(c.faq, 30).map((f) => ({ q: T(f && f.q, 160), a: T(f && f.a, 1200) })).filter((f) => f.q && f.a) : null;
    if (out.faq && !out.faq.length) out.faq = null;
    const ct = c.contact || {};
    out.contact = { whatsapp: String(ct.whatsapp || '').replace(/\D/g, '').slice(0, 15), link: href(ct.link), linkText: T(ct.linkText, 30) };
    if (out.contact.whatsapp.length < 10) out.contact.whatsapp = '';
    out.updated = T(c.updated, 40);
    return out;
  }

  /* ---------- due-date extensions ---------- */
  // form as shown in the due-date list; period = the month the return is for (for quarterly returns,
  // the last month of the quarter; for GSTR-9, March of the financial year)
  function dueOverride(form, y, m, gstin, freq) {
    const list = (G.cfg && G.cfg.dueDates) || [];
    if (!list.length) return null;
    const f = String(form || '').replace(/\s*\(optional\)$/, '');
    const per = y + '-' + String(m).padStart(2, '0');
    const st = String(gstin || '').slice(0, 2);
    for (const d of list) {
      if (d.form !== f || d.period !== per) continue;
      if (d.states.length && !d.states.includes(st)) continue;
      const [yy, mm, dd] = d.date.split('-').map(Number);
      return { y: yy, m: mm, d: dd, note: d.note };
    }
    return null;
  }

  /* ---------- notice bar ---------- */
  function today() { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function renderNotice() {
    const old = $('#annc'); if (old) old.remove();
    const a = G.cfg.announcement;
    if (!a || !a.on || !a.text) return;
    const t = today();
    if ((a.from && t < a.from) || (a.to && t > a.to)) return;
    const key = 'annc-' + hash(a.text + a.link);
    if (G.store.get(key, false)) return;
    const el = document.createElement('div');
    el.id = 'annc'; el.className = 'annc ' + a.tone; el.setAttribute('role', 'status');
    el.innerHTML = '<div class="in"><p>' + esc(a.text) + (a.link ? ' <a href="' + esc(a.link) + '"' + (/^https:/.test(a.link) ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(a.linkText || 'Read more') + '</a>' : '') + '</p><button type="button" aria-label="Dismiss this notice">×</button></div>';
    $('button', el).onclick = () => { G.store.set(key, true); el.remove(); };
    document.body.insertBefore(el, document.body.firstChild);
  }

  /* ---------- landing page ---------- */
  function renderPlatforms() {
    const grid = $('#platforms .plat-grid');
    if (!grid || !G.markets) return;
    grid.classList.add('logos');
    grid.innerHTML = G.markets.list().map((m) => '<a class="pcard" href="#upload" data-mkt-open="' + esc(m.id) + '">' + G.markets.badge(m) +
      '<span><b>' + esc(m.name) + (m.tag ? '<em class="mtag">' + esc(m.tag) + '</em>' : '') + '</b><span>' + esc(m.short) + '</span>' + (m.auto ? '<i class="auto-tag">Read automatically</i>' : '') + '</span></a>').join('');
    $$('[data-mkt-open]', grid).forEach((a) => a.addEventListener('click', () => G.store.set('openMarket', a.dataset.mktOpen)));
  }
  function plansHtml(where) {
    const list = G.cfg.plans;
    if (!list) return '';
    return list.map((p) => '<div class="plan' + (p.pick ? ' pick' : '') + '">' + (p.tag ? '<span class="tag' + (p.status === 'soon' ? ' soon-tag' : '') + '">' + esc(p.tag) + '</span>' : '') +
      '<h3>' + esc(p.name) + '</h3>' + (p.price ? '<div class="price">' + esc(p.price) + (p.period ? ' <small>' + esc(p.period) + '</small>' : '') + '</div>' : '<div class="price tbd">Not priced yet</div>') +
      (p.features.length ? '<ul>' + p.features.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
      (p.status === 'live' && p.button ? '<a class="btn" href="' + esc(p.link || '#upload') + '"' + (/^https:/.test(p.link) ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(p.button) + '</a>' : '') +
      (p.note ? '<p class="soon">' + esc(p.note) + '</p>' : '') + '</div>').join('');
  }
  function renderPlans() {
    const box = $('#pricing .plans');
    if (box && G.cfg.plans) box.innerHTML = plansHtml('site');
  }
  function renderFaq() {
    const box = $('#faq .faq');
    const list = G.cfg.faq;
    if (!box || !list) return;
    const qa = (f) => '<details class="qa"><summary>' + esc(f.q) + '</summary><p>' + esc(f.a) + '</p></details>';
    const half = Math.ceil(list.length / 2);
    box.innerHTML = '<div>' + list.slice(0, half).map(qa).join('') + '</div><div>' + list.slice(half).map(qa).join('') + '</div>';
  }
  function renderContact() {
    $$('[data-contact]').forEach((x) => x.remove());
    const c = G.cfg.contact || {};
    const nav = $('.foot nav');
    if (!nav) return;
    const add = (h, t) => { const a = document.createElement('a'); a.href = h; a.textContent = t; a.dataset.contact = '1'; if (/^https:/.test(h)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } nav.appendChild(a); };
    if (c.whatsapp) add('https://wa.me/' + c.whatsapp, 'WhatsApp us');
    if (c.link) add(c.link, c.linkText || 'Contact');
  }

  function previewBar() {
    const el = document.createElement('div');
    el.className = 'annc warn'; el.id = 'pvbar';
    el.innerHTML = '<div class="in"><p><b>Preview.</b> You are seeing changes from the admin panel that are not published yet.</p><a class="btn sm ghost" href="' + esc(location.pathname) + '">Exit preview</a></div>';
    document.body.insertBefore(el, document.body.firstChild);
  }
  function apply(c, preview) {
    G.cfg = clean(c);
    if (G.markets) G.markets.addCustom();
    renderNotice(); renderPlatforms(); renderPlans(); renderFaq(); renderContact();
    if (preview) previewBar();
    if (G.ui && G.ui.current && G.ui.current()) G.ui.refresh();
  }
  async function load() {
    const preview = /(^|[?&])preview=1(&|$)/.test(location.search.slice(1));
    if (preview) {
      const d = G.store.get('cfgPreview', null);
      if (d) {
        // logos chosen in the admin panel but not published yet
        const pl = await G.kv.get('cfgPreviewLogos').catch(() => null);
        G.previewLogos = {};
        if (pl && typeof pl === 'object') for (const id of Object.keys(pl)) if (/^[a-z0-9]{1,24}$/.test(id) && PREVIEW_IMG.test(String(pl[id]))) G.previewLogos[id] = pl[id];
        apply(d, true);
        return;
      }
    }
    try {
      const r = await fetch('config/site.json', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      apply(await r.json(), false);
    } catch (e) {
      apply({}, false);
    }
  }

  G.cfg = clean({});
  G.site = { clean, href, dueOverride, plansHtml, load, FORMS, SAFE_LOGO, PREVIEW_IMG };
  // the admin page loads this file for its checks only
  if (document.body && document.body.dataset.mode === 'admin') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})(window);
