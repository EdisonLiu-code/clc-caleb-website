// Convert Google sharing links into a workbook download and restrict redirects to Google.
function cloudExcelLink(value) {
  let url;
  try { url = new URL(value); } catch { fail('請貼上完整的 Google 雲端檔案連結。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !['drive.google.com', 'docs.google.com'].includes(url.hostname)) {
    fail('請使用 Google 雲端硬碟或 Google 試算表的 HTTPS 檔案連結。');
  }
  const sheet = url.hostname === 'docs.google.com' && /^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/.exec(url.pathname);
  const file = /^\/file\/d\/([\w-]+)(?:\/|$)/.exec(url.pathname);
  const id = sheet?.[1] || file?.[1] || (url.hostname === 'drive.google.com' && ['/open', '/uc'].includes(url.pathname) ? url.searchParams.get('id') : '');
  if (!id || !/^[\w-]{10,200}$/.test(id)) fail('連結需指向 Excel 檔案或 Google 試算表，請勿使用資料夾連結。');
  const resourceKey = url.searchParams.get('resourcekey');
  const download = new URL(sheet
    ? 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx'
    : 'https://drive.google.com/uc?export=download&id=' + id);
  if (resourceKey) download.searchParams.set('resourcekey', resourceKey);
  url.hash = '';
  return {sourceUrl: url.href, download};
}

async function downloadCloudExcel(download) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let url = download;
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !(['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(url.hostname) ||
            url.hostname.endsWith('.googleusercontent.com'))) {
        fail('雲端下載轉址不受支援，請重新取得 Google 檔案連結。');
      }
      const response = await fetch(url.href, {redirect: 'manual', signal: controller.signal});
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) fail('Google 未提供可下載的檔案。', 502);
        url = new URL(location, url);
        continue;
      }
      if (!response.ok || /text\/html/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        fail('無法下載雲端檔案。請確認連結可在未登入的瀏覽器中下載，且已允許下載。', 400);
      }
      if (Number(response.headers.get('content-length')) > 4_000_000) {
        await response.body?.cancel();
        fail('服事表需小於 4 MB。', 413);
      }
      const reader = response.body?.getReader();
      if (!reader) fail('下載的檔案是空的。');
      const chunks = [];
      let size = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4_000_000) {
          await reader.cancel();
          fail('服事表需小於 4 MB。', 413);
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) fail('下載內容不是有效的 .xlsx 檔案，請檢查連結與下載權限。');
      return bytes.buffer;
    }
    fail('Google 下載轉址次數過多，請檢查連結。', 502);
  } catch (error) {
    if (error.status) throw error;
    fail('雲端檔案讀取逾時或連線失敗，請稍後再試。', 502);
  } finally {
    clearTimeout(timeout);
  }
}

async function syncCloudExcel(request, db) {
  const body = await readBody(request, 4096);
  const link = cloudExcelLink(clean(body.url, 2000));
  const buffer = await downloadCloudExcel(link.download);
  return importWorkbook(buffer, '雲端加樂服事表.xlsx', db, false, link.sourceUrl);
}

export {syncCloudExcel};
