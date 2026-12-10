// 網站 API、角色權限與 D1 儲存。SR 提供排班，後台維護名冊與搭乘資料。
import {seed} from './seed.js';
import {syncCloudExcel} from './cloud-excel.js';
import {importExcelTransport} from './excel.js';
import {safetyGuide,publicSafetyGuide} from './safety.js';
import {adminIdentity,adminLogin,adminLoginPage,adminLogout} from './admin-login.js';

const roles = ['admin','coordinator','driver'];
const statuses = ['confirmed','pending','absent','self'];
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'"
};
function json(data, status=200) {
  return Response.json(data,{status,headers});
}
function fail(message,status=400) {
  throw Object.assign(new Error(message),{status});
}
function clean(value,max) {
  if (typeof value !== 'string' || value.length > max) fail('欄位格式有誤或內容過長。');
  return value.trim();
}
function unique(rows, key) {
  if(new Set(rows.map(row=>row[key])).size!==rows.length) fail('資料內有重複項目。');
}
function count(value,max,nullable=false) {
  if(nullable && value===null) return null;
  if(!Number.isInteger(value) || value<0 || value>max) fail('人數格式有誤。');
  return value;
}
function checkedTime(value,optional=false) {
  if(optional && value==='') return '';
  if(!timePattern.test(value)) fail('時間格式有誤。');
  return value;
}
function checkedDate(value) {
  if(!datePattern.test(value) || !Number.isFinite(Date.parse(value)) ||
     new Date(value).toISOString().slice(0,10)!==value) fail('日期格式有誤。');
  return value;
}
// 驗證完整資料後才允許更新，避免壞檔覆蓋現有接送安排。
function validateState(state, fromExcel=false) {
  if (!state || !Array.isArray(state.people) || !Array.isArray(state.drivers) ||
      !Array.isArray(state.weeks) || state.people.length>500 || state.drivers.length>100 ||
      state.weeks.length>300) fail('資料結構有誤或超過目前可管理的筆數。');
  const people=state.people.map(p=>({
    id:clean(p.id,50),name:clean(p.name,60),group:clean(p.group??'',80),pickup:clean(p.pickup,180),
    phone:clean(p.phone,80),note:clean(p.note,800),home:clean(p.home??'',250),
    pickupNav:clean(p.pickupNav??'',250),pickupLabel:clean(p.pickupLabel??'',80),landline:clean(p.landline??'',80),
    inactive:p.inactive===true,referenceTime:checkedTime(p.referenceTime??'',true),
    pickupTime:checkedTime(p.pickupTime??'',true),companion:clean(p.companion??'',120),defaultTrip:clean(p.defaultTrip??'',50)
  }));
  const drivers=state.drivers.map(d=>({
    id:clean(d.id,50),name:clean(d.name,60),group:clean(d.group??'',80),phone:clean(d.phone??'',80),
    email:clean(d.email??'',160),plates:clean(d.plates??'',120),model:clean(d.model??'',120),
    status:clean(d.status??'',120),note:clean(d.note??'',300),inactive:d.inactive===true
  }));
  if([...people,...drivers].some(p=>!p.id || !p.name)) fail('請填寫姓名。');
  unique(people,'id');
  unique(drivers,'id');
  const personIds=new Set(people.map(p=>p.id));
  const driverIds=new Set(drivers.map(d=>d.id));
  const weeks=state.weeks.map(w=>{
    if(!Array.isArray(w.trips)||!Array.isArray(w.rides)||w.trips.length>24||w.rides.length>500) fail('趟次資料有誤。');
    const trips=w.trips.map(t=>{
      if(t.driverId && !driverIds.has(t.driverId)) fail('找不到指定的司機。');
      const trip={
        id:clean(t.id,50),name:clean(t.name,60),vehicle:clean(t.vehicle,80),driverId:clean(t.driverId,50),
        capacity:count(t.capacity,40),start:checkedTime(t.start,true),
        actualOut:count(t.actualOut,100,true),actualBack:count(t.actualBack,100,true)
      };
      if(!trip.id || !trip.name || !trip.vehicle || (!fromExcel && !trip.capacity)) fail('請填寫趟次名稱、車輛和座位數。');
      return trip;
    });
    unique(trips,'id');
    const tripIds=new Set(trips.map(t=>t.id));
    const rides=w.rides.map(r=>{
      if(!personIds.has(r.personId) || !statuses.includes(r.status) ||
        [r.outTrip,r.backTrip].some(id=>id && !tripIds.has(id))) fail('搭乘紀錄指向無效的長輩或趟次。');
      return {
        personId:r.personId,status:r.status,outTrip:clean(r.outTrip,50),backTrip:clean(r.backTrip,50),
        time:checkedTime(r.time,true),pickup:clean(r.pickup,180),dropoff:clean(r.dropoff,180),
        note:clean(r.note,240),outCount:count(r.outCount,13),backCount:count(r.backCount,13),
        outCompanions:count(r.outCompanions??0,12),backCompanions:count(r.backCompanions??0,12),
        outCompanion:clean(r.outCompanion??'',120),backCompanion:clean(r.backCompanion??'',120)
      };
    });
    unique(rides,'personId');
    if(rides.some(r=>r.status==='confirmed' && ((r.outTrip && !r.outCount)||(r.backTrip && !r.backCount)))) fail('已安排的去程或回程至少要有一位乘客。');
    return {date:checkedDate(w.date),paused:w.paused===true,returnTime:checkedTime(w.returnTime,true),group:fromExcel&&w.group===null?null:w.group===true,memo:clean(w.memo,600),trips,rides,checkins:cleanCheckins(w.checkins)};
  });
  unique(weeks,'date');
  return {people,drivers,weeks};
}
function normalizeChurchSecondTrips(state) {
  if(!state?.weeks?.length) return state;
  let template=null;
  const historical=new Map();
  for(const w of [...state.weeks].sort((a,b)=>a.date.localeCompare(b.date))) {
    const second=w.trips?.find(t=>t.id==='church-第二趟');
    if(second) {
      template={...second,actualOut:null,actualBack:null};
      for(const r of w.rides||[]) {
        if(r.status==='confirmed'&&(r.outTrip||r.backTrip)) historical.set(r.personId,r.outTrip||r.backTrip);
      }
    }
  }
  if(!template) return state;
  const people=new Map((state.people||[]).map(p=>[p.id,p]));
  for(const w of state.weeks) {
    if(w.paused||!w.trips?.length) continue;
    const firstIdx=w.trips.findIndex(t=>t.id==='church-第一趟');
    if(firstIdx<0||w.trips.some(t=>t.id==='church-第二趟')) continue;
    const first=w.trips[firstIdx];
    w.trips.splice(firstIdx+1,0,{...template,driverId:first.driverId,vehicle:first.vehicle,actualOut:null,actualBack:null});
    for(const r of w.rides||[]) {
      if(r.status!=='confirmed') continue;
      const usual=people.get(r.personId)?.defaultTrip||historical.get(r.personId)||'';
      if(usual==='church-第二趟') {
        if(r.outTrip==='church-第一趟') r.outTrip='church-第二趟';
        if(r.backTrip==='church-第一趟') r.backTrip='church-第二趟';
      }
    }
  }
  return state;
}
async function getState(db) {
  const row=await db.prepare('SELECT revision,payload FROM transport_state WHERE id=1').first();
  return row ? {revision:row.revision,state:normalizeChurchSecondTrips(JSON.parse(row.payload))} : {revision:0,state:structuredClone(seed)};
}
async function saveState(db, revision, state) {
  const payload=JSON.stringify(state);
  await db.prepare('INSERT OR IGNORE INTO transport_state (id,payload) VALUES (1,?)').bind(JSON.stringify(seed)).run();
  const result=await db.prepare('UPDATE transport_state SET payload=?, revision=revision+1 WHERE id=1 AND revision=?').bind(payload,revision).run();
  if(!result.meta.changes) fail('另一位同工已更新，請重新載入後再修改。',409);
  return {revision:revision+1};
}
// 司機只取得分派給自己的趟次及乘客聯絡資料。
function driverView(state,driverId) {
  const permitted=new Set();
  const weeks=state.weeks.filter(w=>!w.paused).map(w=>{
    const trips=w.trips.filter(t=>t.driverId===driverId);
    const ids=new Set(trips.map(t=>t.id));
    const rides=w.rides.filter(r=>r.status==='confirmed'&&(ids.has(r.outTrip)||ids.has(r.backTrip))).map(r=>{
      const out=ids.has(r.outTrip);
      const back=ids.has(r.backTrip);
      permitted.add(r.personId);
      return {...r,outTrip:out?r.outTrip:'',backTrip:back?r.backTrip:'',outCount:out?r.outCount:0,
        backCount:back?r.backCount:0,outCompanions:out?r.outCompanions:0,backCompanions:back?r.backCompanions:0,
        outCompanion:out?r.outCompanion:'',backCompanion:back?r.backCompanion:'',time:out?r.time:'',pickup:out?r.pickup:'',dropoff:back?r.dropoff:''};
    });
    return {...w,trips,rides};
  });
  return {weeks,source:state.source,people:state.people.filter(p=>permitted.has(p.id)),drivers:state.drivers.filter(d=>d.id===driverId)};
}
function memberView(member) {
  return {name:member.name,role:member.role,driverId:member.driver_id};
}
export async function findSiteMember(env, email) {
  if(!emailPattern.test(email)) return null;
  const db=env.DB;
  let member=await db.prepare('SELECT * FROM site_member WHERE email=?').bind(email).first();
  if(!member && env.BOOTSTRAP_OWNER!=='disabled' && env.BOOTSTRAP_OWNER?.toLowerCase()===email) {
    // 只有指定的站主信箱能在空白資料庫初始化管理帳號。
    await db.prepare("INSERT OR IGNORE INTO site_member(email,name,role) SELECT ?, 'Edison', 'admin' WHERE NOT EXISTS (SELECT 1 FROM site_member)")
      .bind(email).run();
    member=await db.prepare('SELECT * FROM site_member WHERE email=?').bind(email).first();
  }
  return member;
}
async function readBody(request,max=16_000) {
  const text=await request.text();
  if(text.length>max) fail('資料超過大小限制。',413);
  let body;
  try {body=JSON.parse(text);} catch {fail('資料格式有誤。');}
  if(!body || typeof body!=='object') fail('資料格式有誤。');
  return body;
}
function identity(request) {
  const id=request.headers.get('oai-authenticated-user-id');
  const email=request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  return id && email && emailPattern.test(email) ? {id,email} : null;
}
function mutation(request) {
  if(request.headers.get('origin')!==new URL(request.url).origin ||
     !request.headers.get('content-type')?.startsWith('application/json')) fail('請從網站頁面重新操作。',403);
}
// 同步成功才取代快照。同日同趟且司機相同時保留網站已回報的實搭人數。
async function syncExcel(request,db,initial=false) {
  if(request.headers.get('content-type')!=='application/octet-stream') fail('請上傳 .xlsx 檔案。',415);
  const size=Number(request.headers.get('content-length'));
  if(size>4_000_000) fail('請上傳 4 MB 以下的 .xlsx 檔案。',413);
  let fileName;
  try {fileName=decodeURIComponent(request.headers.get('x-excel-filename')??'');}
  catch {fail('Excel 檔名格式有誤。');}
  if(!/^[^/\\\x00-\x1f]{1,190}\.xlsx$/i.test(fileName)) fail('請選擇 .xlsx 檔案。');
  return importWorkbook(await request.arrayBuffer(),fileName,db,initial);
}

async function importWorkbook(buffer,fileName,db,initial=false,cloudUrl) {
  const {state:previous,revision}=await getState(db);
  if(initial&&(previous.source?.formatVersion??0)>=4) fail('已完成格式更新，後續請從網站匯入。',409);
  const parsed=await importExcelTransport(buffer,fileName);
  const state=validateState(parsed,true);
  for(const w of state.weeks){
    const old=previous.source&&previous.weeks.find(row=>row.date===w.date);
    for(const trip of w.trips){
      const match=old&&old.trips.find(row=>row.id===trip.id&&row.driverId===trip.driverId);
      if(match){trip.actualOut=match.actualOut;trip.actualBack=match.actualBack;}
    }
  }
  await saveState(db,revision,{...state,source:{...parsed.source,...(cloudUrl?{cloudUrl}:{})}});
  return json({people:state.people.length,weeks:state.weeks.length,latestDate:parsed.source.latestDate});
}

// 公開端只回傳日期、趟次和人數摘要。長輩、司機及聯絡資料不進入公開回應。
async function publicSchedule(db) {
  const {state}=await getState(db);
  if(!state.source) return {weeks:[],latestDate:''};
  return {latestDate:state.source.latestDate,weeks:state.weeks.filter(week=>!week.paused).map(week=>({
    date:week.date,confirmed:week.rides.some(ride=>ride.status!=='pending'),
    // 同一筆搭乘紀錄的往返乘客只計一次，單程乘客與隨行者也列入。
    totalPeople:week.rides.filter(ride=>ride.status==='confirmed').reduce((total,ride)=>
      total+Math.max(ride.outTrip?ride.outCount:0,ride.backTrip?ride.backCount:0),0),
    trips:week.trips.filter(trip=>trip.driverId||week.rides.some(ride=>ride.outTrip===trip.id||ride.backTrip===trip.id)).map(trip=>({
      name:trip.name,
      out:week.rides.filter(ride=>ride.outTrip===trip.id).reduce((total,ride)=>total+ride.outCount,0),
      back:week.rides.filter(ride=>ride.backTrip===trip.id).reduce((total,ride)=>total+ride.backCount,0)
    }))
  }))};
}

function currentPickupWeek(state) {
  if(!state.source) return;
  const today=new Date(Date.now()+8*3600_000).toISOString().slice(0,10);
  const monday=new Date(today+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const start=monday.toISOString().slice(0,10);
  monday.setUTCDate(monday.getUTCDate()+7);
  const end=monday.toISOString().slice(0,10);
  return state.weeks.filter(w=>!w.paused&&w.date>=start&&w.date<end)
    .sort((a,b)=>b.date.localeCompare(a.date))[0];
}

// 公開畫面只取得輪班與人數摘要，乘客資料由手機比對端點提供。
function publicWorkspaceView(state) {
  const activeDate=currentPickupWeek(state)?.date||'';
  const weeks=state.source?state.weeks.filter(w=>!w.paused).map(w=>{
    const trips=w.trips.map(({id,name,start,driverId,vehicle,capacity})=>({id,name,start,driverId,vehicle,capacity}));
    if(w.date!==activeDate) return {date:w.date,trips,rides:[]};
    const rides=w.rides.filter(r=>r.status==='confirmed'&&(r.outTrip||r.backTrip));
    return {date:w.date,trips,rides:[],group:w.group,returnTime:w.returnTime,
      checkins:cleanCheckins(w.checkins),
      tripCounts:trips.map(t=>({
        id:t.id,
        stops:rides.filter(r=>r.outTrip===t.id).length,
        out:rides.filter(r=>r.outTrip===t.id).reduce((sum,r)=>sum+r.outCount,0),
        back:rides.filter(r=>r.backTrip===t.id).reduce((sum,r)=>sum+r.backCount,0)
      })),
      totalPeople:rides.reduce((sum,r)=>sum+Math.max(r.outTrip?r.outCount:0,r.backTrip?r.backCount:0),0),
      confirmed:w.rides.some(r=>r.status!=='pending')};
  }):[];
  return {activeDate,weeks,people:[],source:state.source?{latestDate:activeDate}:null,
    drivers:state.drivers.filter(d=>!d.inactive).map(({id,name})=>({id,name}))};
}

function mobileNumber(value) {
  const compact=String(value??'').normalize('NFKC').replace(/[\s()\-‐‑–—]/g,'');
  const domestic=compact.replace(/^\+?886/,'0');
  return /^09[0-9]{8}$/.test(domestic)?domestic:'';
}

async function limitRidePhoneAttempts(db,request,secret) {
  const windowStart=Math.floor(Date.now()/900_000)*900_000;
  const ip=request.headers.get('cf-connecting-ip')||'local';
  const key=await calendarSigningKey(secret);
  const digest=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('ride-phone:'+ip)));
  const clientKey=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  const result=await db.prepare(`INSERT INTO ride_phone_attempt(client_key,window_start,attempts) VALUES (?,?,1)
    ON CONFLICT(client_key) DO UPDATE SET window_start=excluded.window_start,
    attempts=CASE WHEN ride_phone_attempt.window_start=excluded.window_start THEN ride_phone_attempt.attempts+1 ELSE 1 END
    RETURNING attempts`).bind(clientKey,windowStart).first();
  if(result.attempts>8) fail('嘗試次數過多，請稍後再試。',429);
  if(result.attempts===1) await db.prepare('DELETE FROM ride_phone_attempt WHERE window_start<?').bind(windowStart-900_000).run();
}

async function unlockPickupList(request,env) {
  const {DB:db,TEAM_ACCESS_KEY:key}=env;
  if(!key) fail('手機號碼比對暫時無法使用。',503);
  const body=await readBody(request,512);
  const phone=mobileNumber(typeof body?.phone==='string'&&body.phone.length<=40?body.phone:'');
  if(!phone) fail('請輸入有效的司機手機號碼。');
  await limitRidePhoneAttempts(db,request,key);
  const {state}=await getState(db);
  const matches=state.source&&state.drivers.some(driver=>!driver.inactive&&String(driver.phone??'')
    .split(/[\n/、，,；;]/).some(value=>mobileNumber(value)===phone));
  if(!matches) fail('手機號碼與現行司機名單不符，請確認後再試。',403);
  const week=currentPickupWeek(state);
  if(!week) fail('這一週還沒有接送安排。',404);
  const rides=week.rides.filter(r=>r.status==='confirmed'&&r.outTrip)
    .map(({personId,status,outTrip,outCount,outCompanions,outCompanion,time,pickup})=>
      ({personId,status,outTrip,outCount,outCompanions,outCompanion,time,pickup}));
  const ids=new Set(rides.map(r=>r.personId));
  const people=state.people.filter(p=>ids.has(p.id))
    .map(({id,name,home,pickup,pickupNav,pickupLabel,pickupTime,phone,landline})=>
      ({id,name,home,pickup,pickupNav,pickupLabel,pickupTime,phone,landline}));
  return json({date:week.date,rides,people});
}

async function vehicleCheckin(request,env,member) {
  const {DB:db,TEAM_ACCESS_KEY:key}=env;
  const body=await readBody(request,1024);
  const vehicleKey=clean(body.vehicleKey,80);
  const step=clean(body.step,20);
  if(!vehicleKey || !['depart','return','reset'].includes(step)) fail('出車回報參數有誤。');
  if(step==='reset' && member?.role!=='admin') fail('只有管理員可以重設出車狀態。',403);
  let matchedDriver=null;
  const {revision,state}=await getState(db);
  if(!member) {
    if(!key) fail('手機號碼比對暫時無法使用。',503);
    const phone=mobileNumber(typeof body?.phone==='string'&&body.phone.length<=40?body.phone:'');
    if(!phone) fail('請先輸入有效的司機手機號碼解鎖名單。');
    await limitRidePhoneAttempts(db,request,key);
    matchedDriver=state.source&&state.drivers.find(driver=>!driver.inactive&&String(driver.phone??'')
      .split(/[\n/、，,；;]/).some(value=>mobileNumber(value)===phone));
    if(!matchedDriver) fail('手機號碼與現行司機名單不符，請確認後再試。',403);
  }
  const targetDate=member&&typeof body.date==='string'&&body.date?checkedDate(body.date):'';
  const week=targetDate
    ? state.weeks.find(w=>w.date===targetDate&&!w.paused)
    : currentPickupWeek(state) || (member?state.weeks.filter(w=>!w.paused).sort((a,b)=>b.date.localeCompare(a.date))[0]:null);
  if(!week) fail('這一週還沒有接送安排。',404);
  const vehicleTrips=week.trips.filter(t=>vehicleGroupKey(t)===vehicleKey);
  if(!vehicleTrips.length) fail('找不到指定的車輛。',404);
  if(member?.role==='driver' && !vehicleTrips.some(t=>t.driverId===member.driver_id)) {
    fail('只能回報分配給自己的車輛。',403);
  }
  const checkins=cleanCheckins(week.checkins);
  const existing=checkins[vehicleKey]||{departedAt:'',departedBy:'',returnedAt:'',returnedBy:''};
  const assignedDriverName=state.drivers.find(d=>d.id===vehicleTrips[0].driverId)?.name||'';
  const actorName=matchedDriver?.name || (member?.role==='driver'?state.drivers.find(d=>d.id===member.driver_id)?.name||member.name:assignedDriverName||member?.name||'值班司機');
  if(step==='reset') {
    delete checkins[vehicleKey];
    week.checkins=checkins;
    const saved=await saveState(db,revision,state);
    return json({ok:true,revision:saved.revision,date:week.date,vehicleKey,checkins});
  }
  if(step==='depart' && existing.departedAt) {
    return json({ok:true,alreadyRecorded:true,date:week.date,vehicleKey,checkins,line:{sent:false,reason:'duplicate'}});
  }
  if(step==='return') {
    if(!existing.departedAt) fail('請先按「確認出車」，再回報回程已送完。');
    if(existing.returnedAt) {
      return json({ok:true,alreadyRecorded:true,date:week.date,vehicleKey,checkins,line:{sent:false,reason:'duplicate'}});
    }
  }
  const timestamp=new Date().toISOString();
  const updated=step==='depart'
    ? {...existing,departedAt:timestamp,departedBy:actorName}
    : {...existing,returnedAt:timestamp,returnedBy:actorName};
  checkins[vehicleKey]=updated;
  week.checkins=checkins;
  const saved=await saveState(db,revision,state);
  const line=await pushLineVehicleCheckin(env,{
    date:week.date,
    vehicleLabel:vehicleGroupLabel(vehicleTrips),
    driverName:assignedDriverName||actorName,
    step,
    timestamp,
    groupId:state.source?.lineGroupId
  });
  return json({ok:true,revision:saved.revision,date:week.date,vehicleKey,checkins,line});
}

async function handleLineWebhook(request,env) {
  const secret=env.LINE_CHANNEL_SECRET?.trim();
  if(!secret) fail('尚未設定 LINE_CHANNEL_SECRET。',503);
  const rawBody=await request.text();
  if(rawBody.length>64_000) fail('資料超過大小限制。',413);
  const signature=request.headers.get('x-line-signature');
  if(!await verifyLineSignature(rawBody,signature,secret)) fail('LINE 簽章驗證失敗。',403);
  let payload;
  try {payload=JSON.parse(rawBody||'{}');} catch {fail('資料格式有誤。');}
  const events=Array.isArray(payload.events)?payload.events:[];
  for(const event of events) {
    if(event?.type!=='message' || event.message?.type!=='text') continue;
    if(event.source?.type!=='group' || typeof event.source?.groupId!=='string') continue;
    const text=event.message.text.trim().normalize('NFKC');
    if(text!=='#綁定福音車') continue;
    const groupId=event.source.groupId.trim();
    if(!/^C[0-9a-fA-F]{16,64}$/.test(groupId)) continue;
    const {revision,state}=await getState(env.DB);
    state.source={...(state.source||{}),lineGroupId:groupId};
    await saveState(env.DB,revision,state);
    await replyLineMessage(env,event.replyToken,'✅ 已將此群組設為「加樂福音車」出車與回程推播群組！');
  }
  return json({ok:true});
}

// 司機訂閱網址採獨立簽章，Google 只需存取班表，無法取得共用連結或乘客資料。
function calendarSigningKey(secret) {
  return crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
const calendarMessage=id=>new TextEncoder().encode('driver-calendar:'+id);
async function calendarOptions(drivers,secret) {
  const key=await calendarSigningKey(secret);
  return Promise.all(drivers.filter(d=>!d.inactive).map(async({id,name})=>{
    const signature=new Uint8Array(await crypto.subtle.sign('HMAC',key,calendarMessage(id)));
    const token=Array.from(signature,b=>b.toString(16).padStart(2,'0')).join('');
    return {id,name,path:'/api/team-calendar/'+encodeURIComponent(id)+'/'+token};
  }));
}

// 訂閱資料只包含司機排班，從最新 Excel 快照重建，並沿用同工現有角色的查看範圍。
function shiftCalendar(state,member) {
  const names=new Map(state.drivers.filter(driver=>!driver.inactive).map(driver=>[driver.id,driver.name]));
  const escape=value=>String(value).replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(',','\\,').replaceAll(';','\\;');
  const stamp=new Date(state.source?.importedAt||Date.now()).toISOString().replace(/[-:]|\.\d{3}/g,'');
  const name=member.role==='driver'?names.get(member.driver_id):'';
  const publicFeed=member.role==='public';
  const title=publicFeed?'加樂團契公開接送班表':name?'加樂團契｜'+name+' 的接送輪班':'加樂團契司機輪班';
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CLC Caleb//Transport Shifts//ZH-TW','CALSCALE:GREGORIAN','X-WR-CALNAME:'+escape(title)];
  if(state.source) for(const week of state.weeks.filter(w=>!w.paused)) for(const trip of week.trips) {
    if(!names.has(trip.driverId)||(member.role==='driver'&&trip.driverId!==member.driver_id)) continue;
    const start=trip.start
      ?'DTSTART:'+new Date(week.date+'T'+trip.start+':00+08:00').toISOString().replace(/[-:]|\.\d{3}/g,'')
      :'DTSTART;VALUE=DATE:'+week.date.replaceAll('-','');
    lines.push('BEGIN:VEVENT','UID:'+encodeURIComponent(week.date+'-'+trip.id)+'@caleb-transport', 'DTSTAMP:'+stamp,
      start,'SUMMARY:'+escape(publicFeed?'加樂團契接送':trip.name+'｜'+names.get(trip.driverId)),
      'DESCRIPTION:'+escape(trip.start?'接送輪班':'接送輪班，時間待確認'),'END:VEVENT');
  }
  const encoder=new TextEncoder();
  // iCalendar 以 UTF-8 位元組為單位折行，避免截斷中文。
  return [...lines,'END:VCALENDAR'].map(line=>{
    let output='',bytes=0;
    for(const char of line) {
      const size=encoder.encode(char).length;
      if(bytes+size>75) {output+='\r\n ';bytes=1;}
      output+=char;bytes+=size;
    }
    return output;
  }).join('\r\n')+'\r\n';
}

function calendarFeed(request,state,subscriber) {
  return new Response(request.method==='HEAD'?null:shiftCalendar(state,subscriber),{headers:{
    ...headers,'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="caleb-shifts.ics"','X-Robots-Tag':'noindex'
  }});
}

// 直接交由 Google 處理登入與訂閱確認，沿用使用者的 Google 工作階段。
function googleCalendarResponse(feed) {
  const google=new URL('https://calendar.google.com/calendar/u/0/r');
  google.searchParams.set('cid',feed.replace(/^https:/,'webcal:'));
  return new Response(null,{status:303,headers:{...headers,'Location':google.href,'Referrer-Policy':'no-referrer'}});
}

const hdVideoKey='caleb-intro-720p-balanced-v2.mp4';
const previousHdVideoKey='caleb-intro-720p-v1.mp4';

// 將高畫質影片保存在物件儲存。上線時只接受一次有短效密鑰的原始影片上傳。
async function uploadSiteVideo(request,bucket) {
  if(!bucket) fail('影片儲存尚未就緒。',503);
  const length=Number(request.headers.get('content-length'));
  if(request.headers.get('content-type')!=='video/mp4'||!Number.isInteger(length)||length<12||length>48_000_000) fail('請上傳 48 MB 以下的 MP4。',415);
  if(await bucket.head(hdVideoKey)) fail('高畫質影片已上傳。',409);
  const buffer=await request.arrayBuffer();
  if(buffer.byteLength!==length||new TextDecoder().decode(buffer.slice(4,8))!=='ftyp') fail('影片格式有誤。');
  const object=await bucket.put(hdVideoKey,buffer,{httpMetadata:{contentType:'video/mp4'}});
  return json({size:object.size});
}

// 高畫質影片採串流回應。影片尚未匯入時，沿用原本可直接播放的版本。
async function serveHdVideo(request,bucket) {
  if(!bucket) return null;
  let key=hdVideoKey;
  let object=await bucket.head(key);
  if(!object){
    key=previousHdVideoKey;
    object=await bucket.head(key);
  }
  if(!object) return null;
  const length=object.size;
  const responseHeaders={...headers,'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':key===hdVideoKey?'public, max-age=3600':'no-store'};
  const range=request.headers.get('range');
  if(!range){
    responseHeaders['Content-Length']=String(length);
    if(request.method==='HEAD') return new Response(null,{headers:responseHeaders});
    const video=await bucket.get(key);
    return video?new Response(video.body,{headers:responseHeaders}):null;
  }
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  const start=match&&match[1]?Number(match[1]):match&&match[2]?Math.max(0,length-Number(match[2])):length;
  const end=match&&match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
  if(start>=length||end<start) return new Response(null,{status:416,headers:{...responseHeaders,'Content-Range':'bytes */'+length}});
  const size=end-start+1;
  Object.assign(responseHeaders,{'Content-Range':`bytes ${start}-${end}/${length}`,'Content-Length':String(size)});
  if(request.method==='HEAD') return new Response(null,{status:206,headers:responseHeaders});
  const video=await bucket.get(key,{range:{offset:start,length:size}});
  return video?new Response(video.body,{status:206,headers:responseHeaders}):null;
}

// 支援影片區段請求，讓手機播放器可播放、暫停及拖動時間軸。
function serveSiteAsset(request,type,data) {
  const responseHeaders={...headers,'Content-Type':type};
  const binary=/^(image|video)\//.test(type);
  const isVideo=type==='video/mp4';
  if(!isVideo) return new Response(request.method==='HEAD'?null:binary?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):data,{headers:responseHeaders});
  const length=Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0);
  const range=request.headers.get('range');
  Object.assign(responseHeaders,{'Accept-Ranges':'bytes','Content-Length':String(length),'Cache-Control':'public, max-age=3600'});
  if(!range) return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(data),c=>c.charCodeAt(0)),{headers:responseHeaders});
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  const start=match&&match[1]?Number(match[1]):match&&match[2]?Math.max(0,length-Number(match[2])):length;
  const end=match&&match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
  if(start>=length||end<start) return new Response(null,{status:416,headers:{...responseHeaders,'Content-Length':'0','Content-Range':'bytes */'+length}});
  const encodedStart=Math.floor(start/3)*4;
  const offset=start%3;
  const bytes=atob(data.slice(encodedStart,Math.ceil((end+1)/3)*4)).slice(offset,offset+end-start+1);
  Object.assign(responseHeaders,{'Content-Range':`bytes ${start}-${end}/${length}`,'Content-Length':String(end-start+1)});
  return new Response(request.method==='HEAD'?null:Uint8Array.from(bytes,c=>c.charCodeAt(0)),{status:206,headers:responseHeaders});
}

async function api(request,env,url) {
  const db=env.DB;
  if(!db) fail('網站資料庫尚未就緒。',503);
  const route=url.pathname;
  const method=request.method;
  if(method==='POST' && route==='/api/admin-login') {
    mutation(request);
    return adminLogin(request,env);
  }
  if(method==='POST' && route==='/api/admin-logout') {
    mutation(request);
    return adminLogout(request);
  }
  const auth=await adminIdentity(request,env)??identity(request);
  if(route==='/api/intro-video-upload'&&method==='PUT'){
    if(!env.INTRO_VIDEO_UPLOAD_KEY||request.headers.get('x-intro-upload-key')!==env.INTRO_VIDEO_UPLOAD_KEY) fail('沒有影片上傳權限。',403);
    return uploadSiteVideo(request,env.BUCKET);
  }
  const excelUpload=route==='/api/excel'&&method==='POST';
  // 首次遷移使用短效祕密，並經過 Sites 私人入口；有資料後即拒絕此方式。
  if(excelUpload&&!auth&&env.EXCEL_FIRST_IMPORT_KEY&&request.headers.get('x-excel-setup-key')===env.EXCEL_FIRST_IMPORT_KEY && !(await getState(db)).state.source?.mode) {
    return syncExcel(request,db,true);
  }
  if(route==='/api/line-webhook' && method==='POST') return handleLineWebhook(request,env);
  if(excelUpload && request.headers.get('origin')!==url.origin) fail('請從網站頁面重新操作。',403);
  if(!['GET','HEAD'].includes(method)&&!excelUpload) mutation(request);
  if(route==='/api/intake' && method==='POST') {
    const body=await readBody(request);
    const name=clean(body.name,60),phone=clean(body.phone,60),note=clean(body.note,400);
    if(!name || !phone || !['ride','driver'].includes(body.kind)) fail('請填寫姓名和聯絡電話。');
    if(body.website) return json({ok:true},201);
    await db.prepare('INSERT INTO intake(id,kind,name,phone,note,created_at) VALUES (?,?,?,?,?,?)')
      .bind(crypto.randomUUID(),body.kind,name,phone,note,new Date().toISOString()).run();
    return json({ok:true},201);
  }
  if(route==='/api/public-schedule'&&method==='GET') {
    return json(await publicSchedule(db));
  }
  if(route==='/api/public-workspace'&&method==='GET') {
    const {state}=await getState(db);
    const workspace=publicWorkspaceView(state);
    return json({state:workspace,member:{name:'訪客',role:'public'},
      calendars:env.TEAM_ACCESS_KEY?await calendarOptions(workspace.drivers,env.TEAM_ACCESS_KEY):[]});
  }
  if(route==='/api/team-state') {
    if(method!=='POST') fail('請從本週接送頁輸入手機號碼。',405);
    return unlockPickupList(request,env);
  }
  if(route==='/api/vehicle-checkin') {
    if(method!=='POST') fail('請從本週接送頁操作出車回報。',405);
    if(auth) {
      const signedMember=await findSiteMember(env,auth.email);
      if(!signedMember) fail('這個帳號尚未加入同工名單，請聯絡管理員。',403);
      return vehicleCheckin(request,env,signedMember);
    }
    return vehicleCheckin(request,env,null);
  }
  if(route==='/api/public-safety-guide'&&method==='GET') return json(publicSafetyGuide);
  const personalCalendar=/^\/api\/team-calendar\/([^/]+)\/([a-f0-9]{64})(\.ics|\/google)$/.exec(route);
  if(personalCalendar&&['GET','HEAD'].includes(method)) {
    const [,encodedId,token,suffix]=personalCalendar;
    const id=decodeURIComponent(encodedId);
    const signature=Uint8Array.from(token.match(/../g),value=>parseInt(value,16));
    const key=env.TEAM_ACCESS_KEY;
    if(!key||!await crypto.subtle.verify('HMAC',await calendarSigningKey(key),signature,calendarMessage(id))) fail('找不到輪班日曆。',404);
    const {state}=await getState(db);
    if(!state.drivers.some(d=>d.id===id&&!d.inactive)) fail('找不到輪班日曆。',404);
    if(suffix==='/google'&&method==='GET') return googleCalendarResponse(url.origin+route.replace(/\/google$/,'.ics'));
    if(suffix==='.ics') return calendarFeed(request,state,{role:'driver',driver_id:id});
  }
  const connectGoogle=route==='/api/shift-subscription/google'&&method==='GET';
  const publicCalendarRoute='/api/shift-calendar/public.ics';
  const publicFeed=url.origin+publicCalendarRoute;
  if(connectGoogle&&(!auth||url.searchParams.get('scope')==='public')) return googleCalendarResponse(publicFeed);
  const calendarToken=/^\/api\/shift-calendar\/([a-f0-9]{64})\.ics$/.exec(route)?.[1];
  if((calendarToken||route===publicCalendarRoute)&&['GET','HEAD'].includes(method)) {
    const subscriber=calendarToken
      ?await db.prepare('SELECT site_member.role,site_member.driver_id FROM shift_subscription JOIN site_member USING(email) WHERE token=?')
        .bind(calendarToken).first()
        ??await db.prepare("SELECT 'driver' AS role,shift_preview_subscription.driver_id FROM shift_preview_subscription JOIN site_member USING(email) WHERE token=? AND site_member.role='admin'")
          .bind(calendarToken).first()
      :{role:'public'};
    if(!subscriber) fail('找不到輪班日曆。',404);
    const {state}=await getState(db);
    return calendarFeed(request,state,subscriber);
  }
  if(!auth) fail('請先登入。',401);
  const member=await findSiteMember(env,auth.email);
  if(!member&&connectGoogle) return googleCalendarResponse(publicFeed);
  if(!member) fail('這個帳號尚未加入同工名單，請聯絡管理員。',403);
  const isAdmin=member.role==='admin';
  if(connectGoogle||(route==='/api/shift-subscription'&&method==='POST')) {
    const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    const driverId=isAdmin&&url.searchParams.get('driver');
    let subscription;
    // 管理員預覽的訂閱只包含該位現行司機的班表，並使用獨立網址。
    if(driverId) {
      const {state}=await getState(db);
      if(!state.drivers.some(driver=>driver.id===driverId&&!driver.inactive)) fail('找不到這位現行司機。',404);
      await db.prepare('INSERT OR IGNORE INTO shift_preview_subscription(email,driver_id,token) VALUES (?,?,?)').bind(auth.email,driverId,token).run();
      subscription=await db.prepare('SELECT token FROM shift_preview_subscription WHERE email=? AND driver_id=?').bind(auth.email,driverId).first();
    } else {
      await db.prepare('INSERT OR IGNORE INTO shift_subscription(email,token) VALUES (?,?)').bind(auth.email,token).run();
      subscription=await db.prepare('SELECT token FROM shift_subscription WHERE email=?').bind(auth.email).first();
    }
    const feed=url.origin+'/api/shift-calendar/'+subscription.token+'.ics';
    return connectGoogle?googleCalendarResponse(feed):json({url:feed});
  }
  if(route==='/api/safety-guide'&&method==='GET') return json(safetyGuide);
  if(route==='/api/safety-guide.pdf'&&['GET','HEAD'].includes(method)) {
    if(!assets.safetyPdf) fail('此環境未安裝內部訓練原檔。',404);
    const [type,base64]=assets.safetyPdf;
    const bytes=method==='HEAD'?null:Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{...headers,'Content-Type':type,'Content-Disposition':'inline; filename="CLC-driving-guide-2025-09-03.pdf"'}});
  }
  if(route==='/api/dispatch-roster' && method==='PUT' && isAdmin) return editDispatchRoster(request,db);
  if(route==='/api/sr-dispatch' && method==='POST' && isAdmin) return syncSrDispatch(request,db);
  if((route==='/api/excel-link' || excelUpload) && isAdmin) fail('福音車已改用 SR 與後台編輯。',410);
  if(route==='/api/state' && method==='GET') {
    const data=await getState(db);
    if(member.role==='driver') data.state=driverView(data.state,member.driver_id);
    if(env.TEAM_ACCESS_KEY) data.calendars=await calendarOptions(data.state.drivers,env.TEAM_ACCESS_KEY);
    if(isAdmin&&(env.TEAM_ACCESS_KEY||env.PAGES_SITE_URL)) {
      data.teamLink=env.PAGES_SITE_URL?new URL('?view=rides',env.PAGES_SITE_URL).href:url.origin+'/rides';
    }
    if(!isAdmin) data.state.drivers=data.state.drivers.map(({id,name})=>({id,name}));
    if(env.CALEB_PUBLIC_API_ORIGIN&&data.calendars) {
      data.calendars=data.calendars.map(item=>({...item,path:new URL(item.path,env.CALEB_PUBLIC_API_ORIGIN).href}));
    }
    return json({...data,logoutUrl:env.ACCESS_AUDIENCE?'/cdn-cgi/access/logout':undefined,
      member:{...memberView(member),loginProvider:env.GOOGLE_STAFF_ORIGIN?'google':auth.provider}});
  }
  if(route==='/api/state' && method==='PUT' && isAdmin) {
    if((await getState(db)).state.source) fail('請使用名單頁籤或同步 SR 班表。',403);
    const body=await readBody(request,800_000);
    return json(await saveState(db,body.revision,validateState(body.state)));
  }
  if(route==='/api/rides' && method==='PUT' && (isAdmin || member.role==='coordinator')) {
    const body=await readBody(request,180_000);
    const {state}=await getState(db);
    if(state.source?.mode!=='sr' && state.source) fail('請管理員先啟用後台接送資料。',403);
    const week=state.weeks.find(w=>w.date===body.date);
    if(!week||week.paused) fail('找不到可編輯的接送日期。',404);
    week.rides=body.rides;
    return json(await saveState(db,body.revision,state.source ? withDispatchSource(validateState(state,true),state.source) : validateState(state)));
  }
  if(route==='/api/actual' && method==='PUT' && (isAdmin || member.role==='driver')) {
    const body=await readBody(request);
    const {state}=await getState(db);
    const trip=state.weeks.find(w=>w.date===body.date&&!w.paused)?.trips.find(t=>t.id===body.trip);
    if(!trip || (!isAdmin && trip.driverId!==member.driver_id)) fail('找不到可回報的趟次。',404);
    trip.actualOut=count(body.actualOut,100,true);
    trip.actualBack=count(body.actualBack,100,true);
    return json(await saveState(db,body.revision,state));
  }
  if(route==='/api/members' && isAdmin) {
    if(method==='GET') {
      const {results}=await db.prepare('SELECT email,name,role,driver_id FROM site_member ORDER BY name').all();
      return json({members:results,self:auth.email});
    }
    if(method==='PUT') {
      const body=await readBody(request);
      const email=clean(body.email,160).toLowerCase(),name=clean(body.name,60),driver=clean(body.driver_id,50);
      if(!emailPattern.test(email)||!name||!roles.includes(body.role)) fail('請檢查帳號、姓名與角色。');
      if(email===auth.email && body.role!=='admin') fail('目前登入的管理員需保留管理權限。');
      if(body.role==='driver' && !(await getState(db)).state.drivers.some(d=>d.id===driver)) fail('請選擇已登錄的司機。');
      const driverId=body.role==='driver'?driver:'';
      await db.prepare('INSERT INTO site_member(email,name,role,driver_id) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role,driver_id=excluded.driver_id')
        .bind(email,name,body.role,driverId).run();
      return json({ok:true});
    }
    if(method==='DELETE') {
      const body=await readBody(request);
      const email=clean(body.email,160).toLowerCase();
      if(email===auth.email) fail('無法移除目前登入的管理帳號。');
      await db.prepare('DELETE FROM site_member WHERE email=?').bind(email).run();
      await db.prepare('DELETE FROM shift_subscription WHERE email=?').bind(email).run();
      return json({ok:true});
    }
  }
  if(route==='/api/intake' && isAdmin) {
    if(method==='GET') {
      const {results}=await db.prepare('SELECT * FROM intake ORDER BY created_at DESC LIMIT 200').all();
      return json({items:results});
    }
    if(method==='PATCH') {
      const body=await readBody(request);
      if(!['new','done'].includes(body.status)) fail('狀態有誤。');
      await db.prepare('UPDATE intake SET status=? WHERE id=?').bind(body.status,clean(body.id,50)).run();
      return json({ok:true});
    }
  }
  if(['/api/dispatch-roster','/api/sr-dispatch','/api/excel-link','/api/excel','/api/state','/api/rides','/api/actual','/api/members','/api/intake'].includes(route)) fail('你的帳號沒有此操作權限。',403);
  fail('找不到此頁面。',404);
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    try {
      if(['/admin-login','/google-login'].includes(url.pathname) && request.method==='GET') return adminLoginPage();
      if(url.pathname.startsWith('/api/')) return await api(request,env,url);
      const asset=assets[url.pathname]??(request.method==='GET'&&!url.pathname.includes('.')?assets['/']:null);
      if(!asset||!['GET','HEAD'].includes(request.method)) return new Response('找不到此頁面。',{status:404,headers});
      if(url.pathname==='/caleb-intro.mp4'){
        const hd=await serveHdVideo(request,env.BUCKET);
        if(hd) return hd;
      }
      const [type,data]=asset;
      return serveSiteAsset(request,type,data);
    } catch(error) {
      if(!error.status) console.error('Transport request failed:',error.message);
      return json({error:error.status?error.message:'系統暫時無法完成操作，請稍後再試。'},error.status??500);
    }
  }
};
