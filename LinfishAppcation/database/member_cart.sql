-- 套用前請確認連線到預期的資料庫。正式環境需手動執行。
create table if not exists cmepms.member_cart_item
(
    member_id uuid not null references cmbase.ogcusr(id) on delete cascade,
    sku_id bigint not null references cmepms.product_sku(id) on delete cascade,
    quantity integer not null check (quantity between 1 and 100000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (member_id, sku_id)
);
