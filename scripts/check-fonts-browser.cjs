// Smoke-test actual locally served fonts before merging. No real form submissions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright-core');

const dist = path.resolve(__dirname,'../dist');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.avif':'image/avif'};
const server = http.createServer((req,res)=>{
  if (req.method!=='GET' && req.method!=='HEAD') {res.writeHead(405).end(); return;}
  let p = path.resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);
  if (!p.startsWith(dist+path.sep) && p!==dist) {res.writeHead(404).end(); return;}
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p=path.join(p,'index.html');
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {res.writeHead(404).end(); return;}
  res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream'});
  if(req.method==='HEAD') res.end(); else fs.createReadStream(p).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({viewport:{width:375,height:850}});
    const externalFonts=[];
    const invalidFontResponses=[];
    page.on('response',r=>{if(r.url().includes('/assets/fonts/') && !r.ok()) invalidFontResponses.push(r.url()+' '+r.status());});
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) externalFonts.push(req.url());
      return url.origin===origin && req.method()==='GET' ? route.continue() : route.abort();
    });
    const cases = [
      ['/', 'site.css', {'Inter':[400,500,600], 'Space Grotesk':[500,600,700], 'IBM Plex Mono':[400,500]}],
      ['/404.html', '404.css', {'Inter':[400,500,600], 'Space Grotesk':[500,600,700], 'IBM Plex Mono':[500]}],
      ['/klassifikator-mi/', 'classifier.css', {'Inter':[400,500,600,700], 'Space Grotesk':[600,700], 'IBM Plex Mono':[500,600]}],
      ['/blog/', 'site.css', {'Inter':[400,500,600], 'Space Grotesk':[500,600,700], 'IBM Plex Mono':[400,500]}]
    ];
    for (const [route,sheet,families] of cases) {
      assert.equal((await page.goto(origin+route,{waitUntil:'load'})).status(),200);
      assert.equal(await page.locator('link[href^="/assets/fonts/'+sheet+'"]').count(),1);
      const result=await page.evaluate(async families=>{
        const failures=[];
        for(const [family,weights] of Object.entries(families)) {
          // Space Grotesk has no Cyrillic face: retain its original fallback.
          const samples=family==='Space Grotesk'?['ABC 123']:['ABC 123','Клиника №1'];
          for(const w of weights) for(const sample of samples) {
            try {
              const faces=await document.fonts.load(w+' 16px "'+family+'"',sample);
              if(!faces.length || faces.some(f=>f.status!=='loaded')) failures.push(family+' '+w+' '+sample);
            } catch(e){failures.push(family+' '+w+' '+sample+': '+e.message);}
          }
        }
        return failures;
      },families);
      assert.deepEqual(result,[],'Font load failures: '+route);
      console.log('Font family weights and samples loaded:',route);
    }
    // Decode every original subset, even if current page text does not use it.
    const all=fs.readFileSync(path.join(dist,'assets/fonts/SHA256SUMS.txt'),'utf8').split('\n')
      .map(x=>x.slice(66)).filter(x=>x.endsWith('.woff2'));
    const errors=await page.evaluate(async files=>{
      const output=[];
      for(const [i,file] of files.entries()) {
        try { const face=new FontFace('LocalProbe'+i,'url("/assets/fonts/'+file+'") format("woff2")'); await face.load(); if(face.status!=='loaded') output.push(file); }
        catch(e){output.push(file+': '+e.message);}
      }
      return output;
    },all);
    assert(all.length>0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(invalidFontResponses,[]);
    assert.deepEqual(externalFonts,[]);
    console.log('Decoded '+all.length+' WOFF2 locally; zero external Google Fonts requests.');
  } finally { if(browser) await browser.close(); server.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
