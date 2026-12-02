const people = [
  ['p1','陳阿姨','板橋區｜文聖街口','慢走，請協助上下車'],
  ['p2','林伯伯','板橋區｜社區 B1','有一位家人陪同'],
  ['p3','王阿姨','板橋區｜便利商店門口',''],
  ['p4','李阿姨','板橋區｜公園入口',''],
  ['p5','張伯伯','板橋區｜大樓管理室','使用手杖'],
  ['p6','黃阿姨','板橋區｜文化路巷口',''],
  ['p7','劉阿姨','板橋區｜社區正門',''],
  ['p8','吳伯伯','板橋區｜公園旁',''],
  ['p9','許阿姨','板橋區｜活動中心','請協助上下車'],
  ['p10','周阿姨','中和區｜社區大門','本週首次搭車'],
  ['p11','何伯伯','板橋區｜便利商店門口',''],
  ['p12','鄭阿姨','板橋區｜圖書館入口',''],
  ['p13','郭阿姨','板橋區｜社區大廳','']
].map(([id,name,pickup,note])=>({id,name,pickup,note,phone:''}));
const drivers = [{id:'d1',name:'恩信'},{id:'d2',name:'立恩'},{id:'d3',name:'以樂'}];
const trip = (id, name, vehicle, driverId, capacity, start) =>
  ({id,name,vehicle,driverId,capacity,start,actualOut:null,actualBack:null});
const trips = [
  trip('t1','去程第一趟','教會車 · 小白','d1',6,'08:50'),
  trip('t2','去程第二趟','教會車 · 小白','d1',6,'09:30'),
  trip('t3','自用車','自用車','d2',4,'09:30')
];
const times=['08:50','08:55','09:00','09:05','09:10','09:30','09:40','09:45','10:00','09:30','09:40','09:50','10:00'];
const rides=people.map((p,i)=>({
  personId:p.id,status:'confirmed',outTrip:i<5?'t1':i<9?'t2':'t3',
  backTrip:i<4?'t1':i<9?'t2':i<12?'t3':'',
  time:times[i],pickup:'',dropoff:'',note:'',outCount:i===1?2:1,backCount:i===1?2:1
}));
export const seed = {people,drivers,weeks:[{
  date:'2026-11-19',returnTime:'13:20',group:true,
  memo:'司機便當請洽當週櫃台同工。如有臨時異動，請通知接送協調同工。',
  trips,rides
}]};
