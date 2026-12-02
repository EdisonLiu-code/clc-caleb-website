-- Move previously invited administrators into the existing members list.
-- A bound account that was removed or demoted must not regain its role.
INSERT INTO site_member(email,name,role,driver_id)
SELECT email,name,'admin',''
FROM google_admin
WHERE subject IS NULL AND EXISTS (SELECT 1 FROM site_member)
ON CONFLICT(email) DO NOTHING;
--> statement-breakpoint
DROP TRIGGER IF EXISTS provision_verified_google_admin;
