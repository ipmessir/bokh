/* shop.js — cart, checkout, sandbox payment gateway, customer account (email OTP), contact form.
   FLAT LAYOUT: no folders. All prices are RE-COMPUTED on the server (place_order in schema.sql);
   nothing computed here is trusted. Payment gateways are in TEST (sandbox) mode. */
(() => {
  'use strict';
  const B = window.BKH, { $, $$, fa, esc, cart, cust } = B;
  const page = document.body.dataset.page, toast = m => B.toast(m);
  const METHODS = { online: ['پرداخت آنلاین (درگاه بانکی)', ''], snapp: ['اسنپ‌پی؛ پرداخت اقساطی', 'snapp-pay.webp'], digi: ['دیجی‌پی؛ خرید اعتباری', 'digi-pay.webp'], torob: ['ترب‌پی؛ خرید اعتباری و اقساطی', 'torob-pay.webp'] };
  const STATUS = { pending: 'در انتظار', processing: 'در حال پردازش', shipped: 'ارسال شد', delivered: 'تحویل شد', cancelled: 'لغو شده' };
  const PAY = { unpaid: 'پرداخت نشده', paid: 'پرداخت شده', failed: 'پرداخت ناموفق', refunded: 'بازگشت وجه' };
  const date = s => new Date(s).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  const capi = async (path, o = {}) => B.rest(path, { ...o, token: await cust.token() });
  const crpc = async (n, a) => B.rpc(n, a, await cust.token());
  const errMsg = e => {
    const m = String((e && e.detail && (e.detail.message || e.detail.msg)) || '');
    if (m.startsWith('UNAVAILABLE')) return 'یکی از کالاهای سبد موجود نیست؛ سبد را بررسی کنید';
    const map = { BAD_CODE: 'کد تخفیف معتبر نیست', BAD_METHOD: 'این روش پرداخت فعال نیست', BAD_ADDRESS: 'اطلاعات آدرس را کامل و درست وارد کنید', BAD_QTY: 'تعداد کالا معتبر نیست', BAD_ITEMS: 'سبد خرید خالی یا نامعتبر است', TOO_MANY: 'سفارش‌های پرداخت‌نشده‌ی زیادی دارید؛ ابتدا آن‌ها را نهایی یا لغو کنید', SANDBOX_OFF: 'درگاه آزمایشی غیرفعال است', NOT_ALLOWED: 'این عملیات مجاز نیست' };
    for (const k in map) if (m.includes(k)) return map[k];
    if (e && (e.status === 401 || e.status === 403)) return 'نشست شما منقضی شده؛ دوباره وارد شوید';
    return 'خطا در انجام عملیات؛ دوباره تلاش کنید';
  };
  const needDb = el => { el.innerHTML = '<div class="empty">اتصال دیتابیس تنظیم نشده است.</div>'; };
  let D;
  const prices = async () => { D = D || await B.loadData(); D.products = D.products.map(B.norm); B.footer(D); return D; };

  /* ---------- email OTP login box ---------- */
  function loginBox(el, { note = '', onDone }) {
    let email = '', wrong = 0, lockUntil = 0, timer;
    const stepEmail = () => {
      clearInterval(timer);
      el.innerHTML = `<form class="authbox" novalidate><h2>ورود / ثبت‌نام</h2>${note ? `<p class="hint">${esc(note)}</p>` : ''}<p class="hint">کد تایید به ایمیل شما ارسال می‌شود. نیازی به رمز عبور نیست.</p><div class="msg err" id="ae" hidden></div>
<label class="f">ایمیل<input name="email" type="email" dir="ltr" autocomplete="email" inputmode="email" maxlength="254" required value="${esc(email)}"></label><button class="btn">ارسال کد تایید</button></form>`;
      $('form', el).onsubmit = async e => {
        e.preventDefault(); const f = e.target, err = $('#ae', el), v = f.email.value.trim().toLowerCase(); err.hidden = true;
        if (!B.isEmail(v)) { err.textContent = 'ایمیل معتبر نیست'; err.hidden = false; return; }
        const b = $('button', f); b.disabled = true;
        try { await cust.sendOtp(v); email = v; stepCode(); }
        catch (x) { err.textContent = x.status === 429 ? 'درخواست‌های زیاد؛ کمی بعد دوباره تلاش کنید' : 'ارسال کد ناموفق بود؛ دوباره تلاش کنید'; err.hidden = false; b.disabled = false; }
      };
    };
    const stepCode = () => {
      el.innerHTML = `<form class="authbox" novalidate><h2>کد تایید</h2><p class="hint">کد به <b dir="ltr">${esc(email)}</b> ارسال شد. پوشه‌ی اسپم را هم نگاه کنید.</p><div class="msg err" id="ae" hidden></div>
<label class="f">کد تایید<input name="code" class="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" dir="ltr" required></label>
<button class="btn">تایید و ورود</button><div class="row sp"><button type="button" class="link" id="resend" disabled></button><button type="button" class="link" id="chg">تغییر ایمیل</button></div></form>`;
      const f = $('form', el), code = f.code, err = $('#ae', el), rs = $('#resend', el); code.focus();
      let left = 60; const tick = () => { rs.disabled = left > 0; rs.textContent = left > 0 ? `ارسال دوباره تا ${fa(left)} ثانیه دیگر` : 'ارسال دوباره‌ی کد'; left--; if (left < -1) clearInterval(timer); };
      tick(); timer = setInterval(tick, 1000);
      rs.onclick = async () => { rs.disabled = true; try { await cust.sendOtp(email); left = 60; toast('کد جدید ارسال شد'); } catch { toast('ارسال کد ناموفق بود'); } };
      $('#chg', el).onclick = stepEmail;
      code.oninput = () => { code.value = code.value.replace(/\D/g, ''); if (code.value.length >= 6 && code.value.length === +code.maxLength) f.requestSubmit(); };
      f.onsubmit = async e => {
        e.preventDefault(); err.hidden = true;
        if (Date.now() < lockUntil) { err.textContent = 'تلاش‌های ناموفق زیاد بود؛ چند دقیقه بعد دوباره تلاش کنید'; err.hidden = false; return; }
        if (!/^\d{6,10}$/.test(code.value)) { err.textContent = 'کد تایید را کامل وارد کنید'; err.hidden = false; return; }
        const b = $('button.btn', f); b.disabled = true;
        try { await cust.verifyOtp(email, code.value); clearInterval(timer); onDone(); }
        catch (x) {
          if (++wrong >= 5) { lockUntil = Date.now() + 5 * 60000; wrong = 0; }
          err.textContent = x.status === 429 ? 'درخواست‌های زیاد؛ کمی صبر کنید' : 'کد اشتباه است یا منقضی شده'; err.hidden = false; b.disabled = false; code.value = ''; code.focus();
        }
      };
    };
    stepEmail();
  }

  /* ---------- cart ---------- */
  function linesOf(Dd) { return Object.entries(cart.get()).map(([slug, qty]) => ({ p: Dd.products.find(x => x.slug === slug), qty })).filter(l => l.p); }
  const lineThumb = (p, Dd) => `<a class="pic sm ${B.tone(p)}" href="${B.productUrl(p)}" tabindex="-1" aria-hidden="true">${B.picInner(p, Dd.categories.find(c => c.slug === p.category))}</a>`;
  function sumHtml(Dd, lines, t, withPromo) {
    const m = Dd.settings.shop.methods, pay = [['snapp', 'snapp-pay', 'اسنپ‌پی'], ['digi', 'digi-pay', 'دیجی‌پی'], ['torob', 'torob-pay', 'ترب‌پی']].filter(x => m[x[0]]);
    return `<div class="sum"><h2>خلاصه سفارش</h2>
<div class="r"><span>جمع کالاها (${fa(lines.reduce((a, l) => a + l.qty, 0))})</span><b>${fa(t.subtotal)} تومان</b></div>
${t.savings > 0 ? `<div class="r save"><span>سود شما از تخفیف‌ها</span><b>${fa(t.savings)} تومان</b></div>` : ''}
${t.okCode ? `<div class="r save"><span>کد تخفیف ${esc(cart.promo())}</span><b>${fa(t.discount)}- تومان</b></div>` : ''}
<div class="r"><span>هزینه ارسال</span><b>${t.shipping ? fa(t.shipping) + ' تومان' : 'رایگان'}</b></div>
<div class="r tot"><span>مبلغ قابل پرداخت</span><b>${fa(t.total)} تومان</b></div>
${withPromo ? `<form class="promo" id="promoF" novalidate><label class="sr" for="pc">کد تخفیف</label><input id="pc" dir="ltr" maxlength="24" placeholder="کد تخفیف" value="${esc(cart.promo())}"><button class="btn ghost">ثبت</button></form><div class="hint" id="pe"></div>` : ''}
${pay.length ? `<div class="bnpl sm"><div class="logos">${pay.map(x => `<img src="${x[1]}.webp" alt="${x[2]}" width="32" height="32">`).join('')}</div><span>امکان پرداخت اقساطی و اعتباری (آزمایشی)</span></div>` : ''}</div>`;
  }
  async function cartPage() {
    let Dd; try { Dd = await prices(); } catch { $('#cartBody').innerHTML = '<div class="empty">خطا در دریافت اطلاعات</div>'; return; }
    const render = () => {
      const lines = linesOf(Dd), ok = lines.filter(l => l.p.stock === 'in'), bad = lines.filter(l => l.p.stock !== 'in');
      const root = $('#cartBody');
      if (!lines.length) { root.innerHTML = '<div class="empty"><h2>سبد خرید شما خالی است</h2><p>محصولات را ببینید و به سبد اضافه کنید.</p><a class="btn" href="products">مشاهده محصولات</a></div>'; return; }
      const t = B.totals(ok, Dd.settings.promo, Dd.settings.shop, cart.promo());
      root.innerHTML = `<div class="cart-grid"><div class="lines">${lines.map(l => `<div class="line ${l.p.stock !== 'in' ? 'dim' : ''}">${lineThumb(l.p, Dd)}<div class="li"><a class="nm" href="${B.productUrl(l.p)}">${esc(l.p.name)}</a>
<div class="pr">${l.p.old_price ? `<del>${fa(l.p.old_price)}</del>` : ''}<b>${fa(l.p.price)}</b> <small>تومان</small></div>${l.p.stock !== 'in' ? '<span class="tag warn">ناموجود؛ در سفارش لحاظ نمی‌شود</span>' : ''}</div>
<div class="qty" role="group" aria-label="تعداد"><button type="button" data-q="${esc(l.p.slug)}" data-d="1" aria-label="افزایش">+</button><span>${fa(l.qty)}</span><button type="button" data-q="${esc(l.p.slug)}" data-d="-1" aria-label="کاهش">−</button></div>
<button type="button" class="rm" data-rm="${esc(l.p.slug)}" aria-label="حذف">حذف</button></div>`).join('')}</div>
<aside>${sumHtml(Dd, ok, t, true)}<a class="btn wide ${ok.length ? '' : 'disabled'}" href="checkout" ${ok.length ? '' : 'aria-disabled="true"'}>ادامه و ثبت سفارش</a></aside></div>`;
    };
    $('#cartBody').addEventListener('click', e => {
      const q = e.target.closest('[data-q]'), r = e.target.closest('[data-rm]');
      if (q) cart.setQty(q.dataset.q, (cart.get()[q.dataset.q] || 0) + Number(q.dataset.d));
      if (r) cart.setQty(r.dataset.rm, 0);
    });
    $('#cartBody').addEventListener('submit', e => {
      if (e.target.id !== 'promoF') return; e.preventDefault();
      const c = $('#pc').value.toUpperCase().replace(/[^A-Z0-9]/g, ''), pr = Dd.settings.promo;
      if (!c) { cart.setPromo(''); return; }
      if (pr.active && String(pr.code).toUpperCase() === c) { cart.setPromo(c); toast(`کد تخفیف اعمال شد (${fa(pr.percent)}٪)`); } else { cart.setPromo(''); setTimeout(() => { const h = $('#pe'); if (h) h.textContent = 'کد تخفیف معتبر نیست'; }, 0); }
    });
    document.addEventListener('cart:change', render); render();
  }

  /* ---------- checkout ---------- */
  async function checkoutPage() {
    const root = $('#coBody');
    if (!B.configured) return needDb(root);
    if (!cust.get()) return loginBox(root, { note: 'برای ثبت سفارش، ابتدا وارد شوید.', onDone: checkoutPage });
    let Dd, addrs = [], prof = null;
    try { Dd = await prices(); [addrs, prof] = await Promise.all([capi('addresses?select=*&order=created_at.desc'), capi('profiles?select=*&limit=1').then(r => r[0] || null)]); }
    catch (e) { if (e.status === 401) { cust.logout(); return checkoutPage(); } root.innerHTML = '<div class="empty">خطا در دریافت اطلاعات</div>'; return; }
    const lines = linesOf(Dd).filter(l => l.p.stock === 'in');
    if (!lines.length) { root.innerHTML = '<div class="empty"><h2>سبد خرید خالی است</h2><a class="btn" href="products">مشاهده محصولات</a></div>'; return; }
    const t = B.totals(lines, Dd.settings.promo, Dd.settings.shop, cart.promo());
    const meth = Object.keys(METHODS).filter(k => Dd.settings.shop.methods[k]);
    const field = (n, l, v = '', x = '') => `<label class="f">${l}<input name="${n}" value="${esc(v)}" ${x}></label>`;
    root.innerHTML = `<form id="cof" class="cart-grid" novalidate><div class="lines">
<section class="panel"><h2>آدرس تحویل</h2><div class="msg err" id="ce" hidden></div>
${addrs.map((a, i) => `<label class="opt"><input type="radio" name="addr" value="${esc(a.id)}" ${i === 0 ? 'checked' : ''}><span><b>${esc(a.title || a.receiver)}</b><br>${esc(a.province)}، ${esc(a.city)}، ${esc(a.address)}<br><small>${esc(a.receiver)} • <bdi dir="ltr">${esc(a.phone)}</bdi></small></span></label>`).join('')}
<label class="opt"><input type="radio" name="addr" value="new" ${addrs.length ? '' : 'checked'}><span><b>آدرس جدید</b></span></label>
<div class="grid g2 newaddr" id="na">${field('receiver', 'نام گیرنده', prof && prof.full_name, 'maxlength="60" autocomplete="name"')}${field('phone', 'موبایل گیرنده', prof && prof.phone, 'inputmode="numeric" dir="ltr" maxlength="11" placeholder="09123456789" autocomplete="tel"')}${field('province', 'استان', '', 'maxlength="40"')}${field('city', 'شهر', '', 'maxlength="40"')}
<label class="f wide2">آدرس کامل<textarea name="address" maxlength="300"></textarea></label>${field('postal', 'کد پستی (اختیاری)', '', 'inputmode="numeric" dir="ltr" maxlength="10"')}<label class="chk"><input type="checkbox" name="save" checked> ذخیره‌ی آدرس برای دفعات بعد</label></div></section>
<section class="panel"><h2>روش پرداخت</h2>${meth.map((k, i) => `<label class="opt"><input type="radio" name="method" value="${k}" ${i === 0 ? 'checked' : ''}><span class="mrow">${METHODS[k][1] ? `<img src="${METHODS[k][1]}" alt="" width="36" height="36">` : '<span class="bank">🔒</span>'}<span><b>${METHODS[k][0]}</b>${k !== 'online' ? `<br><small>۴ قسط ${fa(Math.ceil(t.total / 4))} تومانی (نمونه‌ی آزمایشی)</small>` : ''}</span></span></label>`).join('')}
<p class="hint">درگاه‌ها در حالت آزمایشی هستند و پرداخت واقعی انجام نمی‌شود.</p></section></div>
<aside>${sumHtml(Dd, lines, t, false)}<button class="btn wide" id="place">ثبت سفارش و رفتن به پرداخت</button></aside></form>`;
    const f = $('#cof'), na = $('#na'), sync = () => na.hidden = f.addr.value !== 'new'; f.addEventListener('change', sync); sync();
    f.onsubmit = async e => {
      e.preventDefault(); const err = $('#ce'), btn = $('#place'); err.hidden = true;
      const show = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
      let addr, newAddr = false;
      if (f.addr.value === 'new') {
        addr = { receiver: f.receiver.value.trim(), phone: f.phone.value.trim(), province: f.province.value.trim(), city: f.city.value.trim(), address: f.address.value.trim(), postal: f.postal.value.trim() };
        if (addr.receiver.length < 2 || !B.isMobile(addr.phone) || addr.province.length < 2 || addr.city.length < 2 || addr.address.length < 8 || (addr.postal && !/^\d{10}$/.test(addr.postal))) return show('اطلاعات آدرس را کامل و درست وارد کنید (موبایل به‌صورت ۰۹۱۲۳۴۵۶۷۸۹)');
        newAddr = f.save.checked;
      } else { const a = addrs.find(x => x.id === f.addr.value); addr = { receiver: a.receiver, phone: a.phone, province: a.province, city: a.city, address: a.address, postal: a.postal || '' }; }
      btn.disabled = true;
      try {
        if (newAddr && addrs.length < 10) await capi('addresses', { method: 'POST', body: { title: addr.city, ...addr }, headers: { Prefer: 'return=minimal' } }).catch(() => { });
        const r = await crpc('place_order', { p_items: lines.map(l => ({ slug: l.p.slug, qty: l.qty })), p_address: addr, p_method: f.method.value, p_code: cart.promo() });
        cart.clear(); location.href = 'pay?o=' + encodeURIComponent(r.id);
      } catch (x) { show(errMsg(x)); btn.disabled = false; }
    };
  }

  /* ---------- sandbox gateway ---------- */
  async function payPage() {
    const root = $('#payBody'), id = new URLSearchParams(location.search).get('o') || '';
    if (!B.configured) return needDb(root);
    if (!cust.get()) return loginBox(root, { note: 'برای ادامه‌ی پرداخت وارد شوید.', onDone: payPage });
    if (!/^[0-9a-f-]{36}$/i.test(id)) { root.innerHTML = '<div class="empty">سفارش پیدا نشد.</div>'; return; }
    let o; try { o = (await capi('orders?select=*&id=eq.' + id))[0]; } catch { root.innerHTML = '<div class="empty">خطا در دریافت سفارش</div>'; return; }
    if (!o) { root.innerHTML = '<div class="empty">سفارش پیدا نشد.</div>'; return; }
    const m = METHODS[o.method] || METHODS.online;
    if (o.pay_status === 'paid') { root.innerHTML = `<div class="gw"><div class="okbig">✓</div><h2>پرداخت انجام شده است</h2><p>سفارش شماره‌ی <b>${fa(o.number)}</b></p><a class="btn" href="account?tab=orders">مشاهده سفارش‌ها</a></div>`; return; }
    if (o.status === 'cancelled') { root.innerHTML = '<div class="empty">این سفارش لغو شده است.</div>'; return; }
    const inst = o.method !== 'online' ? [0, 1, 2, 3].map(i => { const d = new Date(); d.setMonth(d.getMonth() + i); return `<div class="r"><span>قسط ${fa(i + 1)} • ${d.toLocaleDateString('fa-IR', { month: 'long', day: 'numeric' })}</span><b>${fa(Math.ceil(o.total / 4))} تومان</b></div>`; }).join('') : '';
    root.innerHTML = `<div class="gw"><div class="test">حالت آزمایشی — هیچ مبلغی پرداخت نمی‌شود</div>
${m[1] ? `<img class="gl" src="${m[1]}" alt="" width="72" height="72">` : '<div class="bank big">🔒</div>'}<h2>${m[0]}</h2>
<div class="r"><span>شماره سفارش</span><b>${fa(o.number)}</b></div><div class="r tot"><span>مبلغ</span><b>${fa(o.total)} تومان</b></div>${inst ? `<div class="inst"><b>برنامه‌ی اقساط (نمونه)</b>${inst}</div>` : ''}
<div class="gwb"><button class="btn" id="ok">پرداخت موفق (تست)</button><button class="btn danger" id="bad">پرداخت ناموفق (تست)</button><a class="link" href="account?tab=orders">انصراف و بازگشت</a></div></div>`;
    const run = async ok => { $$('.gwb button', root).forEach(b => b.disabled = true); try { await crpc('sandbox_pay', { p_id: id, p_ok: ok }); root.innerHTML = ok ? `<div class="gw"><div class="okbig">✓</div><h2>پرداخت با موفقیت انجام شد</h2><p>سفارش شماره‌ی <b>${fa(o.number)}</b> ثبت شد.</p><a class="btn" href="account?tab=orders">مشاهده سفارش‌ها</a></div>` : `<div class="gw"><div class="okbig no">✕</div><h2>پرداخت ناموفق بود</h2><p>می‌توانید دوباره تلاش کنید.</p><a class="btn" href="pay?o=${id}">تلاش دوباره</a><a class="link" href="account?tab=orders">سفارش‌های من</a></div>`; } catch (x) { toast(errMsg(x)); $$('.gwb button', root).forEach(b => b.disabled = false); } };
    $('#ok').onclick = () => run(true); $('#bad').onclick = () => run(false);
  }

  /* ---------- customer account ---------- */
  async function accountPage() {
    const root = $('#acBody');
    if (!B.configured) return needDb(root);
    if (!cust.get()) return loginBox(root, { onDone: accountPage });
    let tab = new URLSearchParams(location.search).get('tab') || 'dash'; const TABS = [['dash', 'داشبورد'], ['orders', 'سفارش‌ها'], ['addr', 'آدرس‌ها'], ['fav', 'علاقه‌مندی‌ها'], ['prof', 'پروفایل']];
    let Dd; try { Dd = await prices(); } catch { }
    root.innerHTML = `<div class="acc"><nav class="acc-nav" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-t="${k}">${n}</button>`).join('')}<button class="out" id="lo">خروج</button></nav><section id="acMain" aria-live="polite"></section></div>`;
    const main = $('#acMain'), set = k => { tab = k; $$('.acc-nav [data-t]', root).forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === k))); history.replaceState(null, '', 'account?tab=' + k); view(); };
    $('.acc-nav', root).onclick = e => { const b = e.target.closest('[data-t]'); if (b) set(b.dataset.t); };
    $('#lo').onclick = async () => { await cust.logout(); toast('از حساب خارج شدید'); accountPage(); };
    const safe = async fn => { try { await fn(); } catch (e) { if (e.status === 401) { await cust.logout(); return accountPage(); } toast(errMsg(e)); } };
    const view = () => safe(async () => ({ dash, orders, addr, fav, prof }[tab] || dash)());
    async function dash() {
      const [os, prof] = await Promise.all([capi('orders?select=id,number,total,status,pay_status,created_at&order=created_at.desc&limit=50'), capi('profiles?select=*&limit=1').then(r => r[0] || null)]);
      const open = os.filter(o => !['delivered', 'cancelled'].includes(o.status)).length;
      main.innerHTML = `<h2>سلام ${esc((prof && prof.full_name) || 'مشتری عزیز')} 👋</h2><div class="stats"><div class="stat"><b>${fa(os.length)}</b><span>سفارش</span></div><div class="stat"><b>${fa(open)}</b><span>در جریان</span></div><div class="stat"><b>${fa(cart.count())}</b><span>در سبد خرید</span></div></div>
${os[0] ? `<div class="panel"><h3>آخرین سفارش</h3><div class="r"><span>شماره ${fa(os[0].number)} • ${date(os[0].created_at)}</span><b>${fa(os[0].total)} تومان</b></div><span class="tag">${STATUS[os[0].status]}</span><span class="tag ${os[0].pay_status === 'paid' ? 'ok' : 'warn'}">${PAY[os[0].pay_status]}</span></div>` : '<div class="panel"><p>هنوز سفارشی ثبت نکرده‌اید.</p><a class="btn" href="products">شروع خرید</a></div>'}
${prof && prof.phone ? '' : '<div class="msg">برای ثبت سریع‌تر سفارش، شماره موبایل خود را در «پروفایل» ثبت کنید.</div>'}`;
    }
    async function orders() {
      const os = await capi('orders?select=*&order=created_at.desc&limit=50');
      main.innerHTML = `<h2>سفارش‌های من</h2>${os.length ? os.map(o => `<details class="panel ord" ${new URLSearchParams(location.search).get('o') === o.id ? 'open' : ''}><summary><span><b>سفارش ${fa(o.number)}</b> <small>${date(o.created_at)}</small></span><span><span class="tag">${o.status === 'pending' && o.pay_status === 'paid' ? 'در انتظار بررسی' : STATUS[o.status]}</span><span class="tag ${o.pay_status === 'paid' ? 'ok' : 'warn'}">${PAY[o.pay_status]}</span> <b>${fa(o.total)} تومان</b></span></summary>
${(o.items || []).map(i => `<div class="r"><span>${esc(i.name)} × ${fa(i.qty)}</span><b>${fa(i.unit * i.qty)} تومان</b></div>`).join('')}
${o.discount ? `<div class="r save"><span>تخفیف ${esc(o.promo_code || '')}</span><b>${fa(o.discount)}- تومان</b></div>` : ''}<div class="r"><span>ارسال</span><b>${o.shipping ? fa(o.shipping) + ' تومان' : 'رایگان'}</b></div>
<div class="r"><span>تحویل به</span><span>${esc(o.address.receiver)}، ${esc(o.address.province)}، ${esc(o.address.city)}، ${esc(o.address.address)}</span></div><div class="r"><span>روش پرداخت</span><span>${esc((METHODS[o.method] || ['—'])[0])}</span></div>
<div class="row">${o.status === 'pending' && o.pay_status !== 'paid' ? `<a class="btn sm" href="pay?o=${esc(o.id)}">پرداخت</a><button class="btn danger sm" data-cancel="${esc(o.id)}">لغو سفارش</button>` : ''}</div></details>`).join('') : '<div class="empty">هنوز سفارشی ندارید.</div>'}`;
      main.onclick = e => { const b = e.target.closest('[data-cancel]'); if (b && confirm('سفارش لغو شود؟')) safe(async () => { await crpc('cancel_order', { p_id: b.dataset.cancel }); toast('سفارش لغو شد'); orders(); }); };
    }
    async function addr() {
      const as = await capi('addresses?select=*&order=created_at.desc');
      main.innerHTML = `<h2>آدرس‌های من</h2>${as.map(a => `<div class="panel row sp"><span><b>${esc(a.title || a.receiver)}</b><br>${esc(a.province)}، ${esc(a.city)}، ${esc(a.address)}<br><small>${esc(a.receiver)} • <bdi dir="ltr">${esc(a.phone)}</bdi></small></span><button class="btn danger sm" data-del="${esc(a.id)}">حذف</button></div>`).join('') || '<div class="empty">آدرسی ثبت نشده است.</div>'}
${as.length < 10 ? `<form class="panel grid g2" id="af" novalidate><h3 class="wide2">آدرس جدید</h3>${['title:عنوان (مثلا منزل):40', 'receiver:نام گیرنده:60', 'phone:موبایل:11', 'province:استان:40', 'city:شهر:40', 'postal:کد پستی (اختیاری):10'].map(s => { const [n, l, m] = s.split(':'); return `<label class="f">${l}<input name="${n}" maxlength="${m}" ${n === 'phone' || n === 'postal' ? 'dir="ltr" inputmode="numeric"' : ''}></label>`; }).join('')}<label class="f wide2">آدرس کامل<textarea name="address" maxlength="300"></textarea></label><div><button class="btn">ذخیره‌ی آدرس</button></div></form>` : ''}`;
      main.onclick = e => { const b = e.target.closest('[data-del]'); if (b && confirm('آدرس حذف شود؟')) safe(async () => { await capi('addresses?id=eq.' + encodeURIComponent(b.dataset.del), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); addr(); }); };
      const f = $('#af'); if (f) f.onsubmit = e => { e.preventDefault(); const a = { title: f.title.value.trim(), receiver: f.receiver.value.trim(), phone: f.phone.value.trim(), province: f.province.value.trim(), city: f.city.value.trim(), address: f.address.value.trim(), postal: f.postal.value.trim() }; if (a.receiver.length < 2 || !B.isMobile(a.phone) || a.province.length < 2 || a.city.length < 2 || a.address.length < 8 || (a.postal && !/^\d{10}$/.test(a.postal))) return toast('اطلاعات را کامل و درست وارد کنید'); safe(async () => { await capi('addresses', { method: 'POST', body: a, headers: { Prefer: 'return=minimal' } }); toast('ذخیره شد'); addr(); }); };
    }
    async function fav() {
      const fs = await capi('favorites?select=slug'), ps = Dd ? fs.map(x => Dd.products.find(p => p.slug === x.slug)).filter(Boolean) : [];
      main.innerHTML = `<h2>علاقه‌مندی‌ها</h2>${ps.length ? `<ul class="products">${ps.map(p => B.card(p, Dd)).join('')}</ul>` : '<div class="empty">لیست علاقه‌مندی‌ها خالی است.</div>'}`;
    }
    async function prof() {
      const p = (await capi('profiles?select=*&limit=1'))[0] || {};
      main.innerHTML = `<h2>پروفایل</h2><form class="panel grid g2" id="pf" novalidate><label class="f">ایمیل<input value="${esc(cust.get().email)}" dir="ltr" readonly></label><label class="f">نام و نام خانوادگی<input name="full_name" maxlength="80" value="${esc(p.full_name || '')}"></label><label class="f">موبایل<input name="phone" dir="ltr" inputmode="numeric" maxlength="11" placeholder="09123456789" value="${esc(p.phone || '')}"></label><div class="wide2"><button class="btn">ذخیره</button></div></form>`;
      $('#pf').onsubmit = e => { e.preventDefault(); const f = e.target, ph = f.phone.value.trim(); if (ph && !B.isMobile(ph)) return toast('شماره موبایل معتبر نیست'); safe(async () => { await capi('profiles?on_conflict=id', { method: 'POST', body: { id: cust.get().uid, full_name: f.full_name.value.trim(), phone: ph }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); toast('پروفایل ذخیره شد'); }); };
    }
    set(TABS.some(t => t[0] === tab) ? tab : 'dash');
  }

  /* ---------- contact form ---------- */
  function contactPage() {
    B.loadData().then(B.footer).catch(() => { });
    const f = $('#cf'); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault(); const msg = $('#cm'); msg.hidden = true;
      const show = (t, ok) => { msg.textContent = t; msg.className = 'msg ' + (ok ? 'ok' : 'err'); msg.hidden = false; };
      if (f.website.value) return show('پیام شما ثبت شد.', true);   // honeypot: bots fill this hidden field
      const last = Number(localStorage.getItem('bkh_msg_t') || 0); if (Date.now() - last < 60000) return show('لطفاً یک دقیقه بعد دوباره تلاش کنید', false);
      const d = { name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), subject: f.subject.value.trim(), body: f.body.value.trim() };
      if (d.name.length < 2 || !B.isEmail(d.email) || (d.phone && !B.isMobile(d.phone)) || d.body.length < 5) return show('نام، ایمیل معتبر و متن پیام را کامل وارد کنید', false);
      if (!B.configured) return show('اتصال دیتابیس تنظیم نشده است', false);
      const b = $('button', f); b.disabled = true;
      try { await B.rest('messages', { method: 'POST', body: d, headers: { Prefer: 'return=minimal' } }); localStorage.setItem('bkh_msg_t', String(Date.now())); f.reset(); show('پیام شما ثبت شد؛ به‌زودی پاسخ می‌دهیم.', true); }
      catch { show('ارسال پیام ناموفق بود؛ دوباره تلاش کنید', false); } finally { b.disabled = false; }
    };
  }

  ({ cart: cartPage, checkout: checkoutPage, pay: payPage, account: accountPage, contact: contactPage }[page] || (() => { }))();
})();
