-- 收藏只記錄會員與商品的關聯；刪除會員或商品時同步刪除收藏。
CREATE TABLE IF NOT EXISTS cmepms.product_favorite (
    member_id uuid NOT NULL REFERENCES cmbase.ogcusr(id) ON DELETE CASCADE,
    product_id bigint NOT NULL REFERENCES cmepms.product(id) ON DELETE CASCADE,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, product_id)
);

CREATE INDEX IF NOT EXISTS ix_product_favorite_product_id
    ON cmepms.product_favorite (product_id);
