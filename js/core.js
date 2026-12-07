/* Milaan GST — core utilities. Pure functions; safe to load in Node for tests. */
(function (root) {
  'use strict';
  const G = (root.GST = root.GST || {});
  G.BRAND = 'Milaan';
  G.VERSION = '1.0.0';

  /* ---------------- numbers ---------------- */
  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v instanceof Date) return 0;
    let s = String(v).trim();
    if (!s || s === '-' || /^n\/?a$/i.test(s)) return 0;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/₹|INR|Rs\.?/gi, '').replace(/[,\s]/g, '');
    if (/-$/.test(s) && s.length > 1) { neg = !neg; s = s.slice(0, -1); }
    if (s.endsWith('%')) s = s.slice(0, -1);
    const n = parseFloat(s);
    if (!isFinite(n)) return 0;
    return neg ? -n : n;
  }
  function r2(x) {
    if (!x || !isFinite(x)) return 0;
    const s = x < 0 ? -1 : 1;
    const v = s * Math.round(Math.abs(x) * 100 + 1e-7) / 100;
    return v === 0 ? 0 : v;
  }
  const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
  const fmt2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  function money(x, dec) {
    const v = r2(x || 0);
    return (v < 0 ? '−' : '') + '₹' + (dec === 0 ? fmt0 : fmt2).format(Math.abs(v));
  }
  function amt(x, dec) {
    const v = r2(x || 0);
    return (v < 0 ? '−' : '') + (dec === 0 ? fmt0 : fmt2).format(Math.abs(v));
  }
  function short(x) {
    const a = Math.abs(x || 0), sg = x < 0 ? '−' : '';
    if (a >= 1e7) return sg + '₹' + (a / 1e7).toFixed(2) + ' Cr';
    if (a >= 1e5) return sg + '₹' + (a / 1e5).toFixed(2) + ' L';
    return sg + '₹' + fmt0.format(a);
  }
  const int = (x) => fmt0.format(Math.round(x || 0));
  const pct = (x, d) => (isFinite(x) ? (x * 100).toFixed(d == null ? 1 : d) : '0.0') + '%';

  /* ---------------- text ---------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normH = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const str = (v) => (v == null ? '' : String(v).trim());
  const upper = (v) => str(v).toUpperCase();
  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  /* ---------------- states ---------------- */
  const STATES = [
    ['01', 'Jammu & Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh', 1],
    ['05', 'Uttarakhand'], ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'],
    ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'],
    ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'],
    ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'],
    ['26', 'Dadra & Nagar Haveli & Daman & Diu', 1], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
    ['31', 'Lakshadweep', 1], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
    ['35', 'Andaman & Nicobar Islands', 1], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh', 1],
    ['97', 'Other Territory', 1]
  ];
  const STATE_NAME = {};
  const UT = {};
  STATES.forEach(([c, n, ut]) => { STATE_NAME[c] = n; if (ut) UT[c] = 1; });
  STATE_NAME['25'] = 'Daman & Diu'; UT['25'] = 1;
  STATE_NAME['28'] = 'Andhra Pradesh (Old)';
  STATE_NAME['96'] = 'Foreign Country';
  STATE_NAME['99'] = 'Centre Jurisdiction';
  const ALIAS = {
    'JAMMU KASHMIR': '01', 'JAMMU AND KASHMIR': '01', 'J K': '01', 'JK': '01',
    'HIMACHAL PRADESH': '02', 'HP': '02', 'PUNJAB': '03', 'PB': '03', 'CHANDIGARH': '04', 'CH': '04',
    'UTTARAKHAND': '05', 'UTTARANCHAL': '05', 'UK': '05', 'UT': '05', 'HARYANA': '06', 'HR': '06',
    'DELHI': '07', 'NEW DELHI': '07', 'NCT OF DELHI': '07', 'NATIONAL CAPITAL TERRITORY OF DELHI': '07', 'DL': '07',
    'RAJASTHAN': '08', 'RJ': '08', 'UTTAR PRADESH': '09', 'UP': '09', 'BIHAR': '10', 'BR': '10', 'SIKKIM': '11', 'SK': '11',
    'ARUNACHAL PRADESH': '12', 'AR': '12', 'NAGALAND': '13', 'NL': '13', 'MANIPUR': '14', 'MN': '14',
    'MIZORAM': '15', 'MZ': '15', 'TRIPURA': '16', 'TR': '16', 'MEGHALAYA': '17', 'ML': '17', 'ASSAM': '18', 'AS': '18',
    'WEST BENGAL': '19', 'WB': '19', 'JHARKHAND': '20', 'JH': '20', 'ODISHA': '21', 'ORISSA': '21', 'OR': '21', 'OD': '21',
    'CHHATTISGARH': '22', 'CHATTISGARH': '22', 'CHHATISGARH': '22', 'CT': '22', 'CG': '22',
    'MADHYA PRADESH': '23', 'MP': '23', 'GUJARAT': '24', 'GJ': '24',
    'DAMAN DIU': '26', 'DAMAN AND DIU': '26', 'DADRA NAGAR HAVELI': '26', 'DADRA AND NAGAR HAVELI': '26',
    'DADRA NAGAR HAVELI DAMAN DIU': '26', 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU': '26', 'DNHDD': '26', 'DD': '26', 'DN': '26', 'DH': '26',
    'MAHARASHTRA': '27', 'MH': '27', 'KARNATAKA': '29', 'KA': '29', 'GOA': '30', 'GA': '30',
    'LAKSHADWEEP': '31', 'LD': '31', 'KERALA': '32', 'KL': '32', 'TAMIL NADU': '33', 'TAMILNADU': '33', 'TN': '33',
    'PUDUCHERRY': '34', 'PONDICHERRY': '34', 'PY': '34',
    'ANDAMAN NICOBAR': '35', 'ANDAMAN NICOBAR ISLANDS': '35', 'ANDAMAN AND NICOBAR ISLANDS': '35', 'ANDAMAN AND NICOBAR': '35', 'AN': '35',
    'TELANGANA': '36', 'TS': '36', 'TG': '36', 'ANDHRA PRADESH': '37', 'AP': '37', 'LADAKH': '38', 'LA': '38',
    'OTHER TERRITORY': '97'
  };
  const stateCache = new Map();
  function stateCode(v) {
    if (v == null) return '';
    if (typeof v === 'number') v = String(v).padStart(2, '0');
    const raw = String(v).trim();
    if (!raw) return '';
    if (stateCache.has(raw)) return stateCache.get(raw);
    let out = '';
    const m = raw.match(/^(\d{1,2})(\s*[-–:]|\s|$)/);
    if (m && STATE_NAME[m[1].padStart(2, '0')]) out = m[1].padStart(2, '0');
    if (!out) {
      let k = raw.toUpperCase().replace(/^IN[-\s]/, '').replace(/&/g, ' AND ').replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim();
      const k2 = k.replace(/\bAND\b/g, ' ').replace(/\s+/g, ' ').trim();
      out = ALIAS[k] || ALIAS[k2] || '';
      if (!out) {
        for (const [c, n] of STATES) {
          const nn = n.toUpperCase().replace(/&/g, ' ').replace(/\s+/g, ' ');
          if (k2 === nn.replace(/\s+/g, ' ').trim()) { out = c; break; }
        }
      }
      if (!out && k2.length > 4) {
        let best = '', bd = 3;
        for (const name in ALIAS) {
          if (name.length < 5) continue;
          const nm = name.replace(/\bAND\b/g, ' ').replace(/\s+/g, ' ').trim();
          if (k2.includes(nm) && nm.length >= 5) { best = ALIAS[name]; bd = 0; break; }
          const d = lev(k2, nm);
          if (d < bd) { bd = d; best = ALIAS[name]; }
        }
        out = best;
      }
    }
    stateCache.set(raw, out);
    return out;
  }
  const stateLabel = (c) => (c ? c + '-' + (STATE_NAME[c] || 'Unknown') : '');

  /* ---------------- GSTIN ---------------- */
  const CP = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstinCheckChar(g14) {
    let factor = 2, total = 0;
    for (let i = g14.length - 1; i >= 0; i--) {
      const code = CP.indexOf(g14[i]);
      if (code < 0) return null;
      let add = factor * code;
      factor = factor === 2 ? 1 : 2;
      add = Math.floor(add / 36) + (add % 36);
      total += add;
    }
    return CP[(36 - (total % 36)) % 36];
  }
  const PAN_TYPES = { P: 'Individual', C: 'Company', H: 'HUF', F: 'Firm / LLP', A: 'Association of persons', T: 'Trust', B: 'Body of individuals', L: 'Local authority', J: 'Artificial juridical person', G: 'Government', E: 'LLP', K: 'Krish (insolvency)' };
  function gstinInfo(v) {
    const g = upper(v).replace(/\s+/g, '');
    const out = { gstin: g, valid: false, reason: '', state: '', stateName: '', pan: '', panType: '', entity: '', kind: '' };
    if (!g) { out.reason = 'Empty'; return out; }
    if (g.length !== 15) { out.reason = 'Must be 15 characters (has ' + g.length + ')'; return out; }
    if (!/^[0-9]{2}[0-9A-Z]{13}$/.test(g)) { out.reason = 'Only digits and capital letters allowed'; return out; }
    const st = g.slice(0, 2);
    if (!STATE_NAME[st]) { out.reason = 'Unknown state code ' + st; return out; }
    const chk = gstinCheckChar(g.slice(0, 14));
    if (chk !== g[14]) { out.reason = 'Check digit should be ' + chk; return out; }
    out.valid = true;
    out.state = st; out.stateName = STATE_NAME[st];
    out.pan = g.slice(2, 12);
    if (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(out.pan)) out.panType = PAN_TYPES[out.pan[3]] || 'Other';
    out.entity = g[12];
    out.kind = g[13] === 'C' ? 'TCS collector (e-commerce operator)' : g[13] === 'D' ? 'TDS deductor' : g[13] === 'Z' ? 'Regular / composition' : 'Special (UIN / NRTP / OIDAR)';
    return out;
  }
  const isGstin = (v) => gstinInfo(v).valid;
  function makeGstin(state, pan, entity, z) {
    const g14 = state + pan + (entity || '1') + (z || 'Z');
    return g14 + gstinCheckChar(g14);
  }

  /* ---------------- dates ---------------- */
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function ymd(y, m, d) {
    if (y < 100) y += 2000;
    if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > dim) return null;
    return { y, m, d };
  }
  function fromSerial(n) {
    const ms = Math.round((n - 25569) * 86400000);
    const dt = new Date(ms);
    return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) return fromSerial(v);
      if (v > 19900101 && v < 21001231) return ymd(Math.floor(v / 10000), Math.floor(v / 100) % 100, v % 100);
      if (v > 1e11) { const dt = new Date(v); return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
      return null;
    }
    const s = String(v).trim();
    if (!s) return null;
    let m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ymd(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/))) {
      let d = +m[1], mo = +m[2];
      if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
      return ymd(+m[3], mo, d);
    }
    if ((m = s.match(/^(\d{1,2})[-\s\/.]*([A-Za-z]{3,9})[-\s\/.,]*(\d{2,4})/))) {
      const mo = MON[m[2].toLowerCase().slice(0, m[2].toLowerCase().startsWith('sept') ? 4 : 3)];
      if (mo) return ymd(+m[3], mo, +m[1]);
    }
    if ((m = s.match(/^(?:[A-Za-z]{3},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/))) {
      const mo = MON[m[1].toLowerCase().slice(0, 3)];
      if (mo) return ymd(+m[3], mo, +m[2]);
    }
    if ((m = s.match(/^(\d{8})$/))) return ymd(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8));
    if (/^\d{5}(\.\d+)?$/.test(s)) return fromSerial(+s);
    return null;
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtDate = (d) => (d ? pad2(d.d) + '-' + pad2(d.m) + '-' + d.y : '');
  const isoDate = (d) => (d ? d.y + '-' + pad2(d.m) + '-' + pad2(d.d) : '');
  const dateKey = (d) => (d ? d.y * 10000 + d.m * 100 + d.d : 0);
  const fpOf = (m, y) => pad2(m) + y;
  const periodLabel = (m, y) => MONTHS[m - 1] + ' ' + y;
  const lastDay = (m, y) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function todayLocal() { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }; }
  function daysBetween(a, b) { return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000); }
  function addDays(a, n) { const t = new Date(Date.UTC(a.y, a.m - 1, a.d + n)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
  function fyOf(d) { const y = d.m >= 4 ? d.y : d.y - 1; return y + '-' + String((y + 1) % 100).padStart(2, '0'); }

  /* ---------------- GST rates ---------------- */
  const RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
  function snapRate(r) {
    if (!isFinite(r) || r <= 0.0001) return { rate: 0, odd: false };
    let best = RATES[0], bd = Infinity;
    for (const x of RATES) { const d = Math.abs(x - r); if (d < bd) { bd = d; best = x; } }
    const tol = best < 1 ? 0.03 : best < 5 ? 0.15 : 0.6;
    if (bd <= tol) return { rate: best, odd: false };
    return { rate: Math.round(r * 100) / 100, odd: true };
  }

  /* ---------------- B2CL threshold, HSN split ---------------- */
  const fpNum = (m, y) => y * 100 + m;
  G.b2clLimit = (m, y) => (fpNum(m, y) >= 202408 ? 100000 : 250000);
  G.hsnSplit = (m, y) => fpNum(m, y) >= 202505;

  /* ---------------- storage ---------------- */
  const store = {
    get(k, d) { try { const v = root.localStorage && root.localStorage.getItem('milaan:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { root.localStorage && root.localStorage.setItem('milaan:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { root.localStorage && root.localStorage.removeItem('milaan:' + k); } catch (e) { /* ignore */ } }
  };
  // tiny IndexedDB key-value store with memory fallback
  const memKV = new Map();
  let dbWait = null;
  // one connection for the page; a browser that never answers (blocked or private storage)
  // falls back to memory after a few seconds instead of leaving the page waiting
  function idb() {
    if (dbWait) return dbWait;
    dbWait = new Promise((res) => {
      let settled = false;
      const fin = (db) => { if (!settled) { settled = true; res(db); } };
      setTimeout(() => fin(null), 4000);
      try {
        const rq = root.indexedDB.open('milaan', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onsuccess = () => { const db = rq.result; db.onversionchange = () => { db.close(); dbWait = null; }; fin(db); };
        rq.onerror = () => fin(null);
        rq.onblocked = () => fin(null);
      } catch (e) { fin(null); }
    });
    return dbWait;
  }
  const kv = {
    async get(k) {
      const db = await idb();
      if (!db) return memKV.get(k);
      return new Promise((res) => { try { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(memKV.get(k)); } catch (e) { res(memKV.get(k)); } });
    },
    async set(k, v) {
      memKV.set(k, v);
      const db = await idb();
      if (!db) return;
      return new Promise((res) => { try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); } catch (e) { res(); } });
    },
    async del(k) {
      memKV.delete(k);
      const db = await idb();
      if (!db) return;
      return new Promise((res) => { try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(); t.onerror = () => res(); } catch (e) { res(); } });
    }
  };

  /* ---------------- seeded random (for sample data) ---------------- */
  function rng(seed) {
    let s = seed % 2147483647; if (s <= 0) s += 2147483646;
    const f = () => (s = (s * 16807) % 2147483647) / 2147483647;
    f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.wpick = (arr, w) => { const t = w.reduce((a, b) => a + b, 0); let x = f() * t; for (let i = 0; i < arr.length; i++) { x -= w[i]; if (x <= 0) return arr[i]; } return arr[arr.length - 1]; };
    return f;
  }

  Object.assign(G, {
    num, r2, sum, money, amt, short, int, pct, esc, normH, str, upper, lev,
    STATES, STATE_NAME, UT, stateCode, stateLabel,
    gstinCheckChar, gstinInfo, isGstin, makeGstin, PAN_TYPES,
    MONTHS, parseDate, fmtDate, isoDate, dateKey, fpOf, periodLabel, lastDay, todayLocal, daysBetween, addDays, fyOf, pad2, ymd,
    RATES, snapRate, store, kv, rng
  });
})(typeof window !== 'undefined' ? window : globalThis);
