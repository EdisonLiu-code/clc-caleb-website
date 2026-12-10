function withDispatchSource(state, extra={}) {
  const {cloudUrl, ...source}={...state.source,...extra};
  return {...state,source:{...source,mode:'sr',
    latestDate:state.weeks.filter(w=>!w.paused&&w.rides.some(r=>r.status!=='pending')).map(w=>w.date).sort().at(-1)||''}};
}

async function editDispatchRoster(request, db) {
  const body=await readBody(request,800_000);
  const {state}=await getState(db);
  if (!['people','drivers'].includes(body.list) || !Array.isArray(body.rows) || body.rows.some(row=>!row||typeof row.id!=='string')) fail('名單資料格式有誤。');
  const deleteIds=Array.isArray(body.deleteIds)?body.deleteIds:[];
  if (deleteIds.length>100 || deleteIds.some(id=>typeof id!=='string'||!id.trim())) fail('刪除資料格式有誤。');
  unique(body.rows,'id');
  const existing=new Map(state[body.list].map(row=>[row.id,row]));
  for (const row of body.rows) {
    existing.set(row.id,{...existing.get(row.id),...row});
  }
  const removed=new Set(deleteIds);
  for (const id of removed) existing.delete(id);
  state[body.list]=[...existing.values()];
  if (removed.size) {
    for (const week of state.weeks) {
      if (body.list==='people') week.rides=week.rides.filter(r=>!removed.has(r.personId));
      else for (const trip of week.trips) if (removed.has(trip.driverId)) trip.driverId='';
    }
  }
  if (body.list==='people') {
    const rideChanges=Array.isArray(body.rides)?body.rides:[];
    if (rideChanges.length>100 || rideChanges.some(change=>!change||!Array.isArray(change.rows)||change.rows.some(row=>!row||typeof row.personId!=='string'))) fail('搭乘資料格式有誤。');
    unique(rideChanges,'date');
    for (const change of rideChanges) {
      const week=state.weeks.find(w=>w.date===change.date);
      if (!week || week.paused) fail('找不到可編輯的接送日期。',422);
      unique(change.rows,'personId');
      const rides=new Map(week.rides.map(r=>[r.personId,r]));
      for (const row of change.rows) {
        if (!removed.has(row.personId)) rides.set(row.personId,{...rides.get(row.personId),...row});
      }
      week.rides=[...rides.values()];
    }
  }
  normalizeChurchSecondTrips(state);
  return json(await saveState(db,body.revision,withDispatchSource(validateState(state,true),state.source)));
}

async function syncSrDispatch(request, db) {
  const body=await readBody(request);
  const {state,revision}=await getState(db);
  const weeks=await readSrQuarter(body.quarter);
  const {state:merged,changes,issues}=mergeSrQuarter(state,weeks);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(weeks)));
  const previewToken=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  if (body.action==='preview') return json({revision,previewToken,changes,issues});
  if (body.action!=='apply' || body.revision!==revision || body.previewToken!==previewToken) fail('SR 或福音車資料已更新，請重新預覽。',409);
  if (issues.length) fail('請先處理預覽列出的班表問題。',422);
  const validated=withDispatchSource(validateState(merged,true),{...state.source,quarter:body.quarter,syncedAt:new Date().toISOString()});
  return json({...await saveState(db,revision,validated),weeks:changes.length});
}
