// 福音車網站畫面與操作。SR 提供輪班，後台維護名單與搭乘確認。
const icons={
  van:'<path d="M3 17V7a2 2 0 0 1 2-2h10l5 5v7M3 17h2m4 0h6m4 0h2M3 11h17m-6-6v6"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  home:'<path d="M3 10 12 3l9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 5h2m2 0h2"/>',
  shield:'<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10z"/><path d="m9 12 2 2 4-4"/>',
  people:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-11a4 4 0 0 1 0 8"/><circle cx="9" cy="8" r="4"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
  edit:'<path d="m14 5 5 5m-9 9-5 1 1-5L17 4a2 2 0 0 1 3 3z"/>',
  box:'<path d="M4 4h16v16H4zM8 4v5h8V4M9 15h6"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M13 5h6v6m0-6-9 9m7-1v6H5V7h6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2"/>',
  book:'<path d="M12 7c-2.6-2-5.5-2.6-9-2v13c3.5-.6 6.4 0 9 2 2.6-2 5.5-2.6 9-2V5c-3.5-.6-6.4 0-9 2zM12 7v13"/>',
  phone:'<path d="M6.5 3.5h3l1.3 4-2 1.7a13 13 0 0 0 6 6l1.7-2 4 1.3v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  inbox:'<path d="M4 5h16l2 10v4H2v-4zM2 15h6l2 2h4l2-2h6"/>',
  install:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01M12 7v6m-3-3 3 3 3-3"/>'
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app=document.querySelector('#app');
let data,activeWeek,selectedTrip,toastTimer,loadError,safetyInfo,safetyLoadError,shiftMonth;
let publicWorkspace,guestPickup,guestPhone,installPromptEvent=null;
const labels={admin:'管理員',coordinator:'聯絡同工',driver:'司機'};
const statuses={confirmed:['已確認','green'],pending:['待確認','amber'],absent:['請假','gray'],self:['自行前往','gray']};
const siteName='CLC 加樂團契';
const apiOrigin=document.querySelector('meta[name="caleb-api-origin"]')?.content||'';
const adminOrigin=document.querySelector('meta[name="caleb-admin-origin"]')?.content||'';
const onPages=Boolean(apiOrigin);
const inLineBrowser=/\bLine\//i.test(navigator.userAgent);
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const isIosDevice=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const sitelogin=()=>{
  if (!onPages) return '/admin-login';
  if (inLineBrowser) {
    const url=new URL(location.href);
    url.searchParams.set('view',url.searchParams.get('view')||'rides');
    url.searchParams.set('openExternalBrowser','1');
    return url.href;
  }
  const url=new URL('/admin-login',adminOrigin);
  url.searchParams.set('popup','1');
  url.searchParams.set('return_to',location.origin+location.pathname);
  return url.href;
};
const loginButton=(label='管理者登入',type='')=>`<a class="button ${type}" data-popup-login href="${esc(sitelogin())}"
  ${onPages&&!inLineBrowser?'target="caleb-login"':'target="_self"'}>${label}</a>`;
let loginPopup=null,loginPending=false;
const readPath=url=>{
  const path=onPages?'/'+(url.searchParams.get('view')||''):url.pathname.replace(/\/$/,'')||'/';
  return path==='/welcome'||path==='/schedule'?'/rides':path;
};
const currentPath=()=>readPath(new URL(location.href));
const pageHref=path=>onPages?(path==='/'?'./':'?view='+encodeURIComponent(path.slice(1))):path;
const week=()=>data?.state.weeks.find(w=>w.date===activeWeek);
const driver=id=>data.state.drivers.find(d=>d.id===id)?.name||'待安排';
const admin=()=>data?.member.role==='admin';
const publicMode=()=>data?.member.role==='public';
const driverMode=()=>data?.member.role==='driver';
const activeDriver=()=>data?.member.driverId;
const trips=()=>week()?.trips.filter(t=>!driverMode()||t.driverId===activeDriver())||[];
const passengers=(trip,leg,schedule=week())=>schedule.rides.filter(r=>r.status==='confirmed'&&r[leg+'Trip']===trip.id)
  .sort((a,b)=>leg==='out'?(a.time||trip.start).localeCompare(b.time||trip.start):0);
const total=(trip,leg)=>passengers(trip,leg).reduce((sum,r)=>sum+r[leg+'Count'],0);
const b=(label,symbol,action,extra='',value='')=>`<button type="button" class="button ${extra}" data-action="${action}" ${action==='menu'?'aria-label="開啟功能選單"':''} data-value="${esc(value)}">${symbol?icon(symbol):''}${esc(label)}</button>`;
const a=(label,symbol,path,extra='')=>`<a class="button ${extra}" data-nav href="${pageHref(path)}">${symbol?icon(symbol):''}${esc(label)}</a>`;
const badge=(label,color='gray')=>`<span class="badge ${color}">${esc(label)}</span>`;
const heading=(title,sub,actions='')=>`<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`;
const empty=message=>`<div class="panel empty">${esc(message)}</div>`;
const toDate=date=>new Intl.DateTimeFormat('zh-TW',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Taipei'}).format(new Date(date+'T12:00:00+08:00'));
const dateShort=date=>date.replace(/-/g,' / ');
const brand=()=>`<a class="brand" data-nav href="${pageHref('/')}"><span class="brand-mark">${icon('van')}</span><span><strong>${siteName}</strong><small>福音車事工</small></span></a>`;
function toast(text) {
  const node=document.querySelector('#toast');
  node.textContent=text;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>node.textContent='',4400);
}
const publicRoutes=new Set(['/api/public-workspace','/api/public-safety-guide','/api/team-state']);
function siteFetch(path,options={}) {
  const openRoute=publicRoutes.has(path)||(path==='/api/intake'&&options.method==='POST')||(path==='/api/vehicle-checkin'&&publicMode());
  const origin=openRoute?apiOrigin:adminOrigin;
  return fetch(origin+path,{...options,credentials:onPages?(openRoute?'omit':'include'):'same-origin'});
}
async function request(path,options={}) {
  const response=await siteFetch(path,{
    method:options.method||'GET',
    headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},
    body:options.body?JSON.stringify(options.body):undefined
  });
  const body=await response.json().catch(()=>({error:'請重新登入後再試。'}));
  if(!response.ok) throw Object.assign(new Error(body.error||'系統暫時無法完成操作。'),{status:response.status});
  return body;
}
async function load() {
  try {
    if(location.hash.startsWith('#team=')) history.replaceState({},'',location.pathname+location.search);
    const [privateResult,publicResult]=await Promise.allSettled([
      request('/api/state'),request('/api/public-workspace')
    ]);
    publicWorkspace=publicResult.status==='fulfilled'?publicResult.value:null;
    data=(privateResult.status==='fulfilled'?privateResult.value:null)??publicWorkspace;
    if(!data&&publicResult.status==='rejected') throw publicResult.reason;
    loadError=null;
    if(!data) {
      loadError={status:401};
    } else {
      if(!data.state.weeks.some(w=>w.date===activeWeek)) {
        activeWeek=publicMode()||currentPath()==='/'&&publicWorkspace?.state.source?publicWorkspace?.state.activeDate:
          data.state.source?.latestDate||[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date))[0]?.date;
      }
    }
  } catch(error) {
    loadError=error;
    data=null;
  }
  render();
}
const mainNav=[['/rides','本週接送','van'],['/shifts','司機輪班','calendar'],['/safety','駕駛安全','shield']];
const adminNav=[['/roster','長輩接送','people'],['/drivers','司機名單','van'],['/checkins','出車紀錄','clock'],['/manage','同步加樂服事總表','box'],['/members','管理人員權限','user'],['/intake','接送與招募申請','inbox']];
const publicNav=[['/about','認識加樂','book'],['/apply','申請接送','van'],['/volunteer','司機報名','user']];
const pages=[...mainNav,...adminNav,...publicNav];
function nav(items,path) {
  return items.map(([href,name,symbol])=>`<a class="nav-link ${href===path?'active':''}" data-nav href="${pageHref(href)}" ${href===path?'aria-current="page"':''}>${icon(symbol)}${name}</a>`).join('');
}
function selectWeek() {
  if(!data.state.weeks.length) return '';
  return `<select id="week-picker" aria-label="接送日期" class="select-button">${[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date)).map(w=>`<option value="${w.date}" ${w.date===activeWeek?'selected':''}>${dateShort(w.date)}</option>`).join('')}</select>`;
}
function shell(path,content) {
  const title=pages.find(row=>row[0]===path)?.[1]||'福音車事工';
  const guest=!data||publicMode();
  const role=data?.member.role;
  const account=data?.member.name||'';
  const installTopBtn=!isStandalone()&&!embedded()?b('加到桌面','install','install-app','top-install-btn'):'';
  const moreMenu=`<details class="account-details more-menu"><summary class="button quiet more-menu-trigger" aria-label="更多選單">${icon('menu')}</summary>
    <div class="account-menu more-menu-panel">
      ${loginButton('管理者登入','primary')}
      ${publicNav.map(([href,name,symbol])=>a(name,symbol,href,'quiet')).join('')}
    </div></details>`;
  return `<div class="shell"><aside class="side">${brand()}<nav aria-label="功能選單"><p class="nav-caption">同工專區</p>
    ${nav(mainNav,path)}${admin()?'<p class="nav-caption second">管理後台</p>'+nav(adminNav,path):''}</nav>
    <div class="side-bottom"><a href="${pageHref('/about')}" data-nav>${icon('external')} 團契介紹</a></div></aside>
    <div class="workspace"><header class="topbar"><div class="crumb">
      ${guest?'':b('','menu','menu','mobile-menu')}
      <a class="topbar-brand" data-nav href="${pageHref('/')}"><span class="brand-mark">${icon('van')}</span><span class="topbar-brand-text"><strong>加樂福音車</strong><small>${esc(title)}</small></span></a></div>
      <div class="top-actions">${installTopBtn}
        ${guest?moreMenu:`<details class="account-details"><summary class="account"><span class="avatar">${esc(account.slice(0,1))}</span><span>${esc(account)} · ${labels[role]}</span></summary>
        <div class="account-menu">
        ${admin()&&data.teamLink?b('同工共用連結','copy','team-link','quiet'):''}
        ${['email','google'].includes(data?.member.loginProvider)?b('登出','user','admin-logout','quiet'):
          `<a href="${esc(data?.logoutUrl||'/signout-with-chatgpt?return_to=%2Fwelcome')}" target="_top" class="button quiet">登出</a>`}</div></details>`}</div>
    </header>${admin()?`<nav class="admin-strip" aria-label="管理後台快捷">${adminNav.map(([href,name,symbol])=>`<a class="admin-strip-item ${href===path?'active':''}" data-nav href="${pageHref(href)}" ${href===path?'aria-current="page"':''}>${icon(symbol)}<span>${name}</span></a>`).join('')}</nav>`:''}<main${path==='/rides'?' class="rides-main"':''}>${content}</main>
    <footer class="workspace-footer actions">${publicNav.map(([href,name,symbol])=>a(name,symbol,href,path===href?'primary':'quiet')).join('')}</footer>
    <nav class="bottom-nav" aria-label="主要功能">${mainNav.map(([href,name,symbol])=>`<a class="bottom-nav-item ${href===path?'active':''}" data-nav href="${pageHref(href)}" ${href===path?'aria-current="page"':''}>${icon(symbol)}<span>${name}</span></a>`).join('')}</nav></div></div>`;
}
// 手機以原頁啟動系統 App，避開內嵌瀏覽器可能攔截的新視窗。
const touchDevice=()=>matchMedia('(pointer: coarse)').matches||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const embedded=()=>window.top!==window.self;
// 以實際上車點為導航目的地。去除樓層資訊，B1 或側門等提示仍保留於畫面。
const navigationAddress=address=>(address||'').trim().replace(/(號)\s*\d+樓(?:[-之]\d+)?(?:室)?$/,'$1');
const maxMapsStops=10;
const maxMapsUrlLength=2048;

function navigationUrl(stops) {
  if(!stops.length||stops.length>maxMapsStops) return '';
  const destination=stops.at(-1);
  const params=new URLSearchParams({api:'1',destination,travelmode:'driving',dir_action:'navigate'});
  if(stops.length>1) params.set('waypoints',stops.slice(0,-1).join('|'));
  const url='https://www.google.com/maps/dir/?'+params.toString();
  return url.length<=maxMapsUrlLength?url:'';
}
function navigationLink(url,label) {
  if(!url) return '';
  return `<a class="button primary navigation-link" href="${esc(url)}"
    target="${touchDevice()?(embedded()?'_top':'_self'):'_blank'}" rel="noreferrer noopener">${icon('pin')}${esc(label)}</a>`;
}

// 優先使用當週上車點，再用名冊上車點或住家地址。
// 店名隨上車地址顯示，門牌仍獨立提供給導航。
function pickupDisplay(p,override='') {
  if(override) return override;
  const address=p.pickup||p.home||'';
  return address&&p.pickupLabel?address+'（'+p.pickupLabel+'）':address;
}

function pickupPoint(p,ride) {
  return {address:pickupDisplay(p,ride?.pickup),nav:navigationAddress(ride?.pickup||p.pickupNav||p.pickup||p.home)};
}
// 使用原生 tel: 連結交給手機撥號，分開顯示手機與市話。
function phoneLink(raw,label) {
  const display=(raw||'').trim();
  const normalized=display.normalize('NFKC').replace(/[\s()\-‐‑–—]/g,'');
  if(!/^\+?\d{3,16}$/.test(normalized)) return '';
  return `<a class="button dial-link" href="tel:${esc(normalized)}" ${touchDevice()&&embedded()?'target="_top"':''}>${icon('phone')}<span>${esc(label)} <strong>${esc(display)}</strong></span></a>`;
}
function phoneLinks(person) {
  const entries=[['撥打手機',person.phone],['撥打市話',person.landline]];
  const seen=new Set();
  return entries.flatMap(([label,field])=>(field||'').split(/[\n/、，,；;]/).map(value=>{
    const key=value.normalize('NFKC').replace(/[^0-9+]/g,'');
    if(seen.has(key)) return '';
    const link=phoneLink(value,label);
    if(link) seen.add(key);
    return link;
  })).join('');
}

// 隨行人員與主乘客同站上車。
function companionLabel(ride) {
  const number=ride?.outCompanions??0;
  const name=ride?.outCompanion?.trim();
  if(!number&&!name) return '';
  return [name||'姓名未填',number?number+' 位':''].filter(Boolean).join(' · ');
}
function pickupCountLabel(list) {
  const all=list.reduce((sum,ride)=>sum+ride.outCount,0);
  const accompanying=list.reduce((sum,ride)=>sum+(ride.outCompanions??0),0);
  return accompanying?`${all-accompanying}+ ${accompanying} 位（共 ${all} 位）`:`${all} 位`;
}

function stopCard(p,r,pickup,time,assignment='') {
  const navigation=navigationLink(navigationUrl(pickup.nav?[pickup.nav]:[]),'Google 導航');
  const accompanying=companionLabel(r);
  const count=r?.outCount;
  const phones=phoneLinks(p);
  return `<div class="stop-card${navigation?' has-navigation':''}">
    <details class="stop-disclosure">
      <summary class="stop-summary">
        <span class="stop-time">${esc(time||'待確認')}</span>
        <span class="stop-identity">
          <strong class="stop-name">${esc(p.name)}</strong>
          ${accompanying?'<span class="stop-companion-badge">有隨行</span>':''}
        </span>
        <span class="stop-chevron">${icon('chevron')}</span>
      </summary>
      <div class="stop-detail"><dl class="contact-details">
    ${accompanying?`<div class="stop-companion-detail"><dt>${icon('people')}隨行人員</dt><dd>${esc(accompanying)}</dd></div>`:''}
    ${assignment}
    <dt>上車點地址</dt><dd>${esc(pickup.address||'Excel 未填')}</dd>
    <dt>住家地址</dt><dd>${esc(p.home||'Excel 未填')}</dd>
    <dt>上車時間</dt><dd>${esc(r?.time||p.pickupTime||'Excel 未填')}</dd>
    ${count>1?'<dt>搭乘人數</dt><dd>共 '+esc(count)+' 位</dd>':''}
    <dt>手機</dt><dd>${esc(p.phone||'Excel 未填')}</dd>
    <dt>市內電話</dt><dd>${esc(p.landline||'Excel 未填')}</dd></dl>
    ${phones?`<div class="actions">${phones}</div>`:''}</div></details>${navigation}</div>`;
}

function pickupList(trip,schedule=week(),people=data.state.people,sectionTitle='去程上車') {
  const rides=passengers(trip,'out',schedule);
  const rows=rides.map(ride=>{
    const rider=people.find(p=>p.id===ride.personId);
    return {ride,rider,pickup:pickupPoint(rider,ride)};
  });
  const addresses=rows.map(({pickup})=>pickup.nav).filter(address=>address&&navigationUrl([address]));
  const missing=rows.length-addresses.length;
  const fullRoute=navigationUrl(addresses);
  return `<section class="panel ride-panel pickup-list">
    <div class="section-head pickup-heading">
      <div class="pickup-title"><h3>${esc(sectionTitle)}</h3>${badge(pickupCountLabel(rides),'purple')}</div>
      ${navigationLink(fullRoute,'整趟 Google 導航')}
    </div>
    ${missing?`<p class="route-note">有 ${missing} 位乘客的上車點無法用於導航。</p>`:''}
    ${addresses.length&&!fullRoute?'<p class="route-note">此趟無法一次帶入所有上車點，請使用各乘客的導航按鈕。</p>':''}
    ${rows.map(({ride,rider,pickup})=>stopCard(rider,ride,pickup,ride.time||trip.start)).join('')||
    '<p class="muted ride-empty">這一程尚無乘客。</p>'}</section>`;
}
function maskedPickupList(schedule,group) {
  const parts=group.trips.map(t=>({
    name:t.name,
    stops:schedule.tripCounts?.find(item=>item.id===t.id)?.stops??0
  }));
  const totalStops=parts.reduce((sum,item)=>sum+item.stops,0);
  const summary=parts.length>1
    ? `${parts.map(p=>`${esc(p.name.replace(/^教會車\s*/,''))} <strong>${esc(p.stops)}</strong> 位`).join(' · ')}（共 ${esc(totalStops)} 位）`
    : `本趟共 <strong>${esc(totalStops)}</strong> 位長輩搭車`;
  return `<section class="panel pickup-list pickup-locked-note">
    <p class="pickup-locked-count">${summary}</p>
    <p class="muted small">為保護長輩個資，司機點上方按鈕輸入手機號碼即可查看上車地點與一鍵導航。</p>
  </section>`;
}
function vehicleKey(trip) {
  const id=String(trip?.id||'').trim();
  const vehicle=String(trip?.vehicle||'').trim();
  if(id.startsWith('church-')||vehicle.includes('教會')) return 'church';
  return vehicle||id;
}
const clockTime=iso=>iso?new Intl.DateTimeFormat('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Taipei'}).format(new Date(iso)):'';
function vehicleGroups(schedule,list=schedule?.trips||[]) {
  const map=new Map();
  for(const trip of list) {
    const key=vehicleKey(trip);
    if(!map.has(key)) {
      const label=key==='church'?(trip.vehicle||'教會車'):(trip.vehicle||trip.name||trip.id);
      map.set(key,{key,label,driverId:trip.driverId,trips:[],status:schedule.checkins?.[key]||{}});
    }
    map.get(key).trips.push(trip);
  }
  const groups=[...map.values()];
  const privateCount=groups.filter(g=>g.key!=='church').length;
  return groups.map(g=>({...g,tabLabel:g.key==='church'?'教會車':(privateCount===1?'自用車':g.label)}));
}
function vehicleProgressLine(schedule,list) {
  const groups=vehicleGroups(schedule,list);
  if(!groups.length) return '';
  const items=groups.map(g=>{
    const dep=clockTime(g.status.departedAt);
    const ret=clockTime(g.status.returnedAt);
    const text=ret?`${ret} 已送完`:dep?`${dep} 已出車`:'尚未出車';
    const cls=ret?'is-done':dep?'is-out':'';
    return `<span class="vp-item">${esc(g.tabLabel)} <strong class="${cls}">${esc(text)}</strong></span>`;
  }).join('<span class="vp-sep" aria-hidden="true">·</span>');
  return `<div class="vehicle-progress-line" aria-label="各車進度"><span class="vp-label">各車進度：</span>${items}</div>`;
}
function vehicleCheckinCard(schedule,group,list) {
  if(!group) return '';
  const {key,tabLabel,label,driverId,status}=group;
  const dep=clockTime(status.departedAt);
  const ret=clockTime(status.returnedAt);
  const canReport=!publicMode()||(guestPickup?.date===schedule.date&&Boolean(guestPhone));
  const statusPill=ret?badge(ret+' 已送完','green'):dep?badge(dep+' 已出車','amber'):badge('尚未出車','gray');
  const resetBtn=admin()&&(dep||ret)?b('重設狀態',null,'vehicle-checkin','quiet',key+'|reset'):'';
  const primaryAction=!canReport
    ? b('司機手機解鎖（看名單＋回報出車）','shield','unlock-rides','primary vehicle-checkin-btn')
    : !dep
      ? b('確認出車（推播 LINE 群組）','van','vehicle-checkin','primary vehicle-checkin-btn',key+'|depart')
      : !ret
        ? b('回程已送完（推播 LINE 群組）','shield','vehicle-checkin','primary vehicle-checkin-btn is-return',key+'|return')
        : `<span class="vehicle-checkin-done">${icon('shield')}本週接送已完成（${esc(dep)} → ${esc(ret)}）</span>`;
  return `<section class="panel vehicle-checkin-card" data-vehicle-key="${esc(key)}">
    <div class="vehicle-card-top">
      <div>
        <div class="vehicle-card-meta">${esc(tabLabel)}${label&&label!==tabLabel?' · '+esc(label):''}</div>
        <div class="vehicle-card-driver">司機：<strong>${esc(driver(driverId))}</strong></div>
      </div>
      ${statusPill}
    </div>
    <div class="actions vehicle-checkin-actions">${primaryAction}${resetBtn}</div>
    ${vehicleProgressLine(schedule,list)}
  </section>`;
}
function ridesPage() {
  const w=week(),list=trips();
  if(publicMode()&&(!w||w.date!==data.state.activeDate)) return heading('本週接送','查看本週已確認的接送乘客。')+empty('這一週還沒有接送安排。');
  if(!w) return heading('本週接送','查看與確認乘客搭乘狀況。',selectWeek())+empty('目前沒有接送紀錄。');
  if(w.paused) return heading('本週接送',toDate(w.date),selectWeek())+empty('本週休會。');
  const browserHint=touchDevice()&&(embedded()||inLineBrowser)
    ?`<div class="panel small">如果導航或撥號被內建瀏覽器攔截，請用 Safari 或 Chrome 開啟。${embedded()?'<a class="button quiet" href="'+pageHref('/rides')+'" target="_top">開啟完整頁面</a>':''}</div>`:'';
  const groups=vehicleGroups(w,list);
  const activeGroup=groups.find(g=>g.key===selectedTrip||g.trips.some(item=>item.id===selectedTrip))||(!admin()?groups[0]:null);
  const head=`<div class="rides-compact-head"><div><h1 class="rides-date-title">${esc(toDate(w.date))}</h1><span class="rides-date-sub">本週接送</span></div>${publicMode()?'':`<div class="actions">${selectWeek()}</div>`}</div>`;
  const tabs=`<div class="ride-tabs" role="group" aria-label="接送車輛">${admin()?`<button type="button" class="button" data-action="all-rides" aria-pressed="${!activeGroup}">搭乘確認</button>`:''}${groups.map(g=>`<button type="button" class="button" data-action="trip" data-value="${esc(g.key)}" aria-pressed="${activeGroup?.key===g.key}">${esc(g.tabLabel)}</button>`).join('')}</div>`;
  if(activeGroup||!admin()) {
    const group=activeGroup||groups[0];
    const pickup=group&&(publicMode()
      ?guestPickup?.date===w.date
        ?group.trips.map(t=>pickupList(t,guestPickup,guestPickup.people,group.trips.length>1?t.name:'去程上車')).join('')
        :maskedPickupList(w,group)
      :group.trips.map(t=>pickupList(t,w,data.state.people,group.trips.length>1?t.name:'去程上車')).join(''));
    return head+browserHint+tabs+(group?`${vehicleCheckinCard(w,group,list)}${pickup}`:
      empty('這一週沒有分配給你的趟次。'));
  }
  const confirmed=w.rides.filter(r=>r.status==='confirmed'&&(r.outTrip||r.backTrip)).length;
  return head+browserHint+tabs+`<section class="panel vehicle-board">${vehicleProgressLine(w,list)}</section>`+
    `<div class="section-head"><div><h2>搭乘確認</h2><p class="muted small">已確認並安排 ${confirmed} 位長輩</p></div>${a('編輯本週名單','edit','/roster')}</div>
    <section class="panel ride-panel ride-roster" aria-label="搭乘確認名單">
      ${data.state.people.filter(p=>!p.inactive).map(p=>{
        const r=w.rides.find(x=>x.personId===p.id);
        const [label,color]=statuses[r?.status||'pending'];
        const tripName=id=>w.trips.find(x=>x.id===id)?.name||'—';
        const tripDetail=leg=>esc(tripName(r?.[leg+'Trip']))+(r?.[leg+'Trip']?' · '+esc(r[leg+'Count'])+' 位':'');
        return stopCard(p,r,pickupPoint(p,r),r?.time||w.trips.find(t=>t.id===r?.outTrip)?.start||p.pickupTime,
          `<dt>狀態</dt><dd>${badge(label,color)}</dd><dt>去程</dt><dd>${tripDetail('out')}</dd>
          <dt>回程參考</dt><dd>${tripDetail('back')}</dd>`);
      }).join('')||'<p class="muted ride-empty">目前沒有乘客。</p>'}</section>`;
}
const taipeiToday=()=>{
  const parts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
};
const shiftDate=(year,month,day=1)=>new Date(Date.UTC(year,month,day));
const dateKey=date=>date.toISOString().slice(0,10);

// 選定司機才啟用連結。按鈕本身標明訂閱對象，連結只包含該司機的班表。
function chooseCalendar() {
  const calendars=(data.calendars||[]).filter(item=>!driverMode()||item.id===activeDriver());
  if(!calendars.length) {toast('目前沒有可加入的司機班表。');return;}
  showDialog('加入我的 Google 行事曆',`<label class="wide">請選擇你的姓名
    <select id="calendar-driver"><option value="">選擇司機</option>${calendars.map(item=>option(item.id,item.name,'')).join('')}</select></label>
    <div class="wide actions"><a id="calendar-confirm" class="button primary" target="${embedded()?'_top':touchDevice()?'_self':'_blank'}" rel="noopener noreferrer" hidden></a>
    <button id="calendar-copy" class="button" type="button" hidden>複製訂閱網址</button></div>`);
  const select=document.querySelector('#calendar-driver');
  const confirm=document.querySelector('#calendar-confirm');
  const copy=document.querySelector('#calendar-copy');
  const selected=()=>calendars.find(item=>item.id===select.value);
  select.addEventListener('change',()=>{
    const item=selected();
    confirm.hidden=copy.hidden=!item;
    if(item) {
      confirm.href=apiOrigin+item.path+'/google';
      confirm.textContent='加入'+item.name+'的班表';
    } else {
      confirm.removeAttribute('href');
    }
  });
  copy.addEventListener('click',async()=>{
    const item=selected();
    if(!item) return;
    const url=new URL(item.path+'.ics',apiOrigin||location.origin).href;
    try {await navigator.clipboard.writeText(url);toast('訂閱網址已複製。');}
    catch {showDialog('訂閱網址',`<input class="wide" aria-label="訂閱網址" readonly value="${esc(url)}">`);}
  });
}

// 依 Excel 的日期和分派建立月曆，未填時間的班次仍列出日期。
function shifts() {
  const today=taipeiToday();
  if(!shiftMonth){
    const upcoming=driverMode()?data.state.weeks.filter(w=>w.date>=today&&w.trips.some(t=>t.driverId===activeDriver()))
      .map(w=>w.date).sort()[0]:null;
    shiftMonth=(upcoming||today).slice(0,7);
  }
  const [year,month]=shiftMonth.split('-').map(Number);
  const first=shiftDate(year,month-1);
  const days=shiftDate(year,month,0).getUTCDate();
  const firstDay=first.getUTCDay();
  const names=new Map(data.state.drivers.filter(d=>!d.inactive).map(d=>[d.id,d.name]));
  const dates=new Map(data.state.weeks.filter(w=>w.date.startsWith(shiftMonth+'-')).map(w=>[w.date,w.trips.filter(t=>names.has(t.driverId)&&(!driverMode()||t.driverId===activeDriver()))]));
  const grid=Array.from({length:Math.ceil((firstDay+days)/7)*7},(_,i)=>{
    const day=i-firstDay+1;
    const date=dateKey(shiftDate(year,month-1,day));
    const inside=day>=1&&day<=days;
    const list=inside?(dates.get(date)||[]):[];
    return `<div class="shift-day ${inside?'':'outside'} ${date===today?'shift-today':''}">
      <span class="shift-day-number">${Number(date.slice(-2))}</span>
      ${list.map(t=>`<a class="shift-event" href="#shift-${date}" title="${esc(t.name+'｜'+names.get(t.driverId))}">${esc(names.get(t.driverId))}<span>${esc(t.name)}</span></a>`).join('')}
    </div>`;
  }).join('');
  const agenda=[...dates.entries()].sort(([a],[b])=>a.localeCompare(b)).filter(([,list])=>list.length).map(([date,list])=>
    `<section class="panel shift-agenda" id="shift-${date}"><h3>${toDate(date)}</h3>
    ${list.map(t=>`<div class="shift-agenda-row"><strong>${esc(t.name)}</strong><span>${esc(names.get(t.driverId))}</span><span class="muted">${esc(t.start||'時間待確認')}</span>
    ${!publicMode()||date===data.state.activeDate?b('看接送','arrow','calendar-trip','quiet',date+'|'+t.id):''}</div>`).join('')}</section>`).join('');
  const driverName=driverMode()?names.get(activeDriver())||data.member.name:'';
  return heading(driverMode()?'我的輪班':'司機輪班',driverMode()?esc(driverName)+'｜個人接送班表':'依 Excel 顯示現行司機的接送班次。')+
    `<section class="panel shift-calendar"><div class="section-head shift-toolbar"><h2 aria-live="polite">${year} 年 ${month} 月</h2>
    <div class="actions shift-calendar-actions">${b('加入我的 Google 行事曆','calendar','choose-calendar','primary')}${b('‹ 上個月',null,'calendar-month','',-1)}${b('本月',null,'calendar-month','',0)}${b('下個月 ›',null,'calendar-month','',1)}</div></div>
    <div class="shift-grid">${[...'日一二三四五六'].map(d=>'<div class="shift-weekday">'+d+'</div>').join('')}${grid}</div></section>`+
    (agenda||empty('這個月沒有匯入的輪班。'))+
    '<p class="small muted">首次訂閱請在電腦網頁版確認。若 Google 未帶入班表，可在選好姓名後複製訂閱網址。</p>';
}
// 司機頁顯示新版教會用車文件和快速聯絡方式，原檔只供同工開啟。
function safety() {
  const guide=safetyInfo;
  if(!guide) return heading('駕駛安全','教會福音車管理及使用辦法')+
    empty(safetyLoadError?'暫時無法讀取駕駛安全文件。':'正在讀取駕駛安全文件…');
  const pdf=guide.contacts?b('開啟訓練原檔（PDF）','book','safety-pdf'):'';
  return heading('駕駛安全','教會福音車管理及使用辦法｜'+esc(guide.date)+'更新',pdf)+
    (guide.contacts?`<div class="panel notice">${icon('info')}<div><h3>用車窗口</h3><p>教會統編 ${esc(guide.taxId)}</p>
    <div class="actions safety-contacts">${guide.contacts.map(c=>phoneLink(c.phone,c.name)).join('')}</div></div></div>`:'')+
    `<div class="panel safety-guide">${guide.sections.map((section,index)=>`<details ${index===0?'open':''}><summary>${esc(section.title)}</summary>
    <ul>${section.lines.map(line=>'<li>'+esc(line)+'</li>').join('')}</ul></details>`).join('')}</div>`;
}
const elderGroupZones=[
  ['翊婕牧區',['文寶小組','春梅小組','翊婕小組']],
  ['金芳牧區',['文莜小組','月嬌小組','美鈴小組','美燕小組','家玲小組','淑美小組','惠玲小組']],
  ['菡翎牧區',['菡翎小組','瑞君小組','夢凌小組','曉艾小組']],
  ['培榮／文泉／健誠',['文泉小組','培榮小組','健誠小組']],
  ['其他',['同工及其他']]
];
const allElderGroups=elderGroupZones.flatMap(([,list])=>list);
function groupOptionsHtml(value='',emptyLabel='未設定小組') {
  const custom=value&&!allElderGroups.includes(value)?`<option value="${esc(value)}" selected>${esc(value)}</option>`:'';
  return `<option value=""${!value?' selected':''}>${esc(emptyLabel)}</option>`+custom+
    elderGroupZones.map(([zone,list])=>`<optgroup label="${esc(zone)}">${list.map(g=>`<option value="${esc(g)}"${g===value?' selected':''}>${esc(g)}</option>`).join('')}</optgroup>`).join('');
}
const peopleFields=[
  ['referenceTime','參考時間',5],['weekTime','本週時間',5],['name','姓名',60],['group','小組'],['phone','手機',80],
  ['landline','市內電話',80],['home','地址',250],['note','注意事項',800]
];
const extraPeopleFields=[['pickup','上車點地址',180],['companion','隨行人員',120],['defaultTrip','預設趟次'],['inactive','暫停搭車']];
const allPeopleFields=[...peopleFields,...extraPeopleFields];
const driverFields=[
  ['status','狀態',120],['name','姓名',60],['group','小組',80],['phone','手機',80],['model','車款',120],
  ['email','email',160],['note','備註',300],['plates','車牌',120],['inactive','暫停服事']
];
let dispatchQuarter='',dispatchYear='',dispatchPreview=null,dispatchGrid=null;
let rosterTab='rollcall',rollcallDate='',rollcallFilter='all',rollcallSearch='',peopleSearch='',peopleGroupFilter='ALL',driverSearch='',driverViewMode='cards',intakeFilter='new';
let rollcallDraft=new Map();
const quarterKey=date=>date.slice(0,4)+'-Q'+Math.ceil(Number(date.slice(5,7))/3);
const dispatchDefault=()=>{
  const today=quarterKey(taipeiToday());
  return data.state.source?.quarter||[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date))
    .filter(w=>w.date>=taipeiToday()).map(w=>quarterKey(w.date)).at(-1)||today;
};
const worksheetTabs=path=>'<nav class="actions worksheet-tabs" aria-label="名單頁籤">'+
  [['/roster','長輩接送'],['/drivers','司機名單']].map(([href,label])=>a(label,null,href,href===path?'primary':'')).join('')+'</nav>';
const dispatchTripOptions=()=>[...new Map(data.state.weeks.flatMap(w=>w.trips).map(t=>[t.id,t])).values()];
function optionList(items,value) {
  return items.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>').join('');
}
function personUsualTrip(person,historical) {
  const trip=person.defaultTrip??historical.flatMap(w=>w.rides).find(r=>r.personId===person.id&&(r.outTrip||r.backTrip));
  return typeof trip==='string'?trip:trip?.outTrip||trip?.backTrip||'';
}
function rideSimpleValue(ride) {
  return ride?.status==='confirmed'?String(Math.max(ride.outCount,ride.backCount)):
    ride?.status==='absent'?'0':ride?.status==='self'?'自行':'';
}
function dispatchRow(table,row,dates=[], selected='') {
  const rides=table==='people'?dates.map(w=>w.rides.find(r=>r.personId===row.id)):[];
  const cells=(fields)=>fields.map(([key,label,max])=>{
    const value=key==='weekTime'?rides[dates.findIndex(w=>w.date===selected)]?.time||'':row[key]??'';
    const name=esc(label+' '+(row.name||'新列'));
    const base=' data-field="'+key+'" aria-label="'+name+'"';
    const cellClass=key==='name'?' class="worksheet-sticky-name"':'';
    if(key==='inactive') return '<td'+cellClass+'><input type="checkbox"'+base+(value?' checked':'')+'></td>';
    if(key==='group'&&table==='people') return '<td'+cellClass+'><select'+base+'>'+groupOptionsHtml(value,'—')+'</select></td>';
    if(key==='defaultTrip') return '<td'+cellClass+'><select'+base+'>'+optionList([['','未分趟'],...dispatchTripOptions().map(t=>[t.id,t.name])],value)+'</select></td>';
    return '<td'+cellClass+'><input type="text"'+base+' maxlength="'+max+'" value="'+esc(value)+'"></td>';
  }).join('');
  const datesCells=dates.map((w,i)=>{
    const ride=rides[i];
    const value=rideSimpleValue(ride);
    const options=[['',''],['1','1'],['0','0']];
    if(value&&!options.some(([id])=>id===value)) options.push([value,value]);
    const dateClasses=['worksheet-date',i===0?'worksheet-date-start':'',w.date===selected?'selected-date':''].filter(Boolean).join(' ');
    return '<td class="'+dateClasses+'"><select data-date="'+w.date+'"'+
      ' aria-label="'+esc(w.date+' '+(row.name||'新列')+' 出席')+'"'+(w.paused?' disabled':'')+'>'+optionList(options,value)+'</select>'+
      (ride||!w.paused?'<button class="worksheet-detail" type="button" data-action="worksheet-ride" data-value="'+esc(row.id+'|'+w.date)+'" aria-label="'+esc(w.date+' '+(row.name||'新列')+' 搭乘明細')+'"'+(w.paused?' disabled':'')+'>⋯</button>':'')+'</td>';
  }).join('');
  const totalTrips=table==='people'?rides.filter(r=>r?.status==='confirmed').length:0;
  const totalCell=table==='people'&&dates.length?`<td class="worksheet-total-cell">${totalTrips}</td>`:'';
  return '<tr data-id="'+esc(row.id)+'"'+(row.inactive?' class="worksheet-inactive"':'')+'>'+
    (table==='people'?cells(allPeopleFields)+datesCells+totalCell:cells(driverFields))+'</tr>';
}
function worksheetFields(fields) {
  return fields.map(([key,label])=>'<th scope="col"'+(key==='name'?' class="worksheet-sticky-name"':'')+'>'+esc(label)+'</th>').join('');
}
function editPersonDialog(id='') {
  const existing=id?data.state.people.find(p=>p.id===id):null;
  const historical=[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date));
  const currentTrip=existing?personUsualTrip(existing,historical):(dispatchTripOptions()[0]?.id||'');
  showDialog(existing?`編輯長輩｜${existing.name}`:'新增長輩',
    input('姓名（必填）','name',existing?.name||'',{required:true,max:60})+
    `<label>所屬小組<select name="group">${groupOptionsHtml(existing?.group||'')}</select></label>`+
    select('搭乘趟次','defaultTrip',[['','未分趟'],...dispatchTripOptions().map(t=>[t.id,t.name])],currentTrip)+
    input('參考上車時間（例如 08:30）','referenceTime',existing?.referenceTime||'',{max:5})+
    input('手機','phone',existing?.phone||'',{type:'tel',max:80})+
    input('市內電話','landline',existing?.landline||'',{type:'tel',max:80})+
    input('住家地址','home',existing?.home||'',{wide:true,max:250})+
    input('上車點地址（與住家不同才需填）','pickup',existing?.pickup||'',{wide:true,max:180})+
    input('隨行人員','companion',existing?.companion||'',{wide:true,max:120})+
    area('注意事項','note',existing?.note||'',800)+
    `<label class="wide dialog-check"><input type="checkbox" name="inactive" ${existing?.inactive?'checked':''}><span>暫停搭車（勾選後會移到名單最下方）</span></label>`,
    async fields=>{
      const name=fields.name.trim();
      if(!name) throw Error('請填寫長輩姓名。');
      const pickup=fields.pickup.trim();
      const row={
        ...(existing||{id:crypto.randomUUID()}),
        name,
        group:(fields.group||'').trim(),
        defaultTrip:fields.defaultTrip||'',
        referenceTime:worksheetTime(fields.referenceTime||''),
        phone:fields.phone.trim(),
        landline:fields.landline.trim(),
        home:fields.home.trim(),
        pickup,
        pickupNav:pickup!==existing?.pickup?pickup:(existing?.pickupNav||''),
        pickupLabel:pickup!==existing?.pickup?'':(existing?.pickupLabel||''),
        companion:fields.companion.trim(),
        note:fields.note.trim(),
        inactive:fields.inactive==='on'
      };
      await request('/api/dispatch-roster',{method:'PUT',body:{list:'people',revision:data.revision,rows:[row],rides:[]}});
      await load();
      return existing?`已更新 ${name} 的資料。`:`已新增長輩 ${name}。`;
    },existing?'儲存修改':'新增長輩');
}
function deletePersonDialog(id) {
  const person=data.state.people.find(p=>p.id===id);
  if(!person) return;
  showDialog('刪除長輩資料',
    `<p class="wide">確定要刪除「<strong>${esc(person.name)}</strong>」嗎？<br><span class="muted small">刪除後會一併移除此長輩的搭車紀錄。如果只是暫時不搭車，建議點「編輯」勾選「暫停搭車」即可。</span></p>`,
    async()=>{
      await request('/api/dispatch-roster',{method:'PUT',body:{list:'people',revision:data.revision,rows:[],deleteIds:[id],rides:[]}});
      rollcallDraft.delete(id);
      await load();
      return `已刪除 ${person.name}。`;
    },'確認刪除');
}
function editDriverDialog(id='') {
  const existing=id?data.state.drivers.find(d=>d.id===id):null;
  showDialog(existing?`編輯司機｜${existing.name}`:'新增司機',
    input('姓名（必填）','name',existing?.name||'',{required:true,max:60})+
    input('手機','phone',existing?.phone||'',{type:'tel',max:80})+
    input('小組','group',existing?.group||'',{max:80})+
    input('狀態（例如 現役／備用）','status',existing?.status||'',{max:120})+
    input('車款','model',existing?.model||'',{max:120})+
    input('車牌','plates',existing?.plates||'',{max:120})+
    input('Email','email',existing?.email||'',{type:'email',wide:true,max:160})+
    area('備註','note',existing?.note||'',300)+
    `<label class="wide dialog-check"><input type="checkbox" name="inactive" ${existing?.inactive?'checked':''}><span>暫停服事（勾選後會移到名單最下方）</span></label>`,
    async fields=>{
      const name=fields.name.trim();
      if(!name) throw Error('請填寫司機姓名。');
      const row={
        ...(existing||{id:crypto.randomUUID()}),
        name,
        phone:fields.phone.trim(),
        group:fields.group.trim(),
        status:fields.status.trim(),
        model:fields.model.trim(),
        plates:fields.plates.trim(),
        email:fields.email.trim(),
        note:fields.note.trim(),
        inactive:fields.inactive==='on'
      };
      await request('/api/dispatch-roster',{method:'PUT',body:{list:'drivers',revision:data.revision,rows:[row]}});
      await load();
      return existing?`已更新司機 ${name}。`:`已新增司機 ${name}。`;
    },existing?'儲存修改':'新增司機');
}
function deleteDriverDialog(id) {
  const item=data.state.drivers.find(d=>d.id===id);
  if(!item) return;
  showDialog('刪除司機',
    `<p class="wide">確定要刪除司機「<strong>${esc(item.name)}</strong>」嗎？<br><span class="muted small">如果只是暫時休息，建議點「編輯」勾選「暫停服事」。</span></p>`,
    async()=>{
      await request('/api/dispatch-roster',{method:'PUT',body:{list:'drivers',revision:data.revision,rows:[],deleteIds:[id]}});
      await load();
      return `已刪除司機 ${item.name}。`;
    },'確認刪除');
}
async function saveRollcall() {
  if(!rollcallDraft.size) return;
  const w=data.state.weeks.find(item=>item.date===rollcallDate&&!item.paused);
  if(!w) throw Error('找不到可編輯的接送日期。');
  const historical=[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date));
  const rideRows=[];
  for(const [personId,val] of rollcallDraft.entries()) {
    const person=data.state.people.find(p=>p.id===personId);
    if(!person) continue;
    const entry={...person,defaultTrip:personUsualTrip(person,historical)};
    const before=w.rides.find(r=>r.personId===personId);
    rideRows.push(parseWorksheetRide(val,before,entry,w));
  }
  await request('/api/dispatch-roster',{method:'PUT',body:{list:'people',revision:data.revision,rows:[],rides:[{date:w.date,rows:rideRows}]}});
  rollcallDraft.clear();
  await load();
  toast('已儲存點名！首頁「本週接送」已同步更新。');
}
function rosterRollcallView() {
  const openWeeks=data.state.weeks.filter(w=>!w.paused).sort((a,b)=>a.date.localeCompare(b.date));
  if(!openWeeks.length) return empty('目前尚無接送日期，請先到「同步加樂服事總表」讀取班表。');
  if(!openWeeks.some(w=>w.date===rollcallDate)) {
    const today=taipeiToday();
    rollcallDate=openWeeks.find(w=>w.date>=today)?.date||openWeeks.at(-1).date;
    rollcallDraft.clear();
  }
  const idx=openWeeks.findIndex(w=>w.date===rollcallDate);
  const w=openWeeks[idx];
  const titles=dispatchTripOptions();
  const historical=[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date));
  const activePeople=data.state.people.filter(p=>!p.inactive);
  const entries=activePeople.map(p=>{
    const ride=w.rides.find(r=>r.personId===p.id);
    const orig=rideSimpleValue(ride);
    const current=rollcallDraft.has(p.id)?rollcallDraft.get(p.id):orig;
    const usual=personUsualTrip(p,historical);
    const tripId=(ride?.status==='confirmed'&&(ride.outTrip||ride.backTrip))||usual||'';
    return {person:p,ride,orig,current,dirty:rollcallDraft.has(p.id)&&current!==orig,tripId};
  });
  const yesCount=entries.filter(e=>/^[1-9]\d*$/.test(e.current)).length;
  const noCount=entries.filter(e=>e.current==='0'||e.current==='自行').length;
  const pendingCount=entries.length-yesCount-noCount;
  const query=rollcallSearch.trim().toLowerCase();
  const matchesFilter=e=>{
    if(rollcallFilter==='yes') return /^[1-9]\d*$/.test(e.current);
    if(rollcallFilter==='no') return e.current==='0'||e.current==='自行';
    if(rollcallFilter==='pending') return !e.current;
    return true;
  };
  const groupMap=new Map();
  for(const e of entries) {
    if(!matchesFilter(e)) continue;
    if(!groupMap.has(e.tripId)) groupMap.set(e.tripId,[]);
    groupMap.get(e.tripId).push(e);
  }
  const orderedIds=[...groupMap.keys()].sort((a,b)=>{
    if(!a) return 1;
    if(!b) return -1;
    return titles.findIndex(t=>t.id===a)-titles.findIndex(t=>t.id===b);
  });
  const groupsHtml=orderedIds.map(tripId=>{
    const list=groupMap.get(tripId);
    const title=titles.find(t=>t.id===tripId)?.name||'未分趟';
    const going=list.filter(e=>/^[1-9]\d*$/.test(e.current)).length;
    const cards=list.map(({person:p,ride,current,dirty})=>{
      const isYes=/^[1-9]\d*$/.test(current);
      const isNo=current==='0';
      const multi=isYes&&Number(current)>1?`（${current}位）`:'';
      const addr=p.pickup||p.home||'';
      const time=ride?.time||p.referenceTime||p.pickupTime||'';
      const searchText=[p.name,p.group||'',addr,p.phone,title].join(' ').toLowerCase();
      const hidden=query&&!searchText.includes(query)?' hidden':'';
      return `<div class="admin-card rollcall-card${dirty?' is-dirty':''}" data-search-card="${esc(searchText)}"${hidden}>
        <div class="rollcall-info">
          <div class="rollcall-name-row"><strong>${esc(p.name)}</strong>${p.group?badge(p.group,'teal'):''}${multi?badge(multi,'purple'):''}${dirty?'<span class="dirty-dot" title="尚未儲存"></span>':''}</div>
          <p class="muted small rollcall-meta">${[time,addr].filter(Boolean).map(esc).join(' · ')||'點右側明細可補充地址或時間'}</p>
        </div>
        <div class="rollcall-btns">
          <button type="button" class="button rollcall-btn ${isYes?'is-yes':''}" data-action="rollcall-toggle" data-value="${esc(p.id+'|1')}" aria-pressed="${isYes}">搭車</button>
          <button type="button" class="button rollcall-btn ${isNo?'is-no':''}" data-action="rollcall-toggle" data-value="${esc(p.id+'|0')}" aria-pressed="${isNo}">不搭</button>
          <button type="button" class="button quiet rollcall-more" data-action="worksheet-ride" data-value="${esc(p.id+'|'+w.date)}" aria-label="${esc(p.name+' 搭乘明細')}">⋯</button>
        </div>
      </div>`;
    }).join('');
    return `<section class="admin-group" data-search-group>
      <div class="admin-group-head"><strong>${esc(title)}</strong><span class="muted small">${going} 位搭車 / 共 ${list.length} 位</span></div>
      <div class="admin-card-list">${cards}</div>
    </section>`;
  }).join('');
  const saveBar=rollcallDraft.size?`<div class="sticky-save-bar">
    <div class="sticky-save-info"><strong>已修改 ${rollcallDraft.size} 筆</strong><span class="muted small">尚未儲存</span></div>
    <div class="actions">
      <button type="button" class="button quiet" data-action="rollcall-cancel">取消</button>
      <button type="button" class="button primary" data-action="rollcall-save">儲存變更</button>
    </div>
  </div>`:'';
  return `<section class="panel rollcall-week-bar">
      <button type="button" class="button quiet rollcall-step" data-action="rollcall-step" data-value="-1" ${idx<=0?'disabled':''} aria-label="上一週">◀</button>
      <div class="rollcall-week-center">
        <select id="rollcall-date" aria-label="選擇點名日期" class="rollcall-date-select">${optionList(openWeeks.map(item=>[item.date,`${dateShort(item.date)}（${toDate(item.date).slice(-3)}）`]),w.date)}</select>
        <div class="rollcall-stats">
          <span class="stat-pill is-yes">搭車 ${yesCount}</span>
          <span class="stat-pill is-no">不搭 ${noCount}</span>
          <span class="stat-pill is-pending">待確認 ${pendingCount}</span>
        </div>
      </div>
      <button type="button" class="button quiet rollcall-step" data-action="rollcall-step" data-value="1" ${idx>=openWeeks.length-1?'disabled':''} aria-label="下一週">▶</button>
    </section>
    <div class="admin-toolbar">
      <input type="search" class="admin-search" data-card-search="rollcall" value="${esc(rollcallSearch)}" placeholder="搜尋姓名、小組或地址…">
      <div class="filter-pills" role="group" aria-label="出席篩選">
        ${[['all','全部'],['pending','待確認'],['yes','搭車'],['no','不搭']].map(([k,text])=>`<button type="button" class="button ${rollcallFilter===k?'primary':'quiet'}" data-action="rollcall-filter" data-value="${k}">${text}</button>`).join('')}
      </div>
    </div>
    ${groupsHtml||empty('沒有符合篩選條件的長輩。')}
    ${saveBar}`;
}
async function quickUpdatePersonGroup(id,group,selectEl) {
  const person=data.state.people.find(p=>p.id===id);
  if(!person) return;
  const prev=person.group||'';
  if(group===prev) return;
  selectEl.disabled=true;
  try {
    await request('/api/dispatch-roster',{method:'PUT',body:{list:'people',revision:data.revision,rows:[{...person,group}],rides:[]}});
    await load();
    toast(group?`已將「${person.name}」設為 ${group}`:`已清除「${person.name}」的小組註記`);
  } catch(error) {
    selectEl.value=prev;
    toast(error.message);
  } finally {
    selectEl.disabled=false;
  }
}
function rosterPeopleCardsView() {
  const titles=dispatchTripOptions();
  const historical=[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date));
  const query=peopleSearch.trim().toLowerCase();
  const matchGroup=p=>peopleGroupFilter==='ALL'?true:peopleGroupFilter==='UNSET'?!p.group:p.group===peopleGroupFilter;
  const filteredPeople=data.state.people.filter(matchGroup);
  const active=filteredPeople.filter(p=>!p.inactive);
  const paused=filteredPeople.filter(p=>p.inactive);
  const renderList=(list,isPaused)=>{
    if(!list.length) return '';
    return `<section class="admin-group" data-search-group>
      <div class="admin-group-head"><strong>${isPaused?'暫停搭車':'現行搭車長輩'}</strong><span class="muted small">${list.length} 位</span></div>
      <div class="admin-card-list">${list.map(p=>{
        const tripId=personUsualTrip(p,historical);
        const tripName=titles.find(t=>t.id===tripId)?.name||'未分趟';
        const addr=p.pickup||p.home||'尚未填寫地址';
        const phone=[p.phone,p.landline].filter(Boolean).join(' / ')||'未填電話';
        const searchText=[p.name,p.group||'',tripName,addr,phone,p.note].join(' ').toLowerCase();
        const hidden=query&&!searchText.includes(query)?' hidden':'';
        return `<article class="admin-card${isPaused?' is-paused':''}" data-search-card="${esc(searchText)}"${hidden}>
          <div class="admin-card-body">
            <div class="admin-card-title"><strong>${esc(p.name)}</strong>${badge(isPaused?'暫停搭車':tripName,isPaused?'gray':'purple')}${p.referenceTime?`<span class="muted small">${esc(p.referenceTime)}</span>`:''}</div>
            <div class="person-group-row">
              <select class="group-pill-select${p.group?' has-group':''}" data-quick-group="${esc(p.id)}" aria-label="${esc(p.name+' 所屬小組')}">${groupOptionsHtml(p.group||'','＋ 選擇小組')}</select>
            </div>
            <p class="admin-card-line">${esc(addr)}</p>
            <p class="muted small admin-card-line">${esc(phone)}${p.companion?' · 隨行 '+esc(p.companion):''}</p>
            ${p.note?`<p class="muted small admin-card-note">${esc(p.note)}</p>`:''}
          </div>
          <div class="admin-card-actions">
            ${b('編輯','edit','edit-person','',p.id)}
            ${b('刪除',null,'delete-person','danger',p.id)}
          </div>
        </article>`;
      }).join('')}</div>
    </section>`;
  };
  const filterOptions=`<option value="ALL"${peopleGroupFilter==='ALL'?' selected':''}>全部小組</option>`+
    `<option value="UNSET"${peopleGroupFilter==='UNSET'?' selected':''}>尚未註記小組</option>`+
    elderGroupZones.map(([zone,list])=>`<optgroup label="${esc(zone)}">${list.map(g=>`<option value="${esc(g)}"${g===peopleGroupFilter?' selected':''}>${esc(g)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="admin-toolbar">
      <input type="search" class="admin-search" data-card-search="people" value="${esc(peopleSearch)}" placeholder="搜尋姓名、小組、電話或地址…">
      <select id="people-group-filter" class="group-filter-select" aria-label="依小組篩選">${filterOptions}</select>
      ${b('新增長輩','plus','edit-person','primary','')}
    </div>
    ${renderList(active,false)}${renderList(paused,true)}${!filteredPeople.length?empty(peopleGroupFilter==='ALL'?'尚無長輩資料，點上方「新增長輩」開始建立。':'這個小組目前沒有註記長輩。'):''}`;
}
function rosterTableView() {
  const initial=dispatchDefault();
  dispatchYear ||= initial.slice(0,4);
  dispatchQuarter ||= initial.slice(-2);
  const key=dispatchYear+'-'+dispatchQuarter;
  const dates=data.state.weeks.filter(w=>dispatchQuarter==='ALL'?w.date.startsWith(dispatchYear+'-'):quarterKey(w.date)===key).sort((a,b)=>a.date.localeCompare(b.date));
  const selected=dates.some(w=>w.date===activeWeek&&!w.paused)?activeWeek:
    [...dates].reverse().find(w=>!w.paused&&w.date<=taipeiToday())?.date||dates.find(w=>!w.paused)?.date||'';
  const years=[...new Set([taipeiToday().slice(0,4),String(Number(taipeiToday().slice(0,4))+1),...data.state.weeks.map(w=>w.date.slice(0,4))])].sort();
  const titles=dispatchTripOptions();
  const historical=[...data.state.weeks].sort((a,b)=>b.date.localeCompare(a.date));
  const groups=new Map();
  const inactivePeople=[];
  for(const p of data.state.people) {
    const trip=p.defaultTrip??historical.flatMap(w=>w.rides).find(r=>r.personId===p.id&&(r.outTrip||r.backTrip));
    const id=typeof trip==='string'?trip:trip?.outTrip||trip?.backTrip||'';
    const entry={...p,defaultTrip:id};
    if(p.inactive) {
      inactivePeople.push(entry);
      continue;
    }
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(entry);
  }
  const headings=worksheetFields(allPeopleFields)+dates.map((w,i)=>{
    const headerClasses=[i===0?'worksheet-date-start':'',w.date===selected?'selected-date':''].filter(Boolean).join(' ');
    return '<th scope="col"'+(headerClasses?' class="'+headerClasses+'"':'')+'>'+esc(w.date.slice(5).replace('-','/'))+(w.paused?'<br>休會':'')+'</th>';
  }).join('')+(dates.length?'<th scope="col" class="worksheet-total-head">累計</th>':'');
  const labels=[['church','教會車－長輩接送'],['private','自用車－長輩接送'],['other','未分趟']];
  const span=allPeopleFields.length+dates.length+(dates.length?1:0);
  dispatchGrid={table:'people',dates,selected};
  const sections=labels.map(([section,label])=>{
    const ids=[...groups.keys()].filter(id=>section==='other'?!/^(church|private)-/.test(id):id.startsWith(section+'-')).sort((a,b)=>titles.findIndex(t=>t.id===a)-titles.findIndex(t=>t.id===b));
    if(section==='other'&&!ids.length) return '';
    return '<tr class="worksheet-band"><th scope="rowgroup" colspan="'+span+'"><span class="worksheet-sticky-label">'+label+'</span></th></tr>'+
      ids.map(id=>'<tr class="worksheet-section"><th scope="rowgroup" colspan="'+span+'"><span class="worksheet-sticky-label">'+esc(titles.find(t=>t.id===id)?.name||'未分趟')+'</span></th></tr>'+
        groups.get(id).map(p=>dispatchRow('people',p,dates,selected)).join('')).join('');
  }).join('');
  const inactiveSection=inactivePeople.length
    ? '<tr class="worksheet-band"><th scope="rowgroup" colspan="'+span+'"><span class="worksheet-sticky-label">暫停搭車</span></th></tr>'+
      inactivePeople.map(p=>dispatchRow('people',p,dates,selected)).join('')
    : '';
  const weekTotals=dates.length?`<tr class="worksheet-summary-row"><th scope="row" colspan="${allPeopleFields.length}"><span class="worksheet-sticky-label">每週總搭車人數</span></th>${dates.map(w=>{
    const totalCount=w.paused?'休':w.rides.filter(r=>r.status==='confirmed').reduce((sum,r)=>sum+Math.max(r.outCount,r.backCount),0);
    return `<td>${totalCount}</td>`;
  }).join('')}<td class="worksheet-total-cell">${dates.reduce((sum,w)=>sum+(w.paused?0:w.rides.filter(r=>r.status==='confirmed').reduce((s,r)=>s+Math.max(r.outCount,r.backCount),0)),0)}</td></tr>`:'';
  return '<div class="worksheet-controls"><label>年度 <select id="dispatch-year">'+optionList(years.map(y=>[y,y]),dispatchYear)+'</select></label>'+
    '<nav class="actions" aria-label="季度">'+[['ALL','全年'],['Q1','Q1'],['Q2','Q2'],['Q3','Q3'],['Q4','Q4']].map(([q,text])=>'<button type="button" data-action="dispatch-quarter" data-value="'+q+'" class="button '+(q===dispatchQuarter?'primary':'')+'" aria-pressed="'+(q===dispatchQuarter)+'">'+text+'</button>').join('')+'</nav>'+
    (selected?'<label>本週時間所屬日期 <select id="dispatch-week">'+optionList(dates.filter(w=>!w.paused).map(w=>[w.date,w.date]),selected)+'</select></label>':'')+
    '</div>'+(!dates.length?'<p class="muted">此區間尚無接送日期。請先到「同步加樂服事總表」讀取班表。</p>':'')+
    worksheetGrid('people',headings,sections+inactiveSection,dates.length>0,weekTotals);
}
function roster() {
  const modeTabs=`<div class="ride-tabs admin-mode-tabs" role="tablist" aria-label="長輩接送檢視模式">${[
    ['rollcall','本週點名'],['people','長輩資料'],['table','整季／年度總表']
  ].map(([id,text])=>`<button type="button" role="tab" class="button" data-action="roster-tab" data-value="${id}" aria-pressed="${rosterTab===id}">${text}</button>`).join('')}</div>`;
  const body=rosterTab==='rollcall'?rosterRollcallView():rosterTab==='people'?rosterPeopleCardsView():rosterTableView();
  return heading('長輩接送','點「搭車／不搭」即可完成本週點名；長輩名冊與整季統計隨時一鍵切換。')+modeTabs+body;
}
function driverRoster() {
  dispatchGrid={table:'drivers'};
  const orderedDrivers=[
    ...data.state.drivers.filter(row=>!row.inactive),
    ...data.state.drivers.filter(row=>row.inactive)
  ];
  const toggleBtn=b(driverViewMode==='cards'?'整表檢視':'卡片檢視',null,'driver-view-mode','quiet');
  if(driverViewMode==='table') {
    return heading('司機名單','編輯司機聯絡資料與車輛資料。每週實際排班由 SR 服事表同步。',toggleBtn)+
      worksheetGrid('drivers',worksheetFields(driverFields),orderedDrivers.map(row=>dispatchRow('drivers',row)).join(''));
  }
  const query=driverSearch.trim().toLowerCase();
  const active=orderedDrivers.filter(d=>!d.inactive);
  const paused=orderedDrivers.filter(d=>d.inactive);
  const renderGroup=(list,isPaused)=>{
    if(!list.length) return '';
    return `<section class="admin-group" data-search-group>
      <div class="admin-group-head"><strong>${isPaused?'暫停服事司機':'現行司機'}</strong><span class="muted small">${list.length} 位</span></div>
      <div class="admin-card-list">${list.map(d=>{
        const searchText=[d.name,d.phone,d.group,d.model,d.plates,d.status,d.email,d.note].join(' ').toLowerCase();
        const hidden=query&&!searchText.includes(query)?' hidden':'';
        return `<article class="admin-card${isPaused?' is-paused':''}" data-search-card="${esc(searchText)}"${hidden}>
          <div class="admin-card-body">
            <div class="admin-card-title"><strong>${esc(d.name)}</strong>${d.status?badge(d.status,isPaused?'gray':'green'):''}${d.group?badge(d.group,'purple'):''}</div>
            <p class="admin-card-line">${esc(d.phone||'未填手機')}${d.model||d.plates?' · '+esc([d.model,d.plates].filter(Boolean).join(' ')) :''}</p>
            ${d.email?`<p class="muted small admin-card-line">${esc(d.email)}</p>`:''}
            ${d.note?`<p class="muted small admin-card-note">${esc(d.note)}</p>`:''}
          </div>
          <div class="admin-card-actions">
            ${b('編輯','edit','edit-driver','',d.id)}
            ${b('刪除',null,'delete-driver','danger',d.id)}
          </div>
        </article>`;
      }).join('')}</div>
    </section>`;
  };
  return heading('司機名單','快速搜尋、新增、修改或刪除司機聯絡與車輛資料。',toggleBtn)+
    `<div class="admin-toolbar">
      <input type="search" class="admin-search" data-card-search="drivers" value="${esc(driverSearch)}" placeholder="搜尋司機姓名、手機、小組或車牌…">
      ${b('新增司機','plus','edit-driver','primary','')}
    </div>
    ${renderGroup(active,false)}${renderGroup(paused,true)}${!orderedDrivers.length?empty('尚無司機資料，點上方「新增司機」建立。'):''}`;
}
function worksheetGrid(table,head,rows,hasDates=false,footerRows='') {
  return '<form id="dispatch-grid" data-table="'+table+'"><div class="actions worksheet-tools">'+
    '<button class="button" type="button" data-action="worksheet-add">新增一列</button>'+
    '<button class="button primary" type="submit">儲存變更</button>'+
    (table==='people'&&hasDates?'<div class="worksheet-jump" role="group" aria-label="快速定位欄位">'+
      '<button class="button quiet" type="button" data-action="worksheet-jump" data-value="profile">個人資料</button>'+
      '<button class="button quiet" type="button" data-action="worksheet-jump" data-value="dates">前往日期欄</button></div>':'')+
    '<span data-grid-status role="status" aria-live="polite"></span></div>'+
    '<div class="table-wrap worksheet-wrap"><table class="worksheet worksheet-'+table+'"><thead><tr>'+head+
    '</tr></thead><tbody>'+rows+'</tbody>'+(footerRows?'<tfoot>'+footerRows+'</tfoot>':'')+'</table></div></form>';
}
function worksheetDirty(form=document.querySelector('#dispatch-grid')) {
  if(rollcallDraft.size>0) return true;
  return !!form&&[...form.querySelectorAll('input,select')].some(el=>el.type==='checkbox'?el.checked!==el.defaultChecked:
    el.tagName==='SELECT'?el.value!==[...el.options].find(o=>o.defaultSelected)?.value:el.value!==el.defaultValue);
}
function worksheetTime(value) {
  const text=value.trim().normalize('NFKC');
  return /^\d:\d{2}$/.test(text)?'0'+text:text;
}
function parseWorksheetRide(value, before, person, w) {
  const text=value.trim().normalize('NFKC');
  if(text&&!/^\d+$/.test(text)&&!['自行','自行前往','請假','不搭'].includes(text)) throw Error('日期欄請輸入 0–13、留空，或填「自行」。');
  const quantity=/^\d+$/.test(text)?Number(text):0;
  if(quantity>13) throw Error('搭乘人數最多 13 位。');
  const status=quantity?'confirmed':!text?'pending':text.startsWith('自行')?'self':'absent';
  const prefix=person.defaultTrip?.match(/^(church|private)-/)?.[0];
  const fallbackTrip=w.trips.find(t=>t.id===person.defaultTrip)?.id
    ||(prefix?w.trips.find(t=>t.id.startsWith(prefix))?.id:'')
    ||w.trips.find(t=>t.id===before?.outTrip||t.id===before?.backTrip)?.id
    ||w.trips[0]?.id||'';
  const outTrip=quantity?fallbackTrip:'';
  const backTrip=quantity?fallbackTrip:'';
  if(quantity&&!outTrip) throw Error(w.date+' 尚未建立任何接送趟次。');
  const companions=Math.max(0,quantity-1);
  return {...{time:'',pickup:'',dropoff:'',note:''},...before,personId:person.id,status,outTrip,backTrip,
    outCount:outTrip?quantity:0,backCount:backTrip?quantity:0,outCompanions:outTrip?companions:0,backCompanions:backTrip?companions:0,
    outCompanion:outTrip&&companions?before?.outCompanion||person.companion||'':'',
    backCompanion:backTrip&&companions?before?.backCompanion||person.companion||'':''};
}
async function saveWorksheet(form) {
  const button=form.querySelector('[type="submit"]');
  const message=form.querySelector('[data-grid-status]');
  const view=dispatchGrid;
  button.disabled=true;
  try {
    const rows=[], rides=new Map();
    for(const tr of form.querySelectorAll('[data-id]')) {
      const id=tr.dataset.id;
      const original=data.state[view.table].find(p=>p.id===id);
      const row={...original,id};
      let changed=false,weekTime;
      for(const input of tr.querySelectorAll('[data-field]')) {
        const field=input.dataset.field;
        const value=input.type==='checkbox'?input.checked:input.value.trim();
        const old=input.type==='checkbox'?input.defaultChecked:
          input.tagName==='SELECT'?[...input.options].find(o=>o.defaultSelected)?.value:input.defaultValue;
        if(field==='weekTime') {
          if(value!==old) weekTime=worksheetTime(value);
        } else if(field==='defaultTrip') {
          row[field]=value;
          changed ||= value!==old;
        } else if(value!==old||!original) {
          row[field]=field==='referenceTime'?worksheetTime(value):value;
          changed ||= value!==old;
        }
      }
      if(!original&&!changed&&weekTime===undefined&&![...tr.querySelectorAll('[data-date]')].some(el=>el.value)) continue;
      if(!row.name) throw Error('每一列都要填寫姓名。');
      if(changed||!original) {
        if(view.table==='people') {
          row.pickupNav=row.pickup!==original?.pickup?(row.pickup||''):row.pickupNav||'';
          if(row.pickup!==original?.pickup) row.pickupLabel='';
          row.pickup??='';
        }
        rows.push(row);
      }
      for(const input of tr.querySelectorAll('[data-date]')) {
        const {date}=input.dataset;
        const old=input.tagName==='SELECT'?([...input.options].find(o=>o.defaultSelected)?.value??''):input.defaultValue;
        if(input.disabled || (input.value===old&&(date!==view.selected||weekTime===undefined))) continue;
        const w=view.dates.find(w=>w.date===date);
        const before=w.rides.find(r=>r.personId===id);
        const ride=input.value!==old||!before?parseWorksheetRide(input.value,before,row,w):{...before};
        if(date===view.selected&&weekTime!==undefined) ride.time=weekTime;
        if(!rides.has(date)) rides.set(date,[]);
        rides.get(date).push(ride);
      }
    }
    if(!rows.length&&!rides.size) {message.textContent='沒有需要儲存的變更。';return;}
    await request('/api/dispatch-roster',{method:'PUT',body:{list:view.table,revision:data.revision,rows,
      rides:[...rides].map(([date,rows])=>({date,rows}))}});
    await load();
    toast('已儲存。');
  } catch(error) {message.textContent=error.message;}
  finally {button.disabled=false;}
}
function editWorksheetRide(value) {
  if(worksheetDirty()) throw Error('請先儲存變更，再開啟搭乘明細。');
  const [id,date]=value.split('|');
  const p=data.state.people.find(row=>row.id===id);
  const w=data.state.weeks.find(row=>row.date===date&&!row.paused);
  if(!p||!w) throw Error('請先將這一列存入名單。');
  const r=w.rides.find(row=>row.personId===id)||{personId:id,status:'pending',outTrip:'',backTrip:'',time:'',pickup:'',dropoff:'',note:'',outCount:0,backCount:0};
  const field=(key,label,max)=>'<label>'+label+'<input name="'+key+'" maxlength="'+max+'" value="'+esc(r[key]||'')+'"></label>';
  const leg=(key,title)=>'<label>'+title+'趟次<select name="'+key+'Trip">'+optionList([['','不安排'],...w.trips.map(t=>[t.id,t.name])],r[key+'Trip'])+
    '</select></label>'+field(key+'Count',title+'人數',2)+field(key+'Companion',title+'隨行人員',120);
  showDialog(p.name+' '+date+' 搭乘明細',
    '<label>搭乘狀態<select name="status">'+optionList(Object.entries(statuses).map(([id,[label]])=>[id,label]),r.status)+'</select></label>'+
    field('time','本週時間',5)+leg('out','去程')+leg('back','回程')+field('pickup','臨時上車地址',180)+
    field('dropoff','臨時下車地址',180)+field('note','本週備註',240),
    async values=>{
      const ride={...r,...values,time:worksheetTime(values.time)};
      for(const key of ['out','back']) {
        if(ride.status!=='confirmed') ride[key+'Trip']='';
        ride[key+'Count']=ride[key+'Trip']?Number(ride[key+'Count']):0;
        ride[key+'Companions']=Math.max(0,ride[key+'Count']-1);
        if(!ride[key+'Companions']) ride[key+'Companion']='';
      }
      if(ride.status==='confirmed'&&!ride.outTrip&&!ride.backTrip) throw Error('請至少選擇一個去程或回程趟次。');
      await request('/api/dispatch-roster',{method:'PUT',body:{list:'people',revision:data.revision,rows:[],rides:[{date,rows:[ride]}]}});
      await load();
      return '已儲存搭乘明細。';
    });
}
function manage() {
  const source=data.state.source;
  return heading('同步加樂服事總表','從 SR 確認版讀取每週司機、車輛及休會日期。')+
    '<section class="panel"><form id="sr-sync"><label>季度 <input name="quarter" required value="'+esc(source?.quarter||dispatchDefault())+
    '" pattern="20[0-9]{2}-Q[1-4]" placeholder="2027-Q1"></label><p data-sr-status role="status"></p>'+
    '<button type="submit" class="button primary">預覽 SR 班表</button></form>'+
    (source?.syncedAt?'<p class="muted">上次同步 '+esc(new Date(source.syncedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}))+'</p>':'')+
    (dispatchPreview?'<div class="sr-preview"><h2>'+esc(dispatchPreview.quarter)+' 班表預覽</h2>'+
      (dispatchPreview.issues.length?'<ul>'+dispatchPreview.issues.map(issue=>'<li>'+esc(issue)+'</li>').join('')+'</ul>':
        '<button class="button primary" type="button" data-action="apply-sr">套用班表</button>')+
      '<div class="table-wrap"><table><thead><tr><th>日期</th><th>接送趟次與司機</th></tr></thead><tbody>'+
      dispatchPreview.changes.map(w=>'<tr><td>'+w.date+'</td><td>'+(w.paused?'休會':w.trips.map(t=>esc(t.name+' · '+t.vehicle+' · '+driver(t.driverId))).join('<br>')||'待安排')+
        '</td></tr>').join('')+'</tbody></table></div></div>':'')+'</section>';
}
async function previewSr(form) {
  const status=form.querySelector('[data-sr-status]');
  const button=form.querySelector('[type="submit"]');
  const quarter=form.elements.quarter.value.trim().toUpperCase();
  status.textContent='正在讀取 SR…';
  button.disabled=true;
  form.parentElement.querySelector('.sr-preview')?.remove();
  dispatchPreview=null;
  try {
    const result=await request('/api/sr-dispatch',{method:'POST',body:{quarter,action:'preview'}});
    dispatchPreview={...result,quarter};
    render();
  } catch(error) {status.textContent=error.message;}
  finally {button.disabled=false;}
}
async function applySr() {
  const {quarter,revision,previewToken}=dispatchPreview;
  const button=document.querySelector('[data-action="apply-sr"]');
  button.disabled=true;
  try {
    const result=await request('/api/sr-dispatch',{method:'POST',body:{quarter,revision,previewToken,action:'apply'}});
    dispatchPreview=null;
    dispatchYear=quarter.slice(0,4);
    dispatchQuarter=quarter.slice(-2);
    await load();
    toast('已同步 '+result.weeks+' 個日期。');
  } finally {button.disabled=false;}
}
let membersCache=null,intakeCache=null;
function members() {
  return heading('管理人員權限','新增帳號後，對方可使用登記的 Google 帳號登入網站。',b('新增帳號','plus','member','primary'))+
    (membersCache?`<div class="admin-card-list">${membersCache.members.map(m=>`<article class="admin-card">
      <div class="admin-card-body">
        <div class="admin-card-title"><span class="avatar">${esc(m.name.slice(0,1))}</span><strong>${esc(m.name)}</strong>${badge(labels[m.role],'purple')}</div>
        <p class="admin-card-line">${esc(m.email)}</p>
        ${m.driver_id?`<p class="muted small admin-card-line">綁定司機：${esc(driver(m.driver_id))}</p>`:''}
      </div>
      <div class="admin-card-actions">${b('編輯','edit','member','',m.email)}${m.email!==membersCache.self?b('移除',null,'remove-member','danger',m.email):''}</div>
    </article>`).join('')}</div>`:empty('正在讀取同工帳號…'))+
    '<div class="panel" style="margin-top:14px"><h3>網站角色</h3><p>管理員可維護名冊、班次、申請與權限。聯絡同工可更新每週搭乘。司機只可查閱及回報自己負責的趟次。</p></div>';
}
let checkinLogYear='',checkinLogQuarter='',checkinLogOnlyRecorded=false;
function checkinLog() {
  const initial=dispatchDefault();
  checkinLogYear ||= initial.slice(0,4);
  checkinLogQuarter ||= initial.slice(-2);
  const years=[...new Set([taipeiToday().slice(0,4),...data.state.weeks.map(w=>w.date.slice(0,4))])].sort().reverse();
  const weeks=data.state.weeks
    .filter(w=>!w.paused && w.date.startsWith(checkinLogYear+'-') && (checkinLogQuarter==='ALL'||quarterKey(w.date)===checkinLogYear+'-'+checkinLogQuarter))
    .sort((a,b)=>b.date.localeCompare(a.date));
  const visible=checkinLogOnlyRecorded?weeks.filter(w=>Object.keys(w.checkins||{}).length>0):weeks;
  const cards=visible.map(w=>{
    const groups=vehicleGroups(w,w.trips);
    const doneCount=groups.filter(g=>g.status.returnedAt).length;
    const activeCount=groups.filter(g=>g.status.departedAt&&!g.status.returnedAt).length;
    const weekBadge=groups.length&&doneCount===groups.length
      ?badge(`${doneCount} / ${groups.length} 已完成`,'green')
      :(doneCount||activeCount)
        ?badge(`出車 ${doneCount+activeCount} / ${groups.length}`,'amber')
        :badge('尚未回報','gray');
    const rows=groups.map(g=>{
      const assigned=driver(g.driverId);
      const dep=clockTime(g.status.departedAt);
      const ret=clockTime(g.status.returnedAt);
      const depBy=g.status.departedBy&&g.status.departedBy!==assigned?`（${g.status.departedBy} 回報）`:'';
      const retBy=g.status.returnedBy&&g.status.returnedBy!==assigned?`（${g.status.returnedBy} 回報）`:'';
      const statusBadge=ret?badge('已完成','green'):dep?badge('已出車','amber'):badge('尚未出車','gray');
      const reset=dep||ret?b('重設',null,'vehicle-checkin','quiet checkin-reset-btn',`${g.key}|reset|${w.date}`):'';
      return `<div class="checkin-vehicle-row">
        <div class="checkin-vehicle-head">
          <div><strong>${esc(g.label)}</strong><span class="muted small"> · 司機 ${esc(assigned)}</span></div>
          <div class="actions">${statusBadge}${reset}</div>
        </div>
        <dl class="checkin-times">
          <div><dt>出車時間</dt><dd>${dep?esc(dep+depBy):'<span class="muted">尚未回報</span>'}</dd></div>
          <div><dt>回程送完</dt><dd>${ret?esc(ret+retBy):'<span class="muted">尚未回報</span>'}</dd></div>
        </dl>
      </div>`;
    }).join('');
    return `<section class="panel checkin-week-card">
      <div class="checkin-week-head">
        <div><h2>${esc(dateShort(w.date))}</h2><p class="muted small">${esc(toDate(w.date))}</p></div>
        ${weekBadge}
      </div>
      <div class="checkin-vehicle-list">${rows||'<p class="muted small">這一週尚未安排車輛。</p>'}</div>
    </section>`;
  }).join('');
  return heading('出車紀錄','查看每週教會車與自用車的司機出車與回程送完時間。')+
    '<div class="worksheet-controls checkin-controls"><label>年度 <select id="checkin-year">'+optionList(years.map(y=>[y,y]),checkinLogYear)+'</select></label>'+
    '<nav class="actions" aria-label="季度篩選">'+[['ALL','全年'],['Q1','Q1'],['Q2','Q2'],['Q3','Q3'],['Q4','Q4']].map(([q,text])=>
      '<button type="button" data-action="checkin-quarter" data-value="'+q+'" class="button '+(q===checkinLogQuarter?'primary':'')+'" aria-pressed="'+(q===checkinLogQuarter)+'">'+text+'</button>').join('')+'</nav>'+
    '<button type="button" data-action="checkin-only-recorded" class="button '+(checkinLogOnlyRecorded?'primary':'')+'" aria-pressed="'+checkinLogOnlyRecorded+'">只看已有紀錄</button></div>'+
    `<div class="checkin-log-list">${cards||empty(checkinLogOnlyRecorded?'這個區間尚無司機出車紀錄。':'這個區間尚未安排接送日期。')}</div>`;
}
function intake() {
  const items=intakeCache?.items||[];
  const pendingCount=items.filter(m=>m.status!=='done').length;
  const visible=intakeFilter==='new'?items.filter(m=>m.status!=='done'):items;
  return heading('接送與招募申請','查看從團契對外頁面送出的申請。')+
    `<div class="filter-pills" style="margin-bottom:12px" role="group" aria-label="申請狀態篩選">
      <button type="button" class="button ${intakeFilter==='new'?'primary':'quiet'}" data-action="intake-filter" data-value="new">待處理（${pendingCount}）</button>
      <button type="button" class="button ${intakeFilter==='all'?'primary':'quiet'}" data-action="intake-filter" data-value="all">全部（${items.length}）</button>
    </div>`+
    (intakeCache?(visible.length?`<div class="admin-card-list">${visible.map(m=>`<article class="admin-card${m.status==='done'?' is-paused':''}">
      <div class="admin-card-body">
        <div class="admin-card-title"><span class="avatar">${esc(m.name.slice(0,1))}</span><strong>${esc(m.name)}</strong>${badge(m.kind==='ride'?'接送申請':'司機報名','purple')}${badge(m.status==='done'?'已處理':'待處理',m.status==='done'?'green':'amber')}</div>
        <p class="admin-card-line">${phoneLink(m.phone,'撥打')||esc(m.phone)}</p>
        ${m.note?`<p class="admin-card-note">${esc(m.note)}</p>`:''}
        <p class="muted small admin-card-line">申請日期：${esc(m.created_at.slice(0,10))}</p>
      </div>
      <div class="admin-card-actions">${b(m.status==='done'?'重開':'標為完成',null,'intake-status',m.status==='done'?'quiet':'primary',m.id)}</div>
    </article>`).join('')}</div>`:empty(intakeFilter==='new'?'目前沒有待處理的申請。':'目前沒有任何申請。')):empty('正在讀取申請…'));
}
function publicContent(path) {
  if(path==='/about') return `<div class="caleb-story">
      <header class="story-heading"><h1>認識加樂</h1><p>我們是為主預備道路，陪長輩回家的幸福運將。</p></header>
      <figure class="verse-card" aria-labelledby="verse-heading">
        <h2 id="verse-heading">以賽亞書 46:4</h2>
        <blockquote>
          <p>「即使你們年老髮白的時候，<br>我仍然一如既往地扶持你們。<br>我造了你們，必照顧你們，<br>扶持你們，拯救你們。」</p>
          <p lang="en">I will be your God throughout your lifetime<br>— until your hair is white with age.<br>I made you, and I will care for you.<br>I will carry you along and save you.</p>
        </blockquote>
      </figure>
      <section class="story-video" aria-labelledby="caleb-video-title">
        <h2 id="caleb-video-title">加樂接送影片</h2>
        <div class="story-player"><video src="${onPages?'./':'/'}caleb-intro.mp4?v=audio2" controls playsinline preload="metadata" aria-labelledby="caleb-video-title"></video></div>
      </section>
    </div>`;
  const ride=path==='/apply';
  return heading(ride?'長輩接送申請':'司機報名',ride?'留下聯絡資訊，同工會與你確認搭乘需求及可安排的車趟。':'留下聯絡資訊，同工會與你確認可服事的時段及駕駛安全講習。')+
    `<section class="panel">${b('填寫表單','arrow','apply','primary',ride?'ride':'driver')}</section>`;
}
const isPickupPath=path=>path==='/'||path==='/rides';
function render() {
  const path=currentPath();
  if(!isPickupPath(path)||!publicMode()) {guestPickup=null;guestPhone=null;}
  if(publicNav.some(([href])=>href===path)) {
    app.innerHTML=shell(path,publicContent(path));
    return;
  }
  if(!data) {
    const message=loadError?.message||'登入後即可查看你的接送安排。';
    app.innerHTML=`<div class="public-shell"><header class="public-nav">${brand()}<div class="actions">${a('返回首頁','home','/')}${loginButton()}</div></header>
      <main><section class="panel sign-in"><h1>福音車同工專區</h1><p>${esc(message)}</p>
      ${b('重新載入',null,'reload','primary')}</section></main></div>`;
    return;
  }
  const screens={'/':ridesPage,'/rides':ridesPage,'/shifts':shifts,'/safety':safety,'/roster':roster,'/drivers':driverRoster,'/checkins':checkinLog,'/manage':manage,'/members':members,'/intake':intake};
  const protectedPage=adminNav.some(row=>row[0]===path);
  if(protectedPage&&!admin()) {
    app.innerHTML=shell(path,heading('管理後台','請使用管理者帳號登入。')+
      loginButton('登入後台','primary'));
    return;
  }
  app.innerHTML=shell(path==='/'?'/rides':path,screens[path]?.()||empty('找不到此頁面。'));
}

async function refreshExtra(path=currentPath()) {
  if(!data||(path!=='/safety'&&!admin())) return;
  try {
    if(path==='/safety') {
      if(safetyInfo) return;
      safetyInfo=await request(publicMode()?'/api/public-safety-guide':'/api/safety-guide');
      safetyLoadError=false;
    }
    else if(path==='/members') membersCache=await request('/api/members');
    else if(path==='/intake') intakeCache=await request('/api/intake');
    else return;
    if(currentPath()===path&&!document.querySelector('dialog[open]')) render();
  } catch(error) {
    if(path==='/safety') {safetyLoadError=true;if(currentPath()===path) render();}
    toast(error.message);
  }
}
function navigate(path) {
  if(data&&((publicMode()&&path==='/rides')||(path==='/'&&publicWorkspace?.state.source))&&activeWeek!==publicWorkspace?.state.activeDate) {
    activeWeek=publicWorkspace?.state.activeDate;
    selectedTrip=null;
  }
  if(currentPath()!==path) history.pushState({},'',pageHref(path));
  render();
  refreshExtra(path);
  window.scrollTo(0,0);
}
function showDialog(title,body,submit,label='儲存') {
  document.querySelector('dialog')?.remove();
  const dialog=document.createElement('dialog');
  dialog.innerHTML=`<div class="dialog-inner"><div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>
    <button class="button quiet" type="button" data-close aria-label="關閉">${icon('close')}</button></div>
    <form><div class="form-grid">${body}</div><p class="form-error" role="alert"></p>
    <div class="form-foot"><button type="button" class="button" data-close>${submit?'取消':'關閉'}</button>
    ${submit?`<button type="submit" class="button primary">${esc(label)}</button>`:''}</div></form></div>`;
  dialog.setAttribute('aria-labelledby','dialog-title');
  document.body.append(dialog);
  dialog.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>dialog.close()));
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!submit) return;
    const button=dialog.querySelector('[type=submit]');
    const error=dialog.querySelector('.form-error');
    error.textContent='';
    button.disabled=true;
    try {
      const result=await submit(Object.fromEntries(new FormData(event.target)));
      dialog.close();
      toast(result||'已儲存');
    } catch(problem) {
      error.textContent=problem.message;
    } finally {button.disabled=false;}
  });
  dialog.showModal();
}
function unlockRides() {
  const currentData=data;
  showDialog('請輸入司機手機號碼',
    '<label class="wide">手機號碼<input name="phone" type="tel" inputmode="tel" placeholder="請輸入司機手機號碼" maxlength="40" autocomplete="off" required autofocus></label>',
    async fields=>{
      const dialog=document.querySelector('dialog[open]');
      const result=await request('/api/team-state',{method:'POST',body:{phone:fields.phone}});
      if(!isPickupPath(currentPath())||data!==currentData||!dialog?.open||!dialog.isConnected) return;
      if(result.date!==activeWeek) throw new Error('本週接送日期已更新，請重新整理後再試。');
      guestPickup=result;
      guestPhone=fields.phone;
      render();
      return '已開啟接送名單，現在可操作出車回報。';
    },'確認');
}
function confirmVehicleCheckin(value) {
  const [key,step,targetDate]=value.split('|');
  const w=targetDate?data.state.weeks.find(item=>item.date===targetDate):week();
  if(!w) return;
  const group=vehicleGroups(w,w.trips).find(g=>g.key===key);
  const label=group?.label||key;
  const title=step==='depart'?'確認出車回報':step==='return'?'確認回程已送完':'重設出車狀態';
  const desc=step==='depart'
    ?`確定要回報「${label}」已出車？系統將記錄時間並立即推播通知到 LINE 群組。`
    :step==='return'
      ?`確定要回報「${label}」回程已全部送完？系統將記錄時間並立即推播通知到 LINE 群組。`
      :`確定要重設「${label}」的出車與回程紀錄？`;
  const btnLabel=step==='depart'?'確認出車':step==='return'?'確認已送完':'重設';
  showDialog(title,`<p class="wide">${esc(desc)}</p>`,async()=>{
    const body={vehicleKey:key,step,...(publicMode()?{phone:guestPhone}:{date:w.date})};
    const result=await request('/api/vehicle-checkin',{method:'POST',body});
    w.checkins=result.checkins;
    if(result.revision!==undefined) data.revision=result.revision;
    render();
    if(step==='reset') return '已重設出車狀態。';
    if(result.alreadyRecorded) return '此狀態已經回報過了。';
    const actionText=step==='depart'?'已回報出車':'已回報回程送完';
    return result.line?.sent?actionText+'，並已推播至 LINE 群組。':actionText+'（尚未設定 LINE 推播金鑰）。';
  },btnLabel);
}
const input=(label,name,value='',options={})=>{
  const {type='text',wide=false,required=false,max=180,min='',upper=''}=options;
  return `<label class="${wide?'wide':''}">${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" maxlength="${max}" ${min!==''?'min="'+min+'"':''} ${upper!==''?'max="'+upper+'"':''} ${required?'required':''}></label>`;
};
const area=(label,name,value='',max=240)=>`<label class="wide">${esc(label)}<textarea name="${name}" rows="3" maxlength="${max}">${esc(value)}</textarea></label>`;
const option=(id,name,selected)=>`<option value="${esc(id)}" ${selected===id?'selected':''}>${esc(name)}</option>`;
const select=(label,name,options,value='')=>`<label>${esc(label)}<select name="${name}">${options.map(([id,text])=>option(id,text,value)).join('')}</select></label>`;
function editActual(id) {
  const t=trips().find(item=>item.id===id);
  showDialog('回報實際搭乘｜'+t.name,
    input('去程實際人數','actualOut',t.actualOut??'',{type:'number',min:0,upper:100})+
    input('回程實際人數','actualBack',t.actualBack??'',{type:'number',min:0,upper:100})+
    `<p class="wide muted small">原安排去程 ${total(t,'out')} 位、回程 ${total(t,'back')} 位。</p>`,
    async fields=>{
      const number=key=>fields[key]===''?null:Number(fields[key]);
      await request('/api/actual',{method:'PUT',body:{revision:data.revision,date:activeWeek,trip:id,actualOut:number('actualOut'),actualBack:number('actualBack')}});
      await load();
    });
}
function editMember(email) {
  const m=membersCache?.members.find(item=>item.email===email);
  showDialog(m?'編輯同工帳號':'新增同工帳號',
    input('顯示姓名','name',m?.name,{required:true,max:60})+
    (m?`<label>Google 帳號信箱<input type="email" name="email" value="${esc(m.email)}" readonly></label>`:input('Google 帳號信箱','email','',{type:'email',required:true,max:160}))+
    select('網站角色','role',Object.entries(labels),m?.role||'coordinator')+
    select('綁定司機（僅司機角色）','driver_id',[['','未綁定'],...data.state.drivers.map(d=>[d.id,d.name])],m?.driver_id),
    async fields=>{
      await request('/api/members',{method:'PUT',body:fields});
      membersCache=await request('/api/members');
      await load();
    });
}
function removeMember(email) {
  showDialog('移除同工帳號',`<p class="wide">移除 ${esc(email)} 的網站使用權限？</p>`,async ()=>{
    await request('/api/members',{method:'DELETE',body:{email}});
    membersCache=await request('/api/members');
    render();
  },'移除');
}
function openApply(kind) {
  showDialog(kind==='ride'?'長輩接送申請':'福音車司機報名',
    input('姓名','name','',{required:true,max:60})+input('聯絡電話','phone','',{type:'tel',required:true,max:60})+
    area(kind==='ride'?'希望接送的區域或其他需求':'可服事時段或其他備註','note','',400)+
    '<div class="trap" aria-hidden="true"><label>網站<input name="website" tabindex="-1" autocomplete="off"></label></div>'+
    '<p class="wide muted small">送出後，由加樂團契同工使用聯絡資料與你確認安排。</p>',
    async fields=>{await request('/api/intake',{method:'POST',body:{...fields,kind}});return '已送出，同工會與你聯絡。';},'送出申請');
}
const actions={
  'safety-pdf':async()=>{
    const response=await siteFetch('/api/safety-guide.pdf');
    if(!response.ok) throw Error('請重新登入後查看訓練原檔。');
    const file=URL.createObjectURL(await response.blob());
    const link=document.createElement('a');
    link.href=file;
    link.download='CLC-driving-guide.pdf';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(file),30_000);
  },
  'worksheet-add':()=>{
    const table=document.querySelector('#dispatch-grid');
    const row=dispatchRow(dispatchGrid.table,{id:crypto.randomUUID()},dispatchGrid.dates,dispatchGrid.selected);
    table.querySelector('tbody').insertAdjacentHTML('beforeend',row);
    table.querySelector('tbody tr:last-child input[data-field="name"]').focus();
  },
  'worksheet-ride':editWorksheetRide,
  'worksheet-jump':value=>{
    const wrap=document.querySelector('.worksheet-wrap');
    if(!wrap) return;
    const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
    if(value==='profile') {wrap.scrollTo({left:0,behavior});return;}
    const target=wrap.querySelector('.worksheet thead th.selected-date')||wrap.querySelector('.worksheet thead th.worksheet-date-start');
    if(!target) return;
    const stickyWidth=wrap.querySelector('.worksheet thead th.worksheet-sticky-name')?.offsetWidth||0;
    wrap.scrollTo({left:Math.max(0,target.offsetLeft-stickyWidth-8),behavior});
  },
  'dispatch-quarter':q=>{
    if(worksheetDirty()) throw Error('請先儲存變更，再切換季度。');
    dispatchQuarter=q;
    render();
  },
  'roster-tab':tab=>{
    if(tab!==rosterTab&&worksheetDirty()) throw Error('請先儲存變更，再切換頁籤。');
    rosterTab=tab;
    render();
  },
  'rollcall-step':step=>{
    if(rollcallDraft.size) throw Error('請先儲存或取消目前的點名修改。');
    const openWeeks=data.state.weeks.filter(w=>!w.paused).sort((a,b)=>a.date.localeCompare(b.date));
    const idx=openWeeks.findIndex(w=>w.date===rollcallDate)+Number(step);
    if(openWeeks[idx]) {rollcallDate=openWeeks[idx].date;render();}
  },
  'rollcall-filter':f=>{rollcallFilter=f;render();},
  'rollcall-toggle':value=>{
    const [personId,target]=value.split('|');
    const w=data.state.weeks.find(item=>item.date===rollcallDate&&!item.paused);
    if(!w) return;
    const orig=rideSimpleValue(w.rides.find(r=>r.personId===personId));
    const current=rollcallDraft.has(personId)?rollcallDraft.get(personId):orig;
    const isTarget=target==='1'?/^[1-9]\d*$/.test(current):current===target;
    const next=isTarget?'':target;
    if(next===orig) rollcallDraft.delete(personId);
    else rollcallDraft.set(personId,next);
    render();
  },
  'rollcall-save':saveRollcall,
  'rollcall-cancel':()=>{rollcallDraft.clear();render();},
  'edit-person':editPersonDialog,
  'delete-person':deletePersonDialog,
  'driver-view-mode':()=>{
    if(driverViewMode==='table'&&worksheetDirty()) throw Error('請先儲存工作表變更，再切換檢視。');
    driverViewMode=driverViewMode==='cards'?'table':'cards';
    render();
  },
  'edit-driver':editDriverDialog,
  'delete-driver':deleteDriverDialog,
  'intake-filter':f=>{intakeFilter=f;render();},
  'checkin-quarter':q=>{checkinLogQuarter=q;render();},
  'checkin-only-recorded':()=>{checkinLogOnlyRecorded=!checkinLogOnlyRecorded;render();},
  'apply-sr':applySr,
  menu:()=>document.querySelector('.side').classList.toggle('open'),
  reload:load,
  trip:id=>{selectedTrip=id;navigate('/rides');},
  'all-rides':()=>{selectedTrip=null;navigate('/rides');},
  'calendar-month':value=>{
    const step=Number(value);
    const [year,month]=shiftMonth.split('-').map(Number);
    shiftMonth=step?dateKey(shiftDate(year,month-1+step)).slice(0,7):taipeiToday().slice(0,7);
    render();
  },
  'calendar-trip':value=>{
    [activeWeek,selectedTrip]=value.split('|');
    navigate('/rides');
  },
  'choose-calendar':chooseCalendar,
  'install-app':async()=>{
    if(installPromptEvent) {
      const promptEvent=installPromptEvent;
      installPromptEvent=null;
      await promptEvent.prompt();
      const choice=await promptEvent.userChoice.catch(()=>null);
      if(choice?.outcome==='accepted') toast('正在將「加樂福音車」加到手機桌面…');
      render();
      return;
    }
    if(inLineBrowser) {
      const url=new URL(location.href);
      url.searchParams.set('view','rides');
      url.searchParams.set('openExternalBrowser','1');
      showDialog('加到手機桌面',
        `<div class="wide install-guide">
          <p>目前在 LINE 內建瀏覽器中，無法直接新增桌面捷徑。</p>
          <p>請先用手機的 Safari 或 Chrome 開啟，再點「加到手機桌面」即可新增<strong>加樂福音車</strong>捷徑。</p>
          <a class="button primary" href="${esc(url.href)}" target="_self">用 Safari / Chrome 開啟</a>
        </div>`);
      return;
    }
    if(isIosDevice()) {
      showDialog('加到手機桌面（iPhone / iPad）',
        `<div class="wide install-guide">
          <p>Apple 限制網站不能自動建立捷徑，請依以下 3 步驟加入：</p>
          <ol class="install-steps">
            <li>點螢幕下方（或網址列旁）的<strong>「分享」</strong>按鈕（方框加向上箭頭）</li>
            <li>往下滑，點選<strong>「加入主畫面」</strong></li>
            <li>名稱已自動填好<strong>「加樂福音車」</strong>，點右上角<strong>「新增」</strong>就完成了！</li>
          </ol>
        </div>`);
      return;
    }
    showDialog('加到手機桌面',
      `<div class="wide install-guide">
        <p>請點瀏覽器右上角選單（<strong>⋮</strong>），選擇<strong>「加到主畫面」</strong>或<strong>「安裝應用程式」</strong>。</p>
        <p class="muted small">捷徑名稱已預設為<strong>「加樂福音車」</strong>，加入後即可從桌面一鍵開啟。</p>
      </div>`);
  },
  'unlock-rides':unlockRides,
  'vehicle-checkin':confirmVehicleCheckin,
  'team-link':()=>showDialog('同工共用連結',`<p class="wide">開啟連結即可查看本週接送名單。</p>
    <input class="wide" aria-label="同工共用連結" readonly value="${esc(data.teamLink)}">`,
    async()=>{await navigator.clipboard.writeText(data.teamLink);return '同工共用連結已複製。';},'複製連結'),
  actual:editActual,member:editMember,'remove-member':removeMember,apply:openApply,
  'admin-logout':async()=>{
    const {url}=await request('/api/admin-logout',{method:'POST',body:{}});
    if(!onPages) return location.assign(url);
    data=null;
    membersCache=intakeCache=safetyInfo=dispatchPreview=guestPickup=null;
    navigate('/rides');
    await load();
  },
  'intake-status':async id=>{
    const item=intakeCache.items.find(row=>row.id===id);
    await request('/api/intake',{method:'PATCH',body:{id,status:item.status==='done'?'new':'done'}});
    await refreshExtra('/intake');
    toast('已更新申請狀態');
  }
};
app.addEventListener('click',async event=>{
  const login=event.target.closest('a[data-popup-login]');
  if(login&&onPages&&inLineBrowser) {
    toast('如果 LINE 沒有跳轉，請從「⋯」選單選擇「在瀏覽器開啟」。');
    return;
  }
  if(login&&onPages&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&event.button===0) {
    event.preventDefault();
    if(loginPending) return;
    loginPopup=window.open(login.href,'caleb-login','popup=yes,width=520,height=660');
    if(!loginPopup) toast('請允許彈出視窗後，重新點「管理者登入」。');
    return;
  }
  const link=event.target.closest('a[data-nav]');
  if(link&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&event.button===0) {
    event.preventDefault();
    const path=readPath(new URL(link.href));
    if(path!==currentPath()&&worksheetDirty()) {toast('請先儲存變更。');return;}
    if(currentPath()==='/rides'&&path==='/roster'&&activeWeek) {
      dispatchYear=activeWeek.slice(0,4);
      dispatchQuarter=quarterKey(activeWeek).slice(-2);
      rollcallDate=activeWeek;
    }
    if(isPickupPath(path)) selectedTrip=null;
    navigate(path);
    return;
  }
  const button=event.target.closest('button[data-action]');
  if(!button) return;
  try {await actions[button.dataset.action]?.(button.dataset.value);} catch(error) {toast(error.message);}
});
app.addEventListener('input',event=>{
  const search=event.target.closest('input[data-card-search]');
  if(!search) return;
  const target=search.dataset.cardSearch;
  const q=search.value.trim().toLowerCase();
  if(target==='rollcall') rollcallSearch=search.value;
  else if(target==='people') peopleSearch=search.value;
  else if(target==='drivers') driverSearch=search.value;
  for(const card of app.querySelectorAll('[data-search-card]')) {
    card.hidden=Boolean(q)&&!card.dataset.searchCard.includes(q);
  }
  for(const group of app.querySelectorAll('[data-search-group]')) {
    const anyVisible=[...group.querySelectorAll('[data-search-card]')].some(el=>!el.hidden);
    group.hidden=!anyVisible;
  }
});
app.addEventListener('submit',event=>{
  if(event.target.id==='dispatch-grid') {
    event.preventDefault();
    saveWorksheet(event.target);
  }
  if(event.target.id==='sr-sync') {
    event.preventDefault();
    previewSr(event.target);
  }
});
app.addEventListener('paste',event=>{
  const input=event.target.closest('#dispatch-grid input[type="text"]');
  const text=event.clipboardData?.getData('text/plain');
  if(!input||!text||!/[\t\n]/.test(text)) return;
  event.preventDefault();
  const cell=input.closest('td');
  const rows=[...input.closest('tbody').querySelectorAll('tr[data-id]')];
  const offset=rows.indexOf(cell.parentElement);
  text.replace(/\r/g,'').replace(/\n$/,'').split('\n').forEach((line,i)=>{
    line.split('\t').forEach((value,j)=>{
      const target=rows[offset+i]?.cells[cell.cellIndex+j]?.querySelector('input[type="text"]:enabled');
      if(target) target.value=value;
    });
  });
});
app.addEventListener('keydown',event=>{
  const input=event.target.closest('#dispatch-grid input[type="text"]');
  if(!input||!['Enter','ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const cell=input.closest('td');
  const rows=[...input.closest('tbody').querySelectorAll('tr[data-id]')];
  const down=event.key!=='ArrowUp'&&!(event.key==='Enter'&&event.shiftKey);
  rows[rows.indexOf(cell.parentElement)+(down?1:-1)]?.cells[cell.cellIndex]?.querySelector('input:enabled,select')?.focus();
});
window.addEventListener('beforeunload',event=>{
  if(worksheetDirty()) {event.preventDefault();event.returnValue='';}
});
app.addEventListener('change',event=>{
  if(event.target.dataset.quickGroup) {
    quickUpdatePersonGroup(event.target.dataset.quickGroup,event.target.value,event.target);
    return;
  }
  if(event.target.id==='people-group-filter') {
    peopleGroupFilter=event.target.value;
    render();
    return;
  }
  if(event.target.id==='rollcall-date') {
    if(rollcallDraft.size) {
      event.target.value=rollcallDate;
      toast('請先儲存或取消目前的點名修改。');
      return;
    }
    rollcallDate=event.target.value;
    render();
    return;
  }
  if(['dispatch-year','dispatch-week'].includes(event.target.id)) {
    if(worksheetDirty()) {
      event.target.value=event.target.id==='dispatch-year'?dispatchYear:dispatchGrid.selected;
      toast('請先儲存工作表變更。');
      return;
    }
    if(event.target.id==='dispatch-year') dispatchYear=event.target.value;
    else activeWeek=event.target.value;
    render();
    return;
  }
  if(event.target.id==='checkin-year') {
    checkinLogYear=event.target.value;
    render();
    return;
  }
  if(event.target.id==='week-picker') {
    activeWeek=event.target.value;
    selectedTrip=null;
    render();
  }
});
window.addEventListener('message',async event=>{
  if(!onPages||event.origin!==adminOrigin||!loginPopup||event.source!==loginPopup||
    event.data?.type!=='clc-auth-complete'||!(/^[a-f0-9]{64}$/.test(event.data.code))) return;
  loginPopup=null;
  loginPending=true;
  try {
    const response=await siteFetch('/auth/embedded?client=pages',{method:'POST',body:new URLSearchParams({code:event.data.code})});
    if(!response.ok) throw Error('登入確認已過期，請重新登入。');
    safetyInfo=null;
    await load();
    if(!data||publicMode()) throw Error('此瀏覽器未保留登入，請更新 Safari 或 Chrome 後再試。');
    toast('已登入。');
    await refreshExtra();
  } catch(error) {toast(error.message);}
  finally {loginPending=false;}
});
if('serviceWorker' in navigator && !embedded()) {
  navigator.serviceWorker.register(onPages?'./sw.js':'/sw.js').catch(()=>{});
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPromptEvent=event;
  render();
});
window.addEventListener('appinstalled',()=>{
  installPromptEvent=null;
  toast('已將「加樂福音車」加到手機桌面！');
  render();
});
window.addEventListener('popstate',()=>{render();refreshExtra();});
if(publicNav.some(([href])=>href===currentPath())) render();

load().then(()=>refreshExtra());
