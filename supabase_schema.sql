-- =============================================================================
-- Evrensel Fiyat Takip ve Sahte İndirim Dedektörü — Supabase Şeması
-- Supabase SQL Editor'de çalıştır: SQL Editor > New query > yapıştır > Run
-- =============================================================================

-- 1) ÜRÜNLER ---------------------------------------------------------------
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  clean_url   text not null unique,          -- kanonik URL (takip parametreleri temizlenmiş)
  title       text not null,
  currency    text not null default 'TRY',   -- TRY / USD / EUR / GBP
  site        text,                          -- trendyol | hepsiburada | amazon | n11 | zara | shopify | other
  external_id text,                          -- ASIN, -p-123456 SKU vb. site-özel kimlik
  image       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 2) FİYAT GEÇMİŞİ ----------------------------------------------------------
create table if not exists public.price_history (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  price        numeric(14,2) not null check (price >= 0),
  recorded_date date not null default current_date,
  created_at   timestamptz not null default now(),
  -- GÜNLÜK TEK KAYIT KURALI (spam koruması):
  -- aynı ürün için aynı güne yalnızca 1 satır; fiyat değişirse PATCH ile güncellenir
  constraint uq_product_day unique (product_id, recorded_date)
);

-- 3) İNDEKSLER --------------------------------------------------------------
create index if not exists idx_history_product_date on public.price_history (product_id, recorded_date desc);
create index if not exists idx_history_date         on public.price_history (recorded_date desc);
create index if not exists idx_products_site        on public.products (site);
create index if not exists idx_products_external    on public.products (site, external_id);

-- 4) OTOMATİK updated_at ----------------------------------------------------
create or replace function public.touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_products_touch on public.products;
create trigger trg_products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- 5) ROW LEVEL SECURITY -----------------------------------------------------
alter table public.products     enable row level security;
alter table public.price_history enable row level security;

-- Herkese açık okuma (kitle kaynaklı yapı: veri herkesin)
drop policy if exists "public read products" on public.products;
create policy "public read products"
  on public.products for select using (true);

drop policy if exists "public read history" on public.price_history;
create policy "public read history"
  on public.price_history for select using (true);

-- Anon anahtarıyla kontrollü yazma (anon = kurulu kullanıcı kitlesi)
-- INSERT ... ON CONFLICT ile upsert; günlük tek kayıt unique constraint ile güvende
drop policy if exists "anon upsert products" on public.products;
create policy "anon upsert products"
  on public.products for insert with check (true);

drop policy if exists "anon update products" on public.products;
create policy "anon update products"
  on public.products for update using (true) with check (true);

drop policy if exists "anon insert history" on public.price_history;
create policy "anon insert history"
  on public.price_history for insert with check (true);

-- fiyat değişirse aynı günün kaydını güncelle (günlük tek satır kuralı)
-- anon anahtarı eklentinin içinde, yani herkeste. Bu yüzden güncelleme yalnız
-- son 2 güne açık: geçmiş geriye dönük değiştirilemez.
drop policy if exists "anon update history" on public.price_history;
create policy "anon update history"
  on public.price_history for update
  using (recorded_date >= current_date - 1)
  with check (recorded_date >= current_date - 1);

-- SİLME POLİTİKASI KALDIRILDI: anon anahtarıyla geçmiş satırı silinemez.
-- (Eskiden aynı günün kaydı silinebiliyordu → veri kalıcılığı yoktu.)
drop policy if exists "anon delete same-day history" on public.price_history;

-- 6) OPSİYONEL: günlük fiyat özeti görünümü (arayüzün için hazır kaynak)
create or replace view public.product_stats as
select
  p.id            as product_id,
  p.clean_url,
  p.title,
  p.currency,
  p.site,
  min(h.price)    as lowest_price,
  max(h.price)    as highest_price,
  round(avg(h.price)::numeric, 2) as average_price,
  count(h.id)     as sample_count,
  min(h.recorded_date) as first_seen,
  max(h.recorded_date) as last_seen
from public.products p
join public.price_history h on h.product_id = p.id
group by p.id;

grant select on public.product_stats to anon, authenticated;
