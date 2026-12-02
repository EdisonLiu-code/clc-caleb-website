// 讀取《加樂服事表》的 XLSX，將長輩名冊、日期出席欄與接送輪班欄轉成網站資料。
const excelText=value=>String(value??'').trim();
const excelDay=86_400_000;
const excelEpoch=Date.UTC(1899,11,30);
const maxExcelBytes=4_000_000;
const maxSheetBytes=8_000_000;
const excelDecoder=new TextDecoder();

function excelError(message) {
  throw Object.assign(new Error(message),{status:400});
}

// XLSX 是 ZIP。只取用工作簿索引、共用字串和兩個必要工作表，並限制解壓後的大小。
function excelZip(buffer) {
  const bytes=new Uint8Array(buffer);
  const view=new DataView(buffer);
  let end=bytes.length-22;
  const earliest=Math.max(0,end-65_535);
  while(end>=earliest && view.getUint32(end,true)!==0x06054b50) end--;
  if(end<earliest) excelError('請選擇 Excel 的 .xlsx 檔案。');
  const entries=new Map();
  let position=view.getUint32(end+16,true);
  const total=view.getUint16(end+10,true);
  if(total>1024) excelError('工作簿包含太多項目。');
  for(let i=0;i<total;i++){
    if(position+46>end || view.getUint32(position,true)!==0x02014b50) excelError('Excel 檔案索引不完整。');
    const nameLength=view.getUint16(position+28,true);
    const name=excelDecoder.decode(bytes.subarray(position+46,position+46+nameLength));
    entries.set(name,{
      method:view.getUint16(position+10,true), compressed:view.getUint32(position+20,true),
      size:view.getUint32(position+24,true), start:view.getUint32(position+42,true)
    });
    position+=46+nameLength+view.getUint16(position+30,true)+view.getUint16(position+32,true);
  }
  return async (name, optional=false)=>{
    const entry=entries.get(name);
    if(!entry && optional) return '';
    if(!entry || entry.size>maxSheetBytes || entry.start+30>bytes.length ||
       view.getUint32(entry.start,true)!==0x04034b50) excelError('Excel 檔案缺少必要內容，或工作表過大。');
    const start=entry.start+30+view.getUint16(entry.start+26,true)+view.getUint16(entry.start+28,true);
    if(start+entry.compressed>bytes.length) excelError('Excel 檔案內容不完整。');
    const data=bytes.subarray(start,start+entry.compressed);
    if(entry.method===0 && data.length===entry.size) return excelDecoder.decode(data);
    if(entry.method!==8) excelError('Excel 檔案使用不支援的壓縮方式。');
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const decoder=new TextDecoder();
    let result='',size=0;
    for(;;){
      const chunk=await reader.read();
      if(chunk.done) break;
      size+=chunk.value.length;
      if(size>entry.size || size>maxSheetBytes) {
        await reader.cancel();
        excelError('Excel 工作表解壓後超過大小限制。');
      }
      result+=decoder.decode(chunk.value,{stream:true});
    }
    if(size!==entry.size) excelError('Excel 工作表內容不完整。');
    return result+decoder.decode();
  };
}

const excelUnescape=text=>text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi,(_,token)=>{
  if(token.startsWith('#')){
    const number=token[1].toLowerCase()==='x'?parseInt(token.slice(2),16):Number(token.slice(1));
    return number<=0x10ffff?String.fromCodePoint(number):'';
  }
  return {lt:'<',gt:'>',quot:'"',apos:"'",amp:'&'}[token]??'';
}).replace(/_x([0-9a-f]{4})_/gi,(_,n)=>String.fromCharCode(parseInt(n,16)));

const excelAttributes=tag=>Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
  .map(match=>[match[1],excelUnescape(match[2]??match[3])]));
const excelStrings=body=>[...body.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g,'')
  .matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>excelUnescape(m[1])).join('');

// 使用 Excel 實際填色辨識灰底。只讀名冊欄位的底色，忽略單一日期格或備註的提示色。
function excelGrayStyles(xml) {
  const fills=[...(xml.match(/<fills\b[^>]*>([\s\S]*?)<\/fills>/)?.[1]??'').matchAll(/<fill\b[^>]*>([\s\S]*?)<\/fill>/g)];
  const grayFills=new Set(fills.flatMap((fill,index)=>{
    const pattern=fill[1].match(/<patternFill\b([^>]*)>/);
    const foreground=fill[1].match(/<fgColor\b([^>]*)>/);
    if(!pattern||!foreground||excelAttributes(pattern[1]).patternType!=='solid') return [];
    const color=excelAttributes(foreground[1]);
    const rgb=color.rgb?.slice(-6).match(/../g)?.map(channel=>parseInt(channel,16));
    const gray=rgb&&rgb[0]===rgb[1]&&rgb[1]===rgb[2]&&rgb[0]>=85&&rgb[0]<250;
    const indexed=['22','23','54','55','56','63'].includes(color.indexed);
    const themed=['0','1'].includes(color.theme)&&Math.abs(Number(color.tint||0))>0.02&&Math.abs(Number(color.tint||0))<0.98;
    return gray||indexed||themed?[index]:[];
  }));
  const formats=xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1]??'';
  return new Set([...formats.matchAll(/<xf\b([^>]*)>/g)].flatMap((format,index)=>
    grayFills.has(Number(excelAttributes(format[1]).fillId))?[index]:[]));
}

function excelRows(xml,strings,grayStyles=new Set()) {
  const rows=[];
  for(const cell of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const {r,t,s:style}=excelAttributes(cell[1]);
    const address=/^([A-Z]{1,3})(\d+)$/.exec(r??'');
    if(!address || !cell[2]) continue;
    const row=Number(address[2])-1;
    if(row<0||row>5000) continue;
    const column=[...address[1]].reduce((sum,letter)=>sum*26+letter.charCodeAt(0)-64,0)-1;
    const raw=cell[2].match(/<v>([\s\S]*?)<\/v>/)?.[1];
    let value;
    if(t==='inlineStr') value=excelStrings(cell[2]);
    else if(raw!==undefined && t==='s') value=strings[Number(raw)];
    else if(raw!==undefined && (!t||t==='n') && Number.isFinite(Number(raw))) value=Number(raw);
    else if(raw!==undefined && t!=='e') value=excelUnescape(raw);
    if(value!==undefined) (rows[row]??=[])[column]=value;
    if(grayStyles.has(Number(style))){
      const record=rows[row]??=[];
      (record.gray??=new Set()).add(column);
    }
  }
  return rows;
}

function excelDate(value,epoch) {
  if(typeof value==='number'&&value>=20_000&&value<=80_000) return new Date(epoch+Math.floor(value)*excelDay).toISOString().slice(0,10);
  const match=excelText(value).match(/^(20\d\d)[/-](\d{1,2})[/-](\d{1,2})(?:$|[T ])/)??[];
  if(!match.length) return '';
  const date=match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');
  return Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date)?date:'';
}
function excelTime(value) {
  if(typeof value==='number'&&value>=0&&value<1){
    const minutes=Math.round(value*1440);
    return String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  }
  const match=excelText(value).normalize('NFKC').match(/^([01]?\d|2[0-3]):([0-5]\d)/);
  return match?match[1].padStart(2,'0')+':'+match[2]:'';
}
function excelPhone(value,mobile) {
  const text=excelText(value);
  return mobile&&/^9\d{8}$/.test(text)?'0'+text:text;
}
function excelStableId(prefix,value) {
  let hash=2166136261;
  for(const character of value.normalize('NFKC')) hash=Math.imul(hash^character.codePointAt(0),16777619);
  return prefix+(hash>>>0).toString(36);
}

// 接送地點優先讀取獨立欄位。舊表若寫在備註，辨識地址、側門、B1 或大廳等候點。
// 保留 Excel 備註中與上車點相連的店名。導航仍使用地址，不把括號裡的說明當作門牌。
function excelPickupLabel(note) {
  return note.match(/(?:7\s*-\s*(?:11|ELEVEN)|統一超商)\s*[\p{Script=Han}]{1,12}門市/iu)?.[0]||
    note.match(/曼都髮廊|全家便利商店|萊爾富便利商店|OK便利商店|全聯福利中心|全家(?=接送|門市)/u)?.[0]||'';
}

function excelPickup(home,note,explicit) {
  const explicitParts=explicit.match(/^(.*?)\s*[（(]([^）)]+)[）)]$/);
  if(explicit) return explicitParts
    ?{pickup:explicitParts[1],pickupNav:explicitParts[1],pickupLabel:explicitParts[2]}
    :{pickup:explicit,pickupNav:explicit};
  const town=home.match(/^(?:新北市|台北縣|臺北縣)?([\p{Script=Han}]{2,4}區)/u)?.[1]??'';
  const address=note.match(/(?:新北市|台北縣|臺北縣)?(?:[\p{Script=Han}]{2,4}區)?[\p{Script=Han}]{1,10}(?:路|街|大道)(?:[一二三四五六七八九\d]+段)?[\d一二三四五六七八九巷弄之-]+號(?:[\d-]*樓)?/u)?.[0];
  if(address) {
    const nav=/^(新北市|台北縣|臺北縣)/.test(address)?address:address.includes('區')?'新北市'+address:'新北市'+town+address;
    return {pickup:nav,pickupNav:nav,pickupLabel:excelPickupLabel(note)};
  }
  if(/致理大學.{0,10}(後側門|後門|側門)/.test(note)) return {pickup:'致理科技大學後側門（依備註）',pickupNav:'致理科技大學 後側門 新北市板橋區'};
  if(/\bB1\b.{0,10}(上下車|上車)/i.test(note)) return {pickup:home+'（大樓 B1 上下車）',pickupNav:home};
  if(/大廳.{0,8}等候/.test(note)) return {pickup:home+'（社區大廳等候）',pickupNav:home};
  const marked=note.match(/上車(?:地點|點)[：:]\s*([^\n；，。)）]+)/)?.[1]?.trim();
  if(marked) return {pickup:marked,pickupNav:[marked,town,'新北市'].filter(Boolean).join(' ')};
  return {pickup:home,pickupNav:home};
}

function excelStatus(value) {
  if(typeof value==='number'||/^\d+$/.test(excelText(value))){
    const n=Number(value);
    if(Number.isInteger(n)&&n>=0&&n<=12) return [n?'confirmed':'absent',n];
  }
  const label=excelText(value);
  if(/自行|自到/.test(label)) return ['self',0];
  if(/請假|暫停|取消|不搭/.test(label)) return ['absent',0];
  if(/^(?:搭乘|已確認|搭|✓|√)$/.test(label)) return ['confirmed',1];
  return ['pending',0];
}

// 隨行者隨主乘客同站上下車。備註若只說偶爾同行，須等當週人數大於一才列入。
function excelCompanion(note,explicit) {
  if(explicit) return explicit;
  if(/外傭.{0,6}(一起|同行|搭車)/.test(note)) return '隨行照護員（外傭）';
  if(/居服員.{0,6}(一起|同行|搭車)/.test(note)) return '隨行居服員';
  return '';
}
function excelLegCount(count,person,current,leg) {
  if(!count) return {total:0,companion:'',companions:0};
  const legLabel=leg==='out'?'去程':'回程';
  const otherLeg=leg==='out'?'回程':'去程';
  const note=person.note;
  const hasLegRestriction=new RegExp(otherLeg+'[^，。\n]{0,8}(?:陪同|同行|一起搭車)').test(note)&&!note.includes(legLabel);
  const known=person.companion&&!hasLegRestriction?person.companion:'';
  const extra=Boolean(current&&known&&count===1&&!/有時|偶爾|可能/.test(note));
  const companions=Math.max(0,count-1)+Number(extra);
  return {total:count+Number(extra),companions,companion:companions?(known||'隨行人員（姓名未填）'):''};
}

const excelPlatePattern=/[A-Z]{2,3}-\d{4}|\d{4}-[A-Z0-9]{2}/gi;

// 司機工作表的車牌可能寫在姓名或備註，並保留車款的原始記載與灰底狀態。
function excelDriverDetails(row,columns) {
  const value=label=>excelText(row[columns.indexOf(label)]);
  const name=value('姓名');
  const note=value('備註');
  const plateField=value('車牌')||value('車牌號碼');
  const modelField=value('車型')||value('車款')||value('型號');
  const plates=[...new Set([name,plateField,note].join(' ').toUpperCase().match(excelPlatePattern)??[])];
  const describedModel=note.match(excelPlatePattern)?note.replace(excelPlatePattern,'').replace(/^[\s/、；,]+|[\s/、；,]+$/g,'').replace(/\s+/g,' '):'';
  return {
    group:value('小組'),phone:excelPhone(row[columns.indexOf('手機')],true)||value('電話'),
    email:value('email')||value('電子郵件'),plates:plates.join(' / '),model:modelField||describedModel,
    status:value('狀態'),note:/^v$/i.test(note)||describedModel?'':note,
    inactive:row.gray?.has(columns.indexOf('姓名'))===true
  };
}

// 表內日期欄提供確認狀態，服事表接送欄提供司機。缺少日期、趟次或回程確認時保留待確認。
function mapExcelTransport(schedule,roster,epoch,fileName) {
  const scheduleHead=schedule.findIndex(row=>row?.some(cell=>excelText(cell)==='接送')&&row.some(cell=>excelText(cell)==='日期'));
  const rosterHead=roster.findIndex(row=>row?.some(cell=>excelText(cell)==='姓名')&&row.some(cell=>excelText(cell)==='地址'));
  if(scheduleHead<0||rosterHead<0) excelError('找不到服事表的接送欄，或長輩接送表的姓名／地址欄。');
  const headers=roster[rosterHead].map(excelText);
  const col=label=>headers.indexOf(label);
  const dateColumns=new Map();
  roster[rosterHead].forEach((value,index)=>{
    const date=index>=7?excelDate(value,epoch):'';
    if(date) dateColumns.set(date,index);
  });
  if(!dateColumns.size) excelError('長輩接送表沒有可辨識的確認日期。');
  const lastConfirmedDate=[...dateColumns.keys()].sort().at(-1);
  const drivers=new Map();
  const driverId=value=>{
    const name=excelText(value).replace(/\s*[A-Z\d]{3,}-[A-Z\d]{2,}\s*$/i,'').trim();
    if(!name) return '';
    const id=excelStableId('d-',name);
    if(!drivers.has(id)) drivers.set(id,{id,name});
    return id;
  };
  const entries=[];
  const tripsById=new Map();
  let privateCar=false, section=null, inDrivers=false, driverColumns=[];
  for(const row of roster.slice(rosterHead+1)){
    if(!row) continue;
    const title=excelText(row[0]);
    if(/^自用車.*長輩接送/.test(title)) {privateCar=true;section=null;continue;}
    if(/^司機名單/.test(title)) {inDrivers=true;section=null;continue;}
    if(/^注意事項/.test(title)) {inDrivers=false;section=null;continue;}
    if(inDrivers) {
      if(row.some(cell=>excelText(cell)==='姓名')){
        driverColumns=row.map(excelText);
      } else if(driverColumns.length) {
        const id=driverId(row[driverColumns.indexOf('姓名')]);
        if(id) Object.assign(drivers.get(id),excelDriverDetails(row,driverColumns));
      }
      continue;
    }
    const trip=title.match(/^去程(第[一二三四五六七八九\d]+趟)(?:\s+(\d{1,2}:\d{2}))?/);
    if(trip){
      const tripId=(privateCar?'private-':'church-')+trip[1];
      section={id:tripId,name:(privateCar?'自用車':'教會車')+' '+trip[1],start:excelTime(trip[2])};
      tripsById.set(tripId,section);
      continue;
    }
    if(/^(回程|排班例外)/.test(title)) {section=null;continue;}
    const name=excelText(row[col('姓名')]);
    if(!section||!name) continue;
    const home=excelText(row[col('地址')]);
    const note=excelText(row[col('注意事項')]);
    const pickup=excelPickup(home,note,excelText(row[col('上車點地址')]??row[col('上車地址')]));
    const person={
      id:excelStableId('p-',name+'|'+home),name,home,...pickup,note,defaultTrip:section.id,
      inactive:row.gray?.has(col('姓名'))===true || ['參考時間','本週時間','地址'].filter(label=>row.gray?.has(col(label))).length>=2,
      referenceTime:excelTime(row[col('參考時間')]),pickupTime:excelTime(row[col('本週時間')]),
      companion:excelCompanion(note,excelText(row[col('隨行人員')])),
      phone:excelPhone(row[col('手機')],true),landline:excelPhone(row[col('市內電話')],false)
    };
    entries.push({row,section,person});
  }
  if(!entries.length||!tripsById.size) excelError('找不到分趟的長輩接送資料。');
  const dateCol=schedule[scheduleHead].findIndex(value=>excelText(value)==='日期');
  const shiftCol=schedule[scheduleHead].findIndex(value=>excelText(value)==='接送');
  const weeks=[];
  for(let i=scheduleHead+1;i<schedule.length;i++){
    const date=excelDate(schedule[i]?.[dateCol],epoch);
    if(!date) continue;
    const vehicle=excelText(schedule[i]?.[shiftCol]);
    if(!vehicle) continue;
    const churchDriver=driverId(schedule[i+1]?.[shiftCol]);
    const privateVehicles=[];
    for(let j=i+2;j<schedule.length&&!excelDate(schedule[j]?.[dateCol],epoch);j++){
      const car=excelText(schedule[j]?.[shiftCol]);
      if(/^自用車/.test(car)) privateVehicles.push({vehicle:car,driverId:driverId(schedule[j+1]?.[shiftCol])});
    }
    const dateColumn=dateColumns.get(date);
    const confirmed=dateColumn!==undefined;
    const trips=[];
    const rides=new Map();
    for(const base of tripsById.values()){
      const isPrivate=base.id.startsWith('private-');
      const carIndex=[...tripsById.keys()].filter(id=>id.startsWith('private-')).indexOf(base.id);
      const car=privateVehicles[carIndex];
      const assignments=entries.filter(entry=>entry.section===base);
      const hasConfirmed=confirmed&&assignments.some(({row,person})=>!person.inactive&&excelStatus(row[dateColumn])[0]==='confirmed');
      const hasDriver=isPrivate?Boolean(car?.driverId):Boolean(churchDriver);
      if(isPrivate&&!hasDriver&&!hasConfirmed&&carIndex>0) continue;
      if(!isPrivate&&!hasConfirmed&&base!==[...tripsById.values()][0]&&(!confirmed||!hasDriver)) continue;
      if(!isPrivate&&confirmed&&!hasConfirmed&&base.id.endsWith('第三趟')) continue;
      const current=lastConfirmedDate===date;
      const startTimes=current?assignments.filter(({row,person})=>!person.inactive&&excelStatus(row[dateColumn])[0]==='confirmed'&&!/只(?:有|搭)?回程|僅(?:搭)?回程/.test(person.note))
        .map(({row})=>excelTime(row[col('本週時間')])||excelTime(row[col('參考時間')])).filter(Boolean).sort():[];
      trips.push({...base,vehicle:isPrivate?(car?.vehicle||'自用車'):vehicle,driverId:isPrivate?(car?.driverId||''):churchDriver,
        capacity:0,start:current?(startTimes[0]||base.start):'',actualOut:null,actualBack:null});
      if(!confirmed) continue;
      for(const {row,person} of assignments){
        if(person.inactive) continue;
        const [status,count]=excelStatus(row[dateColumn]);
        const backOnly=/只(?:有|搭)?回程|僅(?:搭)?回程/.test(person.note);
        const outOnly=/只(?:有|搭)?去程|僅(?:搭)?去程/.test(person.note);
        const out=excelLegCount(backOnly?0:count,person,current,'out');
        const back=excelLegCount(outOnly?0:count,person,current,'back');
        const previous=rides.get(person.id);
        if(previous?.status==='confirmed'&&status==='confirmed') excelError('同一位長輩在同週出現兩筆已確認的搭乘資料，請先核對 Excel。');
        if(previous&&status!=='confirmed'&&(previous.status!=='pending'||status==='pending')) continue;
        rides.set(person.id,{personId:person.id,status,outTrip:count&&!backOnly?base.id:'',backTrip:count&&!outOnly?base.id:'',
          time:current?(excelTime(row[col('本週時間')])||excelTime(row[col('參考時間')])):'',
          pickup:'',dropoff:'',note:'',outCount:out.total,backCount:back.total,
          outCompanions:out.companions,backCompanions:back.companions,outCompanion:out.companion,backCompanion:back.companion});
      }
    }
    weeks.push({date,trips,rides:[...rides.values()],group:null,returnTime:'',
      memo:confirmed?'回程未逐週分列。名單依搭乘欄及去回程備註整理。隨行者依 Excel 人數和明確的同行備註計入。':'Excel 目前只有這週的輪班，待接送工作表更新搭乘欄。'});
  }
  if(!weeks.length) excelError('服事表找不到有日期的接送輪班。');
  const people=new Map();
  for(const {person} of entries){
    const previous=people.get(person.id);
    if(!previous||previous.inactive&&!person.inactive) people.set(person.id,person);
  }
  return {people:[...people.values()],drivers:[...drivers.values()],weeks,
    source:{formatVersion:4,fileName,latestDate:[...weeks].filter(w=>w.rides.some(ride=>ride.status!=='pending')).sort((a,b)=>b.date.localeCompare(a.date))[0]?.date||'',
      importedAt:new Date().toISOString()}};
}

export async function importExcelTransport(buffer,fileName) {
  if(buffer.byteLength<22||buffer.byteLength>maxExcelBytes) excelError('請上傳 4 MB 以下的 .xlsx 檔案。');
  const read=excelZip(buffer);
  const [book,relations,shared,styles]=await Promise.all([
    read('xl/workbook.xml'),read('xl/_rels/workbook.xml.rels'),read('xl/sharedStrings.xml',true),read('xl/styles.xml',true)
  ]);
  const paths=new Map([...relations.matchAll(/<Relationship\b([^>]*)>/g)].map(m=>{
    const attrs=excelAttributes(m[1]);
    return [attrs.Id,attrs.Target?.startsWith('/')?attrs.Target.slice(1):'xl/'+attrs.Target];
  }));
  const sheets=[...book.matchAll(/<sheet\b([^>]*)>/g)].map(m=>excelAttributes(m[1]));
  const roster=sheets.find(sheet=>/長輩接送/.test(sheet.name));
  const schedule=sheets.find(sheet=>/服事表/.test(sheet.name)&&!/^附件/.test(sheet.name));
  if(!roster||!schedule) excelError('工作簿須包含「服事表」和「長輩接送」兩個工作表。');
  const strings=[...shared.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m=>excelStrings(m[1]));
  const [scheduleXml,rosterXml]=await Promise.all([read(paths.get(schedule['r:id'])),read(paths.get(roster['r:id']))]);
  const epoch=/<workbookPr\b[^>]*date1904="(?:1|true)"/.test(book)?Date.UTC(1904,0,1):excelEpoch;
  return mapExcelTransport(excelRows(scheduleXml,strings),excelRows(rosterXml,strings,excelGrayStyles(styles)),epoch,fileName);
}
