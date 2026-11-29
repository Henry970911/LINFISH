-- 本週新品開關；既有商品預設不啟用。
ALTER TABLE cmepms.product
    ADD COLUMN IF NOT EXISTS is_weekly_featured boolean NOT NULL DEFAULT false;
