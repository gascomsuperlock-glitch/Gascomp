-- Admin-only Resolution records; service_role access only.
create table public.resolution_records (
  id text primary key check (id ~ '^RES-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  whatsapp text not null default '' check (whatsapp ~ '^([0-9]{8,15})?$'),
  order_number text not null check (char_length(order_number) between 1 and 120),
  store text not null check (char_length(store) between 1 and 160),
  product_name text not null check (char_length(product_name) between 1 and 180),
  sku text not null default '' check (char_length(sku) <= 80),
  problem text not null check (char_length(problem) between 1 and 3000),
  resolution text not null check (resolution in ('spare_part', 'missing_item', 'wrong_item'))
);
alter table public.resolution_records enable row level security;
revoke all on public.resolution_records from public, anon, authenticated;
grant select, insert, update, delete on public.resolution_records to service_role;
create index resolution_records_created_at_idx on public.resolution_records (created_at desc, id);
