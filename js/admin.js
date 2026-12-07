/* Milaan GST — admin panel for the site owner.
   Edits config/site.json (notice bar, marketplaces and their logos, plans, FAQ, contact links and
   due-date extensions) and publishes it to the GitHub repository that serves the website, with a
   fine-grained access token the owner pastes in. The token is kept in this tab's memory only and is
   sent nowhere but api.github.com. Unpublished changes are saved in this browser as a draft. */
(function (root) {
  'use strict';
  const G = root.GST;
  const esc = G.esc;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  // GitHub Pages cannot send frame headers, so the panel refuses to work inside a frame
  if (root.top !== root.self) { document.body.textContent = 'Open the admin panel in its own tab.'; return; }

  const API = 'https://api.github.com';
  const CFG_PATH = 'config/site.json';
  const LOGO_MAX = 200 * 1024;
  const KEYS = ['announcement', 'dueDates', 'plans', 'markets', 'extraMarkets', 'faq', 'contact'];
  const GROUP = { announcement: 'announcement', dueDates: 'dueDates', plans: 'plans', markets: 'markets', extraMarkets: 'markets', faq: 'faq', contact: 'contact' };
  const SEC = {
    overview: 'Overview', notice: 'Notice bar', marketplaces: 'Marketplaces', plans: 'Plans and pricing',
    faq: 'FAQ', contact: 'Contact', 'due-dates': 'Due-date extensions', publish: 'Publish and backup'
  };
  const SEC_OF = { announcement: 'notice', markets: 'marketplaces', plans: 'plans', faq: 'faq', contact: 'contact', dueDates: 'due-dates' };
  const GROUP_NAME = { announcement: 'Notice bar', markets: 'Marketplaces', plans: 'Plans and pricing', faq: 'FAQ', contact: 'Contact', dueDates: 'Due-date extensions' };

  const A = {
    pub: null,        // the published settings the draft is based on
    pubSha: '',       // their file's sha on GitHub, once connected
    draft: null,      // the settings being edited
    logos: {},        // logos chosen but not uploaded yet: id -> { path, data, up }
    recent: {},       // logos published in this tab, shown from memory until GitHub Pages serves them
    builtin: { plans: null, faq: null },
    gh: null,         // { owner, repo, branch, login, push }
    sec: 'overview',
    last: null,       // the last publish: { at, url }
    build: ''
  };
  let token = '';     // never written anywhere
  let logoFor = '';

  /* ---------------- helpers ---------------- */
  const clone = (o) => JSON.parse(JSON.stringify(o == null ? null : o));
  const clean = (c) => G.site.clean(c);
  const okLink = (h) => !!G.site.href(h);
  const pad = (n) => String(n).padStart(2, '0');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) {
      const k = ks[i];
      if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {};
      o = o[k];
    }
    o[ks[ks.length - 1]] = val;
  }
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  function timeText(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.getDate() + ' ' + G.MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* ---------------- toast, busy, dialogs ---------------- */
  function toast(msg, bad) {
    const box = $('#toast');
    const d = document.createElement('div');
    if (bad) d.className = 'bad';
    d.setAttribute('role', 'status');
    d.textContent = msg;
    box.appendChild(d);
    setTimeout(() => d.remove(), bad ? 7000 : 3600);
  }
  let busyEl = null;
  function busy(msg) {
    if (!busyEl) { busyEl = document.createElement('div'); busyEl.className = 'busy'; busyEl.innerHTML = '<div role="status"></div>'; document.body.appendChild(busyEl); }
    busyEl.firstChild.textContent = msg || 'Working…';
  }
  function done() { if (busyEl) { busyEl.remove(); busyEl = null; } }
  let closeModal = null;
  function modal(html, bind, onClose) {
    if (closeModal) closeModal();
    const m = $('#modal');
    m.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-labelledby="mh">' + html + '</div>';
    m.hidden = false;
    const prev = document.activeElement;
    const close = () => {
      if (closeModal !== close) return;
      closeModal = null;
      m.hidden = true; m.innerHTML = '';
      document.removeEventListener('keydown', onKey);
      if (onClose) onClose();
      if (prev && prev.focus && document.contains(prev)) prev.focus();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeModal = close;
    document.addEventListener('keydown', onKey);
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); };
    if (bind) bind(m.firstChild, close);
    const f = m.querySelector('input,select,textarea') || m.querySelector('[data-yes]') || m.querySelector('button');
    if (f) f.focus();
    return close;
  }
  function ask(title, text, yes, danger) {
    return new Promise((res) => {
      let ok = false;
      modal('<h3 id="mh">' + esc(title) + '</h3><p>' + esc(text) + '</p><div class="row end"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn' + (danger ? ' danger' : '') + '" type="button" data-yes>' + esc(yes) + '</button></div>',
        (box, close) => { $('[data-yes]', box).onclick = () => { ok = true; close(); }; }, () => res(ok));
      // for something that cannot be undone, Enter should not confirm it by accident
      if (danger) { const c = $('#modal [data-close]'); if (c) c.focus(); }
    });
  }

  /* ---------------- draft ---------------- */
  function save() {
    G.store.set('adm-draft', { cfg: A.draft, base: A.pub });
    status();
  }
  function saveLogos() { return G.kv.set('adm-logos', A.logos); }
  // move the draft onto newer published settings, keeping the sections the owner changed
  function rebase(fresh) {
    const d = clean(A.draft), b = clean(A.pub || fresh);
    const out = clone(fresh);
    for (const k of KEYS) if (JSON.stringify(d[k]) !== JSON.stringify(b[k])) out[k] = clone(A.draft[k]);
    A.draft = out;
    A.pub = clone(fresh);
  }
  function changed() {
    const a = clean(A.draft), b = clean(A.pub), out = {};
    for (const k of KEYS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[GROUP[k]] = true;
    if (Object.keys(A.logos).length) out.markets = true;
    return out;
  }
  function status() {
    const ch = changed();
    const n = Object.keys(ch).length;
    $$('[data-badge]').forEach((b) => {
      const on = !!ch[b.dataset.badge];
      b.classList.toggle('dot', on);
      b.title = on ? 'Changed, not published yet' : '';
      b.innerHTML = on ? '<span class="sr">(not published)</span>' : '';
    });
    const st = $('#state');
    st.className = 'chip ' + (n ? 'warn' : 'ok');
    st.textContent = n ? plural(n, 'section', 'sections') + ' not published' : 'Everything published';
  }

  /* ---------------- checks ---------------- */
  function problems() {
    const d = A.draft || {}, out = [];
    const add = (sec, msg) => out.push({ sec, msg });
    const a = d.announcement || {};
    if (a.on && !String(a.text || '').trim()) add('notice', 'The notice bar is switched on but has no message.');
    if (a.link && !okLink(a.link)) add('notice', 'The notice link must start with https://, mailto: or #.');
    if (a.from && a.to && a.to < a.from) add('notice', 'The notice ends before it starts.');
    (d.dueDates || []).forEach((x, i) => {
      const n = 'Extension ' + (i + 1) + ': ';
      if (!x.form) add('due-dates', n + 'choose the return.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x.period || '')) add('due-dates', n + 'choose the month and year of the return period.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) add('due-dates', n + 'choose the new due date.');
      else if (x.period && x.date.slice(0, 7) <= x.period) add('due-dates', n + 'the new due date should be after the return period.');
      const bad = (x.states || []).filter((s) => !G.STATE_NAME[s]);
      if (bad.length) add('due-dates', n + 'unknown state code ' + bad.join(', ') + '.');
    });
    if (Array.isArray(d.plans)) d.plans.forEach((p, i) => {
      const n = 'Plan ' + (i + 1) + ': ';
      if (!String(p.name || '').trim()) add('plans', n + 'give it a name.');
      if (p.link && !okLink(p.link)) add('plans', n + 'the button link must start with https://, mailto: or #.');
      if ((p.features || []).length > 10) add('plans', n + 'at most 10 features are shown.');
      if ((p.features || []).some((f) => String(f).length > 120)) add('plans', n + 'keep each feature under 120 characters.');
    });
    if (Array.isArray(d.faq)) d.faq.forEach((f, i) => { if (!String(f.q || '').trim() || !String(f.a || '').trim()) add('faq', 'Question ' + (i + 1) + ': write both the question and the answer.'); });
    (d.extraMarkets || []).forEach((x, i) => { if (!String(x.name || '').trim()) add('marketplaces', 'Added marketplace ' + (i + 1) + ': give it a name.'); });
    const c = d.contact || {};
    const wa = String(c.whatsapp || '').replace(/\D/g, '');
    if (String(c.whatsapp || '').trim() && (wa.length < 10 || wa.length > 15)) add('contact', 'The WhatsApp number needs the country code and the number: 10 to 15 digits.');
    if (c.link && !okLink(c.link)) add('contact', 'The contact link must start with https://, mailto: or #.');
    return out;
  }
  function probsHtml(list, links) {
    if (!list.length) return '';
    return '<div class="note warn probs"><b>Fix before publishing</b><ul>' + list.map((p) => '<li>' + (links ? '<a href="#' + p.sec + '">' + esc(SEC[p.sec]) + '</a>: ' : '') + esc(p.msg) + '</li>').join('') + '</ul></div>';
  }
  function refreshProbs() {
    const box = $('[data-probs]');
    if (!box) return;
    const all = problems();
    const mine = A.sec === 'overview' || A.sec === 'publish' ? all : all.filter((p) => p.sec === A.sec);
    box.innerHTML = probsHtml(mine, A.sec === 'overview' || A.sec === 'publish');
  }

  /* ---------------- GitHub ---------------- */
  function ghMsg(st, j) {
    const m = (j && j.message) || '';
    if (st === 401) return 'GitHub did not accept the token. Check that it was copied in full and has not expired.';
    if (st === 403 && /rate limit/i.test(m)) return 'GitHub’s limit on requests was reached. Try again in a few minutes.';
    if (st === 403) return 'This token cannot save to the repository. It needs Contents: Read and write.';
    if (st === 404) return 'Not found. Check the repository and branch names, and that the token can reach this repository.';
    if (st === 409) return 'The file changed on GitHub while publishing. Press Publish again.';
    if (st === 422) return 'GitHub refused the change' + (m ? ': ' + m : '.');
    return 'GitHub answered ' + st + (m ? ': ' + m : '.');
  }
  async function gh(method, path, body) {
    // a request that gets no answer must not leave the panel waiting for ever
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), 45000) : 0;
    let r, j = null;
    try {
      try {
        r = await fetch(API + path, {
          method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac ? ac.signal : undefined,
          headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
          body: body ? JSON.stringify(body) : undefined
        });
      } catch (e) {
        throw Object.assign(new Error(e && e.name === 'AbortError' ? 'GitHub did not answer in time. Check the internet connection and try again.' : 'Could not reach GitHub. Check the internet connection and try again.'), { status: 0 });
      }
      try { j = await r.json(); } catch (e) { /* no body */ }
    } finally { clearTimeout(timer); }
    if (!r.ok) throw Object.assign(new Error(ghMsg(r.status, j)), { status: r.status, method, rate: r.status === 429 || (r.status === 403 && /rate limit/i.test((j && j.message) || '')) });
    return j;
  }
  const rp = (path) => '/repos/' + encodeURIComponent(A.gh.owner) + '/' + encodeURIComponent(A.gh.repo) + (path ? '/' + path : '');
  function b64enc(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function getFile(path) {
    try {
      const f = await gh('GET', rp('contents/' + path) + '?ref=' + encodeURIComponent(A.gh.branch));
      return { sha: f.sha || '', text: f.content ? b64dec(f.content) : '' };
    } catch (e) {
      if (e.status === 404) return { sha: '', text: '' };
      throw e;
    }
  }
  function readCfg(text) {
    if (!text) return clean({});
    try { return clean(JSON.parse(text)); } catch (e) { toast('config/site.json on GitHub is not valid JSON, so the draft starts from empty settings.', true); return clean({}); }
  }
  function guessRepo() {
    const saved = G.store.get('adm-repo', null);
    if (saved && saved.owner && saved.repo) return saved;
    const m = location.hostname.toLowerCase().match(/^([a-z0-9-]+)\.github\.io$/);
    if (m) {
      const seg = location.pathname.split('/').filter(Boolean)[0];
      return { owner: m[1], repo: seg && !/\.html?$/i.test(seg) ? seg : m[1] + '.github.io', branch: '' };
    }
    return { owner: '', repo: '', branch: '' };
  }
  async function connect(owner, repo, branch, tok) {
    token = tok;
    try {
      A.gh = { owner, repo, branch: branch || '', login: '', push: null };
      const r = await gh('GET', rp(''));
      if (branch) await gh('GET', rp('branches/' + encodeURIComponent(branch)));
      A.gh.branch = branch || r.default_branch || 'main';
      A.gh.push = r.permissions ? !!r.permissions.push : null;
      A.gh.write = null;
      try { const u = await gh('GET', '/user'); A.gh.login = (u && u.login) || ''; } catch (e) { /* the name is only shown */ }
      G.store.set('adm-repo', { owner, repo, branch });
      await pull();
      A.gh.write = await canWrite();
    } catch (e) {
      token = ''; A.gh = null;
      throw e;
    }
  }
  async function pull() {
    const f = await getFile(CFG_PATH);
    rebase(readCfg(f.text));
    A.pubSha = f.sha;
    A.pubText = f.text;
    save();
  }
  // GitHub checks the token's permission before anything else, so a save that cannot apply (its sha
  // matches no file) tells whether the token may write, without changing anything
  async function canWrite() {
    if (!A.gh || !A.pubSha) return null;
    try {
      await gh('PUT', rp('contents/' + CFG_PATH), { message: 'Check that the token can save (changes nothing)', content: b64enc(A.pubText || ''), branch: A.gh.branch, sha: '0'.repeat(40) });
      return true;
    } catch (e) {
      if ((e.status === 403 && !e.rate) || e.status === 404) return false;
      if (e.status === 409 || e.status === 422) return true;
      return null;
    }
  }
  // a GitHub page for a new fine-grained token with the settings this panel needs filled in
  function newTokenUrl(owner, repo) {
    const q = new URLSearchParams({
      name: 'Milaan admin ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
      description: 'Publish from the Milaan admin panel' + (owner && repo ? ' to ' + owner + '/' + repo : ''),
      expires_in: '30', contents: 'write', metadata: 'read', pages: 'read'
    });
    if (owner) q.set('target_name', owner);
    return 'https://github.com/settings/personal-access-tokens/new?' + q.toString();
  }
  // the token can read but not save: the two ways to fix it, one tap each
  function writeHelp() {
    const g = A.gh || {};
    const repo = esc(g.repo || 'this website’s repository');
    const classic = token.startsWith('ghp_');
    modal('<h3 id="mh">Let the token save to ' + esc((g.owner ? g.owner + '/' : '') + (g.repo || 'the repository')) + '</h3>' +
      '<p>The token you pasted can read the repository but not save to it, so nothing was published. Publishing needs <b>Contents: Read and write</b>. Your changes are kept.</p>' +
      '<div class="fixopt"><h4>Quickest: a new token, filled in for you</h4><ol class="alist num">' +
        '<li><a class="btn sm" data-newtok href="' + esc(newTokenUrl(g.owner, g.repo)) + '" target="_blank" rel="noopener noreferrer">Open GitHub with the token filled in</a></li>' +
        '<li>On that page, under <b>Repository access</b>, choose <b>Only select repositories</b> and pick <b>' + repo + '</b>. Press <b>Generate token</b> and copy it.</li>' +
        '<li>Paste it here:<form data-form="newtok" autocomplete="off" novalidate><label class="sr" for="newTok">New access token</label><input id="newTok" name="token" type="password" placeholder="github_pat_…" spellcheck="false" autocapitalize="off" autocomplete="off"><button class="btn" type="submit">Use it and publish</button></form></li>' +
      '</ol></div>' +
      (classic ? '' : '<details class="howto"><summary>Or fix the token you already have</summary><ol class="alist num">' +
        '<li><a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener noreferrer">Open your fine-grained tokens on GitHub</a> and choose the token you pasted.</li>' +
        '<li>Press <b>Edit</b>. Under Repository access, choose <b>Only select repositories</b> and make sure <b>' + repo + '</b> is picked. (A token set to “Public repositories” can only read.)</li>' +
        '<li>Under Permissions, set <b>Contents</b> to <b>Read and write</b>, then press <b>Update</b>.</li>' +
        '<li>Come back here and press Try again. The same token keeps working.</li></ol>' +
        '<div class="row"><button class="btn ghost sm" type="button" data-retry>Try again</button></div></details>') +
      '<div class="row end" style="margin-top:18px"><a href="#publish" data-close>Publish without a token</a><button class="btn ghost" type="button" data-close>Close</button></div>',
      (box, close) => {
        const f = $('form[data-form=newtok]', box);
        f.addEventListener('submit', async (e) => { e.preventDefault(); if (await useNewToken(f.token)) { close(); publish(); } });
        const r = $('[data-retry]', box);
        if (r) r.addEventListener('click', async () => {
          busy('Checking the token…');
          const w = await canWrite();
          done();
          if (w === false) { toast('The token still cannot save. Check that ' + (g.repo || 'the repository') + ' is selected and Contents is set to Read and write.', true); return; }
          if (A.gh) A.gh.write = w;
          rerender(); close(); publish();
        });
      });
    const first = $('#modal [data-newtok]');
    if (first) first.focus();
  }
  async function useNewToken(inp) {
    const tok = inp.value.trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) { toast(tok ? 'That does not look like a GitHub token. Fine-grained tokens start with github_pat_.' : 'Paste the new token first.', true); inp.focus(); return false; }
    const prev = { gh: A.gh, token };
    if (!prev.gh) { connectDialog(); return false; }
    busy('Checking the new token…');
    try {
      await connect(prev.gh.owner, prev.gh.repo, prev.gh.branch, tok);
    } catch (e) {
      A.gh = prev.gh; token = prev.token;
      toast(e.message, true);
      return false;
    } finally { done(); }
    inp.value = '';
    rerender();
    if (A.gh.write === false) { toast('This token cannot save either. Under Repository access pick ' + A.gh.repo + ', and set Contents to Read and write.', true); return false; }
    toast('The new token can save. Publishing…');
    return true;
  }
  function disconnect() { token = ''; A.gh = null; A.build = ''; }

  /* ---------------- publishing ---------------- */
  const logoPaths = (c) => Object.values(clean(c).markets).map((m) => m.logo).filter(Boolean);
  async function publish() {
    if (!A.gh || !token) { connectDialog(); return; }
    if (A.gh.write === false) { writeHelp(); return; }
    const probs = problems();
    if (probs.length) {
      modal('<h3 id="mh">Fix these first</h3>' + probsHtml(probs, true) + '<div class="row end"><button class="btn" type="button" data-close>OK</button></div>', (box, close) => $$('a', box).forEach((a) => a.addEventListener('click', close)));
      return;
    }
    if (!Object.keys(changed()).length) { toast('Nothing to publish: the draft matches the published settings.'); return; }
    const g = A.gh;
    let lastSha = '';
    busy('Checking the settings on GitHub…');
    try {
      // someone may have published from another browser since the draft was loaded
      const cur = await getFile(CFG_PATH);
      const curCfg = readCfg(cur.text);
      if (JSON.stringify(KEYS.map((k) => curCfg[k])) !== JSON.stringify(KEYS.map((k) => clean(A.pub)[k]))) {
        rebase(curCfg);
        A.pubSha = cur.sha;
        save(); rerender(); done();
        modal('<h3 id="mh">The settings on GitHub changed</h3><p>Someone published other changes since you started. Your edits are kept on top of them. Check the sections, then press Publish again.</p><div class="row end"><button class="btn" type="button" data-close>OK</button></div>');
        return;
      }
      const draft = clean(A.draft);
      const used = new Set(logoPaths(draft));
      for (const id of Object.keys(A.logos)) {
        const L = A.logos[id];
        if (!used.has(L.path)) { delete A.logos[id]; continue; }
        if (L.up) continue;
        busy('Uploading the ' + mview(id).name + ' logo…');
        const ex = await getFile(L.path);
        const res = await gh('PUT', rp('contents/' + L.path), { message: 'Admin: update the ' + mview(id).name + ' logo', content: L.data.split(',')[1], branch: g.branch, sha: ex.sha || undefined });
        L.up = (res && res.commit && res.commit.sha) || 'yes';
        lastSha = L.up;
        await saveLogos();
      }
      busy('Publishing the settings…');
      draft.updated = new Date().toISOString();
      const res = await gh('PUT', rp('contents/' + CFG_PATH), { message: 'Admin: update site settings', content: b64enc(JSON.stringify(draft, null, 2) + '\n'), branch: g.branch, sha: cur.sha || undefined });
      lastSha = (res && res.commit && res.commit.sha) || lastSha;
      const url = res && res.commit && /^https:\/\/github\.com\//.test(res.commit.html_url || '') ? res.commit.html_url : '';
      // logo files the settings no longer use
      for (const p of logoPaths(A.pub)) {
        if (used.has(p)) continue;
        try {
          const f = await getFile(p);
          if (f.sha) { const d = await gh('DELETE', rp('contents/' + p), { message: 'Admin: remove an unused logo', sha: f.sha, branch: g.branch }); lastSha = (d && d.commit && d.commit.sha) || lastSha; }
        } catch (e) { /* an unused file can stay */ }
      }
      A.pub = clean(draft); A.pubSha = (res && res.content && res.content.sha) || '';
      A.draft = clone(A.pub);
      for (const id of Object.keys(A.logos)) A.recent[A.logos[id].path] = A.logos[id].data;
      A.logos = {}; await saveLogos();
      A.last = { at: draft.updated, url };
      A.build = 'checking';
      save(); rerender(); done();
      modal('<h3 id="mh">Published</h3><p>The settings are saved in the repository. GitHub Pages usually shows them on the website within a minute or two.</p>' +
        '<p class="muted small" data-build>' + esc(buildText()) + '</p><div class="row end">' + (url ? '<a class="btn ghost" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">See the change on GitHub</a>' : '') + '<a class="btn ghost" href="index.html" target="_blank" rel="noopener">Open the website</a><button class="btn" type="button" data-close>Done</button></div>');
      if (lastSha && lastSha !== 'yes') watchBuild(lastSha);
    } catch (e) {
      done();
      if (e.method && e.method !== 'GET' && ((e.status === 403 && !e.rate) || e.status === 404)) { A.gh.write = false; rerender(); writeHelp(); return; }
      if (e.status === 401) { disconnect(); rerender(); }
      if (e.status === 409) { try { await pull(); rerender(); } catch (x) { /* shown below */ } }
      toast(e.message || 'Publishing failed.', true);
    }
  }
  function buildText() {
    return {
      checking: 'Checking the website update…',
      building: 'GitHub Pages is updating the website…',
      built: 'The website shows the changes now.',
      errored: 'GitHub Pages reported an error while building the site. Open the repository’s Pages settings to see why.',
      slow: 'GitHub Pages is still updating. It usually takes a minute or two.',
      unknown: 'GitHub Pages usually shows the changes within a minute or two. Reload the website to check.'
    }[A.build] || '';
  }
  function showBuild() { $$('[data-build]').forEach((el) => { el.textContent = buildText(); }); }
  async function watchBuild(sha) {
    for (let i = 0; i < 30; i++) {
      await sleep(i ? 6000 : 4000);
      if (!A.gh || !token) return;
      let b;
      try { b = await gh('GET', rp('pages/builds/latest')); } catch (e) { A.build = 'unknown'; showBuild(); return; }
      if (b && b.commit === sha && b.status === 'built') { A.build = 'built'; showBuild(); toast('The website shows your changes now.'); return; }
      if (b && b.commit === sha && b.status === 'errored') { A.build = 'errored'; showBuild(); return; }
      A.build = 'building'; showBuild();
    }
    A.build = 'slow'; showBuild();
  }
  function preview() {
    G.store.set('cfgPreview', clean(A.draft));
    const pl = {};
    for (const id of Object.keys(A.logos)) pl[id] = A.logos[id].data;
    // open the tab within the tap itself: phones block a tab opened after waiting for storage
    const w = root.open('', '_blank');
    if (!w) { toast('The browser blocked the new tab. Allow pop-ups for this site, then press Preview again.', true); return; }
    try { w.opener = null; } catch (e) { /* ignore */ }
    const url = new URL('index.html?preview=1', location.href).href;
    G.kv.set('cfgPreviewLogos', pl).then(() => { w.location.href = url; }, () => { w.location.href = url; });
  }
  function download() {
    const out = clean(A.draft);
    out.updated = new Date().toISOString();
    const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'site.json';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('Downloaded site.json');
  }
  async function importFile(f) {
    if (!f) return;
    if (f.size > 512 * 1024) { toast('That file is too big to be a settings file.', true); return; }
    let j;
    try { j = JSON.parse(await f.text()); } catch (e) { toast('That is not a settings file: it is not valid JSON.', true); return; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) { toast('That is not a settings file.', true); return; }
    A.draft = clean(j);
    save(); rerender();
    toast('Settings loaded into the draft. Check them, then publish.');
  }

  /* ---------------- marketplaces ---------------- */
  function marketIds() {
    const P = G.ingest.PLATFORMS.map((p) => p.id);
    const extra = (A.draft.extraMarkets || []).map((x) => x && x.id).filter((id) => /^[a-z0-9]{1,24}$/.test(id || '') && !G.ingest.PLAT[id]);
    const ids = P.slice(0, -2).concat(extra, P.slice(-2));
    const mk = A.draft.markets || {};
    const ord = (id, i) => { const o = mk[id] && mk[id].order; return o !== '' && o != null && Number.isFinite(+o) ? +o : 1000 + i; };
    return ids.map((id, i) => ({ id, o: ord(id, i) })).sort((a, b) => a.o - b.o).map((x) => x.id);
  }
  function logoSrc(id) {
    if (A.logos[id]) return A.logos[id].data;
    const l = A.draft.markets && A.draft.markets[id] && A.draft.markets[id].logo;
    if (!l || !G.site.SAFE_LOGO.test(l)) return '';
    return A.recent[l] || l;
  }
  function mview(id) {
    const ex = (A.draft.extraMarkets || []).find((x) => x.id === id);
    if (ex) {
      const name = String(ex.name || '').trim() || 'New marketplace';
      return { id, name, short: ex.report || 'GST or sales report', custom: true, mark: String(ex.mark || name.slice(0, 1)).slice(0, 2), bg: /^#[0-9a-f]{6}$/i.test(ex.bg || '') ? ex.bg : '#475467', ink: '#ffffff', icon: '', logo: logoSrc(id) };
    }
    return Object.assign({}, G.markets.info(id), { logo: logoSrc(id) });
  }
  function moveMarket(id, dir) {
    const ids = marketIds();
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    A.draft.markets = A.draft.markets || {};
    ids.forEach((x, n) => { A.draft.markets[x] = Object.assign({}, A.draft.markets[x], { order: n }); });
    save(); rerender('[data-act="mk-move"][data-id="' + id + '"][data-d="' + dir + '"]');
  }
  const LOGO_IN_MAX = 15 * 1024 * 1024;
  const LOGO_PX = 256;
  const loadImage = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  // an SVG without a size of its own gets one from its viewBox, so it keeps its shape
  async function svgBlob(file) {
    const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
    const svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const sw = svg.getAttribute('width') || '', sh = svg.getAttribute('height') || '';
    let w = /%/.test(sw) ? 0 : parseFloat(sw), h = /%/.test(sh) ? 0 : parseFloat(sh);
    if (!(w > 0 && h > 0)) { if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { w = vb[2]; h = vb[3]; } else { w = LOGO_PX; h = LOGO_PX; } }
    const k = (LOGO_PX * 2) / Math.max(w, h);
    svg.setAttribute('width', String(Math.round(w * k)));
    svg.setAttribute('height', String(Math.round(h * k)));
    return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  }
  // any common image is redrawn at up to 256 pixels and saved as PNG (WebP if that is smaller),
  // so a large photo or screenshot works and only a clean image file is ever published
  async function onLogo(file, id) {
    if (!file || !id) return;
    const name = file.name || '';
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(name);
    if (!/^image\//.test(file.type) && !isSvg && !/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(name)) { toast('Choose an image file, such as PNG, JPG, WebP or SVG.', true); return; }
    if (file.size > LOGO_IN_MAX) { toast('That image is over 15 MB. Choose a smaller one.', true); return; }
    busy('Preparing the logo…');
    let url = '';
    try {
      const blob = isSvg ? await svgBlob(file) : file;
      if (!blob) { toast('That SVG file could not be read.', true); return; }
      url = URL.createObjectURL(blob);
      const im = await loadImage(url);
      if (!im || !(im.naturalWidth > 0) || !(im.naturalHeight > 0)) { toast('The browser could not open that image. Save it as PNG or JPG and try again.', true); return; }
      const w = im.naturalWidth, h = im.naturalHeight;
      const k = Math.min(1, LOGO_PX / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(im, 0, 0, c.width, c.height);
      const fits = (d) => (d.length - d.indexOf(',') - 1) * 0.75 <= LOGO_MAX;
      let data = c.toDataURL('image/png');
      if (!fits(data)) { const wp = c.toDataURL('image/webp', 0.9); if (/^data:image\/webp/.test(wp) && wp.length < data.length) data = wp; }
      if (!fits(data) || !G.site.PREVIEW_IMG.test(data)) { toast('That image could not be made small enough. Try a simpler logo.', true); return; }
      const path = 'assets/logos/' + id + '.' + (/^data:image\/webp/.test(data) ? 'webp' : 'png');
      A.logos[id] = { path, data };
      setPath(A.draft, 'markets.' + id + '.logo', path);
      await saveLogos();
      save(); rerender('[data-act="logo-pick"][data-id="' + id + '"]');
      const r = w / h;
      toast(r < 0.8 || r > 1.25 ? 'Logo added. It is not square, so it is fitted inside the square badge.' : 'Logo added. It is uploaded when you publish.');
    } catch (e) {
      toast('Could not read that image.', true);
    } finally {
      if (url) URL.revokeObjectURL(url);
      done();
    }
  }
  function addMarket(name) {
    name = String(name || '').trim().slice(0, 40);
    if (!name) return false;
    if (G.ingest.PLATFORMS.some((p) => p.name.toLowerCase() === name.toLowerCase()) || (A.draft.extraMarkets || []).some((x) => String(x.name || '').toLowerCase() === name.toLowerCase())) { toast(name + ' is already in the list.', true); return false; }
    if ((A.draft.extraMarkets || []).length >= 20) { toast('Up to 20 marketplaces can be added.', true); return false; }
    const base = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'shop';
    const taken = (x) => G.ingest.PLAT[x] || (A.draft.extraMarkets || []).some((e) => e.id === x);
    let id = base, n = 2;
    while (taken(id)) id = base + n++;
    A.draft.extraMarkets = (A.draft.extraMarkets || []).concat([{ id, name, eco: true, report: 'GST report', path: ['Seller panel', 'Reports'], steps: 'Pick the month and download the report.', bg: '#475467', mark: name.slice(0, 1).toUpperCase() }]);
    save(); rerender();
    const el = $('fieldset[data-id="' + id + '"]');
    if (el) { el.scrollIntoView({ block: 'center' }); const f = $('input', el); if (f) f.focus({ preventScroll: true }); }
    return true;
  }

  /* ---------------- built-in plans and FAQ (read from the home page) ---------------- */
  async function loadBuiltins() {
    try {
      const r = await fetch('index.html', { cache: 'no-store' });
      if (!r.ok) return;
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      A.builtin.plans = $$('#pricing .plans .plan', doc).map((p) => {
        const price = $('.price', p), small = price && $('small', price), btn = $('a.btn', p);
        return {
          name: txt($('h3', p)), tag: txt($('.tag', p)),
          price: price && !price.classList.contains('tbd') ? txt(price).replace(txt(small), '').trim() : '',
          period: txt(small), features: $$('li', p).map(txt).filter(Boolean),
          button: txt(btn), link: btn ? btn.getAttribute('href') || '' : '',
          status: $('.soon-tag', p) || !btn ? 'soon' : 'live', note: txt($('p.soon', p)), pick: p.classList.contains('pick')
        };
      });
      A.builtin.faq = $$('#faq details.qa', doc).map((d) => ({ q: txt($('summary', d)), a: txt($('p', d)) })).filter((f) => f.q && f.a);
    } catch (e) { /* the editors then start empty */ }
  }

  /* ---------------- form pieces ---------------- */
  const head = (t, p, extra) => '<div class="vhead"><div><h1>' + t + '</h1>' + (p ? '<p>' + p + '</p>' : '') + '</div>' + (extra || '') + '</div><div data-probs></div>';
  const field = (label, input, hint, cls) => '<label class="field' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span>' + input + (hint ? '<small>' + hint + '</small>' : '') + '</label>';
  const v = (x) => esc(x == null ? '' : x);
  const inp = (k, val, attrs) => '<input data-k="' + k + '" value="' + v(val) + '"' + (attrs || '') + '>';
  const area = (k, val, attrs) => '<textarea data-k="' + k + '"' + (attrs || '') + '>' + v(val) + '</textarea>';
  const sel = (k, val, opts, attrs) => '<select data-k="' + k + '"' + (attrs || '') + '>' + opts.map(([o, t]) => '<option value="' + esc(o) + '"' + (o === val ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
  const chk = (k, val, label, attrs) => '<label class="check"><input type="checkbox" data-k="' + k + '"' + (val ? ' checked' : '') + (attrs || '') + '> ' + label + '</label>';
  const count = (val, max) => '<span data-count>' + String(val || '').length + '</span> of ' + max + ' characters';
  const kpi = (label, val, sub, cls) => '<div class="kpi' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span><b>' + esc(val) + '</b><small>' + esc(sub) + '</small></div>';
  const ICON = {
    up: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m0 0l-6 6m6-6l6 6"/></svg>',
    down: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m0 0l-6-6m6 6l6-6"/></svg>',
    left: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m0 0l6-6m-6 6l6 6"/></svg>',
    right: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m0 0l-6-6m6 6l-6 6"/></svg>'
  };
  function movers(act, i, n, what, vertical, extra) {
    const a = vertical ? ['up', 'down', 'up', 'down'] : ['left', 'right', 'earlier', 'later'];
    return '<span class="movers"><button class="icon-btn sm" type="button" data-act="' + act + '" ' + extra + ' data-d="-1" aria-label="Move ' + esc(what) + ' ' + (vertical ? 'up' : 'earlier') + '"' + (i ? '' : ' disabled') + '>' + ICON[a[0]] + '</button>' +
      '<button class="icon-btn sm" type="button" data-act="' + act + '" ' + extra + ' data-d="1" aria-label="Move ' + esc(what) + ' ' + (vertical ? 'down' : 'later') + '"' + (i < n - 1 ? '' : ' disabled') + '>' + ICON[a[1]] + '</button></span>';
  }

  /* ---------------- views ---------------- */
  const VIEWS = {
    overview() {
      const d = clean(A.draft);
      const ch = changed(), keys = Object.keys(ch);
      const ids = marketIds();
      const shown = ids.filter((id) => !(d.markets[id] && d.markets[id].hide)).length;
      const a = d.announcement;
      const on = a.on && a.text;
      return head('Admin panel', 'Change what visitors see on the website, then publish it to the GitHub repository that serves the site. Sellers’ files are never part of this: they stay in each seller’s browser.') +
        '<div class="kpis">' +
          kpi('Not published', keys.length ? plural(keys.length, 'section', 'sections') : 'Nothing', keys.length ? 'Saved as a draft in this browser' : 'The draft matches the live settings', keys.length ? 'hi' : '') +
          kpi('Notice bar', on ? 'On' : 'Off', on ? a.text.slice(0, 60) : 'Not shown on the site') +
          kpi('Marketplaces shown', shown + ' of ' + ids.length, d.extraMarkets.length ? plural(d.extraMarkets.length, 'added by you', 'added by you') : 'The built-in list') +
          kpi('Due-date extensions', String(d.dueDates.length), d.dueDates.length ? 'Used by the app' : 'None added') +
        '</div>' +
        connectPanel() +
        '<div class="panel"><div class="row between"><h3>Unpublished changes</h3><div class="row"><button class="btn ghost sm" type="button" data-act="preview">Preview on the website</button><button class="btn sm" type="button" data-act="publish">Publish</button></div></div>' +
          (keys.length ? '<ul class="alist">' + keys.map((k) => '<li><a href="#' + SEC_OF[k] + '">' + GROUP_NAME[k] + '</a>' + (k === 'markets' && Object.keys(A.logos).length ? ' <span class="chip info">' + plural(Object.keys(A.logos).length, 'logo', 'logos') + ' to upload</span>' : '') + '</li>').join('') + '</ul>'
            : '<p class="muted">Nothing to publish. What you change here is saved in this browser as a draft until you publish it.</p>') +
          (A.last ? lastHtml() : '') +
        '</div>' +
        '<div class="panel soft"><h3>Good to know</h3><ul class="alist">' +
          '<li>Changes go live for every visitor once published. Preview first to see them on the real pages.</li>' +
          '<li>The website has no server, so there are no user accounts or seller data to manage here. Accounts, sign-in and payments would need a back end.</li>' +
          '<li>Each publish is a commit in the repository, so any change can be undone from GitHub’s history.</li>' +
        '</ul></div>';
    },
    notice() {
      const a = A.draft.announcement || (A.draft.announcement = {});
      return head('Notice bar', 'A short message across the top of the website and the app: a due-date extension, a GST portal outage or news. Visitors can close it; a changed message shows again.') +
        '<div class="panel"><div class="form">' +
          '<div class="wide">' + chk('announcement.on', a.on, 'Show the notice bar', ' data-live="notice"') + '</div>' +
          field('Message', area('announcement.text', a.text, ' maxlength="220" rows="2" data-live="notice"'), count(a.text, 220), 'wide') +
          field('Colour', sel('announcement.tone', a.tone || 'info', [['info', 'Blue: information'], ['warn', 'Amber: important'], ['ok', 'Green: good news']], ' data-live="notice"')) +
          field('Link (optional)', inp('announcement.link', a.link, ' placeholder="https://… or #pricing" spellcheck="false" autocapitalize="off" data-live="notice"'), 'A page on another site, or a part of this one such as #pricing') +
          field('Link text', inp('announcement.linkText', a.linkText, ' maxlength="40" placeholder="Read more" data-live="notice"')) +
          field('Show from', inp('announcement.from', a.from, ' type="date"'), 'Optional') +
          field('Show until', inp('announcement.to', a.to, ' type="date"'), 'Optional. It hides itself after this day.') +
        '</div></div>' +
        '<div class="panel"><h3>Preview</h3><div class="pv" data-pv="notice">' + noticePreview() + '</div></div>';
    },
    marketplaces() {
      const ids = marketIds();
      const mk = A.draft.markets || (A.draft.markets = {});
      const rows = ids.map((id, i) => {
        const x = mk[id] || {};
        const m = mview(id);
        const pend = A.logos[id];
        return '<li class="amk' + (x.hide ? ' off' : '') + '" data-id="' + esc(id) + '">' +
          movers('mk-move', i, ids.length, m.name, true, 'data-id="' + esc(id) + '"') +
          G.markets.badge(m, 40) +
          '<div class="amk-name"><b>' + esc(m.name) + '</b><span>' + esc(m.short) + '</span>' + (m.custom ? '<em class="chip info">Added by you</em>' : m.auto ? '<em class="chip hi">Read automatically</em>' : '') + '</div>' +
          '<label class="check amk-show"><input type="checkbox" data-k="markets.' + id + '.hide" data-t="inv" data-live="mk-show"' + (x.hide ? '' : ' checked') + '> Show</label>' +
          '<input class="amk-tag" data-k="markets.' + id + '.tag" value="' + v(x.tag) + '" maxlength="14" placeholder="Label, e.g. New" aria-label="Label next to ' + esc(m.name) + '">' +
          '<div class="amk-logo">' + (m.logo ? '<button class="btn ghost sm" type="button" data-act="logo-pick" data-id="' + esc(id) + '">Change logo</button><button class="link bad" type="button" data-act="logo-del" data-id="' + esc(id) + '">Remove</button>' + (m.svg ? '<small class="muted">Removing it brings back the built-in logo</small>' : '')
              : '<button class="btn ghost sm" type="button" data-act="logo-pick" data-id="' + esc(id) + '">' + (m.svg ? 'Replace logo' : 'Add logo') + '</button>' + (m.svg ? '<small class="muted">Built-in logo</small>' : '')) +
            (pend ? '<small class="pend" title="' + esc(pend.path) + '">Uploads when you publish</small>' : '') + '</div>' +
          '<details class="amk-note"' + (x.note ? ' open' : '') + '><summary>Note in the upload panel' + (x.note ? '' : ' (optional)') + '</summary><textarea data-k="markets.' + id + '.note" maxlength="240" rows="2" placeholder="For example: download the report after the 7th, when returns for the month are final.">' + v(x.note) + '</textarea></details>' +
        '</li>';
      }).join('');
      const ex = A.draft.extraMarkets || [];
      return head('Marketplaces', 'Choose which marketplaces show on the website and in Upload reports, their order, a short label, an extra note in their upload panel and a logo.',
          '<div class="row"><button class="btn ghost sm" type="button" data-act="mk-reset">Reset the order</button><button class="btn sm" type="button" data-act="mk-add">Add a marketplace</button></div>') +
        '<div class="panel"><p class="muted small amk-intro">Amazon, Flipkart, Shopify and WooCommerce show their own logos. The others show a coloured letter badge until you add their logo. Any PNG, JPG, WebP or SVG image works, even a large one: it is made into a small square badge. Square logos look best. Marketplace names and logos belong to their owners and are shown only to say which reports Milaan reads.</p>' +
          '<div class="amk amk-h" aria-hidden="true"><span>Order</span><span></span><span>Marketplace</span><span>Show</span><span>Label</span><span>Logo</span></div>' +
          '<ol class="amk-list">' + rows + '</ol></div>' +
        (ex.length ? '<div class="panel"><h3>Marketplaces you added</h3><p class="muted small">Each gets an upload card with the steps you write here. Their files are read with the column matcher, like any Excel or CSV.</p>' +
          ex.map((x, i) => '<fieldset class="acard" data-id="' + esc(x.id) + '"><legend>' + esc(x.name || 'New marketplace') + '</legend><div class="form">' +
            field('Name', inp('extraMarkets.' + i + '.name', x.name, ' maxlength="40" data-live="mk-name"')) +
            field('Report to download', inp('extraMarkets.' + i + '.report', x.report, ' maxlength="60" placeholder="GST report"')) +
            field('Where to find it', inp('extraMarkets.' + i + '.path', (x.path || []).join(' › '), ' data-t="list" placeholder="Seller panel › Reports › GST report"'), 'Menu names, separated by ›') +
            field('Badge letters', inp('extraMarkets.' + i + '.mark', x.mark, ' maxlength="2" data-live="mk-name" placeholder="' + esc(String(x.name || 'X').slice(0, 1)) + '"')) +
            field('Badge colour', '<input type="color" data-k="extraMarkets.' + i + '.bg" data-live="mk-name" value="' + esc(/^#[0-9a-f]{6}$/i.test(x.bg || '') ? x.bg : '#475467') + '">') +
            field('Steps', area('extraMarkets.' + i + '.steps', x.steps, ' maxlength="300" rows="2" placeholder="Pick the month and download the report."'), '', 'wide') +
            '<div class="wide row between">' + chk('extraMarkets.' + i + '.eco', x.eco !== false, 'Collects TCS (an e-commerce operator)') + '<button class="link bad" type="button" data-act="mk-del" data-i="' + i + '">Remove this marketplace</button></div>' +
          '</div></fieldset>').join('') + '</div>' : '') +
        '<input type="file" id="logoFile" accept="image/*,.svg" hidden>';
    },
    plans() {
      const P = A.draft.plans;
      const bi = A.builtin.plans || [];
      let h = head('Plans and pricing', 'The plan cards in the website’s Pricing section and on the Plans page of the app.');
      if (!Array.isArray(P) || !P.length) {
        return h + '<div class="panel"><h3>The built-in plans are shown</h3><p>' + (bi.length ? 'The website shows the plans written into the page: ' + bi.map((p) => esc(p.name)).join(', ') + '.' : 'The website shows the plans written into the page.') + '</p><div class="row"><button class="btn" type="button" data-act="plans-edit">Change the plans</button></div></div>';
      }
      h += '<div class="aplans">' + P.map((p, i) => {
        const k = 'plans.' + i + '.';
        return '<fieldset class="panel acard"><legend>Plan ' + (i + 1) + '</legend><div class="acard-acts">' + movers('plan-move', i, P.length, 'plan ' + (i + 1), false, 'data-i="' + i + '"') + '<button class="link bad" type="button" data-act="plan-del" data-i="' + i + '">Remove</button></div><div class="form">' +
          field('Name', inp(k + 'name', p.name, ' maxlength="40" data-live="plans"')) +
          field('Label above the name', inp(k + 'tag', p.tag, ' maxlength="24" placeholder="Most popular" data-live="plans"')) +
          field('Price', inp(k + 'price', p.price, ' maxlength="24" placeholder="₹499" data-live="plans"'), 'Empty shows Not priced yet') +
          field('Price period', inp(k + 'period', p.period, ' maxlength="30" placeholder="every month" data-live="plans"')) +
          field('Features', area(k + 'features', (p.features || []).join('\n'), ' data-t="lines" rows="5" data-live="plans"'), 'One per line, up to 10', 'wide') +
          field('Status', sel(k + 'status', p.status === 'soon' ? 'soon' : 'live', [['live', 'Available now, with a button'], ['soon', 'Coming soon, no button']], ' data-live="plans"')) +
          field('Button text', inp(k + 'button', p.button, ' maxlength="30" placeholder="Start now" data-live="plans"')) +
          field('Button link', inp(k + 'link', p.link, ' placeholder="#upload or https://…" spellcheck="false" autocapitalize="off" data-live="plans"')) +
          field('Note under the plan', inp(k + 'note', p.note, ' maxlength="160" data-live="plans"')) +
          '<div class="wide">' + chk(k + 'pick', p.pick, 'Highlight this plan', ' data-live="plans"') + '</div>' +
        '</div></fieldset>';
      }).join('') + '</div>';
      h += '<div class="row">' + (P.length < 4 ? '<button class="btn ghost" type="button" data-act="plan-add">Add a plan</button>' : '') + '<button class="link" type="button" data-act="plans-reset">Go back to the built-in plans</button></div>';
      h += '<div class="panel pv-panel"><h3>Preview</h3><div class="plans" data-pv="plans">' + plansPreview() + '</div></div>';
      return h;
    },
    faq() {
      const F = A.draft.faq;
      const n = (A.builtin.faq || []).length;
      let h = head('FAQ', 'The questions and answers in the website’s FAQ section.');
      if (!Array.isArray(F) || !F.length) {
        return h + '<div class="panel"><h3>The built-in questions are shown</h3><p>The website shows the ' + (n ? n + ' ' : '') + 'questions written into the page.</p><div class="row"><button class="btn" type="button" data-act="faq-edit">Change the questions</button></div></div>';
      }
      h += '<div class="astack">' + F.map((f, i) => '<fieldset class="panel acard"><legend>Question ' + (i + 1) + '</legend><div class="acard-acts">' + movers('faq-move', i, F.length, 'question ' + (i + 1), true, 'data-i="' + i + '"') + '<button class="link bad" type="button" data-act="faq-del" data-i="' + i + '">Remove</button></div><div class="form one">' +
        field('Question', inp('faq.' + i + '.q', f.q, ' maxlength="160"')) +
        field('Answer', area('faq.' + i + '.a', f.a, ' maxlength="1200" rows="3"'), count(f.a, 1200)) +
      '</div></fieldset>').join('') + '</div>';
      h += '<div class="row">' + (F.length < 30 ? '<button class="btn ghost" type="button" data-act="faq-add">Add a question</button>' : '') + '<button class="link" type="button" data-act="faq-reset">Go back to the built-in questions</button></div>';
      return h;
    },
    contact() {
      const c = A.draft.contact || (A.draft.contact = {});
      return head('Contact', 'Ways for sellers to reach you, shown in the website’s footer. Leave a field empty to leave it out.') +
        '<div class="panel"><div class="form">' +
          field('WhatsApp number', inp('contact.whatsapp', c.whatsapp, ' inputmode="tel" autocomplete="off" placeholder="Country code and number" data-live="contact"'), 'Digits only, starting with the country code (91 for India). Shows as WhatsApp us.') +
          field('Contact link', inp('contact.link', c.link, ' placeholder="https://… or mailto:…" spellcheck="false" autocapitalize="off" data-live="contact"'), 'A help page, a form or an email address') +
          field('Contact link text', inp('contact.linkText', c.linkText, ' maxlength="30" placeholder="Contact" data-live="contact"')) +
        '</div></div>' +
        '<div class="panel"><h3>Preview</h3><div class="pv foot-pv" data-pv="contact">' + contactPreview() + '</div></div>';
    },
    'due-dates'() {
      const L = A.draft.dueDates || (A.draft.dueDates = []);
      const now = new Date().getFullYear();
      const years = [];
      for (let y = now + 1; y >= 2017; y--) years.push(y);
      let h = head('Due-date extensions', 'When the government extends a due date by notification, add it here. The due-date list and the dashboard reminders in the app then show the new date, marked Extended.');
      h += '<div class="panel">';
      if (!L.length) h += '<p class="muted">No extensions. The app uses the normal due dates.</p>';
      else {
        h += '<div class="scroll"><table class="tbl stack adue"><thead><tr><th>Return</th><th>Return period</th><th>New due date</th><th>States</th><th>Notification or note</th><th><span class="sr">Remove</span></th></tr></thead><tbody>' +
          L.map((x, i) => {
            const [py, pm] = /^\d{4}-\d{2}$/.test(x.period || '') ? x.period.split('-') : ['', ''];
            return '<tr>' +
              '<td data-l="Return">' + sel('dueDates.' + i + '.form', x.form || '', [['', 'Choose…']].concat(G.site.FORMS.map((f) => [f, f])), ' aria-label="Return"') + '</td>' +
              '<td data-l="Return period"><span class="pm"><select data-pm="' + i + '" data-part="m" aria-label="Month of the return period"><option value="">Month</option>' + G.MONTHS.map((n, j) => '<option value="' + pad(j + 1) + '"' + (pm === pad(j + 1) ? ' selected' : '') + '>' + n.slice(0, 3) + '</option>').join('') + '</select>' +
                '<select data-pm="' + i + '" data-part="y" aria-label="Year of the return period"><option value="">Year</option>' + years.map((y) => '<option' + (py === String(y) ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></span></td>' +
              '<td data-l="New due date"><input type="date" data-k="dueDates.' + i + '.date" value="' + v(x.date) + '" aria-label="New due date"></td>' +
              '<td data-l="States"><input data-k="dueDates.' + i + '.states" data-t="states" data-live="due-states" data-i="' + i + '" value="' + v((x.states || []).join(', ')) + '" placeholder="All states" aria-label="State codes"><small data-states="' + i + '">' + esc(statesText(x.states)) + '</small></td>' +
              '<td data-l="Note"><input data-k="dueDates.' + i + '.note" value="' + v(x.note) + '" maxlength="200" placeholder="Notification No. …" aria-label="Notification or note"></td>' +
              '<td><button class="link bad" type="button" data-act="due-del" data-i="' + i + '">Remove</button></td>' +
            '</tr>';
          }).join('') + '</tbody></table></div>';
      }
      h += '<div class="row"><button class="btn ghost sm" type="button" data-act="due-add">Add an extension</button></div></div>';
      h += '<div class="panel soft"><h3>How to fill it in</h3><ul class="alist">' +
        '<li>The return period is the month the return is for. For an extension of GSTR-3B for October, choose October.</li>' +
        '<li>For quarterly returns under QRMP, choose the last month of the quarter, such as June for April to June.</li>' +
        '<li>For GSTR-9 and 9C, choose March of the financial year, such as March 2025 for 2024-25.</li>' +
        '<li>Leave States empty when the extension is for all of India. For some states only, write their codes, such as 27, 29.</li>' +
        '</ul><details class="howto"><summary>State codes</summary><div class="codes">' + G.STATES.filter((s) => s[0] !== '97').map(([c, n]) => '<span><b>' + c + '</b> ' + esc(n) + '</span>').join('') + '</div></details></div>';
      return h;
    },
    publish() {
      const keys = Object.keys(changed());
      let h = head('Publish and backup', 'Publish the draft to the website, keep a copy of the settings, or start again.');
      h += '<div class="panel"><div class="row between"><h3>Publish</h3>' + (A.gh ? '<span class="chip ok">Connected to ' + esc(A.gh.owner + '/' + A.gh.repo) + '</span>' : '<span class="chip info">Not connected to GitHub</span>') + '</div>' +
        (keys.length ? '<p>Changed: ' + keys.map((k) => '<a href="#' + SEC_OF[k] + '">' + GROUP_NAME[k] + '</a>').join(', ') + '.</p>' : '<p class="muted">Nothing to publish: the draft matches the live settings.</p>') +
        '<div class="row"><button class="btn ghost" type="button" data-act="preview">Preview on the website</button><button class="btn" type="button" data-act="publish">Publish to the website</button></div>' +
        (A.gh && A.gh.write === false ? '<div class="note warn" style="margin-top:14px">' + cantSave + '</div>' : '') +
        (A.last ? lastHtml() : '') + '</div>';
      if (!A.gh) h += connectPanel();
      h += '<div class="panel"><h3>Backup</h3><p class="muted">Download the settings as a file to keep a copy, or load one into the draft.</p><div class="row"><button class="btn ghost sm" type="button" data-act="download">Download the settings file</button><button class="btn ghost sm" type="button" data-act="import">Load a settings file</button><input type="file" id="importFile" accept=".json,application/json" hidden></div></div>';
      h += '<div class="panel"><h3>Publish without a token</h3><ol class="alist num">' +
        '<li>Download the settings file above. It is called site.json.</li>' +
        '<li>On GitHub, open the repository’s config folder and upload the file with Add file → Upload files, replacing the old one.</li>' +
        '<li>Upload new logos to the assets/logos folder, named after the marketplace, such as meesho.png.</li>' +
        '<li>Commit the change. GitHub Pages updates the website within a minute or two.</li></ol></div>';
      h += '<div class="panel"><h3>Start again</h3><p class="muted">Throw away the unpublished changes and go back to the live settings.</p><button class="btn ghost sm danger-ghost" type="button" data-act="discard"' + (keys.length ? '' : ' disabled') + '>Discard unpublished changes</button></div>';
      return h;
    }
  };

  const cantSave = '<b>This token can read the repository but cannot save to it,</b> so publishing will fail. Fixing it takes a minute and keeps your changes.' +
    '<div class="row" style="margin-top:10px"><button class="btn sm" type="button" data-act="token-fix">Fix it now</button></div>';
  function connectPanel() {
    if (A.gh) {
      const g = A.gh;
      return '<div class="panel" id="connect"><div class="row between"><h3>GitHub</h3><span class="chip ok">Connected</span></div>' +
        '<p>Publishing to <b>' + esc(g.owner + '/' + g.repo) + '</b>, branch <b>' + esc(g.branch) + '</b>' + (g.login ? ', as ' + esc(g.login) : '') + '. The token is forgotten when this tab is closed or reloaded.</p>' +
        (g.push === false ? '<div class="note warn">Your GitHub account cannot write to this repository, so publishing will fail.</div>' : '') +
        (g.write === false ? '<div class="note warn">' + cantSave + '</div>' : g.write ? '<p class="small okline">The token can save to this repository.</p>' : '') +
        '<div class="row"><button class="btn ghost sm" type="button" data-act="reload">Load the settings from GitHub again</button><button class="link" type="button" data-act="disconnect">Disconnect</button></div></div>';
    }
    return '<div class="panel" id="connect"><h3>Connect to GitHub to publish</h3>' +
      '<p class="muted">You can edit and preview without connecting. Publishing saves config/site.json, and any new logos, in the repository that serves this website.</p>' +
      connectForm() + '</div>';
  }
  function connectForm() {
    const r = guessRepo();
    return '<form class="form" data-form="connect" autocomplete="off" novalidate>' +
        field('Repository', '<input name="repo" placeholder="owner/repository" value="' + esc(r.owner && r.repo ? r.owner + '/' + r.repo : '') + '" spellcheck="false" autocapitalize="off" autocomplete="off">', 'Filled in from the website’s address where possible') +
        field('Branch', '<input name="branch" placeholder="The default branch" value="' + esc(r.branch || '') + '" spellcheck="false" autocapitalize="off" autocomplete="off">', 'Leave empty to use the branch GitHub Pages publishes, usually main') +
        field('Access token', '<input name="token" type="password" placeholder="github_pat_…" spellcheck="false" autocapitalize="off" autocomplete="off">', 'Kept in this tab’s memory only and sent only to GitHub', 'wide') +
        '<div class="wide row"><button class="btn" type="submit">Connect</button></div>' +
      '</form>' +
      '<details class="howto"><summary>How to make a token</summary><ol>' +
        '<li><a href="' + esc(newTokenUrl(r.owner, r.repo)) + '" target="_blank" rel="noopener noreferrer">Open GitHub’s new-token page, filled in for this panel</a>. It sets a name, a 30-day expiry and the permissions: Contents: Read and write, and Pages: Read-only.</li>' +
        '<li>Under Repository access, choose Only select repositories and pick this website’s repository.</li>' +
        '<li>Press Generate token, copy it and paste it above. Don’t share it or save it in a file.</li>' +
        '<li>If the page does not fill itself in: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token, then under Permissions add Contents with Read and write.</li>' +
      '</ol></details>';
  }
  // Publish before connecting: connect in a dialog, then carry on publishing
  function connectDialog() {
    modal('<h3 id="mh">Connect to GitHub to publish</h3>' +
      '<p class="muted">Publishing saves the settings, and any new logos, in the repository that serves this website. Connect once in this tab; the token is forgotten when the tab closes.</p>' +
      connectForm() +
      '<p class="small muted" style="margin-top:14px">No token? <a href="#publish" data-close>Publish without a token</a> by uploading the settings file on GitHub yourself.</p>',
      (box, close) => {
        const f = $('form', box);
        f.addEventListener('submit', async (e) => { e.preventDefault(); if (await onConnect(f)) { close(); publish(); } });
      });
    const f = $('#modal form');
    const next = f && (f.repo.value ? f.token : f.repo);
    if (next) next.focus();
  }
  function lastHtml() {
    const l = A.last;
    return '<div class="note okn"><b>Published ' + esc(timeText(l.at)) + '.</b> ' + (l.url ? '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">See the change on GitHub</a>. ' : '') + '<span data-build>' + esc(buildText()) + '</span></div>';
  }
  function noticePreview() {
    const a = clean(A.draft).announcement;
    if (!a.text) return '<p class="muted">Write a message to see the notice bar.</p>';
    return (a.on ? '' : '<p class="muted small">Switched off: visitors don’t see it.</p>') +
      '<div class="annc ' + a.tone + '"><div class="in"><p>' + esc(a.text) + (a.link ? ' <a>' + esc(a.linkText || 'Read more') + '</a>' : '') + '</p><span class="x" aria-hidden="true">×</span></div></div>';
  }
  function plansPreview() {
    const keep = G.cfg;
    G.cfg = clean(A.draft);
    const h = G.site.plansHtml('site');
    G.cfg = keep;
    return h || '<p class="muted">Give a plan a name to see it here.</p>';
  }
  function contactPreview() {
    const c = clean(A.draft).contact;
    const items = [];
    if (c.whatsapp) items.push('<a>WhatsApp us</a><small>wa.me/' + esc(c.whatsapp) + '</small>');
    if (c.link) items.push('<a>' + esc(c.linkText || 'Contact') + '</a><small>' + esc(c.link) + '</small>');
    return items.length ? '<p class="muted small">Added to the footer links:</p><div class="foot-links">' + items.map((x) => '<span>' + x + '</span>').join('') + '</div>' : '<p class="muted">Nothing is added to the footer.</p>';
  }
  function statesText(list) {
    return list && list.length ? list.map((c) => G.STATE_NAME[c] || 'unknown code ' + c).join(', ') : 'All states';
  }

  /* ---------------- rendering ---------------- */
  function render() {
    const view = $('#view');
    view.innerHTML = VIEWS[A.sec]();
    refreshProbs();
    status();
  }
  // re-render the section, keeping the scroll position and the focus where it can
  function rerender(focusSel) {
    const y = root.scrollY;
    const a = document.activeElement;
    const key = a && a.dataset && a.dataset.k;
    render();
    root.scrollTo(0, y);
    const f = (focusSel && $(focusSel)) || (key && $('[data-k="' + key + '"]'));
    if (f && !f.disabled) f.focus({ preventScroll: true });
  }
  function route() {
    if (!A.ready) return;
    const h = decodeURIComponent((location.hash || '').slice(1));
    const first = !A.routed;
    A.routed = true;
    A.sec = SEC[h] ? h : 'overview';
    $$('.rail a').forEach((a) => { const on = a.getAttribute('href') === '#' + A.sec; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#crumb').textContent = SEC[A.sec];
    document.title = SEC[A.sec] + ' · Milaan admin';
    setNav(false);
    render();
    if (!first) { root.scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }
  }
  function setNav(on) {
    document.body.classList.toggle('nav-open', on);
    const scrim = $('.scrim');
    if (scrim) scrim.hidden = !on;
    const b = $('.menu-btn');
    if (b) b.setAttribute('aria-expanded', String(on));
  }
  function live(kind, el) {
    if (kind === 'notice') { const p = $('[data-pv=notice]'); if (p) p.innerHTML = noticePreview(); }
    else if (kind === 'plans') { const p = $('[data-pv=plans]'); if (p) p.innerHTML = plansPreview(); }
    else if (kind === 'contact') { const p = $('[data-pv=contact]'); if (p) p.innerHTML = contactPreview(); }
    else if (kind === 'mk-show') { const r = el.closest('.amk'); if (r) r.classList.toggle('off', !el.checked); }
    else if (kind === 'mk-name') {
      const fs = el.closest('fieldset');
      const id = fs && fs.dataset.id;
      if (!id) return;
      const m = mview(id);
      $('legend', fs).textContent = m.name;
      const row = $('.amk[data-id="' + id + '"]');
      if (row) { $('.amk-name b', row).textContent = m.name; const b = $('.mk', row); if (b) b.outerHTML = G.markets.badge(m, 40); }
    } else if (kind === 'due-states') { const s = $('[data-states="' + el.dataset.i + '"]'); if (s) s.textContent = statesText(getPath(A.draft, el.dataset.k)); }
  }
  function onEdit(e) {
    if (!A.ready) return;
    const el = e.target;
    if (el.id === 'logoFile') { if (e.type === 'change') { const f = el.files[0]; el.value = ''; onLogo(f, logoFor).catch(() => toast('Could not read that image.', true)); } return; }
    if (el.id === 'importFile') { if (e.type === 'change') { const f = el.files[0]; el.value = ''; importFile(f); } return; }
    if (el.dataset.pm != null) {
      const i = +el.dataset.pm;
      const box = el.parentElement;
      const m = $('[data-part=m]', box).value, y = $('[data-part=y]', box).value;
      if (A.draft.dueDates[i]) A.draft.dueDates[i].period = m && y ? y + '-' + m : '';
      save(); refreshProbs();
      return;
    }
    const k = el.dataset.k;
    if (!k) return;
    const t = el.dataset.t;
    let val = el.type === 'checkbox' ? el.checked : el.value;
    if (t === 'inv') val = !el.checked;
    else if (t === 'lines') val = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else if (t === 'list') val = el.value.split(/[›>]/).map((s) => s.trim()).filter(Boolean);
    else if (t === 'states') val = el.value.split(/[^0-9]+/).filter(Boolean).map((s) => s.padStart(2, '0'));
    setPath(A.draft, k, val);
    const c = el.closest('.field') && $('[data-count]', el.closest('.field'));
    if (c) c.textContent = String(el.value.length);
    if (el.dataset.live) live(el.dataset.live, el);
    save(); refreshProbs();
  }

  /* ---------------- actions ---------------- */
  async function act(name, b) {
    if (!A.ready) { toast('Still loading the settings. Try again in a moment.'); return; }
    const i = b.dataset.i != null ? +b.dataset.i : -1;
    const d = +b.dataset.d || 0;
    const swap = (list, j) => { const k = j + d; if (k < 0 || k >= list.length) return false; [list[j], list[k]] = [list[k], list[j]]; return true; };
    switch (name) {
      case 'preview': return preview();
      case 'publish': return publish();
      case 'download': return download();
      case 'import': { const f = $('#importFile'); if (f) f.click(); return; }
      case 'reload': {
        busy('Loading the settings from GitHub…');
        try { await pull(); rerender(); toast('Loaded the settings published on GitHub. Your unpublished changes are kept.'); } catch (e) { if (e.status === 401) disconnect(); rerender(); toast(e.message, true); } finally { done(); }
        return;
      }
      case 'disconnect': disconnect(); rerender(); toast('Disconnected. The token is forgotten.'); return;
      case 'token-fix': writeHelp(); return;
      case 'discard':
        if (!(await ask('Discard unpublished changes?', 'The draft goes back to the live settings. This cannot be undone.', 'Discard changes', true))) return;
        A.draft = clone(A.pub); A.logos = {}; await saveLogos(); save(); rerender(); toast('Changes discarded.');
        return;
      case 'mk-move': return moveMarket(b.dataset.id, d);
      case 'mk-reset': {
        const mk = A.draft.markets || {};
        for (const id of Object.keys(mk)) delete mk[id].order;
        save(); rerender(); toast('The marketplaces are back in the built-in order.');
        return;
      }
      case 'mk-add':
        modal('<h3 id="mh">Add a marketplace</h3><form data-form="mk-add" novalidate><label class="field"><span>Name</span><input name="name" maxlength="40" placeholder="For example, a regional marketplace" autocomplete="off"></label><div class="row end" style="margin-top:16px"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn" type="submit">Add</button></div></form>',
          (box, close) => { $('form', box).onsubmit = (e) => { e.preventDefault(); if (addMarket(e.target.name.value)) close(); }; });
        return;
      case 'mk-del': {
        const x = (A.draft.extraMarkets || [])[i];
        if (!x || !(await ask('Remove ' + (x.name || 'this marketplace') + '?', 'Its upload card goes away from the website when you publish.', 'Remove', true))) return;
        A.draft.extraMarkets.splice(i, 1);
        if (A.draft.markets) delete A.draft.markets[x.id];
        delete A.logos[x.id]; await saveLogos();
        save(); rerender();
        return;
      }
      case 'logo-pick': { logoFor = b.dataset.id; const f = $('#logoFile'); if (f) f.click(); return; }
      case 'logo-del': {
        const id = b.dataset.id;
        delete A.logos[id]; await saveLogos();
        if (A.draft.markets && A.draft.markets[id]) delete A.draft.markets[id].logo;
        save(); rerender('[data-act="logo-pick"][data-id="' + id + '"]');
        return;
      }
      case 'plans-edit':
        A.draft.plans = clone(A.builtin.plans && A.builtin.plans.length ? A.builtin.plans : [{ name: 'Seller', tag: '', price: '₹0', period: 'every month', features: [], button: 'Start now', link: '#upload', status: 'live', note: '', pick: true }]);
        save(); rerender();
        return;
      case 'plans-reset':
        if (!(await ask('Go back to the built-in plans?', 'Your plan cards are removed from the draft and the website shows the plans written into the page.', 'Use the built-in plans'))) return;
        A.draft.plans = null; save(); rerender();
        return;
      case 'plan-add':
        A.draft.plans.push({ name: '', tag: '', price: '', period: '', features: [], button: '', link: '', status: 'soon', note: '', pick: false });
        save(); rerender();
        { const el = $('[data-k="plans.' + (A.draft.plans.length - 1) + '.name"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }
        return;
      case 'plan-del':
        if (!(await ask('Remove plan ' + (i + 1) + '?', 'It is removed from the draft.', 'Remove', true))) return;
        A.draft.plans.splice(i, 1);
        if (!A.draft.plans.length) A.draft.plans = null;
        save(); rerender();
        return;
      case 'plan-move': if (swap(A.draft.plans, i)) { save(); rerender('[data-act="plan-move"][data-i="' + (i + d) + '"][data-d="' + d + '"]'); } return;
      case 'faq-edit':
        A.draft.faq = clone(A.builtin.faq && A.builtin.faq.length ? A.builtin.faq : [{ q: '', a: '' }]);
        save(); rerender();
        return;
      case 'faq-reset':
        if (!(await ask('Go back to the built-in questions?', 'Your questions are removed from the draft and the website shows the questions written into the page.', 'Use the built-in questions'))) return;
        A.draft.faq = null; save(); rerender();
        return;
      case 'faq-add':
        A.draft.faq.push({ q: '', a: '' });
        save(); rerender();
        { const el = $('[data-k="faq.' + (A.draft.faq.length - 1) + '.q"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }
        return;
      case 'faq-del':
        A.draft.faq.splice(i, 1);
        if (!A.draft.faq.length) A.draft.faq = null;
        save(); rerender();
        return;
      case 'faq-move': if (swap(A.draft.faq, i)) { save(); rerender('[data-act="faq-move"][data-i="' + (i + d) + '"][data-d="' + d + '"]'); } return;
      case 'due-add': {
        const t = new Date();
        const pm = t.getMonth() === 0 ? 12 : t.getMonth(), py = t.getMonth() === 0 ? t.getFullYear() - 1 : t.getFullYear();
        A.draft.dueDates.push({ form: 'GSTR-3B', period: py + '-' + pad(pm), date: '', states: [], note: '' });
        save(); rerender();
        { const el = $('[data-k="dueDates.' + (A.draft.dueDates.length - 1) + '.date"]'); if (el) el.focus(); }
        return;
      }
      case 'due-del': A.draft.dueDates.splice(i, 1); save(); rerender(); return;
    }
  }
  async function onConnect(form) {
    const repo = form.repo.value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const m = repo.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/);
    if (!m) { toast('Write the repository as owner/repository.', true); form.repo.focus(); return false; }
    const branch = form.branch.value.trim();
    if (branch && (!/^[A-Za-z0-9._/-]{1,100}$/.test(branch) || branch.includes('..'))) { toast('That branch name is not valid.', true); form.branch.focus(); return false; }
    const tok = form.token.value.trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) { toast(tok ? 'That does not look like a GitHub token. Fine-grained tokens start with github_pat_.' : 'Paste the access token first.', true); form.token.focus(); return false; }
    busy('Connecting to GitHub…');
    try {
      await connect(m[1], m[2], branch, tok);
      form.token.value = '';
      rerender();
      if (A.gh.write !== false) toast('Connected. The draft now builds on the settings published on GitHub.');
      if (tok.startsWith('ghp_')) toast('This is a classic token, which can reach all your repositories. A fine-grained token for this repository alone is safer.', true);
      return true;
    } catch (e) {
      toast(e.message, true);
      return false;
    } finally { done(); }
  }

  /* ---------------- start ---------------- */
  function bindShell() {
    $('.menu-btn').addEventListener('click', () => setNav(true));
    $$('[data-nav-close]').forEach((b) => b.addEventListener('click', () => setNav(false)));
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled || b.closest('#modal')) return;
      e.preventDefault();
      act(b.dataset.act, b);
    });
    root.addEventListener('hashchange', route);
    const view = $('#view');
    view.addEventListener('input', onEdit);
    view.addEventListener('change', onEdit);
    view.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.dataset.form === 'connect') onConnect(e.target).then((c) => { if (c && A.gh && A.gh.write === false) writeHelp(); }); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) setNav(false); });
  }
  async function init() {
    bindShell();
    $('#view').innerHTML = '<p class="muted" role="status" style="padding:24px 0">Loading the settings…</p>';
    const [pl, fresh] = await Promise.all([
      G.kv.get('adm-logos').catch(() => null),
      fetch(CFG_PATH, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => clean(j || {}), () => clean({})),
      loadBuiltins()
    ]);
    const st = G.store.get('adm-draft', null);
    A.logos = {};
    if (pl && typeof pl === 'object') {
      for (const id of Object.keys(pl)) {
        const L = pl[id];
        if (/^[a-z0-9]{1,24}$/.test(id) && L && G.site.SAFE_LOGO.test(L.path || '') && G.site.PREVIEW_IMG.test(L.data || '')) A.logos[id] = { path: L.path, data: L.data, up: L.up || '' };
      }
    }
    if (st && st.cfg && typeof st.cfg === 'object') {
      A.draft = st.cfg;
      A.pub = st.base ? clean(st.base) : clone(fresh);
      rebase(fresh);
    } else {
      A.draft = clone(fresh);
      A.pub = clone(fresh);
    }
    A.draft.markets = A.draft.markets || {};
    A.draft.extraMarkets = A.draft.extraMarkets || [];
    A.draft.dueDates = A.draft.dueDates || [];
    save();
    A.ready = true;
    route();
  }
  init().catch((e) => {
    console.error(e);
    const v = $('#view');
    if (v) v.innerHTML = '<div class="note bad" style="margin-top:24px"><b>The admin panel could not start.</b> ' + esc(e && e.message ? e.message : String(e)) + '. Reload the page to try again.</div>';
    const st = $('#state');
    if (st) { st.className = 'chip bad'; st.textContent = 'Not loaded'; }
  });
})(window);
