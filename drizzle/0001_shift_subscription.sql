-- 每位同工的日曆訂閱網址使用不可猜測的識別碼，刪除帳號後即失效。
CREATE TABLE shift_subscription (
  email TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE
);
