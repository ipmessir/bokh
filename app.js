/* app.js — public site core: header/drawer, notifications, home, products list, product page.
   FLAT LAYOUT: no folders. Data comes from Supabase (config.js) or falls back to seed.js. */
(() => {
  'use strict';
  const B = window.BKH;
  const { $, $$, fa, esc, safeUrl, C, cart } = B;
  const page = document.body.dataset.page;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* keyboard-only focus ring (no more blue ring after touch/click) */
  document.addEventListener('keydown', e => { if (e.key === 'Tab') document.documentElement.classList.add('kbd'); });
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'));

  const toastEl = $('#toast'); let tt;
  function toast(m, ms = 2600) { toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('show'), ms); }
  window.BKH.toast = toast;

  /* ---------- header ---------- */
  const drawer = $('#drawer'), scrim = $('#scrim'), openBtn = $('#menuOpen');
  function menu(open) {
    drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open));
    openBtn.setAttribute('aria-expanded', String(open)); scrim.hidden = !open;
    document.documentElement.classList.toggle('lock', open);
    if (open && document.documentElement.classList.contains('kbd')) $('#menuClose').focus();
  }
  openBtn.addEventListener('click', () => menu(true));
  $('#menuClose').addEventListener('click', () => menu(false));
  scrim.addEventListener('click', () => menu(false));
  drawer.addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) { menu(false); openBtn.focus(); } });
  const paintCart = () => { const n = cart.count(), b = $('#cartCount'); b.hidden = !n; b.textContent = fa(n); };
  paintCart(); document.addEventListener('cart:change', paintCart); addEventListener('storage', paintCart);
  if (B.cust && B.cust.get()) $('#userBtn').classList.add('on');

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-add]'); if (!b || b.disabled) return;
    cart.add(b.dataset.add); toast('به سبد خرید اضافه شد');
  });

  /* ---------- notifications ---------- */
  const stack = $('#notifStack'), bell = $('#notifyBtn');
  const perm = () => ('Notification' in window) ? Notification.permission : 'unsupported';
  function paintBell() { bell.querySelector('.dot').hidden = perm() !== 'default'; bell.setAttribute('aria-label', perm() === 'granted' ? 'اعلان‌ها فعال است' : 'فعال‌سازی اعلان‌ها'); }
  async function askPermission() {
    if (perm() === 'unsupported') return toast('مرورگر شما از اعلان پشتیبانی نمی‌کند');
    if (perm() === 'denied') return toast('اعلان‌ها مسدود شده؛ از آیکون قفل کنار آدرس، اعلان‌ها را روی «اجازه» بگذارید', 4500);
    if (perm() === 'granted') return toast('اعلان‌ها فعال است');
    const r = await Notification.requestPermission(); paintBell(); toast(r === 'granted' ? 'اعلان‌ها فعال شد' : 'اعلان‌ها مسدود شد');
  }
  bell.addEventListener('click', askPermission); paintBell();
  function softAsk() {
    if (perm() !== 'default' || localStorage.getItem('bkh_ask_dismissed')) return;
    const el = document.createElement('div'); el.className = 'ask'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'فعال‌سازی اعلان‌ها');
    el.innerHTML = '<p>از تخفیف‌ها و محصولات جدید باخبر شوید. اعلان‌ها را فعال می‌کنید؟</p><div class="row"><button type="button" data-a="no">بعداً</button><button type="button" class="ok" data-a="yes">فعال‌سازی</button></div>';
    el.addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return; try { localStorage.setItem('bkh_ask_dismissed', '1'); } catch { } el.remove(); if (a === 'yes') askPermission(); });
    document.body.appendChild(el);
  }
  if (!['404', 'pay', 'checkout', 'account'].includes(page)) setTimeout(softAsk, 9000);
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
      if (!seen) { const r = await B.rest('notifications?select=publish_at&order=publish_at.desc&limit=1'); localStorage.setItem(SEEN, r[0] ? r[0].publish_at : new Date().toISOString()); return; }
      const rows = await B.rest(`notifications?select=*&publish_at=gt.${encodeURIComponent(seen)}&order=publish_at.asc&limit=5`);
      for (const n of rows) { showNotice(n); seen = n.publish_at; }
      localStorage.setItem(SEEN, seen);
    } catch { }
  }
  if (B.configured) { poll(); setInterval(() => { if (!document.hidden || perm() === 'granted') poll(); }, C.POLL_MS || 6000); }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('sw.js').catch(() => { });

  /* ---------- product card (fixed layout so every card has the same rhythm) ---------- */
  const picInner = (p, cat) => p.image && safeUrl(p.image)
    ? `<img src="${esc(safeUrl(p.image))}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="640" height="640">`
    : `<svg class="clay" aria-hidden="true"><use href="clay-icons.svg#clay-${esc(cat ? cat.icon : 'fridge')}"/></svg>`;
  function card(p, D) {
    const cat = D.categories.find(c => c.slug === p.category), br = D.brands.find(b => b.slug === p.brand);
    const pct = B.discountPct(p), out = p.stock === 'out', soon = p.stock === 'soon', url = B.productUrl(p);
    return `<li class="card"><a class="pic ${B.tone(p)}" href="${url}" tabindex="-1" aria-hidden="true">${picInner(p, cat)}${pct ? `<span class="tag-sale">٪${fa(pct)}</span>` : ''}${out ? '<span class="tag-out">ناموجود</span>' : soon ? '<span class="tag-out">به‌زودی</span>' : ''}</a>
<div class="body"><span class="brand-name">${esc(br ? br.name : '\u00a0')}</span><h3><a href="${url}">${esc(p.name)}</a></h3><span class="model" dir="auto">${esc(p.model || '\u00a0')}</span>
<div class="price"><del class="${pct ? '' : 'ph'}">${pct ? fa(p.old_price) : '\u00a0'}</del><span class="now">${fa(p.price)} <small>تومان</small></span></div>
<button class="add" type="button" data-add="${esc(p.slug)}" ${out || soon ? 'disabled' : ''}>${out ? 'ناموجود' : soon ? 'به‌زودی' : 'افزودن به سبد'}</button></div></li>`;
  }
  B.card = card; B.picInner = picInner;
  const errBox = el => { el.innerHTML = '<li class="empty wide">خطا در دریافت اطلاعات. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.</li>'; };
  function footer(D) {
    const s = D.settings.site;
    [['phone', s.phone], ['email', s.email], ['address', s.address]].forEach(([k, v]) => { $$(`[data-site="${k}"]`).forEach(el => { el.textContent = v || ''; el.hidden = !v; }); });
  }
  B.footer = footer;

  /* ---------- hero slider ---------- */
  function initHero() {
    const root = $('#hero'); if (!root) return;
    const vp = $('.viewport', root), track = $('.track', root), slides = $$('.slide', track), dotsEl = $('.dots', root);
    let i = 0, paused = false, visible = true, drag = null, moved = false, lastW = 0, holdUntil = 0;
    const dots = slides.map((_, n) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', 'اسلاید ' + fa(n + 1)); b.addEventListener('click', () => { go(n); holdUntil = Date.now() + 6000; }); dotsEl.appendChild(b); return b; });
    const step = () => slides[0].getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
    const paint = () => { dots.forEach((d, n) => d.setAttribute('aria-selected', String(n === i))); slides.forEach((s, n) => s.classList.toggle('on', n === i)); };
    function go(n, instant) {
      i = (n + slides.length) % slides.length;
      if (instant) track.classList.add('drag');
      track.style.transform = `translate3d(${i * step()}px,0,0)`;
      if (instant) { void track.offsetWidth; track.classList.remove('drag'); }
      paint();
    }
    vp.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; moved = false; holdUntil = Date.now() + 6000; });
    vp.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) { drag.on = true; try { vp.setPointerCapture(e.pointerId); } catch { } track.classList.add('drag'); } else return; }
      moved = true; track.style.transform = `translate3d(${i * step() + dx}px,0,0)`;
    });
    const end = e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, was = drag.on; drag = null; track.classList.remove('drag'); go(was ? (dx > 50 ? i + 1 : dx < -50 ? i - 1 : i) : i); };
    vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
    vp.addEventListener('click', e => { if (moved) { e.preventDefault(); moved = false; } }, true);
    vp.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(i + 1); if (e.key === 'ArrowRight') go(i - 1); });
    ['mouseenter', 'focusin'].forEach(ev => root.addEventListener(ev, () => paused = true));
    ['mouseleave', 'focusout'].forEach(ev => root.addEventListener(ev, () => paused = false));
    new IntersectionObserver(([e]) => visible = e.isIntersecting, { threshold: .4 }).observe(root);
    if (!reduce) setInterval(() => { if (!paused && visible && !document.hidden && !drag && Date.now() > holdUntil) go(i + 1); }, 3500);
    // react to WIDTH changes only: mobile URL-bar show/hide changes the height and must not re-layout the slider
    lastW = innerWidth;
    addEventListener('resize', B.debounce(() => { if (innerWidth !== lastW) { lastW = innerWidth; go(i, true); } }, 150));
    go(0, true);
  }

  /* hero slides open the exact product shown on the banner (found by model/brand, so it survives edits in the admin panel) */
  function heroLinks(D) {
    $$('.hero .slide').forEach(s => {
      const model = (s.dataset.model || '').toLowerCase(), brand = s.dataset.brand, cat = s.dataset.cat;
      const p = D.products.find(x => model && String(x.model || '').toLowerCase() === model) || D.products.find(x => x.brand === brand && x.category === cat);
      if (p) s.href = B.productUrl(p);
    });
  }

  /* ---------- brands strip: endless auto-moving marquee, draggable, pauses on hover/touch ---------- */
  function marquee(strip) {
    const track = $('.mq-track', strip); if (!track || strip.dataset.ready) return; strip.dataset.ready = '1';
    if (reduce) { strip.classList.add('native'); return; }
    const kids = [...track.children]; if (!kids.length) return;
    kids.forEach(k => { const c = k.cloneNode(true); c.setAttribute('aria-hidden', 'true'); $$('a', c).forEach(a => a.tabIndex = -1); track.appendChild(c); });
    let x = 0, w = 1, drag = null, hold = 0, visible = true, last = performance.now(), moved = false, hover = false;
    const measure = () => { w = Math.abs(track.children[kids.length].offsetLeft - track.children[0].offsetLeft) || 1; };
    measure(); addEventListener('resize', B.debounce(measure, 200));
    const draw = () => { x = ((x % w) + w) % w; track.style.transform = `translate3d(${x}px,0,0)`; };
    function tick(t) {
      const dt = Math.min(64, t - last) / 1000; last = t;
      if (visible && !drag && !hover && Date.now() > hold && !document.hidden) { x += 38 * dt; draw(); }
      requestAnimationFrame(tick);
    }
    new IntersectionObserver(([e]) => visible = e.isIntersecting).observe(strip);
    strip.addEventListener('mouseenter', () => hover = true); strip.addEventListener('mouseleave', () => hover = false);
    strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false, px: e.clientX }; moved = false; });
    strip.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { drag.on = true; try { strip.setPointerCapture(e.pointerId); } catch { } } else return; }
      moved = true; x += e.clientX - drag.px; drag.px = e.clientX; draw();
    });
    const end = e => { if (drag && e.pointerId === drag.id) { drag = null; hold = Date.now() + 1500; } };
    strip.addEventListener('pointerup', end); strip.addEventListener('pointercancel', end);
    strip.addEventListener('click', e => { if (moved) { e.preventDefault(); moved = false; } }, true);
    requestAnimationFrame(tick);
  }

  /* ---------- poster with editable promo code ---------- */
  function poster(D) {
    const btn = $('#copyCode'); if (!btn) return;
    const pr = D.settings.promo, code = String(pr.code || '').toUpperCase();
    btn.hidden = !(pr.active && code);
    const span = $('span', btn); span.textContent = code;
    span.style.fontSize = Math.min(4.2, 17 / (Math.max(code.length, 4) * .62)) + 'cqw';   // CSSOM is allowed by CSP
    btn.dataset.code = code; btn.setAttribute('aria-label', 'کپی کد تخفیف ' + code);
    btn.onclick = async () => { try { await navigator.clipboard.writeText(code); } catch { const t = document.createElement('textarea'); t.value = code; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { } t.remove(); } cart.setPromo(code); toast(`کد تخفیف کپی شد (${fa(pr.percent)}٪ تخفیف سبد خرید)`); };
  }

  async function home() {
    initHero();
    let D; try { D = await B.loadData(); } catch { errBox($('#featured')); return; }
    footer(D); poster(D); heroLinks(D); initAgentWidget(D);
    $('#cats').innerHTML = D.categories.map(c => `<li><a href="${B.catUrl(c.slug)}"><span class="cat-circle"><svg aria-hidden="true"><use href="clay-icons.svg#clay-${esc(c.icon)}"/></svg></span>${esc(c.name)}</a></li>`).join('');
    $('#brands').innerHTML = D.brands.map(b => `<li><a href="${B.brandUrl(b.slug)}"><span class="wm" data-color="${/^#[0-9a-f]{3,8}$/i.test(b.color) ? b.color : '#173ea2'}" dir="ltr">${esc(b.name_en || b.name)}</span><small>${esc(b.name)}</small></a></li>`).join('');
    $$('#brands .wm').forEach(w => { w.style.color = w.dataset.color; });
    marquee($('#brandStrip'));
    const ps = D.products.map(B.norm), feat = ps.filter(p => p.featured), list = [...feat, ...ps.filter(p => !p.featured)].slice(0, 8);
    $('#featured').innerHTML = list.length ? list.map(p => card(p, D)).join('') : '<li class="empty wide">هنوز محصولی ثبت نشده است.</li>';
  }

  async function products() {
    const grid = $('#grid'); let D;
    try { D = await B.loadData(); } catch { errBox(grid); return; }
    D.products = D.products.map(B.norm); footer(D);
    const P = new URLSearchParams(location.search);
    const S = { q: (P.get('q') || '').slice(0, 80), category: P.get('c') || P.get('category') || '', brand: P.get('b') || P.get('brand') || '', sort: P.get('sort') || 'new', stock: P.get('stock') === '1', sale: P.get('sale') === '1', n: 12 };
    const $q = $('#fq'), $b = $('#fbrand'), $s = $('#fsort'), $st = $('#fstock'), chips = $('#fcats');
    $b.innerHTML = '<option value="">همه برندها</option>' + D.brands.map(b => `<option value="${esc(b.slug)}">${esc(b.name)}</option>`).join('');
    chips.innerHTML = [['', 'همه'], ...D.categories.map(c => [c.slug, c.name])].map(([v, n]) => `<button type="button" class="chip" data-cat="${esc(v)}">${esc(n)}</button>`).join('') + '<button type="button" class="chip" data-sale="1">تخفیف‌دارها</button>';
    $q.value = S.q; $b.value = S.brand; $s.value = S.sort; $st.checked = S.stock;
    const nz = t => String(t).toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
    function view() {
      let L = D.products.filter(p => (!S.category || p.category === S.category) && (!S.brand || p.brand === S.brand) && (!S.stock || p.stock === 'in') && (!S.sale || B.discountPct(p) > 0));
      if (S.q) { const q = nz(S.q); L = L.filter(p => nz([p.name, p.model, p.sku, (D.brands.find(b => b.slug === p.brand) || {}).name].join(' ')).includes(q)); }
      const by = { cheap: (a, b) => a.price - b.price, exp: (a, b) => b.price - a.price, sale: (a, b) => B.discountPct(b) - B.discountPct(a), new: (a, b) => String(b.created_at).localeCompare(String(a.created_at)) };
      return L.sort(by[S.sort] || by.new);
    }
    function render(keepN) {
      if (!keepN) S.n = 12;
      const L = view(), cat = D.categories.find(c => c.slug === S.category), br = D.brands.find(b => b.slug === S.brand);
      $$('.chip', chips).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.sale ? S.sale : (c.dataset.cat || '') === S.category && !S.sale)));
      grid.innerHTML = L.length ? L.slice(0, S.n).map(p => card(p, D)).join('') : '<li class="empty wide">محصولی با این فیلترها پیدا نشد. <a href="products">نمایش همه محصولات</a></li>';
      $('#count').textContent = `${fa(L.length)} محصول`; $('#more').hidden = L.length <= S.n;
      const h = S.q ? `نتایج جستجوی «${S.q}»` : cat ? cat.name : br ? 'محصولات ' + br.name : S.sale ? 'تخفیف‌های ویژه' : 'همه محصولات';
      $('#h1').textContent = h;
      const q = new URLSearchParams(); if (S.q) q.set('q', S.q); if (S.category) q.set('c', S.category); if (S.brand) q.set('b', S.brand); if (S.sort !== 'new') q.set('sort', S.sort); if (S.stock) q.set('stock', '1'); if (S.sale) q.set('sale', '1');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
      const path = S.category && !S.q && !S.brand && !S.sale ? B.catUrl(S.category) : S.brand && !S.q && !S.category && !S.sale ? B.brandUrl(S.brand) : 'products';
      B.seo.apply({ title: h + (S.q ? '' : ' | خرید آنلاین'), description: cat ? `خرید آنلاین ${cat.name} از برندهای معتبر با ضمانت اصالت کالا، بهترین قیمت و ارسال به سراسر کشور.` : br ? `خرید لوازم خانگی ${br.name} با ضمانت اصالت کالا و ارسال به سراسر کشور.` : 'فهرست کامل لوازم خانگی: یخچال، لباسشویی، اسپلیت، تلویزیون، بخاری و لوازم آشپزخانه با قیمت روز و گارانتی معتبر.',
        path, noindex: !!(S.q || S.sale || S.stock || S.sort !== 'new'), jsonld: [B.seo.breadcrumb([['خانه', ''], ['محصولات', 'products']]), B.seo.itemList(L)] }, D.settings);
    }
    chips.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; if (b.dataset.sale) S.sale = !S.sale; else { S.category = b.dataset.cat || ''; S.sale = false; } render(); });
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
      box.innerHTML = '<div class="empty"><h1>محصول پیدا نشد</h1><p>ممکن است این محصول حذف شده باشد. <a href="products">دیدن همه محصولات</a></p></div>';
      B.seo.apply({ title: 'محصول پیدا نشد', description: 'این محصول در فروشگاه موجود نیست.', path: 'products', noindex: true, jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'محصول پیدا نشد' }] }, D.settings); return;
    }
    const p = B.norm(raw), cat = D.categories.find(c => c.slug === p.category), br = D.brands.find(b => b.slug === p.brand), pct = B.discountPct(p);
    const stockTxt = { in: 'موجود در انبار', out: 'ناموجود', soon: 'به‌زودی' }[p.stock], m = D.settings.shop.methods;
    const bnpl = [['snapp', 'snapp-pay', 'اسنپ‌پی'], ['digi', 'digi-pay', 'دیجی‌پی'], ['torob', 'torob-pay', 'ترب‌پی']].filter(x => m[x[0]]);
    const gallery = (p.images && p.images.length > 1)
      ? `<div class="pd-gallery"><div class="pd-main">${picInner(p, cat)}</div><div class="pd-thumbs">${p.images.map((u,i) => `<button type="button" class="pd-thumb${i===0?' on':''}" data-src="${esc(safeUrl(u))}"><img src="${esc(safeUrl(u))}" alt="" loading="lazy"></button>`).join('')}</div></div>`
      : `<div class="pd-pic ${B.tone(p)}">${picInner(p, cat)}</div>`;
    box.innerHTML = `${gallery}
<div class="pd-info"><h1>${esc(p.name)}</h1>
<div class="pd-meta">${br ? `<span>برند: <a href="${B.brandUrl(br.slug)}">${esc(br.name)}</a></span>` : ''}${cat ? `<span>دسته: <a href="${B.catUrl(cat.slug)}">${esc(cat.name)}</a></span>` : ''}${p.model ? `<span dir="auto">مدل: ${esc(p.model)}</span>` : ''}${p.sku ? `<span dir="ltr">${esc(p.sku)}</span>` : ''}</div>
<div class="pd-price"><b>${fa(p.price)}</b><small>تومان</small>${pct ? `<del>${fa(p.old_price)}</del><span class="pct">٪${fa(pct)} تخفیف</span>` : ''}</div>
<span class="stock ${p.stock}">${stockTxt}</span>
<div class="row-btns"><button class="add main" type="button" data-add="${esc(p.slug)}" ${p.stock !== 'in' ? 'disabled' : ''}>${p.stock === 'in' ? 'افزودن به سبد خرید' : stockTxt}</button><button class="fav" type="button" id="fav" aria-pressed="false" aria-label="افزودن به علاقه‌مندی‌ها"><svg class="ic"><use href="#i-heart"/></svg></button></div>
${bnpl.length ? `<div class="bnpl"><b>پرداخت اقساطی و اعتباری</b><div class="logos">${bnpl.map(x => `<img src="${x[1]}.webp" alt="${x[2]}" width="40" height="40" loading="lazy">`).join('')}</div><span>در مرحله‌ی پرداخت می‌توانید با ${bnpl.map(x => x[2]).join('، ')} خرید کنید (نسخه آزمایشی).</span></div>` : ''}
${p.description ? `<section class="pd-sec"><h2>معرفی</h2><p>${esc(p.description)}</p></section>` : ''}
${p.specs.length ? `<section class="pd-sec"><h2>مشخصات</h2><dl class="specs">${p.specs.map(s => `<div><dt>${esc(s.k)}</dt><dd>${esc(s.v)}</dd></div>`).join('')}</dl></section>` : ''}</div>`;
    // gallery thumbs
    const mainImg = box.querySelector('.pd-main img, .pd-pic img');
    box.querySelectorAll('.pd-thumb').forEach(btn => {
      btn.addEventListener('click', () => {
        if (mainImg) mainImg.src = btn.dataset.src;
        box.querySelectorAll('.pd-thumb').forEach(b => b.classList.toggle('on', b === btn));
      });
    });
    $('#crumbs').innerHTML = `<li><a href="./">خانه</a></li><li><a href="products">محصولات</a></li>${cat ? `<li><a href="${B.catUrl(cat.slug)}">${esc(cat.name)}</a></li>` : ''}<li>${esc(p.name)}</li>`;
    const rel = D.products.filter(x => x.category === p.category && x.slug !== p.slug).slice(0, 4);
    if (rel.length) { $('#related').hidden = false; $('#relGrid').innerHTML = rel.map(x => card(B.norm(x), D)).join(''); }
    // favourites (needs customer login)
    const fav = $('#fav'); let isFav = false;
    const capi = async (path, o = {}) => B.rest(path, { ...o, token: await B.cust.token() });
    if (B.cust && B.cust.get()) capi('favorites?select=slug&slug=eq.' + encodeURIComponent(p.slug)).then(r => { isFav = !!(r && r.length); fav.setAttribute('aria-pressed', String(isFav)); }).catch(() => { });
    fav.addEventListener('click', async () => {
      if (!B.cust || !B.cust.get()) return toast('برای ذخیره، ابتدا وارد حساب کاربری شوید');
      try {
        if (isFav) await capi('favorites?slug=eq.' + encodeURIComponent(p.slug), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        else await capi('favorites', { method: 'POST', body: { slug: p.slug }, headers: { Prefer: 'return=minimal' } });
        isFav = !isFav; fav.setAttribute('aria-pressed', String(isFav)); toast(isFav ? 'به علاقه‌مندی‌ها اضافه شد' : 'از علاقه‌مندی‌ها حذف شد');
      } catch { toast('خطا؛ دوباره تلاش کنید'); }
    });
    B.seo.apply({ title: B.seo.title(p, D.settings), description: B.seo.desc(p, D.settings, br && br.name), path: B.productUrl(p), image: p.image && safeUrl(p.image) || '', type: 'product',
      jsonld: [B.seo.product(p, D.settings, br && br.name, cat && cat.name), B.seo.breadcrumb([['خانه', ''], ['محصولات', 'products'], ...(cat ? [[cat.name, B.catUrl(cat.slug)]] : []), [p.name, B.productUrl(p)]])] }, D.settings);
  }


  /* ---------- customer agent widget ---------- */
  function initAgentWidget(D) {
    if (document.getElementById('bkhAgentBtn')) return;
    const ag = (D && D.settings && D.settings.agents) || {};
    if (ag.customerChat === false) return;
    const welcome = ag.welcome || 'سلام! چطور می‌تونم کمکتون کنم؟ درباره محصولات، ارسال و پرداخت بپرسید.';
    const btn = document.createElement('button');
    btn.id = 'bkhAgentBtn'; btn.className = 'bkh-agent-btn'; btn.type = 'button'; btn.setAttribute('aria-label', 'پشتیبانی');
    btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>';
    const panel = document.createElement('div');
    panel.id = 'bkhAgentPanel'; panel.className = 'bkh-agent-panel'; panel.hidden = true;
    panel.innerHTML = `<div class="bkh-agent-head"><span>پشتیبانی بخارچی</span><button type="button" id="bkhAgentClose" aria-label="بستن">×</button></div>
      <div class="bkh-agent-body" id="bkhAgentBody"><div class="bkh-agent-msg">${String(welcome).replace(/</g,'&lt;')}</div>
      <div class="bkh-agent-msg" style="background:#edf2f7;border-style:dashed">سوال‌های پرتکرار: ارسال · پرداخت · گارانتی · تخفیف</div></div>
      <div class="bkh-agent-foot"><input id="bkhAgentIn" maxlength="400" placeholder="پیام شما…"><button type="button" id="bkhAgentSend">ارسال</button></div>`;
    document.body.appendChild(btn); document.body.appendChild(panel);
    const bodyEl = () => document.getElementById('bkhAgentBody');
    const reply = (text) => { const d = document.createElement('div'); d.className = 'bkh-agent-msg'; d.textContent = text; bodyEl().appendChild(d); bodyEl().scrollTop = bodyEl().scrollHeight; };
    const ask = (text) => { const d = document.createElement('div'); d.className = 'bkh-agent-msg me'; d.textContent = text; bodyEl().appendChild(d); };
    btn.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) document.getElementById('bkhAgentIn').focus(); };
    document.getElementById('bkhAgentClose').onclick = () => { panel.hidden = true; };

    const localAns = (q) => {
      const products = (D && D.products) || [];
      const s = (D && D.settings && D.settings.site) || {};
      const pr = (D && D.settings && D.settings.promo) || {};
      const shop = (D && D.settings && D.settings.shop) || {};
      if (/ارسال|پیک|تحویل|حمل/.test(q)) return shop.shipping ? (`هزینه ارسال حدود ${Number(shop.shipping).toLocaleString('fa-IR')} تومان است و در سبد خرید محاسبه می‌شود.`) : 'ارسال در بسیاری از سفارش‌ها رایگان است؛ مبلغ نهایی در سبد خرید مشخص می‌شود.';
      if (/پرداخت|اقساط|اسنپ|دیجی|ترب|کارت/.test(q)) return 'پرداخت آنلاین و روش‌های اعتباری (در صورت فعال بودن در فروشگاه) در مرحله پرداخت در دسترس است.';
      if (/گارانتی|ضمانت|اصالت/.test(q)) return 'کالاها با تضمین اصالت و گارانتی معتبر عرضه می‌شوند.';
      if (/تخفیف|کد/.test(q)) return (pr.active && pr.code) ? (`کد تخفیف فعال: ${pr.code} با ${pr.percent}٪ تخفیف — از بنر صفحه اصلی هم قابل کپی است.`) : 'در حال حاضر کد تخفیف عمومی فعالی اعلام نشده؛ پیشنهادهای ویژه را در محصولات ببینید.';
      if (/تماس|پشتیبانی|شماره|تلفن/.test(q)) return [s.phone && `تلفن: ${s.phone}`, s.email && `ایمیل: ${s.email}`, s.address && `آدرس: ${s.address}`].filter(Boolean).join(' · ') || 'از صفحه تماس با ما پیام بگذارید.';
      if (/یخچال|لباسشویی|تلویزیون|اسپلیت|بخاری|جارو|ظرفشویی/.test(q)) {
        const hit = products.filter(p => (p.name || '').includes(q.slice(0, 4)) || (p.category && q.includes(p.category))).slice(0, 3);
        if (hit.length) return 'نمونه‌ها: ' + hit.map(p => p.name).join(' · ') + ' — از منوی محصولات ببینید.';
        return 'دسته‌بندی‌ها را از صفحه اصلی یا «محصولات» ببینید.';
      }
      if (/سلام|درود|hi|hello/.test(q.toLowerCase())) return welcome;
      return 'برای راهنمایی دقیق‌تر از منوی محصولات استفاده کنید یا در صفحه تماس پیام بگذارید. می‌توانید درباره ارسال، پرداخت، گارانتی و تخفیف بپرسید.';
    };

    const extractAiText = (j) => {
      if (!j || typeof j !== 'object') return '';
      if (typeof j.output_text === 'string') return j.output_text;
      if (typeof j.output === 'string') return j.output;
      if (Array.isArray(j.output)) {
        const parts = [];
        j.output.forEach(item => {
          if (typeof item === 'string') parts.push(item);
          else if (item && item.content) {
            (Array.isArray(item.content) ? item.content : [item.content]).forEach(c => {
              if (typeof c === 'string') parts.push(c);
              else if (c && (c.text || c.value)) parts.push(c.text || c.value);
            });
          } else if (item && (item.text || item.content)) parts.push(typeof item.content === 'string' ? item.content : (item.text || ''));
        });
        if (parts.length) return parts.join('\n');
      }
      if (j.choices && j.choices[0] && j.choices[0].message) return j.choices[0].message.content || '';
      return '';
    };
    const callApi = async (q) => {
      let base = (ag.apiUrl || '').trim().replace(/\/$/, '');
      const key = (ag.apiKey || '').trim();
      if (!base || !key) return null;
      const useResponses = /api\.x\.ai/i.test(base) || /\/responses$/i.test(base);
      let endpoint = base;
      if (!/\/(chat\/completions|responses)$/i.test(base)) endpoint = base + (useResponses ? '/responses' : '/chat/completions');
      const sys = 'تو پشتیبان فروشگاه لوازم خانگی بخارچی هستی. کوتاه و مودب و فارسی جواب بده. فقط درباره خرید، ارسال، پرداخت و محصولات.';
      const body = /\/responses$/i.test(endpoint)
        ? { model: ag.model || 'grok-4.7', input: sys + '\n\nسوال مشتری: ' + q }
        : { model: ag.model || 'grok-4.7', temperature: 0.4, messages: [{ role: 'system', content: sys }, { role: 'user', content: q }] };
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body)
      });
      if (!r.ok) return null;
      const j = await r.json().catch(() => ({}));
      const text = extractAiText(j);
      return text ? String(text).trim() : null;
    };

    const send = async () => {
      const inp = document.getElementById('bkhAgentIn'); const q = (inp.value || '').trim(); if (!q) return;
      ask(q); inp.value = '';
      const wait = document.createElement('div'); wait.className = 'bkh-agent-msg'; wait.textContent = '…'; bodyEl().appendChild(wait);
      let a = null;
      try { a = await callApi(q); } catch (e) { a = null; }
      wait.textContent = a || localAns(q);
      bodyEl().scrollTop = bodyEl().scrollHeight;
    };
    document.getElementById('bkhAgentSend').onclick = send;
    document.getElementById('bkhAgentIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  }

  const pages = { home, products, product };
  if (pages[page]) pages[page]();
  else if (page === 'static') B.loadData().then(D => { footer(D); initAgentWidget(D); }).catch(() => { });
  else B.loadData().then(initAgentWidget).catch(() => {});
  // widget on main pages after data loads inside page fns too
  B.loadData().then(initAgentWidget).catch(() => {});
  window.BKH.__core = true;
})();
