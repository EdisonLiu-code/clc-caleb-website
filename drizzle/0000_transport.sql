CREATE TABLE transport_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE site_member (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','coordinator','driver')),
  driver_id TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE intake (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('ride','driver')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done'))
);
