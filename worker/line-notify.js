// 車輛分組識別與 LINE Messaging API 群組推播模組。
function vehicleGroupKey(trip) {
  const id = String(trip?.id || '').trim();
  const vehicle = String(trip?.vehicle || '').trim();
  if (id.startsWith('church-') || vehicle.includes('教會')) return 'church';
  if (vehicle) return vehicle;
  return id;
}

function vehicleGroupLabel(trips) {
  const first = trips[0];
  if (!first) return '';
  const vehicle = String(first.vehicle || '').trim();
  if (vehicleGroupKey(first) === 'church') return vehicle || '教會車';
  return vehicle || first.name || first.id;
}

function cleanCheckins(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [key, item] of Object.entries(raw)) {
    if (!key || key.length > 80 || !item || typeof item !== 'object') continue;
    const iso = value => typeof value === 'string' && value.length <= 40 && (!value || Number.isFinite(Date.parse(value))) ? value : '';
    const departedAt = iso(item.departedAt);
    const returnedAt = iso(item.returnedAt);
    const departedBy = typeof item.departedBy === 'string' ? item.departedBy.trim().slice(0, 60) : '';
    const returnedBy = typeof item.returnedBy === 'string' ? item.returnedBy.trim().slice(0, 60) : '';
    if (departedAt || returnedAt) result[key] = {departedAt, departedBy, returnedAt, returnedBy};
  }
  return result;
}

function taipeiClock(iso) {
  return new Intl.DateTimeFormat('zh-TW', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei'
  }).format(new Date(iso));
}

function taipeiDateLabel(date) {
  const weekday = new Intl.DateTimeFormat('zh-TW', {
    weekday: 'short', timeZone: 'Asia/Taipei'
  }).format(new Date(date + 'T12:00:00+08:00')).replace(/^週/, '');
  return date.replace(/-/g, '/') + '（' + weekday + '）';
}

async function pushLineVehicleCheckin(env, {date, vehicleLabel, driverName, step, timestamp}) {
  const token = env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  const groupId = env.LINE_GROUP_ID?.trim();
  if (!token || !groupId) return {sent: false, reason: 'unconfigured'};
  const title = step === 'depart' ? '🚐【加樂福音車｜已出車】' : '🏁【加樂福音車｜回程已送完】';
  const lines = [
    title,
    '日期：' + taipeiDateLabel(date),
    '車輛：' + vehicleLabel,
    '司機：' + (driverName || '值班司機'),
    '時間：' + taipeiClock(timestamp)
  ];
  try {
    const response = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        to: groupId,
        messages: [{type: 'text', text: lines.join('\n')}]
      })
    });
    if (!response.ok) return {sent: false, reason: 'http_' + response.status};
    return {sent: true};
  } catch {
    return {sent: false, reason: 'network'};
  }
}
