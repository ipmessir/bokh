(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fa = n => Number(n).toLocaleString('fa-IR');
  const $ = (s, r = document) => r.querySelector(s);

  /* ---------- toast ---------- */
  const toastEl = $('#toast');
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  /* ---------- carousel (RTL-safe) ---------- */
  function carousel(root, { autoplay = 0 } = {}) {
    const track = $('.track', root);
    const slides = [...track.children];
    const dotsEl = $('.dots', root);
    let i = 0, paused = false, visible = true, raf;

    const dots = slides.map((_, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', 'اسلاید ' + fa(n + 1));
      b.addEventListener('click', () => go(n));
      dotsEl.appendChild(b);
      return b;
    });

    function paint() {
      dots.forEach((d, n) => d.setAttribute('aria-selected', n === i));
    }
    function go(n) {
      i = (n + slides.length) % slides.length;
      const tr = track.getBoundingClientRect();
      const sr = slides[i].getBoundingClientRect();
      track.scrollBy({ left: (sr.left + sr.width / 2) - (tr.left + tr.width / 2), behavior: reduce ? 'auto' : 'smooth' });
      paint();
    }
    function sync() {
      const c = track.getBoundingClientRect();
      const mid = c.left + c.width / 2;
      let best = 0, bd = Infinity;
      slides.forEach((s, n) => {
        const r = s.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - mid);
        if (d < bd) { bd = d; best = n; }
      });
      if (best !== i) { i = best; paint(); }
    }
    track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
    root.querySelectorAll('.arrow').forEach(b => b.addEventListener('click', () => go(i + Number(b.dataset.dir))));
    track.addEventListener('keydown', e => {
      // در حالت راست‌به‌چپ، فلش چپ = اسلاید بعدی
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(i + 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(i - 1); }
    });

    if (autoplay && !reduce) {
      ['mouseenter', 'focusin', 'touchstart'].forEach(ev => root.addEventListener(ev, () => paused = true, { passive: true }));
      ['mouseleave', 'focusout', 'touchend'].forEach(ev => root.addEventListener(ev, () => paused = false, { passive: true }));
      new IntersectionObserver(([e]) => visible = e.isIntersecting, { threshold: .4 }).observe(root);
      setInterval(() => { if (!paused && visible && !document.hidden) go(i + 1); }, autoplay);
    }
    paint();
  }
  carousel($('#heroCarousel'), { autoplay: 5500 });
  carousel($('#promoCarousel'));

  /* ---------- copy discount code ---------- */
  $('#copyCode').addEventListener('click', async e => {
    const code = e.currentTarget.dataset.code;
    try { await navigator.clipboard.writeText(code); }
    catch {
      const t = document.createElement('textarea');
      t.value = code; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch {}
      t.remove();
    }
    toast('کد تخفیف کپی شد');
  });

  /* ---------- products (نمونه؛ بعداً از API/دیتابیس جایگزین کنید) ---------- */
  const products = [
    { brand: 'سامسونگ', name: 'یخچال فریزر ساید بای ساید', model: 'POLARIS/W', price: 78500000, img: 'p-fridge' },
    { brand: 'تانستن پلاس', name: 'لباسشویی تمام اتوماتیک', model: 'ظرفیت ۹ کیلوگرم', price: 36900000, img: 'p-washer' },
    { brand: 'ال‌جی', name: 'اسپلیت تک پنل دیواری', model: 'S186TQ', price: 52400000, img: 'p-split' },
    { brand: 'جی پلاس', name: 'تلویزیون ۵۵ اینچ DLED هوشمند', model: 'GTV-55SU789N', price: 29800000, img: 'p-tv' },
  ];
  $('#products').innerHTML = products.map((p, n) => `
    <li class="card">
      <a class="pic" href="#"><img src="assets/img/${p.img}.webp" alt="${p.name} ${p.brand}" width="640" height="640" loading="lazy"></a>
      <div class="body">
        <span class="brand-name">${p.brand}</span>
        <h3>${p.name}</h3>
        <span class="model" dir="auto">${p.model}</span>
        <div class="price">${fa(p.price)}<small>تومان</small></div>
        <button class="add" type="button" data-i="${n}">افزودن به سبد</button>
      </div>
    </li>`).join('');

  /* ---------- cart (نمایشی) ---------- */
  let count = 0;
  const badge = $('#cartCount');
  $('#products').addEventListener('click', e => {
    const b = e.target.closest('.add');
    if (!b) return;
    count++;
    badge.hidden = false;
    badge.textContent = fa(count);
    toast('به سبد خرید اضافه شد');
  });

  /* ---------- drawer ---------- */
  const drawer = $('#drawer'), scrim = $('#scrim'), openBtn = $('#menuOpen');
  function menu(open) {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', !open);
    openBtn.setAttribute('aria-expanded', open);
    scrim.hidden = !open;
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) $('#menuClose').focus(); else openBtn.focus();
  }
  openBtn.addEventListener('click', () => menu(true));
  $('#menuClose').addEventListener('click', () => menu(false));
  scrim.addEventListener('click', () => menu(false));
  drawer.addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) menu(false); });

  /* ---------- search (نمایشی) ---------- */
  $('#searchForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('#q').value.trim()) toast('جستجو هنوز به بک‌اند وصل نشده است');
  });
})();
