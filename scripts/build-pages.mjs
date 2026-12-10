import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';

function independentOrigin(name) {
  let url;
  try { url = new URL(process.env[name]); }
  catch { throw new Error(name + ' must be an HTTPS origin'); }
  if (url.protocol !== 'https:' || url.href !== url.origin + '/' ||
      /(^|\.)(chatgpt\.(site|com)|openai\.com)$/.test(url.hostname)) {
    throw new Error(name + ' must be an independent HTTPS origin');
  }
  return url.origin;
}

const apiOrigin = independentOrigin('CALEB_API_ORIGIN');
const adminOrigin = independentOrigin('CALEB_ADMIN_ORIGIN');
if (apiOrigin === adminOrigin) throw new Error('Use separate public API and protected admin origins');
const output = 'dist/pages';
await mkdir(output, {recursive: true});
for (const file of ['app.js', 'styles.css', 'caleb-intro.mp4', 'caleb-verse-art.webp', 'manifest.webmanifest', 'sw.js', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'og-preview.png']) {
  await copyFile('public/' + file, output + '/' + file);
}
const version = async file => createHash('sha256').update(await readFile('public/'+file)).digest('hex').slice(0,10);
const ogVersion = await version('og-preview.png');
const html = (await readFile('public/index.html', 'utf8'))
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">
<meta name="caleb-api-origin" content="${apiOrigin}">
<meta name="caleb-admin-origin" content="${adminOrigin}">`)
  .replaceAll('https://edisonliu-code.github.io/clc-caleb-website/og-preview.png', 'https://edisonliu-code.github.io/clc-caleb-website/og-preview.png?v='+ogVersion)
  .replace('href="/manifest.webmanifest"', 'href="./manifest.webmanifest?v='+await version('manifest.webmanifest')+'"')
  .replace('href="/apple-touch-icon.png"', 'href="./apple-touch-icon.png?v='+await version('apple-touch-icon.png')+'"')
  .replace('href="/icon-192.png"', 'href="./icon-192.png?v='+await version('icon-192.png')+'"')
  .replace('href="/styles.css"', 'href="./styles.css?v='+await version('styles.css')+'"')
  .replace('src="/app.js"', 'src="./app.js?v='+await version('app.js')+'"')
  .replace('<div class="loading">正在載入福音車同工專區…</div>',
    '<section class="loading"><p>正在載入福音車同工專區…</p></section>');
await Promise.all([
  writeFile(output + '/index.html', html),
  writeFile(output + '/.nojekyll', '')
]);
