/* config.js — site settings. FLAT LAYOUT: all files sit in one folder (no sub-folders).
   The anon key is PUBLIC by design (data is protected by Row Level Security in schema.sql).
   NEVER put the service_role key or the database password here. */
window.BKH_CONFIG = {
  SITE_URL: 'https://ipmessir.github.io/bokh',   // بدون اسلش آخر
  SUPABASE_URL: 'https://xszdrvwkymsbmgxadums.supabase.co/rest/v1/',        // مثال: https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable__NTL4pm0C5KRG1MHHI0f6Q_e7Bfpl3A',   // Project Settings → API → anon public
  STORAGE_BUCKET: 'product-images',
  NOTIFY_DELAY_SECONDS: 15,  // تاخیر اعلان پس از ذخیره در پنل
  POLL_MS: 6000              // فاصله بررسی اعلان‌ها در سایت
};
