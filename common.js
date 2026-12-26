/* common.js — shared helpers for the public site AND the admin panel.
   FLAT LAYOUT: no folders; every script is loaded from the same directory. */
(() => {
  'use strict';
  const C = window.BKH_CONFIG || {};
  const SEED = window.BKH_SEED;
  // Accept SUPABASE_URL with or without a trailing /rest/v1/ — only the origin is used.
  let SB = ''; try { SB = C.SUPABASE_URL ? new URL(String(C.SUPABASE_URL).trim()).origin : ''; } catch { }
  const KEY = String(C.SUPABASE_ANON_KEY || '').trim();
  const configured = !!(SB && KEY);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fa = n => Number(n || 0).toLocaleString('fa-IR');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u, fb = '') => {
    if (!u || !String(u).trim()) return fb;
    try { const x = new URL(String(u), location.href); return (x.protocol === 'https:' || x.origin === location.origin) ? x.href : fb; } catch { return fb; }
  };
  const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const base = () => String(C.SITE_URL || location.origin).replace(/\/$/, '');
  const absUrl = p => base() + '/' + String(p || '').replace(/^\//, '');
  /* clean, extension-less URLs (GitHub Pages serves products.html at /products) */
  const productUrl = p => 'product?p=' + encodeURIComponent(p.slug);
  const catUrl = s => 'products?c=' + encodeURIComponent(s);
  const brandUrl = s => 'products?b=' + encodeURIComponent(s);
  const ICONS = ['fridge', 'washer', 'split', 'tv', 'heater', 'dishwasher', 'oven', 'vacuum'];
  const isEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s) && s.length <= 254;
  const isMobile = s => /^09\d{9}$/.test(s);

  /* ---------- Supabase REST ---------- */
  // New "sb_publishable_…" keys are NOT JWTs: they must be sent only as `apikey`, never as Bearer.
  const hdr = (token, extra) => {
    const h = { apikey: KEY, 'Content-Type': 'application/json', ...extra };
    const bearer = token || (KEY.startsWith('eyJ') ? KEY : '');
    if (bearer) h.Authorization = 'Bearer ' + bearer;
    return h;
  };
  async function rest(path, { method = 'GET', body, token, headers = {}, timeout = 12000 } = {}) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(`${SB}/rest/v1/${path}`, { method, signal: ctrl.signal, headers: hdr(token, headers), body: body === undefined ? undefined : JSON.stringify(body) });
      const txt = await res.text();
      if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; try { e.detail = JSON.parse(txt); } catch { } throw e; }
      return txt ? JSON.parse(txt) : null;
    } finally { clearTimeout(t); }
  }
  const rpc = (name, args, token) => rest('rpc/' + name, { method: 'POST', body: args || {}, token });

  /* ---------- auth (admin: password / customers: email OTP) ---------- */
  function makeAuth(store, key) {
    let s = null; try { s = JSON.parse(store.getItem(key)); } catch { }
    const save = j => { s = { access_token: j.access_token, refresh_token: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: (j.user && j.user.email) || (s && s.email) || '', uid: (j.user && j.user.id) || (s && s.uid) || '' }; try { store.setItem(key, JSON.stringify(s)); } catch { } return s; };
    const call = async (path, body) => {
      const r = await fetch(`${SB}/auth/v1/${path}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { }
      if (!r.ok) { const e = new Error(j.msg || j.error_description || 'auth'); e.status = r.status; e.code = j.error_code || j.code || ''; throw e; }
      return j;
    };
    return {
      get: () => s,
      async password(email, pw) { return save(await call('token?grant_type=password', { email, password: pw })); },
      async sendOtp(email) { await call('otp', { email, create_user: true }); },
      async verifyOtp(email, token) { return save(await call('verify', { type: 'email', email, token })); },
      async token() {
        if (!s) throw Object.assign(new Error('no session'), { status: 401 });
        if (s.exp - Date.now() < 60000) {
          try { save(await call('token?grant_type=refresh_token', { refresh_token: s.refresh_token })); }
          catch { s = null; try { store.removeItem(key); } catch { } throw Object.assign(new Error('expired'), { status: 401 }); }
        }
        return s.access_token;
      },
      async logout() { const t = s && s.access_token; s = null; try { store.removeItem(key); } catch { } if (t) fetch(`${SB}/auth/v1/logout`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }).catch(() => { }); }
    };
  }

  /* ---------- products & pricing ---------- */
  // unit price after percent discount, rounded to 1000 toman. Integer math: MUST match place_order() in schema.sql
  const unitPrice = (base, pct) => pct > 0 ? Math.floor((base * (100 - pct) + 50000) / 100000) * 1000 : base;
  const norm = p => {
    const base = Math.max(0, Number(p.price) || 0), pct = Math.min(90, Math.max(0, Math.round(Number(p.discount_percent) || 0)));
    const price = unitPrice(base, pct);
    const old = pct > 0 ? base : (p.old_price && Number(p.old_price) > price ? Number(p.old_price) : null);
    let images = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
    if (!images.length && p.image) images = [p.image];
    const image = images[0] || p.image || '';
    return { ...p, base_price: base, discount_percent: pct, price, old_price: old, image, images, specs: Array.isArray(p.specs) ? p.specs.filter(s => s && s.k) : [], stock: ['in', 'out', 'soon'].includes(p.stock) ? p.stock : 'in' };
  };
  const discountPct = p => (p.old_price && p.old_price > p.price) ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const tone = p => 't' + ([...String(p.slug)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4);

  let dataP;
  function loadData() {
    return dataP || (dataP = (async () => {
      if (!configured) return JSON.parse(JSON.stringify(SEED));
      const [categories, brands, products, rows] = await Promise.all([
        rest('categories?select=*&order=sort.asc'), rest('brands?select=*&order=sort.asc'),
        rest('products?select=*&published=eq.true&order=created_at.desc'), rest('settings?select=*')]);
      const st = {}; rows.forEach(r => st[r.key] = r.value);
      const S = SEED.settings;
      return { categories, brands, products, settings: { site: { ...S.site, ...(st.site || {}) }, promo: { ...S.promo, ...(st.promo || {}) }, shop: { ...S.shop, ...(st.shop || {}), methods: { ...S.shop.methods, ...((st.shop || {}).methods || {}) } }, agents: { customerChat: true, welcome: 'سلام! چطور می‌تونم کمکتون کنم؟', ...(st.agents || {}) } } };
    })().catch(e => { dataP = null; throw e; }));
  }

  /* ---------- cart (localStorage) ---------- */
  const cart = {
    get() { try { const o = JSON.parse(localStorage.getItem('bkh_cart')); if (!o || typeof o !== 'object' || Array.isArray(o)) return {}; const r = {}; for (const k in o) { const n = Math.floor(Number(o[k])); if (/^[a-z0-9-]{2,60}$/.test(k) && n > 0) r[k] = Math.min(20, n); } return r; } catch { return {}; } },
    set(o) { try { localStorage.setItem('bkh_cart', JSON.stringify(o)); } catch { } document.dispatchEvent(new Event('cart:change')); },
    add(slug, n = 1) { const o = cart.get(); o[slug] = Math.min(20, (o[slug] || 0) + n); cart.set(o); },
    setQty(slug, q) { const o = cart.get(); if (q <= 0) delete o[slug]; else o[slug] = Math.min(20, q); cart.set(o); },
    clear() { cart.set({}); },
    count() { return Object.values(cart.get()).reduce((a, n) => a + n, 0); },
    promo() { try { return (localStorage.getItem('bkh_promo') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24); } catch { return ''; } },
    setPromo(c) { try { c ? localStorage.setItem('bkh_promo', c) : localStorage.removeItem('bkh_promo'); } catch { } document.dispatchEvent(new Event('cart:change')); }
  };
  // totals. MUST match place_order() in schema.sql (the server recomputes everything)
  function totals(lines, promo, shop, code) {
    const subtotal = lines.reduce((a, l) => a + l.p.price * l.qty, 0);
    const list = lines.reduce((a, l) => a + (l.p.old_price || l.p.price) * l.qty, 0);
    const okCode = !!(code && promo && promo.active && promo.code && String(promo.code).toUpperCase() === code);
    const discount = okCode ? Math.floor(subtotal * (Number(promo.percent) || 0) / 100) : 0;
    const shipping = Math.max(0, Number(shop && shop.shipping) || 0);
    return { subtotal, savings: list - subtotal, discount, okCode, shipping, total: subtotal - discount + (lines.length ? shipping : 0) };
  }

  /* ---------- smart SEO ---------- */
  const truncate = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n - 1), i = cut.lastIndexOf(' '); return (i > n * .6 ? cut.slice(0, i) : cut) + '…'; };
  const siteName = st => (st && st.site && st.site.name) || 'بخارچی';
  const seo = {
    truncate,
    autoTitle(p, st) { const room = 60 - siteName(st).length - 3; return truncate(`خرید ${p.name}${p.model && !p.name.includes(p.model) ? ' ' + p.model : ''} | قیمت`, room).replace(/[\s|…]+$/, ''); },
    autoDesc(p, st, bn) { const d = discountPct(p); return truncate(`خرید آنلاین ${p.name}${p.model && !p.name.includes(p.model) ? ' مدل ' + p.model : ''}${bn ? ' از برند ' + bn : ''} با ${d ? 'تخفیف ' + fa(d) + ' درصدی و ' : ''}قیمت ${fa(p.price)} تومان. گارانتی اصالت کالا و ارسال به سراسر کشور از ${siteName(st)}.`, 155); },
    title: (p, st) => (p.seo_title && p.seo_title.trim()) || seo.autoTitle(p, st),
    desc: (p, st, bn) => (p.seo_description && p.seo_description.trim()) || seo.autoDesc(p, st, bn),
    meta(attr, key, val) { let el = document.head.querySelector(`meta[${attr}="${key}"]`); if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); } el.setAttribute('content', val); },
    apply({ title, description, path, image, type = 'website', noindex = false, jsonld = [] }, st) {
      const name = siteName(st), full = title ? `${title} | ${name}` : name;
      document.title = full;
      const url = absUrl(path || '');
      const src = image || (st && st.site && st.site.og_image) || 'og-image.jpg';
      const imgAbs = src.startsWith('https://') ? src : absUrl(src);
      seo.meta('name', 'description', description);
      seo.meta('name', 'robots', noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1');
      let can = document.head.querySelector('link[rel="canonical"]'); if (!can) { can = document.createElement('link'); can.rel = 'canonical'; document.head.appendChild(can); } can.href = url;
      [['property', 'og:title', full], ['property', 'og:description', description], ['property', 'og:url', url], ['property', 'og:type', type], ['property', 'og:image', imgAbs], ['property', 'og:site_name', name], ['property', 'og:locale', 'fa_IR'],
       ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', full], ['name', 'twitter:description', description], ['name', 'twitter:image', imgAbs]].forEach(([a, k, v]) => seo.meta(a, k, v));
      let ld = document.getElementById('ld-dynamic'); if (!ld) { ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.id = 'ld-dynamic'; document.head.appendChild(ld); }
      ld.textContent = JSON.stringify(jsonld.length === 1 ? jsonld[0] : { '@context': 'https://schema.org', '@graph': jsonld.map(j => { const c = { ...j }; delete c['@context']; return c; }) });
    },
    breadcrumb: items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: absUrl(it[1]) })) }),
    itemList: ps => ({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: ps.slice(0, 24).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: absUrl(productUrl(p)), name: p.name })) }),
    product(p, st, bn, cn) {
      const imgs = (p.images && p.images.length) ? p.images.map(u => safeUrl(u)).filter(Boolean) : (p.image ? [safeUrl(p.image)] : [absUrl('og-image.jpg')]);
      const o = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: seo.desc(p, st, bn), sku: p.sku || p.slug, image: imgs, url: absUrl(productUrl(p)) };
      if (bn) o.brand = { '@type': 'Brand', name: bn }; if (p.model) o.mpn = p.model; if (cn) o.category = cn;
      o.offers = { '@type': 'Offer', url: absUrl(productUrl(p)), priceCurrency: 'IRR', price: String(p.price * 10), itemCondition: 'https://schema.org/NewCondition', availability: p.stock === 'out' ? 'https://schema.org/OutOfStock' : p.stock === 'soon' ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock', seller: { '@type': 'Organization', name: siteName(st) } };
      return o;
    },
    sitemap(products, categories) {
      const u = (loc, last) => `  <url><loc>${esc(absUrl(loc))}</loc>${last ? `<lastmod>${esc(String(last).slice(0, 10))}</lastmod>` : ''}</url>`;
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` + [u(''), u('products'), u('about'), u('contact'), u('terms'), u('privacy'), ...categories.map(c => u(catUrl(c.slug))), ...products.filter(p => p.published !== false).map(p => u(productUrl(p), p.updated_at))].join('\n') + '\n</urlset>\n';
    }
  };

  const cust = configured ? makeAuth(localStorage, 'bkh_cs') : null;   // customer session (email OTP)
  window.BKH = { cust, C, SB, KEY, SEED, configured, $, $$, fa, esc, safeUrl, debounce, rest, rpc, makeAuth, norm, unitPrice, discountPct, tone, loadData, cart, totals, seo, productUrl, catUrl, brandUrl, absUrl, ICONS, siteName, isEmail, isMobile };
})();

/* hidden © → admin */
document.addEventListener('click', function (e) {
  var a = e.target && e.target.closest && e.target.closest('a.admin-secret');
  if (!a) return;
  e.preventDefault();
  var base = (window.BKH_CONFIG && window.BKH_CONFIG.SITE_URL) || '';
  var url = base ? (base.replace(/\/$/, '') + '/admin.html') : 'admin.html';
  location.assign(url);
}, true);
