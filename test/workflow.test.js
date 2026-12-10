import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import standalone from '../worker/standalone.js';
import {localDatabase} from '../scripts/sqlite.mjs';

test('staff sign-in accepts members added in the website and revokes access on removal',async()=>{
  const origin='https://staff.example.test';
  const owner='owner@example.test';
  const added='new-admin@church.example.test';
  const DB=localDatabase();
  const env={DB,ACCESS_AUDIENCE:'staff-app',BOOTSTRAP_OWNER:owner};
  const access=(email,aud=env.ACCESS_AUDIENCE)=>({access:{aud,getIdentity:async()=>({email})}});
  const request=(path,email,options,ctx=access(email))=>standalone.fetch(new Request(origin+path,options),env,ctx);
  const mutate=(method,body)=>({method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await request('/admin-login',added)).status,403);
  assert.equal((await request('/api/state',added)).status,403);
  const add=await request('/api/members',owner,mutate('PUT',{email:added,name:'測試管理員',role:'admin',driver_id:''}));
  assert.equal(add.status,200);
  const login=await request('/admin-login',added.toUpperCase());
  assert.equal(login.status,302);
  assert.equal(login.headers.get('Location'),origin+'/rides');
  assert.equal((await request('/rides',added)).status,200);
  assert.equal((await request('/api/state',added,undefined,access(added,'another-app'))).status,403);
  const state=await (await request('/api/state',added)).json();
  assert.equal(state.member.role,'admin');
  assert.equal(state.state.weeks[0].trips.length,3);
  assert.equal((await request('/api/members',added)).status,200);
  assert.equal((await request('/api/members',owner,mutate('DELETE',{email:added}))).status,200);
  assert.equal((await request('/rides',added)).status,403);
  assert.equal((await request('/api/state',added)).status,403);
});

test('guest pickup details require a current driver phone number',async()=>{
  const DB=localDatabase();
  const origin='http://localhost:3000';
  const env={DB,TEAM_ACCESS_KEY:'test-calendar-key'};
  const api=(path,options)=>worker.fetch(new Request(origin+path,options),env);
  const verify=phone=>api('/api/team-state',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({phone})});
  const today=new Date(Date.now()+8*3600_000).toISOString().slice(0,10);
  const previous=new Date(Date.parse(today)-7*86400_000).toISOString().slice(0,10);
  const trip={id:'t1',name:'測試趟次',driverId:'d1',start:'08:30',vehicle:'測試車',capacity:8};
  const planned={personId:'pickup',status:'confirmed',outTrip:'t1',outCount:2,outCompanions:1,
    outCompanion:'測試隨行',backTrip:'t1',backCount:2,time:'08:35',pickup:'測試上車點',dropoff:'測試下車點'};
  const state={
    source:{latestDate:today},
    weeks:[
      {date:today,trips:[trip],rides:[planned,{...planned,personId:'return',outTrip:''},
        {...planned,personId:'pending',status:'pending'}]},
      {date:previous,trips:[trip],rides:[{...planned,personId:'previous'}]}
    ],
    drivers:[{id:'d1',name:'測試司機',phone:'0912-345-678'},
      {id:'d2',name:'停用司機',phone:'0922-345-678',inactive:true}],
    people:[{id:'pickup',name:'測試乘客',phone:'0933-345-678',home:'測試住家',note:'測試內部備註'},
      ...['return','pending','previous'].map(id=>({id,name:id}))]
  };
  await DB.prepare('INSERT INTO transport_state (id,payload) VALUES (1,?)').bind(JSON.stringify(state)).run();
  const publicResponse=await api('/api/public-workspace');
  const publicData=await publicResponse.json();
  assert.equal(publicResponse.status,200);
  assert.deepEqual(publicData.state.people,[]);
  assert.deepEqual(publicData.state.weeks.map(week=>week.rides),[[],[]]);
  assert.deepEqual(publicData.state.weeks[0].tripCounts,[{id:'t1',stops:1,out:2,back:4}]);
  assert.deepEqual(publicData.state.drivers,[{id:'d1',name:'測試司機'}]);
  assert.equal((await api('/api/team-state')).status,405);
  assert.equal((await verify('02-1234-5678')).status,400);
  assert.equal((await verify('0922345678')).status,403);
  assert.equal((await verify('0933345678')).status,403);
  const unlocked=await verify('+886 912-345-678');
  assert.equal(unlocked.status,200);
  assert.equal(unlocked.headers.get('cache-control'),'no-store');
  const roster=await unlocked.json();
  assert.equal(roster.date,today);
  assert.deepEqual(roster.people,[{id:'pickup',name:'測試乘客',phone:'0933-345-678',home:'測試住家'}]);
  assert.deepEqual(roster.rides,[{
    personId:'pickup',status:'confirmed',outTrip:'t1',outCount:2,outCompanions:1,outCompanion:'測試隨行',
    time:'08:35',pickup:'測試上車點'
  }]);
  for(let attempt=0;attempt<5;attempt++) assert.equal((await verify('0900000000')).status,403);
  assert.equal((await verify('0912345678')).status,429);
});

test('weekly workflow uses persisted edits and enforces driver and coordinator access',async()=>{
  const DB=localDatabase();
  const owner='edison@example.test', coord='coord@example.test', driver='driver@example.test';
  const origin='http://localhost:3000';
  const api=async(path,{email=owner,method='GET',body,from=origin}={})=>{
    const headers={};
    if(email) Object.assign(headers,{'oai-authenticated-user-id':'user-'+email,'oai-authenticated-user-email':email});
    if(body) Object.assign(headers,{'Content-Type':'application/json',Origin:from});
    const response=await worker.fetch(new Request(origin+path,{method,headers,body:body?JSON.stringify(body):undefined}),{DB,BOOTSTRAP_OWNER:owner});
    return [response.status,await response.json()];
  };
  assert.equal((await api('/api/state',{email:''}))[0],401);
  assert.equal((await api('/api/state',{email:driver}))[0],403);
  const [status,initial]=await api('/api/state');
  assert.equal(status,200);
  assert.equal(initial.member.role,'admin');
  assert.equal(initial.state.weeks[0].trips.length,3);
  assert.equal((await api('/api/members',{method:'PUT',body:{email:driver,name:'司機',role:'driver',driver_id:'d2'}}))[0],200);
  assert.equal((await api('/api/members',{method:'PUT',body:{email:coord,name:'同工',role:'coordinator',driver_id:''}}))[0],200);
  const [driverStatus,driverData]=await api('/api/state',{email:driver});
  assert.equal(driverStatus,200);
  assert.deepEqual(driverData.state.weeks[0].trips.map(t=>t.id),['t3']);
  assert.equal(driverData.state.people.some(p=>p.id==='p1'),false);
  assert.equal((await api('/api/members',{email:driver}))[0],403);
  assert.equal((await api('/api/state',{email:coord,method:'PUT',body:initial}))[0],403);
  const w=initial.state.weeks[0];
  const rides=w.rides.map(r=>r.personId==='p1'?{...r,status:'absent'}:r);
  const edit={revision:0,date:w.date,rides};
  assert.equal((await api('/api/rides',{email:coord,method:'PUT',body:edit,from:'https://outside.example'}))[0],403);
  assert.equal((await api('/api/rides',{email:coord,method:'PUT',body:edit}))[0],200);
  assert.equal((await api('/api/rides',{email:coord,method:'PUT',body:edit}))[0],409);
  const actual={revision:1,date:w.date,trip:'t1',actualOut:4,actualBack:3};
  assert.equal((await api('/api/actual',{email:driver,method:'PUT',body:actual}))[0],404);
  assert.equal((await api('/api/actual',{email:driver,method:'PUT',body:{...actual,trip:'t3'}}))[0],200);
  const [,result]=await api('/api/state');
  assert.equal(result.state.weeks[0].rides.find(r=>r.personId==='p1').status,'absent');
  assert.equal(result.state.weeks[0].trips.find(t=>t.id==='t3').actualOut,4);
  assert.equal((await api('/api/intake',{email:'',method:'POST',body:{name:'試用者',phone:'000',note:'測試',kind:'ride'}}))[0],201);
  const [,intake]=await api('/api/intake');
  assert.equal(intake.items.length,1);
  assert.equal((await api('/api/intake',{email:coord}))[0],403);
  assert.equal((await api('/api/intake',{method:'PATCH',body:{id:intake.items[0].id,status:'done'}}))[0],200);
  assert.equal((await api('/api/intake'))[1].items[0].status,'done');
});

test('public API only permits the website and named SR portal origins', async () => {
  const env = {PAGES_ORIGIN: 'https://edisonliu-code.github.io'};
  const preflight = origin => standalone.fetch(new Request('https://api.example.test/api/team-state', {
    method: 'OPTIONS', headers: {Origin: origin, 'Access-Control-Request-Method': 'POST'}
  }), env);
  for (const origin of [env.PAGES_ORIGIN, 'https://clc-dx04.pages.dev', 'https://clc-sr-portal.pages.dev']) {
    const response = await preflight(origin);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'self'/);
    assert.equal(response.headers.has('X-Frame-Options'), false);
  }
  const rejected = await preflight('https://outside.example.test');
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.has('Access-Control-Allow-Origin'), false);
});

test('dispatch uses SR for drivers and keeps local riders, historical attendance and confirmations',async t=>{
  const DB=localDatabase();
  const origin='https://staff.example.test';
  const admin='dispatch@example.test';
  const env={DB,BOOTSTRAP_OWNER:admin};
  const call=async(path,method='GET',body,member=admin)=>worker.fetch(new Request(origin+path,{
    method, headers:{Origin:origin,'Content-Type':'application/json','oai-authenticated-user-email':member,'oai-authenticated-user-id':member},
    body:body===undefined?undefined:JSON.stringify(body)
  }),env);
  const initial=await (await call('/api/state')).json();
  const original=initial.state.weeks[0];
  const first=original.rides[0];
  const update={list:'people',revision:initial.revision,rows:[{id:'p1',home:'新地址',group:'惠玲小組',defaultTrip:'church-第一趟'}],
    rides:[{date:original.date,rows:[{...first,pickup:'本週臨時地址'}]}]};
  assert.equal((await call('/api/dispatch-roster','PUT',update,'missing@example.test')).status,403);
  assert.equal((await call('/api/dispatch-roster','PUT',update)).status,200);
  assert.equal((await call('/api/dispatch-roster','PUT',update)).status,409);
  const after=await (await call('/api/state')).json();
  assert.equal(after.state.people[0].home,'新地址');
  assert.equal(after.state.people[0].group,'惠玲小組');
  assert.equal(after.state.weeks[0].rides[0].pickup,'本週臨時地址');
  assert.equal(after.state.weeks[0].rides[1].status,original.rides[1].status);

  const pack=value=>typeof value==='string'?{stringValue:value}:Array.isArray(value)?{arrayValue:{values:value.map(pack)}}:
    {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,value])=>[key,pack(value)]))}};
  let status='初稿', driver='沒有這位司機';
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).hostname,'firestore.googleapis.com');
    const payload=String(url).includes('/parts/shuttle')?
      {byWeek:{w1:{v:[driver,'立恩'],shuttleCars:['教會車','自用車-1']}}}:
      {versionStatus:status,weeks:[{date:'1月7日',id:'w1'},{date:'1月14日',id:'w2',shuttle:[],shuttleCars:[]}],
        calendar:[{type:'pause',date:'2027-01-14'}]};
    return Response.json({fields:pack(payload).mapValue.fields});
  });
  const preview=()=>call('/api/sr-dispatch','POST',{quarter:'2027-Q1',action:'preview'});
  assert.equal((await preview()).status,409);
  status='確認版';
  let content=await (await preview()).json();
  assert.equal(content.issues.length,1);
  driver='恩信';
  content=await (await preview()).json();
  assert.equal(content.issues.length,0);
  assert.equal(content.changes[0].trips[0].driverId,'d1');
  assert.equal(content.changes[1].paused,true);
  const apply=(previewToken=content.previewToken)=>call('/api/sr-dispatch','POST',
    {quarter:'2027-Q1',action:'apply',previewToken,revision:content.revision});
  assert.equal((await apply('stale')).status,409);
  assert.equal((await apply()).status,200);
  const next=await (await call('/api/state')).json();
  assert.equal(next.state.people[0].home,'新地址');
  assert.equal(next.state.weeks.find(w=>w.date===original.date).rides[0].pickup,'本週臨時地址');
  assert.equal(next.state.weeks.find(w=>w.date==='2027-01-07').trips.length,2);
  assert.equal(next.state.weeks.find(w=>w.date==='2027-01-14').paused,true);
  assert.equal(next.state.source.quarter,'2027-Q1');
});

test('roster worksheet renders all personal profile fields before attendance date columns',async()=>{
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  assert.match(source,/const allPeopleFields=\[\.\.\.peopleFields,\.\.\.extraPeopleFields\];/);
  assert.match(source,/table==='people'\?cells\(allPeopleFields\)\+datesCells(\+totalCell)?:cells\(driverFields\)/);
  assert.match(source,/const headings=worksheetFields\(allPeopleFields\)\+dates\.map\(/);
  assert.match(source,/if\(p\.inactive\)\s*\{\s*inactivePeople\.push\(entry\);\s*continue;\s*\}/);
  assert.match(source,/worksheetGrid\('people',headings,sections\+inactiveSection,dates\.length>0(,weekTotals)?\)/);
  assert.match(source,/const orderedDrivers=\[\s*\.\.\.data\.state\.drivers\.filter\(row=>!row\.inactive\),\s*\.\.\.data\.state\.drivers\.filter\(row=>row\.inactive\)\s*\];/);
});

test('phone-unlocked driver can confirm vehicle departure and return once per vehicle with LINE group push',async t=>{
  const DB=localDatabase();
  const origin='http://localhost:3000';
  const admin='admin@example.test';
  const today=new Date(Date.now()+8*3600_000).toISOString().slice(0,10);
  const state={
    source:{latestDate:today,mode:'sr'},
    weeks:[{
      date:today,paused:false,returnTime:'13:20',group:true,memo:'',
      trips:[
        {id:'church-第一趟',name:'教會車 第一趟',driverId:'d1',start:'08:50',vehicle:'教會 AWF-7019',capacity:8,actualOut:null,actualBack:null},
        {id:'church-第二趟',name:'教會車 第二趟',driverId:'d1',start:'09:30',vehicle:'教會 AWF-7019',capacity:8,actualOut:null,actualBack:null},
        {id:'private-第一趟',name:'自用車 第一趟',driverId:'d2',start:'09:30',vehicle:'自用車-1',capacity:4,actualOut:null,actualBack:null}
      ],
      rides:[]
    }],
    drivers:[
      {id:'d1',name:'恩信',phone:'0912-345-678'},
      {id:'d2',name:'立恩',phone:'0912-999-888'}
    ],
    people:[]
  };
  await DB.prepare('INSERT INTO transport_state (id,payload) VALUES (1,?)').bind(JSON.stringify(state)).run();
  const pushes=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(String(url),'https://api.line.me/v2/bot/message/push');
    assert.equal(options.headers.Authorization,'Bearer test-line-token');
    pushes.push(JSON.parse(options.body));
    return Response.json({});
  });
  const env={DB,BOOTSTRAP_OWNER:admin,TEAM_ACCESS_KEY:'test-key',LINE_CHANNEL_ACCESS_TOKEN:'test-line-token',LINE_GROUP_ID:'Cgroup123'};
  const post=(body,asAdmin=false)=>worker.fetch(new Request(origin+'/api/vehicle-checkin',{
    method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',...(asAdmin?{'oai-authenticated-user-id':'u1','oai-authenticated-user-email':admin}:{})},
    body:JSON.stringify(body)
  }),env);

  // Invalid phone rejected, return before depart rejected, non-admin reset rejected
  assert.equal((await post({phone:'0900000000',vehicleKey:'church',step:'depart'})).status,403);
  assert.equal((await post({phone:'0912345678',vehicleKey:'church',step:'return'})).status,400);
  assert.equal((await post({phone:'0912345678',vehicleKey:'church',step:'reset'})).status,403);

  // Depart succeeds and pushes once to LINE group
  const depRes=await post({phone:'0912-345-678',vehicleKey:'church',step:'depart'});
  assert.equal(depRes.status,200);
  const depBody=await depRes.json();
  assert.equal(depBody.line.sent,true);
  assert.ok(depBody.checkins.church.departedAt);
  assert.equal(pushes.length,1);
  assert.equal(pushes[0].to,'Cgroup123');
  assert.match(pushes[0].messages[0].text,/已出車[\s\S]*教會 AWF-7019[\s\S]*恩信/);

  // Duplicate depart does not push again
  const dupRes=await post({phone:'0912345678',vehicleKey:'church',step:'depart'});
  assert.equal((await dupRes.json()).alreadyRecorded,true);
  assert.equal(pushes.length,1);

  // Return succeeds and pushes second message to LINE group
  const retRes=await post({phone:'0912345678',vehicleKey:'church',step:'return'});
  assert.equal(retRes.status,200);
  const retBody=await retRes.json();
  assert.equal(retBody.line.sent,true);
  assert.ok(retBody.checkins.church.returnedAt);
  assert.equal(pushes.length,2);
  assert.match(pushes[1].messages[0].text,/回程已送完[\s\S]*教會 AWF-7019/);

  // Public workspace reflects live check-in status
  const pub=await (await worker.fetch(new Request(origin+'/api/public-workspace'),env)).json();
  assert.ok(pub.state.weeks[0].checkins.church.departedAt);
  assert.ok(pub.state.weeks[0].checkins.church.returnedAt);

  // Admin can reset status
  const resetRes=await post({date:today,vehicleKey:'church',step:'reset'},true);
  assert.equal(resetRes.status,200);
  assert.deepEqual((await resetRes.json()).checkins,{});
});

test('LINE webhook verifies HMAC signature, binds new group via #綁定福音車, and routes pushes there',async t=>{
  const {createHmac}=await import('node:crypto');
  const DB=localDatabase();
  const origin='https://api.example.test';
  const today=new Date(Date.now()+8*3600_000).toISOString().slice(0,10);
  const state={
    source:{latestDate:today,mode:'sr'},
    weeks:[{
      date:today,paused:false,returnTime:'13:20',group:true,memo:'',
      trips:[{id:'church-第一趟',name:'教會車 第一趟',driverId:'d1',start:'08:50',vehicle:'教會 AWF-7019',capacity:8,actualOut:null,actualBack:null}],
      rides:[]
    }],
    drivers:[{id:'d1',name:'恩信',phone:'0912-345-678'}],
    people:[]
  };
  await DB.prepare('INSERT INTO transport_state (id,payload) VALUES (1,?)').bind(JSON.stringify(state)).run();
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url:String(url),body:JSON.parse(options.body)});
    return Response.json({});
  });
  const secret='test-channel-secret';
  const env={
    DB,PAGES_ORIGIN:'https://edisonliu-code.github.io',TEAM_ACCESS_KEY:'test-key',
    LINE_CHANNEL_SECRET:secret,LINE_CHANNEL_ACCESS_TOKEN:'test-token',LINE_GROUP_ID:'Coldgroup000000000000000000000000'
  };
  const sendWebhook=(payload,overrideSig)=>{
    const raw=JSON.stringify(payload);
    const sig=overrideSig??createHmac('sha256',secret).update(raw).digest('base64');
    return standalone.fetch(new Request(origin+'/api/line-webhook',{
      method:'POST',headers:{'Content-Type':'application/json','x-line-signature':sig},body:raw
    }),env);
  };

  // Invalid signature rejected
  assert.equal((await sendWebhook({events:[]},'bad-sig')).status,403);
  // Valid empty Verify ping succeeds
  assert.equal((await sendWebhook({events:[]})).status,200);

  // Group message with full-width ＃綁定福音車 binds new group and replies
  const newGroup='C1234567890abcdef1234567890abcdef';
  const bindRes=await sendWebhook({events:[{
    type:'message',replyToken:'reply-tok-1',
    source:{type:'group',groupId:newGroup},
    message:{type:'text',text:' ＃綁定福音車 '}
  }]});
  assert.equal(bindRes.status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://api.line.me/v2/bot/message/reply');
  assert.equal(calls[0].body.replyToken,'reply-tok-1');
  assert.match(calls[0].body.messages[0].text,/已將此群組設為/);

  // Subsequent vehicle check-in pushes to the newly bound group (not the old env fallback)
  const depRes=await standalone.fetch(new Request(origin+'/api/vehicle-checkin',{
    method:'POST',
    headers:{Origin:env.PAGES_ORIGIN,'Content-Type':'application/json'},
    body:JSON.stringify({phone:'0912345678',vehicleKey:'church',step:'depart'})
  }),env);
  assert.equal(depRes.status,200);
  assert.equal(calls.length,2);
  assert.equal(calls[1].url,'https://api.line.me/v2/bot/message/push');
  assert.equal(calls[1].body.to,newGroup);
});

test('dispatch-roster supports deleting elders and drivers cleanly',async()=>{
  const DB=localDatabase();
  const origin='https://staff.example.test';
  const admin='admin@example.test';
  const env={DB,BOOTSTRAP_OWNER:admin};
  const call=(path,method='GET',body)=>worker.fetch(new Request(origin+path,{
    method,
    headers:{'oai-authenticated-user-email':admin,'oai-authenticated-user-id':admin,Origin:origin,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined
  }),env);
  const initial=await (await call('/api/state','GET')).json();
  const targetPerson=initial.state.people[0];
  const targetDriver=initial.state.drivers[0];
  assert.ok(targetPerson&&targetDriver);

  const delPersonRes=await call('/api/dispatch-roster','PUT',{
    list:'people',revision:initial.revision,rows:[],deleteIds:[targetPerson.id],rides:[]
  });
  assert.equal(delPersonRes.status,200);
  const afterPerson=await (await call('/api/state','GET')).json();
  assert.equal(afterPerson.state.people.some(p=>p.id===targetPerson.id),false);
  assert.equal(afterPerson.state.weeks.some(w=>w.rides.some(r=>r.personId===targetPerson.id)),false);

  const delDriverRes=await call('/api/dispatch-roster','PUT',{
    list:'drivers',revision:afterPerson.revision,rows:[],deleteIds:[targetDriver.id]
  });
  assert.equal(delDriverRes.status,200);
  const afterDriver=await (await call('/api/state','GET')).json();
  assert.equal(afterDriver.state.drivers.some(d=>d.id===targetDriver.id),false);
  assert.equal(afterDriver.state.weeks.some(w=>w.trips.some(t=>t.driverId===targetDriver.id)),false);
});
