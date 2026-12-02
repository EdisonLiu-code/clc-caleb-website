-- 管理員預覽個人輪班時，為該位司機建立獨立的訂閱網址。
CREATE TABLE shift_preview_subscription (
  email TEXT NOT NULL REFERENCES site_member(email) ON DELETE CASCADE,
  driver_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  PRIMARY KEY (email, driver_id)
);
--> statement-breakpoint
CREATE TRIGGER revoke_shift_preview_subscription_after_role_change
AFTER UPDATE OF role ON site_member
WHEN OLD.role = 'admin' AND NEW.role <> 'admin'
BEGIN
  DELETE FROM shift_preview_subscription WHERE email = OLD.email;
END;
