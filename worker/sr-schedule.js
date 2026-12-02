// SR keeps the quarter metadata and the shuttle column in separate documents.
const srDocuments = 'https://firestore.googleapis.com/v1/projects/clc-sr-portal/databases/(default)/documents/clc_sr_roster_quarters/';
const srQuarterPattern = /^20\d{2}-Q[1-4]$/;

function firestoreValue(value) {
  if (value.stringValue !== undefined) return value.stringValue;
  if (value.arrayValue) return (value.arrayValue.values || []).map(firestoreValue);
  if (value.mapValue) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k,v]) => [k,firestoreValue(v)]));
  return null;
}

async function srDocument(path, fields) {
  const url = new URL(path, srDocuments);
  for (const field of fields) url.searchParams.append('mask.fieldPaths', field);
  let response;
  try { response = await fetch(url, {signal:AbortSignal.timeout(7000), redirect:'error'}); }
  catch { fail('暫時無法連線到 SR 服事表，請稍後重試。',502); }
  if (response.status === 404) return null;
  if (!response.ok) fail('SR 服事表目前無法讀取。',502);
  const data = await response.json().catch(() => null);
  if (!data?.fields) fail('SR 服事表的資料格式有誤。',502);
  return firestoreValue({mapValue:{fields:data.fields}});
}

function srWeekDate(value, quarter) {
  const short = typeof value === 'string' && value.match(/^(\d{1,2})月(\d{1,2})日$/);
  const date = checkedDate(short ? quarter.slice(0,4)+'-'+short[1].padStart(2,'0')+'-'+short[2].padStart(2,'0') : value);
  if (date.slice(0,4) !== quarter.slice(0,4) || Math.ceil(Number(date.slice(5,7))/3) !== Number(quarter.at(-1))) {
    fail('SR 班表中有不屬於所選季度的日期。',422);
  }
  return date;
}

const srName = value => value.normalize('NFKC').replace(/\s*[A-Z0-9]{2,4}-[A-Z0-9]{2,4}\s*$/i,'').replace(/\s+/g,'');
const srOrdinal = ['一','二','三','四','五','六','七','八','九'];
const srTripIndex = id => {
  const match = id.match(/第([一二三四五六七八九\d]+)趟$/);
  return match ? (Number(match[1]) || srOrdinal.indexOf(match[1])+1) : 0;
};

async function readSrQuarter(quarter) {
  if (!srQuarterPattern.test(quarter)) fail('請選擇有效的季度，例如 2027-Q1。');
  const [core, part] = await Promise.all([
    srDocument(quarter,['versionStatus','weeks','calendar']),
    srDocument(quarter+'/parts/shuttle',['byWeek'])
  ]);
  if (!core) fail('SR 尚未儲存這一季的服事表。',404);
  if (core.versionStatus !== '確認版') fail('SR '+quarter+' 目前尚未標為「確認版」，已保留現有班表。',409);
  if (!Array.isArray(core.weeks) || !core.weeks.length || core.weeks.length > 20) fail('SR 沒有可同步的日期。',422);
  const pauses = new Set((Array.isArray(core.calendar)?core.calendar:[]).filter(item=>item?.type==='pause')
    .map(item=>srWeekDate(item.date,quarter)));
  const weeks = core.weeks.map(w=>{
    const cell=part?.byWeek?.[w.id];
    const names=cell?.v ?? w.shuttle;
    const vehicles=cell?.shuttleCars ?? w.shuttleCars;
    if (!Array.isArray(names) || !Array.isArray(vehicles) || names.length > 9 || vehicles.length > 9 ||
      [...names,...vehicles].some(value=>typeof value!=='string')) fail('SR 的接送欄位格式有誤。',422);
    const date=srWeekDate(w.date,quarter);
    return {date,paused:pauses.has(date),vehicles:vehicles.map((label,index)=>({label:label.trim(),name:(names[index]||'').trim()})),
      unlabelledDrivers:names.slice(vehicles.length).filter(value=>value.trim()).length};
  });
  unique(weeks,'date');
  for(const date of pauses) if(!weeks.some(w=>w.date===date)) weeks.push({date,paused:true,vehicles:[],unlabelledDrivers:0});
  return weeks.sort((a,b)=>a.date.localeCompare(b.date));
}

function mergeSrQuarter(state, srWeeks) {
  const changes=[], issues=[];
  const weeks=new Map(state.weeks.map(w=>[w.date,w]));
  const templates=new Map();
  for (const w of [...state.weeks].sort((a,b)=>a.date.localeCompare(b.date))) {
    for (const t of w.trips) {
      if (/^(church|private)-/.test(t.id)) {
        templates.set(t.id,{...t,start:t.start||templates.get(t.id)?.start||'',actualOut:null,actualBack:null});
      }
    }
  }
  for (const row of srWeeks) {
    const old=weeks.get(row.date);
    const assigned=new Map();
    if (!row.paused && row.unlabelledDrivers) issues.push(row.date+' 有司機缺少車輛欄位。');
    for (const {label,name} of row.paused?[]:row.vehicles) {
      if (!label && !name) continue;
      const privateMatch=label.normalize('NFKC').match(/^自用車\s*[-–－]?\s*(\d+)$/);
      const church=/^教會車/.test(label);
      const index=privateMatch?Number(privateMatch[1]):0;
      const vehicleKey=church?'church':(index>=1 && index<=9?'private-'+index:'');
      if (!vehicleKey) {
        if (name) issues.push(row.date+' 的「'+label+'」無法對應車輛。');
        continue;
      }
      if (assigned.has(vehicleKey)) {
        issues.push(row.date+' 有重複的 '+label+'。');
        continue;
      }
      const matches=name?state.drivers.filter(d=>!d.inactive && srName(d.name)===srName(name)):[];
      if (name && matches.length!==1) issues.push(row.date+' 的「'+name+'」請先在司機名單核對。');
      assigned.set(vehicleKey,{vehicle:label,driverId:matches.length===1?matches[0].id:''});
    }
    const trips=(old?.trips||[]).map(t=>({...t}));
    if (!row.paused) {
      for (const [key, assignment] of assigned) {
        if (!assignment.driverId) continue;
        const candidates=[...templates.values()].filter(t=>key==='church'?t.id.startsWith('church-'):
          t.id.startsWith('private-')&&srTripIndex(t.id)===Number(key.slice(8)));
        if (!candidates.length) {
          const ordinal=key==='church'?'一':srOrdinal[Number(key.slice(8))-1];
          candidates.push({id:(key==='church'?'church':'private')+'-第'+ordinal+'趟',
            name:(key==='church'?'教會車':'自用車')+' 第'+ordinal+'趟',start:'',capacity:0,actualOut:null,actualBack:null});
        }
        for (const t of candidates) if (!trips.some(item=>item.id===t.id)) trips.push({...t,...assignment});
      }
      for (const trip of trips) {
        const key=trip.id.startsWith('church-')?'church':trip.id.startsWith('private-')?'private-'+srTripIndex(trip.id):'';
        if (!key) continue;
        const next=assigned.get(key);
        if (next) trip.vehicle=next.vehicle;
        trip.driverId=next?.driverId||'';
      }
    }
    const week={...{date:row.date,returnTime:'',group:null,memo:'',rides:[]},...old,trips,paused:row.paused};
    weeks.set(row.date,week);
    changes.push({date:row.date,paused:row.paused,trips:row.paused?[]:trips.map(({id,name,vehicle,driverId})=>({id,name,vehicle,driverId}))});
  }
  return {state:{...state,weeks:[...weeks.values()].sort((a,b)=>a.date.localeCompare(b.date))},changes,issues};
}
