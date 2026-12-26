-- 正式資料庫手動執行；上線程式前先完成此結構更新。
CREATE TABLE IF NOT EXISTS cmepms.monthly_coupon (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    code varchar(6) NOT NULL CHECK (code ~ '^[A-Z0-9]{6}$'),
    pay_percent numeric(5,2) NOT NULL CHECK (pay_percent > 0 AND pay_percent < 100),
    valid_month date NOT NULL CHECK (extract(day FROM valid_month) = 1),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cmepms.monthly_coupon_usage (
    member_id uuid NOT NULL REFERENCES cmbase.ogcusr(id) ON DELETE CASCADE,
    valid_month date NOT NULL,
    order_id bigint UNIQUE REFERENCES cmepms.orders(id) ON DELETE SET NULL,
    code varchar(6) NOT NULL,
    used_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, valid_month)
);

ALTER TABLE cmepms.orders ADD COLUMN IF NOT EXISTS coupon_code varchar(6);
