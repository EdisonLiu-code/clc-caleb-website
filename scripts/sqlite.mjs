// 本機測試資料庫，依部署順序執行 SQL 遷移。
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

export function localDatabase(path=':memory:') {
  const db=new DatabaseSync(path);
  const exists=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='site_member'").get();
  if(!exists) db.exec(readFileSync(new URL('../drizzle/0000_transport.sql',import.meta.url),'utf8'));
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shift_subscription'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0001_shift_subscription.sql',import.meta.url),'utf8'));
  }
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='revoke_shift_subscription_after_scope_change'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0002_shift_subscription_scope.sql',import.meta.url),'utf8'));
  }
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shift_preview_subscription'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0003_shift_preview_subscription.sql',import.meta.url),'utf8'));
  }
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ride_phone_attempt'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0004_ride_phone_attempt.sql',import.meta.url),'utf8'));
  }
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='google_admin'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0005_google_admin.sql',import.meta.url),'utf8'));
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='provision_verified_google_admin'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0006_google_member_roles.sql',import.meta.url),'utf8'));
  }
  db.exec(readFileSync(new URL('../drizzle/0007_google_embedded_login.sql',import.meta.url),'utf8'));
  return {
    prepare(sql) {
      const stmt=db.prepare(sql);
      const bind=(...params)=>({
        first:async()=>stmt.get(...params)??null,
        all:async()=>({results:stmt.all(...params)}),
        run:async()=>({meta:{changes:stmt.run(...params).changes}})
      });
      return {...bind(),bind};
    }
  };
}
