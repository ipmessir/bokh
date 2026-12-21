/* admin.js — admin panel (login via Supabase Auth, CRUD for products/brands/categories, notifications, SEO).
   FLAT LAYOUT: no folders. Security notes:
   - The panel password is the password of the admin user you create in Supabase → Authentication → Users.
     (The database password must NEVER be used here: it would give full DB access to anyone who reads this file.)
   - Real protection is Row Level Security in schema.sql; this UI only calls the API with the admin's JWT.
   - Session lives in sessionStorage only (cleared when the tab closes) + 30 min idle logout. */
(() => {
  'use strict';
  if (window.top !== window.self) { document.documentElement.hidden = true; try { window.top.location = location.href; } catch { } return; }   // anti-clickjacking
  const B = window.BKH, { C, $, $$, fa, esc, safeUrl } = B;
  const app = $('#app'), SK = 'bkh_admin_sess', IDLE = 30 * 60 * 1000;
  let sess = null, D = { products: [], brands: [], categories: [], notifications: [], settings: {} }, tab = 'dash', idleT, fails = 0, lockUntil = 0, autoNotify = true;
  try { sess = JSON.parse(sessionStorage.getItem(SK)); } catch { }

  const toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.hidden = true; document.body.appendChild(toastEl);
  let tt; const toast = (m, ms = 3000) => { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(tt); tt = setTimeout(() => toastEl.hidden = true, ms); };

  /* ---------- auth ---------- */
  async function authCall(grant, payload) {
    const r = await fetch(`${C.SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) throw new Error('auth');
    const j = await r.json();
    sess = { access_token: j.access_token, refresh_token: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: (j.user && j.user.email) || payload.email || (sess && sess.email) };
    sessionStorage.setItem(SK, JSON.stringify(sess));
  }
  async function tok() {
    if (!sess) throw Object.assign(new Error('no session'), { status: 401 });
    if (sess.exp - Date.now() < 60000) { try { await authCall('refresh_token', { refresh_token: sess.refresh_token }); } catch { throw Object.assign(new Error('expired'), { status: 401 }); } }
    return sess.access_token;
  }
  async function api(path, opts = {}) {
    try { return await B.rest(path, { ...opts, token: await tok() }); }
    catch (e) { if (e.status === 401) { logout('نشست شما منقضی شد؛ دوباره وارد شوید.'); } throw e; }
  }
  function logout(msg) {
    if (sess) fetch(`${C.SUPABASE_URL}/auth/v1/logout`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + sess.access_token } }).catch(() => { });
    sess = null; sessionStorage.removeItem(SK); clearTimeout(idleT); loginView(msg);
  }
  function bumpIdle() { clearTimeout(idleT); if (sess) idleT = setTimeout(() => logout('به دلیل عدم فعالیت، از پنل خارج شدید.'), IDLE); }
  ['click', 'keydown', 'pointerdown'].forEach(e => document.addEventListener(e, bumpIdle, { passive: true }));

  /* ---------- views: login ---------- */
  function loginView(msg) {
    app.innerHTML = `<div class="login"><form class="box" id="lf" autocomplete="on"><img src="logo.png" alt="بخارچی" width="700" height="340"><h1>ورود به پنل مدیریت</h1>
${!B.configured ? '<div class="msg err">اتصال دیتابیس تنظیم نشده است. مقادیر SUPABASE_URL و SUPABASE_ANON_KEY را در config.js وارد کنید.</div>' : ''}
${msg ? `<div class="msg">${esc(msg)}</div>` : ''}<div class="msg err" id="le" hidden></div>
<label class="f">ایمیل<input name="email" type="email" required autocomplete="username" dir="ltr" maxlength="120"></label>
<label class="f">رمز عبور<input name="password" type="password" required autocomplete="current-password" dir="ltr" maxlength="200"></label>
<button class="btn" ${B.configured ? '' : 'disabled'}>ورود</button><p class="hint">رمز پنل همان رمزی است که برای کاربر مدیر در Supabase تعیین کرده‌اید.</p></form></div>`;
    $('#lf').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, err = $('#le'); err.hidden = true;
      if (Date.now() < lockUntil) { err.textContent = `به دلیل تلاش‌های ناموفق، ${fa(Math.ceil((lockUntil - Date.now()) / 1000))} ثانیه صبر کنید.`; err.hidden = false; return; }
      const btn = $('button', f); btn.disabled = true;
      let authed = false;
      try {
        try { await authCall('password', { email: f.email.value.trim(), password: f.password.value }); authed = true; }
        catch { fails++; if (fails >= 5) { lockUntil = Date.now() + 60000; fails = 0; } err.textContent = 'ایمیل یا رمز عبور اشتباه است.'; err.hidden = false; return; }
        const ok = await api('rpc/is_admin', { method: 'POST', body: {} });
        if (ok !== true) { logout('این حساب دسترسی مدیر ندارد.'); return; }
        fails = 0; await boot();
      } catch { if (authed && sess) { err.textContent = 'خطا در ارتباط با دیتابیس؛ schema.sql اجرا شده است؟'; err.hidden = false; } }
      finally { btn.disabled = false; f.password.value = ''; }
    });
  }

  /* ---------- data ---------- */
  async function loadAll() {
    const [products, brands, categories, notifications, st] = await Promise.all([
      api('products?select=*&order=created_at.desc'), api('brands?select=*&order=sort.asc'), api('categories?select=*&order=sort.asc'),
      api('notifications?select=*&order=publish_at.desc&limit=50'), api('settings?select=*')]);
    D = { products: products.map(B.norm), brands, categories, notifications, settings: { site: { ...B.SEED.settings.site, ...((st.find(r => r.key === 'site') || {}).value || {}) } } };
  }
  async function notify(title, body, url) {
    if (!autoNotify) return;
    try { await api('notifications', { method: 'POST', body: { title, body: body || '', url: url || '', delay_seconds: C.NOTIFY_DELAY_SECONDS || 15 }, headers: { Prefer: 'return=minimal' } }); countdown(C.NOTIFY_DELAY_SECONDS || 15); }
    catch { toast('ذخیره شد، اما ثبت اعلان ناموفق بود'); }
  }
  function countdown(s) { let n = s; const t = setInterval(() => { toast(`تغییرات ذخیره شد. اعلان سایت تا ${fa(n)} ثانیه دیگر منتشر می‌شود`, 1500); if (--n < 0) { clearInterval(t); toast('اعلان در سایت منتشر شد ✓'); } }, 1000); }
  const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const brandName = slug => (D.brands.find(b => b.slug === slug) || {}).name || '';
  const catName = slug => (D.categories.find(c => c.slug === slug) || {}).name || '';
  const shortId = () => Math.random().toString(36).slice(2, 7);

  /* ---------- shell ---------- */
  const TABS = [['dash', 'داشبورد'], ['products', 'محصولات'], ['brands', 'برندها'], ['cats', 'دسته‌بندی‌ها'], ['notif', 'اعلان‌ها'], ['seo', 'سئو'], ['settings', 'تنظیمات']];
  async function boot() {
    app.innerHTML = '<div class="login"><div class="msg">در حال بارگذاری…</div></div>';
    try { await loadAll(); } catch (e) { if (sess) { app.innerHTML = `<div class="login"><div class="box"><div class="msg err">خطا در دریافت اطلاعات (${esc(e.status || 'network')}). schema.sql را در Supabase اجرا کرده‌اید؟</div><button class="btn" id="lo">خروج</button></div></div>`; $('#lo').onclick = () => logout(); } return; }
    bumpIdle(); shell();
  }
  function shell() {
    app.innerHTML = `<div class="shell"><header class="top"><img src="logo.png" alt="بخارچی" width="700" height="340"><span class="sp"></span>
<label class="chk"><input type="checkbox" id="an" ${autoNotify ? 'checked' : ''}> اعلان خودکار تغییرات (${fa(C.NOTIFY_DELAY_SECONDS || 15)} ثانیه پس از ذخیره)</label>
<span class="who" dir="ltr">${esc(sess.email || '')}</span><a class="btn ghost sm" href="./" target="_blank" rel="noopener">مشاهده سایت</a><button class="btn danger sm" id="lo">خروج</button></header>
<nav class="tabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${n}</button>`).join('')}</nav><main id="main"></main></div>`;
    $('#lo').onclick = () => logout(); $('#an').onchange = e => autoNotify = e.target.checked;
    $('.tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; $$('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b))); view(); } };
    view();
  }
  const view = () => ({ dash, products: productsView, brands: brandsView, cats: catsView, notif: notifView, seo: seoView, settings: settingsView }[tab])();
  const main = () => $('#main');
  const safe = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.status === 403 || e.status === 401 ? 'اجازه انجام این کار را ندارید' : e.detail && e.detail.code === '23505' ? 'مقدار تکراری است (slug باید یکتا باشد)' : 'خطا در ذخیره؛ دوباره تلاش کنید'); } };

  /* ---------- dashboard ---------- */
  function dash() {
    const noImg = D.products.filter(p => !p.image).length, draft = D.products.filter(p => !p.published).length, out = D.products.filter(p => p.stock === 'out').length;
    main().innerHTML = `<h2>داشبورد</h2><div class="stats"><div class="stat"><b>${fa(D.products.length)}</b><span>محصول</span></div><div class="stat"><b>${fa(draft)}</b><span>پیش‌نویس</span></div><div class="stat"><b>${fa(out)}</b><span>ناموجود</span></div><div class="stat"><b>${fa(noImg)}</b><span>بدون تصویر</span></div></div>
<div class="panel"><h3>یادآوری‌ها</h3><ul><li>تصویر محصولات را از بخش «محصولات» آپلود کنید؛ تا آن زمان آیکون clay نمایش داده می‌شود.</li><li>بعد از تغییر محصولات، در تب «سئو» فایل sitemap.xml را بسازید و جایگزین فایل قبلی در گیت‌هاب کنید.</li><li>برای امنیت، ثبت‌نام عمومی را در Supabase غیرفعال کنید (Authentication ← Sign In / Providers).</li></ul></div>`;
  }

  /* ---------- products ---------- */
  let pq = '';
  function productsView() {
    const L = D.products.filter(p => !pq || (p.name + ' ' + p.model + ' ' + p.sku).toLowerCase().includes(pq.toLowerCase()));
    main().innerHTML = `<div class="row sp"><h2>محصولات (${fa(D.products.length)})</h2><button class="btn" id="add">+ محصول جدید</button></div>
<div class="panel"><input class="in" id="pq" type="search" placeholder="جستجو در محصولات…" value="${esc(pq)}"></div>
<div class="tbl">${L.map(p => `<div class="item"><img class="thumb" src="${esc(safeUrl(p.image, 'favicon.svg'))}" alt="" loading="lazy"><div><b>${esc(p.name)}</b><small>${esc(brandName(p.brand))} • ${esc(catName(p.category))} • ${fa(p.price)} تومان</small><br>
<span class="tag ${p.published ? 'ok' : 'warn'}">${p.published ? 'منتشر شده' : 'پیش‌نویس'}</span><span class="tag">${{ in: 'موجود', out: 'ناموجود', soon: 'به‌زودی' }[p.stock]}</span>${p.featured ? '<span class="tag">ویژه</span>' : ''}</div>
<div class="row"><button class="btn ghost sm" data-e="${esc(p.id)}">ویرایش</button><button class="btn danger sm" data-d="${esc(p.id)}">حذف</button></div></div>`).join('') || '<div class="msg">محصولی پیدا نشد.</div>'}</div>`;
    $('#add').onclick = () => productForm(null);
    $('#pq').oninput = B.debounce(e => { pq = e.target.value; productsView(); $('#pq').focus(); }, 250);
    main().onclick = e => {
      const ed = e.target.closest('[data-e]'), de = e.target.closest('[data-d]');
      if (ed) productForm(D.products.find(p => p.id === ed.dataset.e));
      if (de) { const p = D.products.find(x => x.id === de.dataset.d); if (p && confirm(`«${p.name}» برای همیشه حذف شود؟`)) safe(async () => { await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); await loadAll(); productsView(); }, 'حذف شد'); }
    };
  }
  const opts = (arr, val, vf = x => x.slug, nf = x => x.name) => arr.map(x => `<option value="${esc(vf(x))}" ${vf(x) === val ? 'selected' : ''}>${esc(nf(x))}</option>`).join('');
  function productForm(p) {
    const n = !p; p = p || { name: '', slug: '', brand: D.brands[0] && D.brands[0].slug, category: D.categories[0] && D.categories[0].slug, model: '', sku: '', price: '', old_price: '', stock: 'in', image: '', description: '', specs: [], seo_title: '', seo_description: '', featured: false, published: true };
    main().onclick = null;
    main().innerHTML = `<div class="row sp"><h2>${n ? 'محصول جدید' : 'ویرایش محصول'}</h2><button class="btn ghost" id="back">بازگشت</button></div>
<form id="pf" class="panel grid" novalidate>
<div class="grid g2"><label class="f">نام محصول *<input name="name" required maxlength="150" value="${esc(p.name)}"></label>
<label class="f">شناسه لینک (slug، انگلیسی) *<input name="slug" required dir="ltr" maxlength="60" pattern="[a-z0-9-]+" value="${esc(p.slug)}"><span class="hint">فقط حروف کوچک انگلیسی، عدد و خط تیره. بعد از انتشار تغییر ندهید.</span></label></div>
<div class="grid g3"><label class="f">برند<select name="brand">${opts(D.brands, p.brand)}</select></label><label class="f">دسته‌بندی<select name="category">${opts(D.categories, p.category)}</select></label>
<label class="f">وضعیت موجودی<select name="stock"><option value="in" ${p.stock === 'in' ? 'selected' : ''}>موجود</option><option value="out" ${p.stock === 'out' ? 'selected' : ''}>ناموجود</option><option value="soon" ${p.stock === 'soon' ? 'selected' : ''}>به‌زودی</option></select></label></div>
<div class="grid g3"><label class="f">قیمت (تومان) *<input name="price" type="number" min="0" step="1000" required value="${esc(p.price)}"></label><label class="f">قیمت قبل از تخفیف<input name="old_price" type="number" min="0" step="1000" value="${esc(p.old_price || '')}"></label>
<label class="f">مدل<input name="model" maxlength="80" value="${esc(p.model)}"></label></div>
<label class="f">کد کالا (SKU)<input name="sku" dir="ltr" maxlength="60" value="${esc(p.sku)}"></label>
<div class="grid g2"><div class="grid"><label class="f">تصویر (آدرس https یا آپلود)<input name="image" dir="ltr" maxlength="500" value="${esc(p.image)}"></label>
<div class="row"><input type="file" id="file" accept="image/png,image/jpeg,image/webp"><span class="hint" id="up"></span></div></div><div><img class="prev" id="prev" alt="پیش‌نمایش تصویر" src="${esc(safeUrl(p.image, 'favicon.svg'))}"></div></div>
<label class="f">توضیحات<textarea name="description" maxlength="5000">${esc(p.description)}</textarea></label>
<label class="f">مشخصات (هر خط: عنوان: مقدار)<textarea name="specs" maxlength="3000">${esc((p.specs || []).map(s => s.k + ': ' + s.v).join('\n'))}</textarea></label>
<div class="panel"><div class="row sp"><h3>سئو</h3><button class="btn ghost sm" type="button" id="auto">پیشنهاد هوشمند</button></div>
<label class="f">عنوان سئو<input name="seo_title" maxlength="80" value="${esc(p.seo_title)}"><span class="hint" id="ct"></span></label>
<label class="f">توضیح متا<textarea name="seo_description" maxlength="300">${esc(p.seo_description)}</textarea><span class="hint" id="cd"></span></label><div class="serp" id="serp"></div></div>
<div class="row"><label class="chk"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> نمایش در پیشنهاد ویژه صفحه اصلی</label><label class="chk"><input type="checkbox" name="published" ${p.published ? 'checked' : ''}> منتشر شود</label></div>
<div class="row"><button class="btn" id="save">ذخیره تغییرات</button></div></form>`;
    const f = $('#pf'); $('#back').onclick = productsView;
    const draft = () => B.norm({ ...p, name: f.name.value, brand: f.brand.value, category: f.category.value, model: f.model.value.trim(), price: f.price.value, old_price: f.old_price.value, seo_title: f.seo_title.value, seo_description: f.seo_description.value });
    function serp() {
      const d = draft(), t = B.seo.title(d, D.settings), ds = B.seo.desc(d, D.settings, brandName(d.brand));
      const lt = f.seo_title.value.trim().length, ld = f.seo_description.value.trim().length;
      $('#ct').textContent = lt ? `${fa(lt)} نویسه (ایده‌آل تا ۶۰)` : 'خالی: عنوان به‌صورت خودکار ساخته می‌شود'; $('#ct').className = 'hint ' + (lt > 60 ? 'bad' : 'ok');
      $('#cd').textContent = ld ? `${fa(ld)} نویسه (ایده‌آل ۷۰ تا ۱۶۰)` : 'خالی: توضیح به‌صورت خودکار ساخته می‌شود'; $('#cd').className = 'hint ' + (ld > 160 ? 'bad' : 'ok');
      $('#serp').innerHTML = `<div class="u">${esc(B.absUrl('product.html?p=' + (f.slug.value || '...')))}</div><div class="t">${esc(t)} | ${esc(B.siteName(D.settings))}</div><div class="d">${esc(ds)}</div>`;
    }
    f.addEventListener('input', serp); serp();
    f.name.addEventListener('blur', () => { if (n && !f.slug.value) f.slug.value = (slugify(f.model.value) || slugify(brandName(f.brand.value)) || 'p') + '-' + shortId(); });
    $('#auto').onclick = () => { const d = draft(); f.seo_title.value = B.seo.autoTitle(d, D.settings); f.seo_description.value = B.seo.autoDesc(d, D.settings, brandName(d.brand)); serp(); };
    f.image.addEventListener('input', () => { $('#prev').src = safeUrl(f.image.value, 'favicon.svg'); });
    $('#file').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) { toast('فقط PNG/JPG/WebP تا ۱۰ مگابایت'); return; }
      $('#up').textContent = 'در حال آپلود…';
      try {
        const bmp = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
        cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
        const blob = await new Promise(r => cv.toBlob(r, 'image/webp', .85)), path = `products/${Date.now()}-${shortId()}.webp`;
        const res = await fetch(`${C.SUPABASE_URL}/storage/v1/object/${C.STORAGE_BUCKET}/${path}`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + await tok(), 'Content-Type': 'image/webp', 'x-upsert': 'false' }, body: blob });
        if (!res.ok) throw new Error('upload');
        f.image.value = `${C.SUPABASE_URL}/storage/v1/object/public/${C.STORAGE_BUCKET}/${path}`; $('#prev').src = f.image.value; $('#up').textContent = 'آپلود شد ✓';
      } catch { $('#up').textContent = 'آپلود ناموفق بود'; }
    };
    f.addEventListener('submit', e => {
      e.preventDefault();
      const name = f.name.value.trim(), slug = f.slug.value.trim(), price = Math.round(Number(f.price.value)), old = f.old_price.value ? Math.round(Number(f.old_price.value)) : null, img = f.image.value.trim();
      if (!name) return toast('نام محصول را وارد کنید');
      if (!/^[a-z0-9-]{2,60}$/.test(slug)) return toast('slug فقط شامل حروف کوچک انگلیسی، عدد و خط تیره باشد');
      if (!(price >= 0)) return toast('قیمت معتبر نیست');
      if (old !== null && !(old >= 0)) return toast('قیمت قبل معتبر نیست');
      if (img && !safeUrl(img)) return toast('آدرس تصویر باید https باشد');
      const specs = f.specs.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 30).map(l => { const i = l.indexOf(':'); return i > 0 ? { k: l.slice(0, i).trim().slice(0, 60), v: l.slice(i + 1).trim().slice(0, 200) } : null; }).filter(Boolean);
      const row = { name, slug, brand: f.brand.value, category: f.category.value, model: f.model.value.trim(), sku: f.sku.value.trim(), price, old_price: old, stock: f.stock.value, image: img, description: f.description.value.trim(), specs, seo_title: f.seo_title.value.trim(), seo_description: f.seo_description.value.trim(), featured: f.featured.checked, published: f.published.checked, updated_at: new Date().toISOString() };
      $('#save').disabled = true;
      safe(async () => {
        if (n) await api('products', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } }); else await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'PATCH', body: row, headers: { Prefer: 'return=minimal' } });
        await loadAll();
        if (row.published) await notify(n ? 'محصول جدید: ' + name : 'به‌روزرسانی: ' + name, `${fa(price)} تومان`, 'product.html?p=' + encodeURIComponent(slug));
        productsView();
      }, '').finally(() => { const b = $('#save'); if (b) b.disabled = false; });
    });
  }

  /* ---------- brands & categories (shared mini-CRUD) ---------- */
  function simpleCrud(kind) {
    const isB = kind === 'brands', rows = D[kind];
    main().innerHTML = `<h2>${isB ? 'برندها' : 'دسته‌بندی‌ها'}</h2><div class="panel"><h3 id="ft">افزودن</h3><form id="cf" class="grid g3" novalidate>
<label class="f">نام فارسی *<input name="name" required maxlength="60"></label>
${isB ? '<label class="f">نام انگلیسی (لوگوتایپ)<input name="name_en" dir="ltr" maxlength="40"></label><label class="f">رنگ<input name="color" type="color" value="#173ea2"></label>' : '<label class="f">آیکون clay<select name="icon">' + B.ICONS.map(i => `<option>${i}</option>`).join('') + '</select></label>'}
<label class="f">slug *<input name="slug" required dir="ltr" maxlength="40" pattern="[a-z0-9-]+"></label><label class="f">ترتیب<input name="sort" type="number" value="${rows.length}"></label>
<div class="row"><button class="btn">ذخیره</button><button class="btn ghost" type="button" id="reset">جدید</button></div></form></div>
<div class="tbl">${rows.map(r => `<div class="item noimg"><div><b>${esc(r.name)}</b><small dir="ltr">${esc(r.slug)} ${isB ? '' : '• ' + esc(r.icon)}</small></div><div class="row"><button class="btn ghost sm" data-e="${esc(r.id)}">ویرایش</button><button class="btn danger sm" data-d="${esc(r.id)}">حذف</button></div></div>`).join('')}</div>`;
    let cur = null; const f = $('#cf');
    const fill = r => { cur = r; $('#ft').textContent = r ? 'ویرایش' : 'افزودن'; f.name.value = r ? r.name : ''; f.slug.value = r ? r.slug : ''; f.sort.value = r ? r.sort : rows.length; if (isB) { f.name_en.value = r ? r.name_en || '' : ''; f.color.value = r && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#173ea2'; } else f.icon.value = r ? r.icon : 'fridge'; };
    $('#reset').onclick = () => fill(null);
    main().onclick = e => {
      const ed = e.target.closest('[data-e]'), de = e.target.closest('[data-d]');
      if (ed) { fill(rows.find(r => r.id === ed.dataset.e)); scrollTo({ top: 0 }); }
      if (de) { const r = rows.find(x => x.id === de.dataset.d); const used = D.products.filter(p => p[isB ? 'brand' : 'category'] === r.slug).length; if (r && confirm(`«${r.name}» حذف شود؟${used ? `\n${fa(used)} محصول از آن استفاده می‌کند.` : ''}`)) safe(async () => { await api(`${kind}?id=eq.${encodeURIComponent(r.id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); await loadAll(); simpleCrud(kind); }, 'حذف شد'); }
    };
    f.onsubmit = e => {
      e.preventDefault(); const name = f.name.value.trim(), slug = f.slug.value.trim();
      if (!name || !/^[a-z0-9-]{2,40}$/.test(slug)) return toast('نام و slug (انگلیسی) را درست وارد کنید');
      const row = isB ? { name, slug, name_en: f.name_en.value.trim(), color: f.color.value, sort: Number(f.sort.value) || 0 } : { name, slug, icon: f.icon.value, sort: Number(f.sort.value) || 0 };
      safe(async () => {
        if (cur) await api(`${kind}?id=eq.${encodeURIComponent(cur.id)}`, { method: 'PATCH', body: row, headers: { Prefer: 'return=minimal' } }); else await api(kind, { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } });
        await loadAll(); await notify((isB ? 'برند ' : 'دسته‌بندی ') + (cur ? 'به‌روزرسانی شد: ' : 'جدید: ') + name, '', 'products.html?' + (isB ? 'brand=' : 'category=') + encodeURIComponent(slug)); simpleCrud(kind);
      }, '');
    };
  }
  const brandsView = () => simpleCrud('brands'), catsView = () => simpleCrud('categories');

  /* ---------- notifications panel ---------- */
  function notifView() {
    main().innerHTML = `<h2>اعلان‌ها</h2><div class="panel"><h3>ارسال اعلان جدید به بازدیدکنندگان</h3><form id="nf" class="grid" novalidate>
<label class="f">عنوان *<input name="title" required maxlength="80"></label><label class="f">متن<textarea name="body" maxlength="200"></textarea></label>
<div class="grid g2"><label class="f">لینک (اختیاری)<input name="url" dir="ltr" maxlength="300" placeholder="products.html?sale=1"></label><label class="f">تاخیر انتشار (ثانیه)<input name="delay" type="number" min="0" max="86400" value="0"></label></div>
<div><button class="btn">ارسال اعلان</button></div><p class="hint">اعلان برای بازدیدکنندگانی که سایت را باز دارند نمایش داده می‌شود، و اگر اجازه‌ی اعلان داده باشند به‌صورت اعلان سیستم هم می‌آید.</p></form></div>
<div class="tbl">${D.notifications.map(n => `<div class="item noimg"><div><b>${esc(n.title)}</b><small>${esc(n.body || '')}</small><br><span class="tag ${new Date(n.publish_at) > new Date() ? 'warn' : 'ok'}">${new Date(n.publish_at) > new Date() ? 'زمان‌بندی شده' : 'منتشر شده'}</span><small>${esc(new Date(n.publish_at).toLocaleString('fa-IR'))}</small></div><button class="btn danger sm" data-d="${esc(n.id)}">حذف</button></div>`).join('') || '<div class="msg">اعلانی ثبت نشده است.</div>'}</div>`;
    $('#nf').onsubmit = e => {
      e.preventDefault(); const f = e.target, title = f.title.value.trim(), url = f.url.value.trim();
      if (!title) return toast('عنوان را وارد کنید'); if (url && !safeUrl(url)) return toast('لینک معتبر نیست');
      safe(async () => { await api('notifications', { method: 'POST', body: { title, body: f.body.value.trim(), url, delay_seconds: Math.max(0, Math.min(86400, Number(f.delay.value) || 0)) }, headers: { Prefer: 'return=minimal' } }); await loadAll(); notifView(); }, 'اعلان ثبت شد');
    };
    main().onclick = e => { const b = e.target.closest('[data-d]'); if (b && confirm('اعلان حذف شود؟')) safe(async () => { await api('notifications?id=eq.' + encodeURIComponent(b.dataset.d), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); await loadAll(); notifView(); }, 'حذف شد'); };
  }

  /* ---------- SEO ---------- */
  function seoView() {
    const s = D.settings.site;
    const rows = D.products.map(p => { const bn = brandName(p.brand), t = B.seo.title(p, D.settings), d = B.seo.desc(p, D.settings, bn), is = []; if (!p.image) is.push('بدون تصویر'); if (!p.description) is.push('بدون توضیح'); if (t.length > 60) is.push('عنوان بلند'); if (d.length < 70) is.push('توضیح کوتاه'); if (!p.seo_title || !p.seo_description) is.push('سئو خودکار'); return { p, t, d, is }; });
    const sm = B.seo.sitemap(D.products, D.categories);
    main().innerHTML = `<h2>سئو</h2><div class="panel"><h3>تنظیمات عمومی سئو</h3><form id="sf" class="grid" novalidate>
<label class="f">نام فروشگاه<input name="name" maxlength="60" value="${esc(s.name)}"></label><label class="f">شعار<input name="tagline" maxlength="100" value="${esc(s.tagline)}"></label>
<label class="f">توضیح پیش‌فرض متا (۷۰ تا ۱۶۰ نویسه)<textarea name="description" maxlength="300">${esc(s.description)}</textarea></label><label class="f">تصویر اشتراک‌گذاری (OG)<input name="og_image" dir="ltr" maxlength="300" value="${esc(s.og_image)}"></label>
<div><button class="btn">ذخیره</button></div></form></div>
<div class="panel"><h3>سئوی هوشمند</h3><p class="hint">برای محصولاتی که عنوان یا توضیح سئو ندارند، متن بهینه از روی نام، برند، مدل، قیمت و تخفیف ساخته می‌شود (در سایت هم به‌صورت خودکار همین اتفاق می‌افتد؛ این دکمه فقط آن‌ها را ذخیره می‌کند تا قابل ویرایش شوند). داده‌ی ساختاریافته‌ی Product/Offer، Breadcrumb و ItemList هم خودکار از همین اطلاعات ساخته می‌شود.</p><button class="btn" id="fill">پر کردن خودکار سئوی همه محصولات</button></div>
<div class="panel"><h3>sitemap.xml</h3><p class="hint">دانلود کنید و جایگزین فایل sitemap.xml در ریشه‌ی مخزن گیت‌هاب کنید، سپس آدرس آن را در Google Search Console ثبت کنید.</p><div class="row"><button class="btn" id="dl">دانلود sitemap.xml</button></div><pre class="code">${esc(sm.slice(0, 900))}${sm.length > 900 ? '\n…' : ''}</pre></div>
<div class="panel scroll"><h3>بررسی سئو (${fa(rows.length)} محصول)</h3><table class="audit"><thead><tr><th>محصول</th><th>عنوان</th><th>توضیح</th><th>مشکلات</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.p.name)}</td><td>${fa(r.t.length)}</td><td>${fa(r.d.length)}</td><td>${r.is.map(i => `<span class="tag ${i === 'سئو خودکار' ? '' : 'warn'}">${i}</span>`).join('') || '<span class="tag ok">خوب</span>'}</td></tr>`).join('')}</tbody></table></div>`;
    $('#sf').onsubmit = e => { e.preventDefault(); saveSite({ name: e.target.name.value.trim() || 'بخارچی', tagline: e.target.tagline.value.trim(), description: e.target.description.value.trim(), og_image: e.target.og_image.value.trim() }); };
    $('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([sm], { type: 'application/xml' })); a.download = 'sitemap.xml'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
    $('#fill').onclick = () => safe(async () => {
      const todo = D.products.filter(p => !p.seo_title || !p.seo_description); let k = 0;
      for (const p of todo) { await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'PATCH', body: { seo_title: p.seo_title || B.seo.autoTitle(p, D.settings), seo_description: p.seo_description || B.seo.autoDesc(p, D.settings, brandName(p.brand)) }, headers: { Prefer: 'return=minimal' } }); toast(`در حال ذخیره ${fa(++k)} از ${fa(todo.length)}`, 800); }
      await loadAll(); seoView();
    }, 'سئوی محصولات ذخیره شد');
  }
  const settingsView = () => {
    const s = D.settings.site;
    main().innerHTML = `<h2>تنظیمات فروشگاه</h2><form id="sf" class="panel grid" novalidate><label class="f">تلفن<input name="phone" dir="ltr" maxlength="30" value="${esc(s.phone)}"></label><label class="f">ایمیل<input name="email" type="email" dir="ltr" maxlength="100" value="${esc(s.email)}"></label><label class="f">آدرس<input name="address" maxlength="200" value="${esc(s.address)}"></label><div><button class="btn">ذخیره</button></div><p class="hint">این اطلاعات در فوتر سایت نمایش داده می‌شود.</p></form>`;
    $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target; saveSite({ phone: f.phone.value.trim(), email: f.email.value.trim(), address: f.address.value.trim() }); };
  };
  function saveSite(patch) {
    safe(async () => {
      const value = { ...D.settings.site, ...patch };
      await api('settings?on_conflict=key', { method: 'POST', body: { key: 'site', value, updated_at: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      await loadAll(); view();
    }, 'ذخیره شد');
  }

  /* ---------- start ---------- */
  if (sess && B.configured) boot(); else loginView();
})();
