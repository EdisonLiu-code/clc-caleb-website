// 建置網站 Worker，將 Excel 解析器與前端靜態檔併入部署檔。
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const assets={};
for(const [path,file,type] of [
  ['/','index.html','text/html; charset=utf-8'],
  ['/app.js','app.js','text/javascript; charset=utf-8'],
  ['/admin-login.js','admin-login.js','text/javascript; charset=utf-8'],
  ['/google-login.js','google-login.js','text/javascript; charset=utf-8'],
  ['/styles.css','styles.css','text/css; charset=utf-8'],
  ['/manifest.webmanifest','manifest.webmanifest','application/manifest+json; charset=utf-8'],
  ['/sw.js','sw.js','text/javascript; charset=utf-8'],
  ['/apple-touch-icon.png','apple-touch-icon.png','image/png'],
  ['/icon-192.png','icon-192.png','image/png'],
  ['/icon-512.png','icon-512.png','image/png'],
  ['/og-preview.png','og-preview.png','image/png'],
  ['/caleb-vision.jpg','caleb-vision.jpg','image/jpeg'],
  ['/caleb-verse-art.webp','caleb-verse-art.webp','image/webp'],
  ['/caleb-intro.mp4','caleb-intro.mp4','video/mp4']
]){
  const data=await readFile('public/'+file);
  assets[path]=[type,/^(image|video)\//.test(type)?data.toString('base64'):data.toString('utf8')];
}
async function privateAsset(path) {
  try { return await readFile(path); }
  catch(error) {
    if (error.code!=='ENOENT'||process.env.CALEB_REQUIRE_PRIVATE_ASSETS==='1') throw error;
    return null;
  }
}
const safetyPdf=await privateAsset('private-assets/safety-guide-2025-09-03.pdf');
const safetyJson=await privateAsset('private-assets/safety-guide.json');
if(safetyPdf) assets.safetyPdf=['application/pdf',safetyPdf.toString('base64')];
if(safetyJson) assets.privateSafetyGuide=JSON.parse(safetyJson.toString('utf8'));
await mkdir('dist/server',{recursive:true});
const seed=(await readFile('worker/seed.js','utf8')).replace('export const seed','const seed');
const excel=(await readFile('worker/excel.js','utf8')).replace('export async function importExcelTransport','async function importExcelTransport');
const safety=(await readFile('worker/safety.js','utf8')).replaceAll('export const ','const ');
const adminAuth=(await readFile('worker/admin-login.js','utf8')).replace(/^export .*$/gm,'');
const cloudExcel=(await readFile('worker/cloud-excel.js','utf8')).replace(/^export .*$/gm,'');
const srSchedule=await readFile('worker/sr-schedule.js','utf8');
const dispatchEditor=await readFile('worker/dispatch-editor.js','utf8');
const lineNotify=await readFile('worker/line-notify.js','utf8');
const worker=(await readFile('worker/index.js','utf8')).replace(/^import .*\n/gm,'');
await writeFile('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+seed+'\n'+excel+'\n'+safety+'\n'+adminAuth+'\n'+cloudExcel+'\n'+srSchedule+'\n'+dispatchEditor+'\n'+lineNotify+'\n'+worker);
