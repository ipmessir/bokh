/* admin.js — admin panel. FLAT LAYOUT: no folders.
   Security: login = Supabase Auth password of the admin user (NOT the database password). Real protection is
   Row Level Security + is_admin() in schema.sql; this UI only calls the API with the admin's JWT.
   Session lives in sessionStorage only (cleared on tab close) + 30 min idle logout. */
(() => {
  'use strict';
  if (window.top !== window.self) { document.documentElement.hidden = true; try { window.top.location = location.href; } catch { } return; }
  const B = window.BKH, { C, $, $$, fa, esc, safeUrl } = B;
  const app = $('#app'), IDLE = 30 * 60 * 1000, THEME_KEY = 'bkh_admin_theme';
  const applyTheme = (t) => { document.documentElement.dataset.theme = t; try { localStorage.setItem(THEME_KEY, t); } catch {} };
  try { applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'); } catch { applyTheme('light'); }
  const auth = B.configured ? B.makeAuth(sessionStorage, 'bkh_admin_sess') : null;
  let D = { products: [], brands: [], categories: [], notifications: [], messages: [], orders: [], settings: {} }, tab = 'dash', idleT, fails = 0, lockUntil = 0, autoNotify = true;
  const toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.hidden = true; document.body.appendChild(toastEl);
  let tt; const toast = (m, ms = 3000) => { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(tt); tt = setTimeout(() => toastEl.hidden = true, ms); };

  async function api(path, opts = {}) {
    try { return await B.rest(path, { ...opts, token: await auth.token() }); }
    catch (e) { if (e.status === 401) logout('نشست شما منقضی شد؛ دوباره وارد شوید.'); throw e; }
  }
  const PREF = { Prefer: 'return=minimal' };
  function logout(msg) { if (auth) auth.logout(); clearTimeout(idleT); loginView(msg); }
  function bumpIdle() { clearTimeout(idleT); if (auth && auth.get()) idleT = setTimeout(() => logout('به دلیل عدم فعالیت، از پنل خارج شدید.'), IDLE); }
  ['click', 'keydown', 'pointerdown'].forEach(e => document.addEventListener(e, bumpIdle, { passive: true }));

  function loginView(msg) {
    app.innerHTML = `<div class="login"><form class="box" id="lf" autocomplete="on"><img src="logo.png" alt="بخارچی" width="700" height="340"><h1>ورود به پنل مدیریت</h1>
${!B.configured ? '<div class="msg err">اتصال دیتابیس تنظیم نشده است (config.js).</div>' : ''}${msg ? `<div class="msg">${esc(msg)}</div>` : ''}<div class="msg err" id="le" hidden></div>
<label class="f">ایمیل<input name="email" type="email" required autocomplete="username" dir="ltr" maxlength="254"></label>
<label class="f">رمز عبور<input name="password" type="password" required autocomplete="current-password" dir="ltr" maxlength="200"></label>
<button class="btn" ${B.configured ? '' : 'disabled'}>ورود</button></form></div>`;
    $('#lf').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, err = $('#le'); err.hidden = true;
      const fail = t => { err.textContent = t; err.hidden = false; };
      if (Date.now() < lockUntil) return fail(`به دلیل تلاش‌های ناموفق، ${fa(Math.ceil((lockUntil - Date.now()) / 1000))} ثانیه صبر کنید.`);
      const email = f.email.value.trim(), pw = f.password.value;
      if (!email || !pw) return fail('ایمیل و رمز عبور را وارد کنید.');
      const btn = $('button', f); btn.disabled = true;
      try {
        try { await auth.password(email, pw); } catch (x) { if (++fails >= 5) { lockUntil = Date.now() + 60000; fails = 0; } return fail(x.status === 429 ? 'درخواست‌های زیاد؛ کمی صبر کنید.' : 'ایمیل یا رمز عبور اشتباه است.'); }
        let ok = false; try { ok = (await B.rpc('is_admin', {}, await auth.token())) === true; } catch { return fail('خطا در ارتباط با دیتابیس؛ schema.sql اجرا شده است؟'); }
        if (!ok) { await auth.logout(); return fail('این حساب دسترسی مدیر ندارد.'); }
        fails = 0; await boot();
      } finally { btn.disabled = false; f.password.value = ''; }
    });
  }

  async function loadAll() {
    const q = p => api(p).catch(() => []);
    const [products, brands, categories, notifications, st, messages, orders] = await Promise.all([
      api('products?select=*&order=created_at.desc'), api('brands?select=*&order=sort.asc'), api('categories?select=*&order=sort.asc'),
      q('notifications?select=*&order=publish_at.desc&limit=50'), q('settings?select=*'), q('messages?select=*&order=created_at.desc&limit=200'), q('orders?select=*&order=created_at.desc&limit=200')]);
    const S = B.SEED.settings, g = k => (st.find(r => r.key === k) || {}).value || {};
    D = { products: products.map(B.norm), brands, categories, notifications, messages, orders,
      settings: { site: { ...S.site, ...g('site') }, promo: { ...S.promo, ...g('promo') }, shop: { ...S.shop, ...g('shop'), methods: { ...S.shop.methods, ...(g('shop').methods || {}) } }, agents: { adminChat: true, customerChat: true, autoReport: false, stockAlert: true, welcome: 'سلام! چطور می‌تونم کمکتون کنم؟', apiUrl: '', apiKey: '', ...g('agents') } } };
  }
  async function notify(title, body, url) {
    if (!autoNotify) return;
    try { await api('notifications', { method: 'POST', body: { title, body: body || '', url: url || '', delay_seconds: C.NOTIFY_DELAY_SECONDS || 15 }, headers: PREF }); countdown(C.NOTIFY_DELAY_SECONDS || 15); }
    catch { toast('ذخیره شد، اما ثبت اعلان ناموفق بود'); }
  }
  function countdown(s) { let n = s; const t = setInterval(() => { toast(`ذخیره شد. اعلان سایت تا ${fa(n)} ثانیه دیگر منتشر می‌شود`, 1500); if (--n < 0) { clearInterval(t); toast('اعلان در سایت منتشر شد ✓'); } }, 1000); }
  const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const brandName = s => (D.brands.find(b => b.slug === s) || {}).name || '', catName = s => (D.categories.find(c => c.slug === s) || {}).name || '';
  const shortId = () => Math.random().toString(36).slice(2, 7);
  const dt = s => new Date(s).toLocaleString('fa-IR');

  const TABS = [['dash', 'داشبورد'], ['orders', 'سفارش‌ها'], ['products', 'محصولات'], ['disc', 'تخفیف‌ها'], ['brands', 'برندها'], ['cats', 'دسته‌بندی‌ها'], ['msgs', 'پیام‌ها'], ['notif', 'اعلان‌ها'], ['agents', 'ایجنت‌ها'], ['seo', 'سئو'], ['settings', 'تنظیمات']];
  async function boot() {
    app.innerHTML = '<div class="login"><div class="msg">در حال بارگذاری…</div></div>';
    try { await loadAll(); } catch (e) { if (auth.get()) { app.innerHTML = `<div class="login"><div class="box"><div class="msg err">خطا در دریافت اطلاعات (${esc(e.status || 'network')}). schema.sql اجرا شده است؟</div><button class="btn" id="lo">خروج</button></div></div>`; $('#lo').onclick = () => logout(); } return; }
    bumpIdle(); shell();
  }
  function shell() {
    const unread = D.messages.filter(m => !m.read).length, pend = D.orders.filter(o => o.status === 'pending' && o.pay_status === 'paid').length;
    const iconSvg = (d) => `<svg class="nav-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const icons = {
      dash: iconSvg('<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'),
      orders: iconSvg('<path d="M6 2h12l2 7H4L6 2z"/><path d="M4 9v11a1 1 0 001 1h14a1 1 0 001-1V9"/><path d="M9 13h6"/>'),
      products: iconSvg('<path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05"/><path d="M12 22.08V12"/>'),
      disc: iconSvg('<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="4"/>'),
      brands: iconSvg('<path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>'),
      cats: iconSvg('<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>'),
      msgs: iconSvg('<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>'),
      notif: iconSvg('<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>'),
      seo: iconSvg('<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>'),
      agents: iconSvg('<path d="M12 2a4 4 0 014 4v2a4 4 0 01-8 0V6a4 4 0 014-4z"/><path d="M6 14h12a4 4 0 014 4v2H2v-2a4 4 0 014-4z"/><circle cx="9" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="8" r="1" fill="currentColor" stroke="none"/>'),
      settings: iconSvg('<circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>')
    };
    app.innerHTML = `<div class="shell">
<aside class="sidebar" id="sidebar">
  <div class="logo-wrap"><img src="logo.png" alt=""><span>پنل مدیریت</span></div>
  <nav class="side-nav" role="tablist">${TABS.map(([k, n]) => {
    let badge = '';
    if (k === 'msgs' && unread) badge = `<span class="badge">${fa(unread)}</span>`;
    if (k === 'orders' && pend) badge = `<span class="badge">${fa(pend)}</span>`;
    return `<button role="tab" data-t="${k}" aria-selected="${k === tab}"><span>${icons[k]||''}</span> ${n}${badge}</button>`;
  }).join('')}</nav>
  <div class="side-footer">بخارچی · مدیریت فروشگاه</div>
</aside>
<div class="sidebar-overlay" id="overlay"></div>
<div class="main-area">
  <header class="topbar">
    <button class="menu-btn" id="menuBtn" aria-label="منو"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
    <span class="sp"></span>
    <label class="chk"><input type="checkbox" id="an" ${autoNotify ? 'checked' : ''}> اعلان خودکار</label>
    <span class="who" dir="ltr">${esc((auth.get() || {}).email || '')}</span>
    <button class="btn ghost sm" id="themeBtn" type="button" title="حالت روشن/تاریک">🌓</button>
    <a class="btn ghost sm" href="./" target="_blank" rel="noopener">مشاهده سایت</a>
    <button class="btn danger sm" id="lo">خروج</button>
  </header>
  <main id="main"></main>
</div>
</div>`;
    $('#lo').onclick = () => logout();
    $('#an').onchange = e => autoNotify = e.target.checked;
    const th = document.documentElement.dataset.theme || 'light';
    $('#themeBtn').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    const side = $('#sidebar'), overlay = $('#overlay');
    $('#menuBtn').onclick = () => { side.classList.toggle('open'); overlay.classList.toggle('show'); };
    overlay.onclick = () => { side.classList.remove('open'); overlay.classList.remove('show'); };
    $('.side-nav').onclick = e => {
      const b = e.target.closest('[data-t]');
      if (b) {
        tab = b.dataset.t;
        $$('.side-nav button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
        side.classList.remove('open'); overlay.classList.remove('show');
        view();
      }
    };
    view();
  }
  const view = () => ({ dash, orders: ordersView, products: productsView, disc: discView, brands: () => simpleCrud('brands'), cats: () => simpleCrud('categories'), msgs: msgsView, notif: notifView, agents: agentsView, seo: seoView, settings: settingsView }[tab])();
  const main = () => $('#main');
  const safe = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.status === 403 || e.status === 401 ? 'اجازه انجام این کار را ندارید' : e.detail && e.detail.code === '23505' ? 'مقدار تکراری است (slug باید یکتا باشد)' : 'خطا؛ دوباره تلاش کنید'); } };
  const refresh = async () => { await loadAll(); shell(); };

  const OS = { pending: 'در انتظار', processing: 'در حال پردازش', shipped: 'ارسال شد', delivered: 'تحویل شد', cancelled: 'لغو شده' }, PS = { unpaid: 'پرداخت نشده', paid: 'پرداخت شده', failed: 'ناموفق', refunded: 'بازگشت وجه' };
  function dash() {
    const noImg = D.products.filter(p => !p.image).length, draft = D.products.filter(p => !p.published).length, out = D.products.filter(p => p.stock === 'out').length;
    const paidOrders = D.orders.filter(o => o.pay_status === 'paid');
    const paid = paidOrders.reduce((a, o) => a + Number(o.total), 0);
    const pendingPay = D.orders.filter(o => o.pay_status === 'unpaid' || o.pay_status === 'pending').length;
    const recent = [...D.orders].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 6);
    const topCats = {};
    D.products.forEach(p => { topCats[p.category] = (topCats[p.category] || 0) + 1; });
    const catStats = Object.entries(topCats).map(([s, n]) => ({ name: catName(s) || s, n })).sort((a, b) => b.n - a.n).slice(0, 5);
    main().innerHTML = `<h2>داشبورد</h2>
<div class="stats anim-stats">
  <div class="stat"><b>${fa(D.products.length)}</b><span>محصولات</span></div>
  <div class="stat"><b>${fa(D.orders.length)}</b><span>سفارش‌ها</span></div>
  <div class="stat"><b>${fa(paid)}</b><span>فروش پرداخت‌شده</span></div>
  <div class="stat"><b>${fa(D.messages.filter(m => !m.read).length)}</b><span>پیام جدید</span></div>
  <div class="stat"><b>${fa(draft)}</b><span>پیش‌نویس</span></div>
  <div class="stat"><b>${fa(out)}</b><span>ناموجود</span></div>
  <div class="stat"><b>${fa(noImg)}</b><span>بدون تصویر</span></div>
  <div class="stat"><b>${D.settings.shop.sandbox ? 'آزمایشی' : 'واقعی'}</b><span>درگاه پرداخت</span></div>
</div>
<div class="grid g2 anim-panels">
  <div class="panel anim-in"><h3>آخرین سفارش‌ها</h3>
    ${recent.length ? `<div class="tbl">${recent.map(o => `<div class="item noimg"><div><b>#${esc(String(o.number || o.id).slice(0, 10))}</b><small>${dt(o.created_at)} • ${fa(o.total)} تومان</small><br>
    <span class="pill ${esc(o.status)}">${esc(OS[o.status] || o.status)}</span>
    <span class="pill ${esc(o.pay_status)}">${esc(PS[o.pay_status] || o.pay_status)}</span></div></div>`).join('')}</div>` : '<p class="hint">هنوز سفارشی ثبت نشده.</p>'}
    <div class="row" style="margin-top:12px"><button class="btn ghost sm" data-go="orders">همه سفارش‌ها</button></div>
  </div>
  <div class="panel anim-in delay"><h3>وضعیت فروشگاه</h3>
    <ul style="margin:0;padding:0 18px;line-height:2">
      <li>سفارش در انتظار پرداخت: <b>${fa(pendingPay)}</b></li>
      <li>برندها: <b>${fa(D.brands.length)}</b> · دسته‌ها: <b>${fa(D.categories.length)}</b></li>
      ${catStats.length ? '<li>بیشترین محصول در: ' + catStats.map(c => esc(c.name) + ' (' + fa(c.n) + ')').join('، ') + '</li>' : ''}
    </ul>
    <div class="panel" style="margin:14px 0 0;padding:12px;background:var(--bg);box-shadow:none">
      <h3 style="margin:0 0 8px">یادآوری</h3>
      <ul style="margin:0;padding:0 16px;font-size:13px;color:var(--muted)">
        <li>بعد از تغییر محصولات، از تب «سئو» فایل sitemap.xml را بسازید.</li>
        ${D.settings.shop.sandbox ? '<li style="color:var(--red)"><b>درگاه در حالت آزمایشی است؛ قبل از فروش واقعی خاموش کنید.</b></li>' : ''}
      </ul>
    </div>
  </div>
</div>`;
    main().onclick = e => { const g = e.target.closest('[data-go]'); if (g) { tab = g.dataset.go; $$('.side-nav button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.t === tab))); view(); } };
  }

  /* ---------- orders ---------- */
  let oq = '', oStatus = '', oPay = '';
  function ordersView() {
    let list = D.orders.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (oq) {
      const q = oq.toLowerCase();
      list = list.filter(o => String(o.number).includes(q) || (o.user_email || '').toLowerCase().includes(q) || (o.address && (o.address.receiver || '').includes(oq)) || (o.address && (o.address.phone || '').includes(oq)));
    }
    if (oStatus) list = list.filter(o => o.status === oStatus);
    if (oPay) list = list.filter(o => o.pay_status === oPay);
    main().innerHTML = `<div class="row sp"><h2>سفارش‌ها (${fa(list.length)} / ${fa(D.orders.length)})</h2>
<button class="btn ghost sm" id="expCsv">خروجی CSV</button></div>
<div class="panel"><div class="grid g3">
  <label class="f">جستجو<input class="in" id="oq" type="search" placeholder="شماره، ایمیل، نام، موبایل…" value="${esc(oq)}"></label>
  <label class="f">وضعیت سفارش<select id="oStatus"><option value="">همه</option>${Object.entries(OS).map(([k,v]) => `<option value="${k}" ${oStatus===k?'selected':''}>${v}</option>`).join('')}</select></label>
  <label class="f">وضعیت پرداخت<select id="oPay"><option value="">همه</option>${Object.entries(PS).map(([k,v]) => `<option value="${k}" ${oPay===k?'selected':''}>${v}</option>`).join('')}</select></label>
</div></div>
${list.map(o => `<details class="panel"><summary class="row sp"><span><b>#${fa(o.number)}</b> <span dir="ltr">${esc(o.user_email || '')}</span> <small>${dt(o.created_at)}</small></span><span><span class="pill ${esc(o.status)}">${esc(OS[o.status] || o.status)}</span><span class="pill ${esc(o.pay_status)}">${esc(PS[o.pay_status] || o.pay_status)}</span> <b>${fa(o.total)} تومان</b></span></summary>
${(o.items || []).map(i => `<div class="row sp"><span>${esc(i.name)} × ${fa(i.qty)}</span><b>${fa(i.unit * i.qty)}</b></div>`).join('')}
<p>تخفیف: ${fa(o.discount)} • ارسال: ${fa(o.shipping)} • روش: ${esc(o.method)}${o.promo_code ? ' • کد: ' + esc(o.promo_code) : ''}</p><p>گیرنده: ${esc((o.address || {}).receiver || '')} — <bdi dir="ltr">${esc((o.address || {}).phone || '')}</bdi><br>${esc((o.address || {}).province || '')}، ${esc((o.address || {}).city || '')}، ${esc((o.address || {}).address || '')} ${(o.address || {}).postal ? '— کدپستی ' + esc(o.address.postal) : ''}</p>
<div class="grid g3"><label class="f">وضعیت سفارش<select data-f="status">${Object.entries(OS).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
<label class="f">وضعیت پرداخت<select data-f="pay_status">${Object.entries(PS).map(([k, v]) => `<option value="${k}" ${o.pay_status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
<label class="f">یادداشت مدیر<input data-f="admin_note" maxlength="300" value="${esc(o.admin_note || '')}"></label></div><button class="btn sm" data-save="${esc(o.id)}">ذخیره</button></details>`).join('') || '<div class="msg">سفارشی پیدا نشد.</div>'}`;
    const apply = () => { oq = $('#oq').value; oStatus = $('#oStatus').value; oPay = $('#oPay').value; ordersView(); };
    $('#oq').oninput = B.debounce(apply, 280);
    $('#oStatus').onchange = apply; $('#oPay').onchange = apply;
    $('#expCsv').onclick = () => {
      const rows = [['شماره','ایمیل','تاریخ','وضعیت','پرداخت','جمع','گیرنده','موبایل','استان','شهر','آدرس']];
      list.forEach(o => {
        const a = o.address || {};
        rows.push([o.number, o.user_email || '', o.created_at || '', OS[o.status] || o.status, PS[o.pay_status] || o.pay_status, o.total, a.receiver || '', a.phone || '', a.province || '', a.city || '', a.address || '']);
      });
      const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'orders-bokh.csv'; a.click();
      toast('فایل CSV دانلود شد');
    };
    main().onclick = e => { const b = e.target.closest('[data-save]'); if (!b) return; const box = b.closest('details'); safe(async () => { await api('orders?id=eq.' + encodeURIComponent(b.dataset.save), { method: 'PATCH', body: { status: $('[data-f=status]', box).value, pay_status: $('[data-f=pay_status]', box).value, admin_note: $('[data-f=admin_note]', box).value.trim().slice(0, 300), updated_at: new Date().toISOString() }, headers: PREF }); await refresh(); }, 'ذخیره شد'); };
  }


  /* ---------- products ---------- */
  let pq = '', pStock = '', pCat = '', pPub = '';
  function productsView() {
    let L = D.products.slice();
    if (pq) { const q = pq.toLowerCase(); L = L.filter(p => (p.name + ' ' + (p.model||'') + ' ' + (p.sku||'') + ' ' + brandName(p.brand)).toLowerCase().includes(q)); }
    if (pStock) L = L.filter(p => p.stock === pStock);
    if (pCat) L = L.filter(p => p.category === pCat);
    if (pPub === '1') L = L.filter(p => p.published); if (pPub === '0') L = L.filter(p => !p.published);
    main().innerHTML = `<div class="row sp"><h2>محصولات (${fa(L.length)} / ${fa(D.products.length)})</h2><button class="btn" id="add">+ محصول جدید</button></div>
<div class="panel"><div class="grid g3">
  <label class="f">جستجو<input class="in" id="pq" type="search" placeholder="نام، مدل، SKU، برند…" value="${esc(pq)}"></label>
  <label class="f">موجودی<select id="pStock"><option value="">همه</option><option value="in" ${pStock==='in'?'selected':''}>موجود</option><option value="out" ${pStock==='out'?'selected':''}>ناموجود</option><option value="soon" ${pStock==='soon'?'selected':''}>به‌زودی</option></select></label>
  <label class="f">دسته<select id="pCat"><option value="">همه</option>${D.categories.map(c => `<option value="${esc(c.slug)}" ${pCat===c.slug?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
</div>
<label class="f" style="margin-top:10px">انتشار<select id="pPub"><option value="">همه</option><option value="1" ${pPub==='1'?'selected':''}>منتشر شده</option><option value="0" ${pPub==='0'?'selected':''}>پیش‌نویس</option></select></label>
</div>
<div class="tbl">${L.map(p => `<div class="item"><img class="thumb" src="${esc(safeUrl(p.image, 'icon-192.png'))}" alt="" loading="lazy"><div><b>${esc(p.name)}</b><small>${esc(brandName(p.brand))} • ${esc(catName(p.category))} • ${fa(p.price)} تومان</small><br>
<span class="tag ${p.published ? 'ok' : 'warn'}">${p.published ? 'منتشر شده' : 'پیش‌نویس'}</span><span class="tag">${{ in: 'موجود', out: 'ناموجود', soon: 'به‌زودی' }[p.stock]}</span>${p.discount_percent ? `<span class="tag warn">٪${fa(p.discount_percent)} تخفیف</span>` : ''}${p.featured ? '<span class="tag">ویژه</span>' : ''}${(p.images && p.images.length > 1) ? `<span class="tag">${fa(p.images.length)} تصویر</span>` : ''}</div>
<div class="row"><button class="btn ghost sm" data-e="${esc(p.id)}">ویرایش</button><button class="btn danger sm" data-d="${esc(p.id)}">حذف</button></div></div>`).join('') || '<div class="msg">محصولی پیدا نشد.</div>'}</div>`;
    $('#add').onclick = () => productForm(null);
    const apply = () => { pq = $('#pq').value; pStock = $('#pStock').value; pCat = $('#pCat').value; pPub = $('#pPub').value; productsView(); };
    $('#pq').oninput = B.debounce(() => { apply(); const i = $('#pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
    $('#pStock').onchange = apply; $('#pCat').onchange = apply; $('#pPub').onchange = apply;
    main().onclick = e => {
      const ed = e.target.closest('[data-e]'), de = e.target.closest('[data-d]');
      if (ed) productForm(D.products.find(p => p.id === ed.dataset.e));
      if (de) { const p = D.products.find(x => x.id === de.dataset.d); if (p && confirm(`«${p.name}» برای همیشه حذف شود؟`)) safe(async () => { await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'DELETE', headers: PREF }); await loadAll(); productsView(); }, 'حذف شد'); }
    };
  }
  const opts = (arr, val) => arr.map(x => `<option value="${esc(x.slug)}" ${x.slug === val ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  function productForm(p) {
    const n = !p; p = p || { name: '', slug: '', brand: D.brands[0] && D.brands[0].slug, category: D.categories[0] && D.categories[0].slug, model: '', sku: '', base_price: '', discount_percent: 0, stock: 'in', image: '', images: [], description: '', specs: [], seo_title: '', seo_description: '', featured: false, published: true }; if (!Array.isArray(p.images)) p.images = p.image ? [p.image] : [];
    main().onclick = null;
    main().innerHTML = `<div class="row sp"><h2>${n ? 'محصول جدید' : 'ویرایش محصول'}</h2><button class="btn ghost" id="back">بازگشت</button></div>
<form id="pf" class="panel grid" novalidate>
<div class="grid g2"><label class="f">نام محصول *<input name="name" required maxlength="150" value="${esc(p.name)}"></label>
<label class="f">شناسه لینک (slug انگلیسی) *<input name="slug" required dir="ltr" maxlength="60" value="${esc(p.slug)}"><span class="hint">فقط حروف کوچک انگلیسی، عدد و خط تیره. بعد از انتشار تغییر ندهید.</span></label></div>
<div class="grid g3"><label class="f">برند<select name="brand">${opts(D.brands, p.brand)}</select></label><label class="f">دسته‌بندی<select name="category">${opts(D.categories, p.category)}</select></label>
<label class="f">موجودی<select name="stock"><option value="in" ${p.stock === 'in' ? 'selected' : ''}>موجود</option><option value="out" ${p.stock === 'out' ? 'selected' : ''}>ناموجود</option><option value="soon" ${p.stock === 'soon' ? 'selected' : ''}>به‌زودی</option></select></label></div>
<div class="grid g3"><label class="f">قیمت اصلی (تومان) *<input name="price" type="number" min="0" step="1000" required value="${esc(p.base_price)}"></label>
<label class="f">درصد تخفیف (۰ تا ۹۰)<input name="discount_percent" type="number" min="0" max="90" step="1" value="${esc(p.discount_percent || 0)}"></label><div class="f">قیمت نهایی<b id="final">—</b></div></div>
<div class="grid g2"><label class="f">مدل<input name="model" maxlength="80" value="${esc(p.model)}"></label><label class="f">کد کالا (SKU)<input name="sku" dir="ltr" maxlength="60" value="${esc(p.sku)}"></label></div>
<div class="wide2"><h3>تصاویر محصول</h3>
<p class="hint">اولین تصویر به عنوان تصویر اصلی (کاور) استفاده می‌شود. می‌توانید چند تصویر اضافه کنید.</p>
<div id="imgList" class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:12px"></div>
<div class="row"><input type="file" id="file" accept="image/png,image/jpeg,image/webp" multiple><span class="hint" id="up"></span></div>
<label class="f">یا آدرس تصویر اضافه کنید<input id="imgUrl" dir="ltr" maxlength="500" placeholder="https://..."><button type="button" class="btn ghost sm" id="addUrl" style="margin-top:6px">افزودن آدرس</button></label>
<input type="hidden" name="image" value="${esc(p.image)}">
</div>
<label class="f">توضیحات<textarea name="description" maxlength="5000">${esc(p.description)}</textarea></label>
<label class="f">مشخصات (هر خط: عنوان: مقدار)<textarea name="specs" maxlength="3000">${esc((p.specs || []).map(s => s.k + ': ' + s.v).join('\n'))}</textarea></label>
<div class="panel"><div class="row sp"><h3>سئو</h3><button class="btn ghost sm" type="button" id="auto">پیشنهاد هوشمند</button></div>
<label class="f">عنوان سئو<input name="seo_title" maxlength="80" value="${esc(p.seo_title)}"><span class="hint" id="ct"></span></label>
<label class="f">توضیح متا<textarea name="seo_description" maxlength="300">${esc(p.seo_description)}</textarea><span class="hint" id="cd"></span></label><div class="serp" id="serp"></div></div>
<div class="row"><label class="chk"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> نمایش در پیشنهاد ویژه صفحه اصلی</label><label class="chk"><input type="checkbox" name="published" ${p.published ? 'checked' : ''}> منتشر شود</label></div>
<div class="row"><button class="btn" id="save">ذخیره تغییرات</button></div></form>`;
    const f = $('#pf'); $('#back').onclick = productsView;
    const draft = () => B.norm({ ...p, name: f.name.value, brand: f.brand.value, category: f.category.value, model: f.model.value.trim(), price: f.price.value, discount_percent: f.discount_percent.value, seo_title: f.seo_title.value, seo_description: f.seo_description.value });
    function serp() {
      const d = draft(), t = B.seo.title(d, D.settings), ds = B.seo.desc(d, D.settings, brandName(d.brand)), lt = f.seo_title.value.trim().length, ld = f.seo_description.value.trim().length;
      $('#final').textContent = fa(d.price) + ' تومان';
      $('#ct').textContent = lt ? `${fa(lt)} نویسه (ایده‌آل تا ۶۰)` : 'خالی: عنوان به‌صورت خودکار ساخته می‌شود'; $('#ct').className = 'hint ' + (lt > 60 ? 'bad' : 'ok');
      $('#cd').textContent = ld ? `${fa(ld)} نویسه (ایده‌آل ۷۰ تا ۱۶۰)` : 'خالی: توضیح به‌صورت خودکار ساخته می‌شود'; $('#cd').className = 'hint ' + (ld > 160 ? 'bad' : 'ok');
      $('#serp').innerHTML = `<div class="u">${esc(B.absUrl('product?p=' + (f.slug.value || '...')))}</div><div class="t">${esc(t)} | ${esc(B.siteName(D.settings))}</div><div class="d">${esc(ds)}</div>`;
    }
    f.addEventListener('input', serp); serp();
    f.name.addEventListener('blur', () => { if (n && !f.slug.value) f.slug.value = (slugify(f.model.value) || slugify(f.brand.value) || 'p') + '-' + shortId(); });
    $('#auto').onclick = () => { const d = draft(); f.seo_title.value = B.seo.autoTitle(d, D.settings); f.seo_description.value = B.seo.autoDesc(d, D.settings, brandName(d.brand)); serp(); };
    // multi-image gallery
    let imgs = Array.isArray(p.images) ? p.images.slice() : (p.image ? [p.image] : []);
    const renderImgs = () => {
      const box = $('#imgList');
      box.innerHTML = imgs.map((url, i) => `<div style="position:relative;width:90px;height:90px">
        <img src="${esc(safeUrl(url, 'icon-192.png'))}" style="width:90px;height:90px;object-fit:cover;border-radius:10px;border:1px solid var(--line)">
        <button type="button" data-rm="${i}" style="position:absolute;top:-6px;left:-6px;width:22px;height:22px;border-radius:50%;border:0;background:var(--red);color:#fff;font-size:12px;cursor:pointer;line-height:22px">×</button>
        ${i===0?'<span style="position:absolute;bottom:2px;right:2px;background:var(--blue);color:#fff;font-size:10px;padding:1px 5px;border-radius:4px">اصلی</span>':''}
      </div>`).join('') || '<span class="hint">هنوز تصویری اضافه نشده</span>';
      f.image.value = imgs[0] || '';
      box.onclick = e => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { imgs.splice(+rm.dataset.rm, 1); renderImgs(); }
      };
    };
    renderImgs();
    $('#addUrl').onclick = () => {
      const u = ($('#imgUrl').value || '').trim();
      if (!u || !safeUrl(u)) return toast('آدرس معتبر https وارد کنید');
      imgs.push(u); $('#imgUrl').value = ''; renderImgs();
    };
    const uploadOne = async (file) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 25 * 1024 * 1024) { toast('فقط PNG/JPG/WebP تا ۲۵ مگابایت'); return null; }
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      let dim = 1000, blob = null;
      for (let round = 0; round < 3; round++) {
        const k = Math.min(1, dim / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
        cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
        const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(bmp, 0, 0, cv.width, cv.height);
        for (const q of [.86, .8, .74, .68, .62, .56, .5]) { blob = await new Promise(r => cv.toBlob(r, 'image/webp', q)); if (blob && blob.size <= 150 * 1024) break; }
        if (blob && blob.size <= 150 * 1024) break; dim = Math.round(dim * .8);
      }
      if (!blob) throw new Error('encode');
      const path = `products/${Date.now()}-${shortId()}.webp`;
      const res = await fetch(`${B.SB}/storage/v1/object/${C.STORAGE_BUCKET || 'product-images'}/${path}`, { method: 'POST', headers: { apikey: B.KEY, Authorization: 'Bearer ' + await auth.token(), 'Content-Type': 'image/webp', 'x-upsert': 'false', 'cache-control': 'max-age=31536000' }, body: blob });
      if (!res.ok) throw new Error('upload');
      return `${B.SB}/storage/v1/object/public/${C.STORAGE_BUCKET || 'product-images'}/${path}`;
    };
    $('#file').onchange = async e => {
      const files = [...(e.target.files || [])]; if (!files.length) return;
      $('#up').textContent = 'در حال آپلود…';
      try {
        for (const file of files) {
          const url = await uploadOne(file);
          if (url) imgs.push(url);
        }
        renderImgs();
        $('#up').textContent = `آپلود شد ✓ (${fa(files.length)} تصویر)`;
      } catch { $('#up').textContent = 'آپلود ناموفق بود'; }
      e.target.value = '';
    };

    f.addEventListener('submit', e => {
      e.preventDefault();
      const name = f.name.value.trim(), slug = f.slug.value.trim(), price = Math.round(Number(f.price.value)), dp = Math.round(Number(f.discount_percent.value) || 0), img = f.image.value.trim();
      if (!name) return toast('نام محصول را وارد کنید');
      if (!/^[a-z0-9-]{2,60}$/.test(slug)) return toast('slug فقط شامل حروف کوچک انگلیسی، عدد و خط تیره باشد');
      if (!(price >= 0)) return toast('قیمت معتبر نیست'); if (!(dp >= 0 && dp <= 90)) return toast('درصد تخفیف باید بین ۰ تا ۹۰ باشد');
      if (img && !safeUrl(img)) return toast('آدرس تصویر باید https باشد');
      const specs = f.specs.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 30).map(l => { const i = l.indexOf(':'); return i > 0 ? { k: l.slice(0, i).trim().slice(0, 60), v: l.slice(i + 1).trim().slice(0, 200) } : null; }).filter(Boolean);
      const row = { name, slug, brand: f.brand.value, category: f.category.value, model: f.model.value.trim(), sku: f.sku.value.trim(), price, old_price: null, discount_percent: dp, stock: f.stock.value, image: img || (imgs[0] || ''), images: imgs, description: f.description.value.trim(), specs, seo_title: f.seo_title.value.trim(), seo_description: f.seo_description.value.trim(), featured: f.featured.checked, published: f.published.checked, updated_at: new Date().toISOString() };
      $('#save').disabled = true;
      safe(async () => {
        if (n) await api('products', { method: 'POST', body: row, headers: PREF }); else await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'PATCH', body: row, headers: PREF });
        await loadAll();
        if (row.published) await notify((n ? 'محصول جدید: ' : dp && dp !== p.discount_percent ? 'تخفیف جدید: ' : 'به‌روزرسانی: ') + name, dp ? `٪${fa(dp)} تخفیف` : `${fa(B.norm(row).price)} تومان`, 'product?p=' + encodeURIComponent(slug));
        productsView();
      }, '').finally(() => { const b = $('#save'); if (b) b.disabled = false; });
    });
  }

  /* ---------- discounts ---------- */
  function discView() {
    const pr = D.settings.promo, disc = D.products.filter(p => p.discount_percent > 0);
    main().innerHTML = `<h2>تخفیف‌ها</h2>
<form class="panel grid g3" id="pf2" novalidate><h3 class="wide2">کد تخفیف سبد خرید و پوستر صفحه اصلی</h3>
<label class="f">کد (حروف انگلیسی بزرگ و عدد، ۳ تا ۲۴ نویسه)<input name="code" dir="ltr" maxlength="24" value="${esc(pr.code)}"></label><label class="f">درصد تخفیف (۱ تا ۹۰)<input name="percent" type="number" min="1" max="90" value="${esc(pr.percent)}"></label>
<label class="chk"><input type="checkbox" name="active" ${pr.active ? 'checked' : ''}> فعال باشد</label><div class="wide2"><button class="btn">ذخیره‌ی کد تخفیف</button></div></form>
<form class="panel grid g3" id="bf" novalidate><h3 class="wide2">تخفیف گروهی روی محصولات</h3>
<label class="f">شامل<select name="scope"><option value="all">همه محصولات</option>${D.categories.map(c => `<option value="c:${esc(c.slug)}">دسته: ${esc(c.name)}</option>`).join('')}${D.brands.map(b => `<option value="b:${esc(b.slug)}">برند: ${esc(b.name)}</option>`).join('')}</select></label>
<label class="f">درصد (۰ = حذف تخفیف)<input name="pct" type="number" min="0" max="90" value="5"></label><div class="wide2"><button class="btn">اعمال</button></div></form>
<div class="panel"><h3>محصولات تخفیف‌دار (${fa(disc.length)})</h3>${disc.map(p => `<div class="row sp"><span>${esc(p.name)} <span class="tag warn">٪${fa(p.discount_percent)}</span></span><button class="btn ghost sm" data-clear="${esc(p.id)}">حذف تخفیف</button></div>`).join('') || '<p class="hint">محصول تخفیف‌داری وجود ندارد.</p>'}</div>`;
    $('#pf2').onsubmit = e => { e.preventDefault(); const f = e.target, code = f.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), percent = Math.round(Number(f.percent.value)); if (code.length < 3 || !(percent >= 1 && percent <= 90)) return toast('کد (۳ تا ۲۴ نویسه) و درصد (۱ تا ۹۰) را درست وارد کنید'); safe(async () => { await saveSetting('promo', { code, percent, active: f.active.checked }); await notify('کد تخفیف جدید', `با کد ${code} تا ٪${fa(percent)} تخفیف بگیرید`, 'cart'); discView(); }, ''); };
    $('#bf').onsubmit = e => { e.preventDefault(); const f = e.target, pct = Math.round(Number(f.pct.value)); if (!(pct >= 0 && pct <= 90)) return toast('درصد معتبر نیست'); if (!confirm(`تخفیف ٪${pct} روی محصولات انتخاب‌شده اعمال شود؟`)) return;
      const [k, v] = f.scope.value.split(':'), flt = f.scope.value === 'all' ? 'id=not.is.null' : `${k === 'c' ? 'category' : 'brand'}=eq.${encodeURIComponent(v)}`;
      safe(async () => { await api('products?' + flt, { method: 'PATCH', body: { discount_percent: pct, updated_at: new Date().toISOString() }, headers: PREF }); await loadAll(); if (pct) await notify('تخفیف ویژه', `تا ٪${fa(pct)} تخفیف روی ${f.scope.selectedOptions[0].textContent}`, 'products?sale=1'); discView(); }, 'اعمال شد'); };
    main().onclick = e => { const b = e.target.closest('[data-clear]'); if (b) safe(async () => { await api('products?id=eq.' + encodeURIComponent(b.dataset.clear), { method: 'PATCH', body: { discount_percent: 0 }, headers: PREF }); await loadAll(); discView(); }, 'حذف شد'); };
  }
  const saveSetting = async (key, value) => { await api('settings?on_conflict=key', { method: 'POST', body: { key, value, updated_at: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); await loadAll(); };

  /* ---------- brands & categories ---------- */
  function simpleCrud(kind) {
    const isB = kind === 'brands', rows = D[kind];
    main().innerHTML = `<h2>${isB ? 'برندها' : 'دسته‌بندی‌ها'}</h2><div class="panel"><h3 id="ft">افزودن</h3><form id="cf" class="grid g3" novalidate>
<label class="f">نام فارسی *<input name="name" required maxlength="60"></label>${isB ? '<label class="f">نام انگلیسی (لوگوتایپ)<input name="name_en" dir="ltr" maxlength="40"></label><label class="f">رنگ<input name="color" type="color" value="#173ea2"></label>' : '<label class="f">آیکون clay<select name="icon">' + B.ICONS.map(i => `<option>${i}</option>`).join('') + '</select></label>'}
<label class="f">slug *<input name="slug" required dir="ltr" maxlength="40"></label><label class="f">ترتیب<input name="sort" type="number" value="${rows.length}"></label><div class="row"><button class="btn">ذخیره</button><button class="btn ghost" type="button" id="reset">جدید</button></div></form></div>
<div class="tbl">${rows.map(r => `<div class="item noimg"><div><b>${esc(r.name)}</b><small dir="ltr">${esc(r.slug)} ${isB ? '' : '• ' + esc(r.icon)}</small></div><div class="row"><button class="btn ghost sm" data-e="${esc(r.id)}">ویرایش</button><button class="btn danger sm" data-d="${esc(r.id)}">حذف</button></div></div>`).join('')}</div>`;
    let cur = null; const f = $('#cf');
    const fill = r => { cur = r; $('#ft').textContent = r ? 'ویرایش' : 'افزودن'; f.name.value = r ? r.name : ''; f.slug.value = r ? r.slug : ''; f.sort.value = r ? r.sort : rows.length; if (isB) { f.name_en.value = r ? r.name_en || '' : ''; f.color.value = r && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#173ea2'; } else f.icon.value = r ? r.icon : 'fridge'; };
    $('#reset').onclick = () => fill(null);
    main().onclick = e => {
      const ed = e.target.closest('[data-e]'), de = e.target.closest('[data-d]');
      if (ed) { fill(rows.find(r => r.id === ed.dataset.e)); scrollTo({ top: 0 }); }
      if (de) { const r = rows.find(x => x.id === de.dataset.d), used = D.products.filter(p => p[isB ? 'brand' : 'category'] === r.slug).length; if (r && confirm(`«${r.name}» حذف شود؟${used ? `\n${fa(used)} محصول از آن استفاده می‌کند.` : ''}`)) safe(async () => { await api(`${kind}?id=eq.${encodeURIComponent(r.id)}`, { method: 'DELETE', headers: PREF }); await loadAll(); simpleCrud(kind); }, 'حذف شد'); }
    };
    f.onsubmit = e => {
      e.preventDefault(); const name = f.name.value.trim(), slug = f.slug.value.trim();
      if (!name || !/^[a-z0-9-]{2,40}$/.test(slug)) return toast('نام و slug (انگلیسی) را درست وارد کنید');
      const row = isB ? { name, slug, name_en: f.name_en.value.trim(), color: f.color.value, sort: Number(f.sort.value) || 0 } : { name, slug, icon: f.icon.value, sort: Number(f.sort.value) || 0 };
      safe(async () => { if (cur) await api(`${kind}?id=eq.${encodeURIComponent(cur.id)}`, { method: 'PATCH', body: row, headers: PREF }); else await api(kind, { method: 'POST', body: row, headers: PREF }); await loadAll(); await notify((isB ? 'برند ' : 'دسته‌بندی ') + (cur ? 'به‌روزرسانی شد: ' : 'جدید: ') + name, '', isB ? B.brandUrl(slug) : B.catUrl(slug)); simpleCrud(kind); }, '');
    };
  }

  /* ---------- messages ---------- */
  function msgsView() {
    main().innerHTML = `<h2>پیام‌ها (${fa(D.messages.length)})</h2>${D.messages.map(m => `<details class="panel" ${m.read ? '' : 'open'}><summary class="row sp"><span><b>${esc(m.name)}</b> ${m.read ? '' : '<span class="tag warn">جدید</span>'} <small>${esc(m.subject || '')}</small></span><small>${dt(m.created_at)}</small></summary>
<p class="pre">${esc(m.body)}</p><p class="hint" dir="ltr">${esc(m.email)} ${esc(m.phone || '')}</p><div class="row">${m.read ? '' : `<button class="btn ghost sm" data-r="${esc(m.id)}">خوانده شد</button>`}<button class="btn danger sm" data-d="${esc(m.id)}">حذف</button></div></details>`).join('') || '<div class="msg">پیامی وجود ندارد.</div>'}`;
    main().onclick = e => { const r = e.target.closest('[data-r]'), d = e.target.closest('[data-d]');
      if (r) safe(async () => { await api('messages?id=eq.' + encodeURIComponent(r.dataset.r), { method: 'PATCH', body: { read: true }, headers: PREF }); await refresh(); }, '');
      if (d && confirm('پیام حذف شود؟')) safe(async () => { await api('messages?id=eq.' + encodeURIComponent(d.dataset.d), { method: 'DELETE', headers: PREF }); await refresh(); }, ''); };
  }

  /* ---------- notifications ---------- */
  function notifView() {
    main().innerHTML = `<h2>اعلان‌ها</h2><div class="panel"><h3>ارسال اعلان جدید به بازدیدکنندگان</h3><form id="nf" class="grid" novalidate>
<label class="f">عنوان *<input name="title" required maxlength="80"></label><label class="f">متن<textarea name="body" maxlength="200"></textarea></label>
<div class="grid g2"><label class="f">لینک (اختیاری)<input name="url" dir="ltr" maxlength="300" placeholder="products?sale=1"></label><label class="f">تاخیر انتشار (ثانیه)<input name="delay" type="number" min="0" max="86400" value="0"></label></div><div><button class="btn">ارسال اعلان</button></div></form></div>
<div class="tbl">${D.notifications.map(n => `<div class="item noimg"><div><b>${esc(n.title)}</b><small>${esc(n.body || '')}</small><br><span class="tag ${new Date(n.publish_at) > new Date() ? 'warn' : 'ok'}">${new Date(n.publish_at) > new Date() ? 'زمان‌بندی شده' : 'منتشر شده'}</span><small>${dt(n.publish_at)}</small></div><button class="btn danger sm" data-d="${esc(n.id)}">حذف</button></div>`).join('') || '<div class="msg">اعلانی ثبت نشده است.</div>'}</div>`;
    $('#nf').onsubmit = e => { e.preventDefault(); const f = e.target, title = f.title.value.trim(), url = f.url.value.trim(); if (!title) return toast('عنوان را وارد کنید'); if (url && !safeUrl(url)) return toast('لینک معتبر نیست');
      safe(async () => { await api('notifications', { method: 'POST', body: { title, body: f.body.value.trim(), url, delay_seconds: Math.max(0, Math.min(86400, Number(f.delay.value) || 0)) }, headers: PREF }); await loadAll(); notifView(); }, 'اعلان ثبت شد'); };
    main().onclick = e => { const b = e.target.closest('[data-d]'); if (b && confirm('اعلان حذف شود؟')) safe(async () => { await api('notifications?id=eq.' + encodeURIComponent(b.dataset.d), { method: 'DELETE', headers: PREF }); await loadAll(); notifView(); }, 'حذف شد'); };
  }

  /* ---------- SEO ---------- */
  function seoView() {
    const s = D.settings.site;
    const rows = D.products.map(p => { const bn = brandName(p.brand), t = B.seo.title(p, D.settings), d = B.seo.desc(p, D.settings, bn), is = []; if (!p.image) is.push('بدون تصویر'); if (!p.description) is.push('بدون توضیح'); if (t.length > 60) is.push('عنوان بلند'); if (d.length < 70) is.push('توضیح کوتاه'); if (!p.seo_title || !p.seo_description) is.push('سئو خودکار'); return { p, t, d, is }; });
    const sm = B.seo.sitemap(D.products, D.categories);
    main().innerHTML = `<h2>سئو</h2><div class="panel"><h3>تنظیمات عمومی سئو</h3><form id="sf" class="grid" novalidate><label class="f">نام فروشگاه<input name="name" maxlength="60" value="${esc(s.name)}"></label><label class="f">شعار<input name="tagline" maxlength="100" value="${esc(s.tagline)}"></label>
<label class="f">توضیح پیش‌فرض متا (۷۰ تا ۱۶۰ نویسه)<textarea name="description" maxlength="300">${esc(s.description)}</textarea></label><label class="f">تصویر اشتراک‌گذاری (OG)<input name="og_image" dir="ltr" maxlength="300" value="${esc(s.og_image)}"></label><div><button class="btn">ذخیره</button></div></form></div>
<div class="panel"><h3>سئوی هوشمند</h3><p class="hint">برای محصولاتی که عنوان یا توضیح سئو ندارند، متن بهینه از روی نام، برند، مدل، قیمت و تخفیف ساخته و ذخیره می‌شود. داده‌ی ساختاریافته‌ی Product/Offer، Breadcrumb و ItemList هم خودکار ساخته می‌شود.</p><button class="btn" id="fill">پر کردن خودکار سئوی همه محصولات</button></div>
<div class="panel"><h3>sitemap.xml</h3><p class="hint">دانلود کنید و جایگزین فایل sitemap.xml در ریشه‌ی مخزن گیت‌هاب کنید و در Google Search Console ثبت کنید.</p><button class="btn" id="dl">دانلود sitemap.xml</button><pre class="code">${esc(sm.slice(0, 900))}${sm.length > 900 ? '\n…' : ''}</pre></div>
<div class="panel scroll"><h3>بررسی سئو (${fa(rows.length)} محصول)</h3><table class="audit"><thead><tr><th>محصول</th><th>عنوان</th><th>توضیح</th><th>مشکلات</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.p.name)}</td><td>${fa(r.t.length)}</td><td>${fa(r.d.length)}</td><td>${r.is.map(i => `<span class="tag ${i === 'سئو خودکار' ? '' : 'warn'}">${i}</span>`).join('') || '<span class="tag ok">خوب</span>'}</td></tr>`).join('')}</tbody></table></div>`;
    $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target; safe(async () => { await saveSetting('site', { ...D.settings.site, name: f.name.value.trim() || 'بخارچی', tagline: f.tagline.value.trim(), description: f.description.value.trim(), og_image: f.og_image.value.trim() }); seoView(); }, 'ذخیره شد'); };
    $('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([sm], { type: 'application/xml' })); a.download = 'sitemap.xml'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
    $('#fill').onclick = () => safe(async () => { const todo = D.products.filter(p => !p.seo_title || !p.seo_description); let k = 0; for (const p of todo) { await api('products?id=eq.' + encodeURIComponent(p.id), { method: 'PATCH', body: { seo_title: p.seo_title || B.seo.autoTitle(p, D.settings), seo_description: p.seo_description || B.seo.autoDesc(p, D.settings, brandName(p.brand)) }, headers: PREF }); toast(`در حال ذخیره ${fa(++k)} از ${fa(todo.length)}`, 800); } await loadAll(); seoView(); }, 'سئوی محصولات ذخیره شد');
  }

  /* ---------- settings ---------- */

  /* ---------- agents ---------- */
  function agentsView() {
    const ag = (D.settings && D.settings.agents) || {};
    const paid = D.orders.filter(o => o.pay_status === 'paid');
    const paidSum = paid.reduce((a, o) => a + Number(o.total || 0), 0);
    const out = D.products.filter(p => p.stock === 'out');
    const unread = D.messages.filter(m => !m.read).length;
    main().innerHTML = `<h2>پنل ایجنت‌ها</h2>
<div class="stats" style="margin-bottom:14px">
  <div class="stat"><b>${fa(paid.length)}</b><span>سفارش پرداخت‌شده</span></div>
  <div class="stat"><b>${fa(paidSum)}</b><span>جمع فروش (تومان)</span></div>
  <div class="stat"><b>${fa(out.length)}</b><span>ناموجود</span></div>
  <div class="stat"><b>${fa(unread)}</b><span>پیام خوانده‌نشده</span></div>
</div>
<div class="grid g2">
  <div class="panel wide2">
    <div class="row sp"><h3 style="margin:0">دستیار مدیر</h3>
      <span class="tag ${ag.apiUrl ? 'ok' : ''}">${ag.apiUrl ? 'متصل به API' : 'منطق داخلی'}</span></div>
    <p class="hint">سوال بپرسید یا دستور بدهید. اگر API تنظیم شده باشد از مدل استفاده می‌شود؛ وگرنه از داده فروشگاه جواب می‌دهد.</p>
    <div id="agChat" class="ag-chat"></div>
    <div class="row" style="margin-top:10px;gap:8px">
      <input class="in" id="agInput" placeholder="مثال: محصولات ناموجود را بگو · خلاصه فروش · چند پیام خوانده‌نشده داریم؟" style="flex:1">
      <button class="btn" id="agSend">ارسال</button>
    </div>
    <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">
      <button type="button" class="btn ghost sm" data-q="خلاصه فروش امروز را بگو">خلاصه فروش</button>
      <button type="button" class="btn ghost sm" data-q="محصولات ناموجود را لیست کن">ناموجودها</button>
      <button type="button" class="btn ghost sm" data-q="چند پیام خوانده‌نشده داریم؟">پیام‌ها</button>
      <button type="button" class="btn ghost sm" data-q="چند محصول منتشر شده داریم؟">محصولات</button>
    </div>
  </div>
  <div class="panel">
    <h3>چت‌بات مشتری</h3>
    <label class="chk"><input type="checkbox" id="agCust" ${ag.customerChat !== false ? 'checked' : ''}> نمایش ویجت در سایت</label>
    <label class="f" style="margin-top:10px">پیام خوش‌آمد<textarea id="agWelcome" maxlength="300">${esc(ag.welcome || 'سلام! چطور می‌تونم کمکتون کنم؟')}</textarea></label>
  </div>
  <div class="panel">
    <h3>اتوماسیون</h3>
    <label class="chk"><input type="checkbox" id="agStock" ${ag.stockAlert !== false ? 'checked' : ''}> هشدار موجودی صفر در داشبورد</label>
    <label class="chk"><input type="checkbox" id="agReport" ${ag.autoReport ? 'checked' : ''}> یادآوری گزارش فروش</label>
    <label class="chk"><input type="checkbox" id="agAdmin" ${ag.adminChat !== false ? 'checked' : ''}> دستیار مدیر فعال</label>
  </div>
  <div class="panel wide2">
    <h3>اتصال مدل هوش مصنوعی</h3>
    <p class="hint">پیشنهاد: اتصال به <b>Grok (xAI)</b> — آدرس <code dir="ltr">https://api.x.ai/v1</code> · مدل <code dir="ltr">grok-4.7</code> · مسیر <code dir="ltr">/responses</code>. کلید را از console.x.ai بسازید. هر API سازگار با OpenAI هم کار می‌کند.</p>
    <div class="grid g2">
      <label class="f">آدرس پایه API<input id="agUrl" dir="ltr" maxlength="400" value="${esc(ag.apiUrl || '')}" placeholder="https://api.x.ai/v1"></label>
      <label class="f">کلید API<input id="agKey" dir="ltr" type="password" maxlength="300" value="${esc(ag.apiKey || '')}" placeholder="sk-..." autocomplete="off"></label>
    </div>
    <label class="f" style="margin-top:10px">نام مدل<input id="agModel" dir="ltr" maxlength="100" value="${esc(ag.model || 'grok-4.7')}" placeholder="grok-4.7"></label>
    <div class="row" style="margin-top:14px;gap:8px">
      <button class="btn" id="agSave">ذخیره تنظیمات ایجنت</button>
      <button class="btn ghost" id="agTest" type="button">تست اتصال</button>
      <span class="hint" id="agTestMsg"></span>
    </div>
  </div>
</div>`;

    const chat = $('#agChat');
    const push = (who, text) => {
      const d = document.createElement('div');
      d.className = 'ag-bubble ' + (who === 'me' ? 'me' : 'bot');
      d.innerHTML = `<b>${who === 'me' ? 'شما' : 'ایجنت'}</b><div>${esc(text)}</div>`;
      chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
    };
    push('bot', 'آماده‌ام. از دکمه‌های سریع استفاده کنید یا سوال بنویسید.');

    const localAnswer = (q) => {
      const paid = D.orders.filter(o => o.pay_status === 'paid');
      const sum = paid.reduce((a, o) => a + Number(o.total || 0), 0);
      const out = D.products.filter(p => p.stock === 'out');
      const draft = D.products.filter(p => !p.published);
      if (/فروش|سفارش|پرداخت|خلاصه/.test(q)) return `${fa(paid.length)} سفارش پرداخت‌شده · جمع فروش ${fa(sum)} تومان · کل سفارش‌ها ${fa(D.orders.length)}`;
      if (/ناموجود|اتمام|موجودی/.test(q)) return out.length ? ('ناموجودها: ' + out.slice(0, 12).map(p => p.name).join('، ') + (out.length > 12 ? '…' : '')) : 'همه محصولات موجود هستند.';
      if (/پیام/.test(q)) return `${fa(D.messages.filter(m => !m.read).length)} پیام خوانده‌نشده از ${fa(D.messages.length)} پیام`;
      if (/محصول|کالا|منتشر/.test(q)) return `${fa(D.products.length)} محصول · ${fa(D.products.filter(p => p.published).length)} منتشرشده · ${fa(draft.length)} پیش‌نویس · ${fa(D.brands.length)} برند · ${fa(D.categories.length)} دسته`;
      if (/تخفیف|کد/.test(q)) { const pr = D.settings.promo || {}; return pr.active ? `کد فعال: ${pr.code} با ٪${fa(pr.percent)} تخفیف` : 'کد تخفیف فعالی نیست.'; }
      return 'می‌توانم درباره فروش، موجودی، پیام‌ها، محصولات و کد تخفیف کمک کنم. برای پاسخ هوشمندانه‌تر API را تنظیم کنید.';
    };

    const contextBlob = () => {
      const paid = D.orders.filter(o => o.pay_status === 'paid');
      return `فروشگاه بخارچی. محصولات: ${D.products.length}، منتشر: ${D.products.filter(p => p.published).length}، ناموجود: ${D.products.filter(p => p.stock === 'out').length}. سفارش‌ها: ${D.orders.length}، پرداخت‌شده: ${paid.length}، جمع فروش پرداخت‌شده: ${paid.reduce((a,o)=>a+Number(o.total||0),0)} تومان. پیام خوانده‌نشده: ${D.messages.filter(m=>!m.read).length}. برندها: ${D.brands.length}. دسته‌ها: ${D.categories.length}.`;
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
      if (j.choices && j.choices[0] && j.choices[0].text) return j.choices[0].text;
      return '';
    };
    const callApi = async (q) => {
      let base = ($('#agUrl') && $('#agUrl').value || ag.apiUrl || '').trim().replace(/\/$/, '');
      const key = ($('#agKey') && $('#agKey').value || ag.apiKey || '').trim();
      const model = ($('#agModel') && $('#agModel').value || ag.model || 'grok-4.7').trim();
      if (!base || !key) return null;
      const useResponses = /api\.x\.ai/i.test(base) || /\/responses$/i.test(base);
      let endpoint = base;
      if (!/\/(chat\/completions|responses)$/i.test(base)) {
        endpoint = base + (useResponses ? '/responses' : '/chat/completions');
      }
      const sys = 'تو دستیار مدیریت فروشگاه لوازم خانگی بخارچی هستی. فقط فارسی و مختصر جواب بده. داده فروشگاه: ' + contextBlob();
      const body = /\/responses$/i.test(endpoint)
        ? { model, input: sys + '\n\nسوال مدیر: ' + q }
        : { model, temperature: 0.3, messages: [{ role: 'system', content: sys }, { role: 'user', content: q }] };
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body)
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const errMsg = (j.error && (j.error.message || j.error)) || j.message || ('HTTP ' + r.status);
        if (/incorrect api key|invalid.*key|unauthorized|401/i.test(String(errMsg))) {
          throw new Error('کلید API نامعتبر است. از console.x.ai یک API Key بسازید (معمولاً با xai- شروع می‌شود) و دوباره ذخیره کنید.');
        }
        throw new Error(errMsg);
      }
      const text = extractAiText(j);
      if (!text) throw new Error('پاسخ خالی از API');
      return String(text).trim();
    };

    const ask = async (q) => {
      q = (q || '').trim(); if (!q) return;
      if (ag.adminChat === false) return toast('دستیار مدیر خاموش است');
      push('me', q);
      $('#agInput').value = '';
      push('bot', 'در حال فکر کردن…');
      const pending = chat.lastChild;
      try {
        let ans = null;
        try { ans = await callApi(q); } catch (e) { if (($('#agUrl').value || ag.apiUrl || '').trim()) pending.querySelector('div').textContent = 'خطای API: ' + (e.message || e) + ' — پاسخ داخلی:'; }
        if (!ans) ans = localAnswer(q);
        pending.querySelector('div').textContent = ans;
      } catch (e) {
        pending.querySelector('div').textContent = localAnswer(q);
      }
    };

    $('#agSend').onclick = () => ask($('#agInput').value);
    $('#agInput').addEventListener('keydown', e => { if (e.key === 'Enter') ask($('#agInput').value); });
    main().querySelectorAll('[data-q]').forEach(b => b.onclick = () => ask(b.dataset.q));

    $('#agSave').onclick = () => safe(async () => {
      const body = {
        adminChat: $('#agAdmin').checked,
        customerChat: $('#agCust').checked,
        stockAlert: $('#agStock').checked,
        autoReport: $('#agReport').checked,
        welcome: ($('#agWelcome').value || '').trim().slice(0, 300),
        apiUrl: ($('#agUrl').value || '').trim(),
        apiKey: ($('#agKey').value || '').trim(),
        model: ($('#agModel').value || 'gpt-4o-mini').trim()
      };
      await saveSetting('agents', body);
      toast('تنظیمات ایجنت ذخیره شد');
      // refresh local ag without full re-render of chat history preference: reload view
      await loadAll();
      agentsView();
    }, '');

    $('#agTest').onclick = async () => {
      const msg = $('#agTestMsg'); msg.textContent = 'در حال تست…'; msg.className = 'hint';
      try {
        const ans = await callApi('فقط بگو: اتصال برقرار است');
        if (ans) { msg.textContent = 'اتصال موفق ✓'; msg.className = 'hint ok'; }
        else { msg.textContent = 'API خالی است — از منطق داخلی استفاده می‌شود'; msg.className = 'hint'; }
      } catch (e) {
        msg.textContent = 'ناموفق: ' + (e.message || e); msg.className = 'hint bad';
      }
    };
  }

  function settingsView() {
    const s = D.settings.site, sh = D.settings.shop, m = sh.methods;
    main().innerHTML = `<h2>تنظیمات فروشگاه</h2><form id="sf" class="panel grid" novalidate><h3>اطلاعات تماس (فوتر و صفحه تماس)</h3>
<label class="f">تلفن<input name="phone" dir="ltr" maxlength="30" value="${esc(s.phone)}"></label><label class="f">ایمیل<input name="email" type="email" dir="ltr" maxlength="100" value="${esc(s.email)}"></label><label class="f">آدرس<input name="address" maxlength="200" value="${esc(s.address)}"></label>
<h3>سفارش و پرداخت</h3><label class="f">هزینه ارسال (تومان؛ ۰ = رایگان)<input name="shipping" type="number" min="0" step="1000" value="${esc(sh.shipping)}"></label>
<div class="row"><label class="chk"><input type="checkbox" name="m_online" ${m.online ? 'checked' : ''}> پرداخت آنلاین</label><label class="chk"><input type="checkbox" name="m_snapp" ${m.snapp ? 'checked' : ''}> اسنپ‌پی</label><label class="chk"><input type="checkbox" name="m_digi" ${m.digi ? 'checked' : ''}> دیجی‌پی</label><label class="chk"><input type="checkbox" name="m_torob" ${m.torob ? 'checked' : ''}> ترب‌پی</label></div>
<label class="chk"><input type="checkbox" name="sandbox" ${sh.sandbox ? 'checked' : ''}> حالت آزمایشی درگاه (پرداخت واقعی انجام نمی‌شود؛ قبل از فروش واقعی خاموش شود)</label><div><button class="btn">ذخیره</button></div></form>`;
    $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target; safe(async () => { await saveSetting('site', { ...D.settings.site, phone: f.phone.value.trim(), email: f.email.value.trim(), address: f.address.value.trim() }); await saveSetting('shop', { shipping: Math.max(0, Math.round(Number(f.shipping.value) || 0)), sandbox: f.sandbox.checked, methods: { online: f.m_online.checked, snapp: f.m_snapp.checked, digi: f.m_digi.checked, torob: f.m_torob.checked } }); settingsView(); }, 'ذخیره شد'); };
  }

  if (auth && auth.get()) boot(); else loginView();
})();
