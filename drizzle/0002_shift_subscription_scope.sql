-- 角色或綁定變更時，在同一筆資料庫操作撤銷舊的輪班訂閱。
CREATE TRIGGER revoke_shift_subscription_after_scope_change
AFTER UPDATE OF role, driver_id ON site_member
WHEN OLD.role <> NEW.role OR OLD.driver_id <> NEW.driver_id
BEGIN
  DELETE FROM shift_subscription WHERE email = OLD.email;
END;
