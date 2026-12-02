CREATE TABLE google_admin (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subject TEXT UNIQUE
);
--> statement-breakpoint
-- Legacy migration kept for D1 history. Provision site members in the admin UI.
CREATE TRIGGER provision_verified_google_admin
AFTER UPDATE OF subject ON google_admin
WHEN OLD.subject IS NULL AND NEW.subject IS NOT NULL
BEGIN
  INSERT INTO site_member(email,name,role,driver_id) VALUES (NEW.email,NEW.name,'admin','')
    ON CONFLICT(email) DO UPDATE SET name=excluded.name,role='admin',driver_id='';
END;
