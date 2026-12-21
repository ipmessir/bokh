/* app.js — public site logic (home, products list, product page).
   FLAT LAYOUT: no folders. Data comes from Supabase (config.js) or falls back to seed.js. */
(() => {
  'use strict';
  const B = window.BKH;
  const { $, $$, fa, esc, safeUrl, C } = B;
  const page = document.body.dataset.page;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- toast ---------- */
  const toastEl = $('#toast'); let tt;
  function toast(m) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('show'), 2400); }

  /* ---------- cart (localStorage, display only) ---------- */
  const cart = {
    get() { try { const o = JSON.parse(localStorage.getItem('bkh_cart')); return o && typeof o === 'object' ? o : {}; } catch { return {}; } },
    add(slug) { const o = cart.get(); o[slug] = Math.min(20, (Number(o[slug]) || 0) + 1); try { localStorage.setItem('bkh_cart', JSON.stringify(o)); } catch { } cart.paint(); },
    count() { return Object.values(cart.get()).reduce((a, n) => a + (Number(n) || 0), 0); },
    paint() { const n = cart.count(), b = $('#cartCount'); b.hidden = !n; b.textContent = fa(n); }
  };

  /* ---------- header: drawer, cart, user ---------- */
  const drawer = $('#drawer'), scrim = $('#scrim'), openBtn = $('#menuOpen');
  function menu(open) {
    drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open));
    openBtn.setAttribute('aria-expanded', String(open)); scrim.hidden = !open;
    document.body.style.overflow = open ? 'hidden' : '';
    (open ? $('#menuClose') : openBtn).focus();
  }
  openBtn.addEventListener('click', () => menu(true));
  $('#menuClose').addEventListener('click', () => menu(false));
  scrim.addEventListener('click', () => menu(false));
  drawer.addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) menu(false); });
  $('#cartBtn').addEventListener('click', () => toast(cart.count() ? `${fa(cart.count())} کالا در سبد شما است؛ ثبت سفارش به‌زودی فعال می‌شود` : 'سبد خرید خالی است'));
  $('#userBtn').addEventListener('click', () => toast('ورود کاربران به‌زودی فعال می‌شود'));
  cart.paint();
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-add]'); if (!b || b.disabled) return;
    cart.add(b.dataset.add); toast('به سبد خرید اضافه شد');
  });

  /* ---------- notifications (poll DB; show in-page card + system notification if allowed) ---------- */
  const stack = $('#notifStack'), bell = $('#notifyBtn');
  const perm = () => ('Notification' in window) ? Notification.permission : 'unsupported';
  function paintBell() { bell.querySelector('.dot').hidden = perm() !== 'default'; bell.setAttribute('aria-label', perm() === 'granted' ? 'اعلان‌ها فعال است' : 'فعال‌سازی اعلان‌ها'); }
  async function askPermission() {
    if (perm() === 'unsupported') return toast('مرورگر شما از اعلان پشتیبانی نمی‌کند');
    if (perm() === 'denied') return toast('اعلان‌ها مسدود شده؛ از آیکون قفل کنار آدرس، گزینه اعلان‌ها را روی «اجازه» بگذارید');
    if (perm() === 'granted') return toast('اعلان‌ها فعال است');
    const r = await Notification.requestPermission();   // Chrome shows its native Allow / Block prompt
    paintBell();
    toast(r === 'granted' ? 'اعلان‌ها فعال شد' : 'اعلان‌ها مسدود شد');
  }
  bell.addEventListener('click', askPermission);
  paintBell();
  function softAsk() {
    if (perm() !== 'default' || localStorage.getItem('bkh_ask_dismissed')) return;
    const el = document.createElement('div'); el.className = 'ask'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'فعال‌سازی اعلان‌ها');
    el.innerHTML = '<p>از تخفیف‌ها و محصولات جدید باخبر شوید. اعلان‌ها را فعال می‌کنید؟</p><div class="row"><button type="button" data-a="no">بعداً</button><button type="button" class="ok" data-a="yes">فعال‌سازی</button></div>';
    el.addEventListener('click', async e => {
      const a = e.target.dataset.a; if (!a) return;
      try { localStorage.setItem('bkh_ask_dismissed', '1'); } catch { }
      el.remove(); if (a === 'yes') askPermission();
    });
    document.body.appendChild(el);
  }
  if (page !== '404') setTimeout(softAsk, 9000);

  function showNotice(n) {
    const card = document.createElement('div'); card.className = 'ncard'; card.setAttribute('role', 'status');
    const url = safeUrl(n.url);
    card.innerHTML = `<b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ''}${url ? `<a href="${esc(url)}">مشاهده</a>` : ''}<button type="button" aria-label="بستن">✕</button>`;
    card.querySelector('button').addEventListener('click', () => card.remove());
    stack.prepend(card); setTimeout(() => card.remove(), 14000);
    if (perm() === 'granted') {
      const opts = { body: n.body || '', icon: 'icon-192.png', lang: 'fa', dir: 'rtl', tag: n.id, data: { url } };
      navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification(n.title, opts) : new Notification(n.title, opts)).catch(() => { });
    }
  }
  const SEEN = 'bkh_notif_seen';
  async function poll() {
    try {
      let seen = localStorage.getItem(SEEN);
      if (!seen) { // first visit: remember the newest existing notice, do not replay history
        const r = await B.rest('notifications?select=publish_at&order=publish_at.desc&limit=1');
        localStorage.setItem(SEEN, r[0] ? r[0].publish_at : new Date().toISOString()); return;
      }
      const rows = await B.rest(`notifications?select=*&publish_at=gt.${encodeURIComponent(seen)}&order=publish_at.asc&limit=5`);
      for (const n of rows) { showNotice(n); seen = n.publish_at; }
      localStorage.setItem(SEEN, seen);
    } catch { /* offline or not configured: ignore */ }
  }
  if (B.configured) { poll(); setInterval(() => { if (!document.hidden || perm() === 'granted') poll(); }, C.POLL_MS || 6000); }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });

  /* ---------- product card markup ---------- */
  const picInner = (p, cat) => p.image && safeUrl(p.image)
    ? `<img src="${esc(safeUrl(p.image))}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="640" height="640">`
    : `<svg class="clay" aria-hidden="true"><use href="clay-icons.svg#clay-${esc(cat ? cat.icon : 'fridge')}"/></svg>`;
  function card(p, D) {
    const cat = D.categories.find(c => c.slug === p.category), br = D.brands.find(b => b.slug === p.brand);
    const pct = B.discountPct(p), out = p.stock === 'out', url = B.productUrl(p);
    return `<li class="card"><a class="pic ${B.tone(p)}" href="${url}" tabindex="-1" aria-hidden="true">${picInner(p, cat)}${pct ? `<span class="tag-sale">٪${fa(pct)}</span>` : ''}${out ? '<span class="tag-out">ناموجود</span>' : p.stock === 'soon' ? '<span class="tag-out">به‌زودی</span>' : ''}</a>
<div class="body"><span class="brand-name">${esc(br ? br.name : '')}</span><h3><a href="${url}">${esc(p.name)}</a></h3>${p.model ? `<span class="model" dir="auto">${esc(p.model)}</span>` : ''}
<div class="price"><span>${fa(p.price)} <small>تومان</small></span>${pct ? `<del>${fa(p.old_price)}</del>` : ''}</div>
<button class="add" type="button" data-add="${esc(p.slug)}" ${out || p.stock === 'soon' ? 'disabled' : ''}>${out ? 'ناموجود' : p.stock === 'soon' ? 'به‌زودی' : 'افزودن به سبد'}</button></div></li>`;
  }
  const errBox = el => { el.innerHTML = '<li class="empty">خطا در دریافت اطلاعات. اتصال اینترنت را بررسی کنید و صفحه را دوباره باز کنید.</li>'; };

  function footer(D) {
    const s = D.settings.site;
    [['phone', s.phone], ['email', s.email], ['address', s.address]].forEach(([k, v]) => {
      const el = $(`[data-site="${k}"]`); if (el) { el.textContent = v || ''; el.hidden = !v; }
    });
  }

  /* ---------- hero slider (transform based; swipe, arrows, dots, autoplay) ---------- */
  function initHero() {
    const root = $('#hero'); if (!root) return;
    const vp = $('.viewport', root), track = $('.track', root), slides = $$('.slide', track), dotsEl = $('.dots', root);
    let i = 0, paused = false, visible = true, drag = null, moved = false;
    const dots = slides.map((_, n) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', 'اسلاید ' + fa(n + 1)); b.addEventListener('click', () => go(n)); dotsEl.appendChild(b); return b; });
    const step = () => slides[0].getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
    function paint() { dots.forEach((d, n) => d.setAttribute('aria-selected', String(n === i))); slides.forEach((s, n) => s.classList.toggle('on', n === i)); }
    function go(n, instant) {
      i = (n + slides.length) % slides.length;
      if (instant) track.classList.add('drag');
      track.style.transform = `translateX(${i * step()}px)`;   // RTL: moving right reveals the next slide on the left
      if (instant) { void track.offsetWidth; track.classList.remove('drag'); }
      paint();
    }
    $$('.arrow', root).forEach(b => b.addEventListener('click', () => go(i + Number(b.dataset.dir))));
    vp.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; moved = false; });
    vp.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { drag.on = true; vp.setPointerCapture(e.pointerId); track.classList.add('drag'); } else return; }
      moved = true; track.style.transform = `translateX(${i * step() + dx}px)`;
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, was = drag.on; drag = null; track.classList.remove('drag');
      if (was) go(dx > 50 ? i + 1 : dx < -50 ? i - 1 : i); else go(i);
    };
    vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
    vp.addEventListener('click', e => { if (moved) { e.preventDefault(); moved = false; } }, true);
    vp.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(i + 1); if (e.key === 'ArrowRight') go(i - 1); });
    ['mouseenter', 'focusin'].forEach(ev => root.addEventListener(ev, () => paused = true));
    ['mouseleave', 'focusout'].forEach(ev => root.addEventListener(ev, () => paused = false));
    new IntersectionObserver(([e]) => visible = e.isIntersecting, { threshold: .4 }).observe(root);
    if (!reduce) setInterval(() => { if (!paused && visible && !document.hidden && !drag) go(i + 1); }, 5500);
    addEventListener('resize', B.debounce(() => go(i, true), 120));
    go(0, true);
  }

  /* ---------- copy discount code ---------- */
  const copy = $('#copyCode');
  if (copy) copy.addEventListener('click', async () => {
    const code = copy.dataset.code;
    try { await navigator.clipboard.writeText(code); } catch { const t = document.createElement('textarea'); t.value = code; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { } t.remove(); }
    toast('کد تخفیف کپی شد');
  });

  /* ---------- pages ---------- */
  async function home() {
    initHero();
    let D; try { D = await B.loadData(); } catch { errBox($('#featured')); return; }
    footer(D);
    $('#cats').innerHTML = D.categories.map(c => `<li><a href="products.html?category=${encodeURIComponent(c.slug)}"><span class="cat-circle"><svg aria-hidden="true"><use href="clay-icons.svg#clay-${esc(c.icon)}"/></svg></span>${esc(c.name)}</a></li>`).join('');
    $('#brands').innerHTML = D.brands.map(b => `<li><a href="products.html?brand=${encodeURIComponent(b.slug)}"><span class="wm" data-color="${/^#[0-9a-f]{3,8}$/i.test(b.color) ? b.color : '#173ea2'}" dir="ltr">${esc(b.name_en || b.name)}</span><small>${esc(b.name)}</small></a></li>`).join('');
    $$('#brands .wm').forEach(w => { w.style.color = w.dataset.color; });   // CSP forbids inline style attributes, so colours are applied via CSSOM
    const feat = D.products.filter(p => p.featured), list = [...feat, ...D.products.filter(p => !p.featured)].slice(0, 8);
    $('#featured').innerHTML = list.length ? list.map(p => card(B.norm(p), D)).join('') : '<li class="empty">هنوز محصولی ثبت نشده است.</li>';
  }

  async function products() {
    const grid = $('#grid'); let D;
    try { D = await B.loadData(); } catch { errBox(grid); return; }
    D.products = D.products.map(B.norm); footer(D);
    const P = new URLSearchParams(location.search);
    const S = { q: (P.get('q') || '').slice(0, 80), category: P.get('category') || '', brand: P.get('brand') || '', sort: P.get('sort') || 'new', stock: P.get('stock') === '1', sale: P.get('sale') === '1', n: 12 };
    const $q = $('#fq'), $b = $('#fbrand'), $s = $('#fsort'), $st = $('#fstock'), chips = $('#fcats');
    $b.innerHTML = '<option value="">همه برندها</option>' + D.brands.map(b => `<option value="${esc(b.slug)}">${esc(b.name)}</option>`).join('');
    chips.innerHTML = [['', 'همه'], ...D.categories.map(c => [c.slug, c.name])].map(([v, n]) => `<button type="button" class="chip" data-cat="${esc(v)}">${esc(n)}</button>`).join('') + '<button type="button" class="chip" data-sale="1">تخفیف‌دارها</button>';
    $q.value = S.q; $b.value = S.brand; $s.value = S.sort; $st.checked = S.stock;
    const norm = t => String(t).toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
    function view() {
      let L = D.products.filter(p => (!S.category || p.category === S.category) && (!S.brand || p.brand === S.brand) && (!S.stock || p.stock === 'in') && (!S.sale || B.discountPct(p) > 0));
      if (S.q) { const q = norm(S.q); L = L.filter(p => norm([p.name, p.model, p.sku, (D.brands.find(b => b.slug === p.brand) || {}).name].join(' ')).includes(q)); }
      const by = { cheap: (a, b) => a.price - b.price, exp: (a, b) => b.price - a.price, sale: (a, b) => B.discountPct(b) - B.discountPct(a), new: (a, b) => String(b.created_at).localeCompare(String(a.created_at)) };
      L.sort(by[S.sort] || by.new); return L;
    }
    function render(keepN) {
      if (!keepN) S.n = 12;
      const L = view(), cat = D.categories.find(c => c.slug === S.category), br = D.brands.find(b => b.slug === S.brand);
      $$('.chip', chips).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.sale ? S.sale : (c.dataset.cat || '') === S.category && !S.sale)));
      grid.innerHTML = L.length ? L.slice(0, S.n).map(p => card(p, D)).join('') : `<li class="empty wide">محصولی با این فیلترها پیدا نشد. <a href="products.html">نمایش همه محصولات</a></li>`;
      $('#count').textContent = `${fa(L.length)} محصول`;
      $('#more').hidden = L.length <= S.n;
      const h = S.q ? `نتایج جستجوی «${S.q}»` : cat ? cat.name : br ? 'محصولات ' + br.name : S.sale ? 'تخفیف‌های ویژه' : 'همه محصولات';
      $('#h1').textContent = h;
      const q = new URLSearchParams(); if (S.q) q.set('q', S.q); if (S.category) q.set('category', S.category); if (S.brand) q.set('brand', S.brand); if (S.sort !== 'new') q.set('sort', S.sort); if (S.stock) q.set('stock', '1'); if (S.sale) q.set('sale', '1');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
      const path = 'products.html' + (S.category && !S.q && !S.brand && !S.sale ? '?category=' + encodeURIComponent(S.category) : S.brand && !S.q && !S.category && !S.sale ? '?brand=' + encodeURIComponent(S.brand) : '');
      B.seo.apply({ title: h + (S.q ? '' : ' | خرید آنلاین'), description: cat ? `خرید آنلاین ${cat.name} از برندهای معتبر با ضمانت اصالت کالا، بهترین قیمت و ارسال به سراسر کشور.` : br ? `خرید لوازم خانگی ${br.name} با ضمانت اصالت کالا و ارسال به سراسر کشور.` : 'فهرست کامل لوازم خانگی: یخچال، لباسشویی، اسپلیت، تلویزیون، بخاری و لوازم آشپزخانه با قیمت روز و گارانتی معتبر.',
        path, noindex: !!(S.q || S.sale || S.stock || S.sort !== 'new'),
        jsonld: [B.seo.breadcrumb([['خانه', ''], ['محصولات', 'products.html']]), B.seo.itemList(L)] }, D.settings);
    }
    chips.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; if (b.dataset.sale) { S.sale = !S.sale; } else { S.category = b.dataset.cat || ''; S.sale = false; } render(); });
    $q.addEventListener('input', B.debounce(() => { S.q = $q.value.trim().slice(0, 80); render(); }, 250));
    $b.addEventListener('change', () => { S.brand = $b.value; render(); });
    $s.addEventListener('change', () => { S.sort = $s.value; render(); });
    $st.addEventListener('change', () => { S.stock = $st.checked; render(); });
    $('#more').addEventListener('click', () => { S.n += 12; render(true); });
    render();
  }

  async function product() {
    const box = $('#pd'); let D;
    const slug = new URLSearchParams(location.search).get('p') || '';
    try { D = await B.loadData(); } catch { box.innerHTML = '<p class="empty">خطا در دریافت اطلاعات. دوباره تلاش کنید.</p>'; return; }
    footer(D);
    const raw = D.products.find(p => p.slug === slug);
    if (!raw) {
      box.innerHTML = '<div class="empty"><h1>محصول پیدا نشد</h1><p>ممکن است این محصول حذف شده باشد. <a href="products.html">دیدن همه محصولات</a></p></div>';
      B.seo.apply({ title: 'محصول پیدا نشد', description: 'این محصول در فروشگاه موجود نیست.', path: 'products.html', noindex: true, jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'محصول پیدا نشد' }] }, D.settings); return;
    }
    const p = B.norm(raw), cat = D.categories.find(c => c.slug === p.category), br = D.brands.find(b => b.slug === p.brand), pct = B.discountPct(p);
    const stockTxt = { in: 'موجود در انبار', out: 'ناموجود', soon: 'به‌زودی' }[p.stock];
    box.innerHTML = `<div class="pd-pic ${B.tone(p)}">${picInner(p, cat)}</div>
<div class="pd-info"><h1>${esc(p.name)}</h1>
<div class="pd-meta">${br ? `<span>برند: <a href="products.html?brand=${encodeURIComponent(br.slug)}">${esc(br.name)}</a></span>` : ''}${cat ? `<span>دسته: <a href="products.html?category=${encodeURIComponent(cat.slug)}">${esc(cat.name)}</a></span>` : ''}${p.model ? `<span dir="auto">مدل: ${esc(p.model)}</span>` : ''}${p.sku ? `<span dir="ltr">${esc(p.sku)}</span>` : ''}</div>
<div class="pd-price"><b>${fa(p.price)}</b><small>تومان</small>${pct ? `<del>${fa(p.old_price)}</del><span class="pct">٪${fa(pct)} تخفیف</span>` : ''}</div>
<span class="stock ${p.stock}">${stockTxt}</span><br>
<button class="add" type="button" data-add="${esc(p.slug)}" ${p.stock !== 'in' ? 'disabled' : ''}>${p.stock === 'in' ? 'افزودن به سبد خرید' : stockTxt}</button>
${p.description ? `<section class="pd-sec"><h2>معرفی</h2><p>${esc(p.description)}</p></section>` : ''}
${p.specs.length ? `<section class="pd-sec"><h2>مشخصات</h2><dl class="specs">${p.specs.map(s => `<div><dt>${esc(s.k)}</dt><dd>${esc(s.v)}</dd></div>`).join('')}</dl></section>` : ''}</div>`;
    $('#crumbs').innerHTML = `<li><a href="./">خانه</a></li><li><a href="products.html">محصولات</a></li>${cat ? `<li><a href="products.html?category=${encodeURIComponent(cat.slug)}">${esc(cat.name)}</a></li>` : ''}<li>${esc(p.name)}</li>`;
    const rel = D.products.filter(x => x.category === p.category && x.slug !== p.slug).slice(0, 4);
    if (rel.length) { $('#related').hidden = false; $('#relGrid').innerHTML = rel.map(x => card(B.norm(x), D)).join(''); }
    B.seo.apply({ title: B.seo.title(p, D.settings), description: B.seo.desc(p, D.settings, br && br.name), path: B.productUrl(p), image: p.image && safeUrl(p.image) || '', type: 'product',
      jsonld: [B.seo.product(p, D.settings, br && br.name, cat && cat.name), B.seo.breadcrumb([['خانه', ''], ['محصولات', 'products.html'], ...(cat ? [[cat.name, 'products.html?category=' + cat.slug]] : []), [p.name, B.productUrl(p)]])] }, D.settings);
  }

  ({ home, products, product }[page] || (() => { }))();
})();
