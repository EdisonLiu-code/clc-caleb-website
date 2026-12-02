-- 記錄手機比對請求次數，避免短時間反覆嘗試。
CREATE TABLE ride_phone_attempt (
  client_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
