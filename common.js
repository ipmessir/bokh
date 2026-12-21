/* common.js — shared helpers for the public site AND the admin panel.
   FLAT LAYOUT: no folders; all scripts are loaded from the same directory. */
(() => {
  'use strict';
  const C = window.BKH_CONFIG || {};
  const SEED = window.BKH_SEED;
  const configured = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fa = n => Number(n || 0).toLocaleString('fa-IR');
  // escape everything that comes from the database before it goes into innerHTML
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // only https URLs or same-origin/relative URLs are allowed
  const safeUrl = (u, fb = '') => {
    if (!u || !String(u).trim()) return fb;
    try { const x = new URL(String(u || ''), location.href); return (x.protocol === 'https:' || x.origin === location.origin) ? x.href : fb; } catch { return fb; }
  };
  const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const base = () => String(C.SITE_URL || location.origin).replace(/\/$/, '');
  const absUrl = p => base() + '/' + String(p || '').replace(/^\//, '');
  const productUrl = p => 'product.html?p=' + encodeURIComponent(p.slug);
  const ICONS = ['fridge', 'washer', 'split', 'tv', 'heater', 'dishwasher', 'oven', 'vacuum'];

  async function rest(path, { method = 'GET', body, token, headers = {}, timeout = 12000 } = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(`${C.SUPABASE_URL}/rest/v1/${path}`, {
        method, signal: ctrl.signal,
        headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + (token || C.SUPABASE_ANON_KEY), 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const txt = await res.text();
      if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; try { e.detail = JSON.parse(txt); } catch { } throw e; }
      return txt ? JSON.parse(txt) : null;
    } finally { clearTimeout(t); }
  }

  const norm = p => ({
    ...p,
    price: Number(p.price) || 0,
    old_price: p.old_price ? Number(p.old_price) : null,
    specs: Array.isArray(p.specs) ? p.specs.filter(s => s && s.k) : [],
    stock: ['in', 'out', 'soon'].includes(p.stock) ? p.stock : 'in'
  });
  const discountPct = p => (p.old_price && p.old_price > p.price) ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const tone = p => 't' + ([...String(p.slug)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4);

  let dataP;
  function loadData() {
    return dataP || (dataP = (async () => {
      if (!configured) return JSON.parse(JSON.stringify(SEED));
      const [categories, brands, products, rows] = await Promise.all([
        rest('categories?select=*&order=sort.asc'),
        rest('brands?select=*&order=sort.asc'),
        rest('products?select=*&published=eq.true&order=created_at.desc'),
        rest('settings?select=*')
      ]);
      const settings = {};
      rows.forEach(r => settings[r.key] = r.value);
      return { categories, brands, products, settings: { site: { ...SEED.settings.site, ...(settings.site || {}) } } };
    })().catch(e => { dataP = null; throw e; }));
  }

  /* ---------- smart SEO ---------- */
  const truncate = (s, n) => {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    const cut = s.slice(0, n - 1), i = cut.lastIndexOf(' ');
    return (i > n * .6 ? cut.slice(0, i) : cut) + '…';
  };
  const siteName = st => (st && st.site && st.site.name) || 'بخارچی';
  const seo = {
    truncate,
    autoTitle(p, st) {
      const room = 60 - siteName(st).length - 3;
      return truncate(`خرید ${p.name}${p.model && !p.name.includes(p.model) ? ' ' + p.model : ''} | قیمت`, room).replace(/[\s|…]+$/, '');
    },
    autoDesc(p, st, brandName) {
      const d = discountPct(p);
      return truncate(`خرید آنلاین ${p.name}${p.model && !p.name.includes(p.model) ? ' مدل ' + p.model : ''}${brandName ? ' از برند ' + brandName : ''} با ${d ? 'تخفیف ' + fa(d) + ' درصدی و ' : ''}قیمت ${fa(p.price)} تومان. گارانتی اصالت کالا و ارسال به سراسر کشور از ${siteName(st)}.`, 155);
    },
    title: (p, st) => (p.seo_title && p.seo_title.trim()) || seo.autoTitle(p, st),
    desc: (p, st, bn) => (p.seo_description && p.seo_description.trim()) || seo.autoDesc(p, st, bn),
    meta(attr, key, val) {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.setAttribute('content', val);
    },
    apply({ title, description, path, image, type = 'website', noindex = false, jsonld = [] }, st) {
      const name = siteName(st);
      const full = title ? `${title} | ${name}` : name;
      document.title = full;
      const url = absUrl(path || '');
      const src = image || (st && st.site && st.site.og_image) || 'og-image.jpg';
      const imgAbs = src.startsWith('https://') ? src : absUrl(src);
      seo.meta('name', 'description', description);
      seo.meta('name', 'robots', noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1');
      let can = document.head.querySelector('link[rel="canonical"]');
      if (!can) { can = document.createElement('link'); can.rel = 'canonical'; document.head.appendChild(can); }
      can.href = url;
      [['property', 'og:title', full], ['property', 'og:description', description], ['property', 'og:url', url], ['property', 'og:type', type],
       ['property', 'og:image', imgAbs], ['property', 'og:site_name', name], ['property', 'og:locale', 'fa_IR'],
       ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', full], ['name', 'twitter:description', description], ['name', 'twitter:image', imgAbs]
      ].forEach(([a, k, v]) => seo.meta(a, k, v));
      let ld = document.getElementById('ld-dynamic');
      if (!ld) { ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.id = 'ld-dynamic'; document.head.appendChild(ld); }
      ld.textContent = JSON.stringify(jsonld.length === 1 ? jsonld[0] : { '@context': 'https://schema.org', '@graph': jsonld.map(j => { const c = { ...j }; delete c['@context']; return c; }) });
    },
    breadcrumb(items) {
      return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: absUrl(it[1]) })) };
    },
    itemList(products) {
      return { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: products.slice(0, 24).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: absUrl(productUrl(p)), name: p.name })) };
    },
    product(p, st, brandName, catName) {
      const img = p.image ? safeUrl(p.image) : absUrl('og-image.jpg');
      const o = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: seo.desc(p, st, brandName), sku: p.sku || p.slug, image: [img], url: absUrl(productUrl(p)) };
      if (brandName) o.brand = { '@type': 'Brand', name: brandName };
      if (p.model) o.mpn = p.model;
      if (catName) o.category = catName;
      o.offers = { '@type': 'Offer', url: absUrl(productUrl(p)), priceCurrency: 'IRR', price: String(p.price * 10), itemCondition: 'https://schema.org/NewCondition',
        availability: p.stock === 'out' ? 'https://schema.org/OutOfStock' : p.stock === 'soon' ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock',
        seller: { '@type': 'Organization', name: siteName(st) } };
      return o;
    },
    sitemap(products, categories) {
      const u = (loc, last) => `  <url><loc>${esc(absUrl(loc))}</loc>${last ? `<lastmod>${esc(String(last).slice(0, 10))}</lastmod>` : ''}</url>`;
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        [u(''), u('products.html'), ...categories.map(c => u('products.html?category=' + encodeURIComponent(c.slug))),
         ...products.filter(p => p.published !== false).map(p => u(productUrl(p), p.updated_at))].join('\n') + '\n</urlset>\n';
    }
  };

  window.BKH = { C, SEED, configured, $, $$, fa, esc, safeUrl, debounce, rest, norm, discountPct, tone, loadData, seo, productUrl, absUrl, ICONS, siteName };
})();
