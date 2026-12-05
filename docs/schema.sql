-- Черновик схемы для переезда content/ в базу данных (PostgreSQL / Supabase; для Cloudflare D1 — SQLite-диалект,
-- см. пометки). Только схема: админка сейчас работает с файлами через ContentStore (src/admin/store/).
-- Соответствие файлам: content/products/*.json → products + variants + images + product_categories + features,
-- content/categories.json → categories (+ tags), content/pages/*.md → pages, content/slides/* → slides (+ overrides).

create table categories (
  slug        text primary key,                       -- berries, new, labaznik…
  title       text not null,
  icon        text not null default 'sprout',
  type        text not null check (type in ('group', 'collection')),
  parent_slug text references categories(slug) on delete restrict,   -- подраздел
  position    integer not null default 0
);

create table products (
  sku          text primary key,                      -- = product_id Shop-Script
  slug         text not null unique,
  name         text not null,
  latin        text not null default '',
  group_slug   text not null references categories(slug),
  category_slug text references categories(slug),     -- подраздел
  genus        text,
  description  text not null default '',              -- Markdown
  source_url   text,
  published    boolean not null default true,         -- D1: integer 0/1
  sort         integer not null default 0,
  seo_title    text,
  seo_description text,
  updated_at   timestamptz not null default now(),    -- D1: text (ISO)
  updated_by   text
);
create index products_group_idx on products (group_slug, published, sort);

create table variants (
  id        text primary key,                         -- = sku_id Shop-Script
  sku       text not null references products(sku) on delete cascade,
  label     text not null default '',
  price     integer not null check (price > 0),       -- рубли, целые
  old_price integer check (old_price is null or old_price > price),
  stock     integer not null default 0 check (stock >= 0),
  volume    numeric(5,2),                             -- литры
  height    integer,                                  -- см
  spb_only  boolean not null default false,
  position  integer not null default 0
);
create index variants_sku_idx on variants (sku, position);

-- Подборки (collection) и связи «товар ↔ категория» (кроме основного раздела).
create table product_categories (
  sku       text not null references products(sku) on delete cascade,
  category  text not null references categories(slug) on delete cascade,
  primary key (sku, category)
);

-- Свойства для фильтра («Хвойное», «Для тени»…) и любые будущие характеристики ключ–значение.
create table features (
  sku    text not null references products(sku) on delete cascade,
  name   text not null,                               -- 'tag' для свойств-флажков или имя характеристики
  value  text not null default '',
  primary key (sku, name, value)
);

-- Фото: файл в R2 / Supabase Storage, в базе — ключ и порядок.
create table images (
  id        bigint generated always as identity primary key,   -- D1: integer primary key autoincrement
  sku       text not null references products(sku) on delete cascade,
  path      text not null,                            -- img/p/2136-0.jpg или ключ объекта в хранилище
  thumb     text,
  position  integer not null default 0,
  width     integer, height integer
);
create index images_sku_idx on images (sku, position);

-- related: «обычно берут вместе»
create table related_products (
  sku      text not null references products(sku) on delete cascade,
  related  text not null references products(sku) on delete cascade,
  position integer not null default 0,
  primary key (sku, related)
);

-- Разделы сайта: about, contacts, delivery, payment. meta — поля шапки (телефоны, шаги…).
create table pages (
  slug       text primary key,
  title      text not null,
  meta       jsonb not null default '{}',             -- D1: text (JSON)
  body       text not null default '',                -- Markdown
  updated_at timestamptz not null default now()
);

create table settings (
  key   text primary key,                             -- minOrderPost, springOrdersFrom, season
  value jsonb not null
);

-- Лента на главной: объявления (source='manual'), заметки (story), снимки генератора (auto) и правки.
create table slides (
  id         text primary key,                        -- story:<file>, tip:<id>:<год>, last:<ISO-неделя>, ann-…
  source     text not null check (source in ('manual', 'story', 'auto')),
  kind       text not null default 'news',
  title      text not null,
  text       text not null default '',
  image      text not null default '',
  link       text,
  priority   text check (priority in ('high', 'normal', 'low')),   -- для объявлений
  date       date,
  event_date date,
  show_from  date,
  show_until date,
  pin        boolean not null default false,
  hidden     boolean not null default false,
  generated_on date                                   -- для auto: день снимка
);
create table slide_overrides (
  slide_id text primary key,                          -- переживает пересборку ленты
  hidden boolean, pin boolean, rank integer,
  title text, text text, image text, link text, kind text
);

-- Заказы: в макете их нет (корзина в браузере). Заготовка на будущее.
create table orders (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  status      text not null default 'new' check (status in ('new', 'reserved', 'paid', 'shipped', 'done', 'cancelled')),
  delivery    text not null check (delivery in ('pickup', 'cdek', 'post', 'ems')),
  name        text not null,
  phone       text,
  email       text,
  address     text,
  comment     text,
  total       integer not null
);
create table order_lines (
  order_id   bigint not null references orders(id) on delete cascade,
  variant_id text not null references variants(id),
  qty        integer not null check (qty > 0),
  price      integer not null,                        -- цена на момент заказа
  primary key (order_id, variant_id)
);

-- Supabase: включить RLS; чтение published-товаров и страниц — anon, запись — роль editor:
-- alter table products enable row level security;
-- create policy "public read" on products for select using (published);
-- create policy "editors write" on products for all to authenticated using (auth.jwt() ->> 'role' = 'editor');
