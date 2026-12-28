const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../dist');
const data=JSON.parse(fs.readFileSync(path.join(root,'biblioteka/biblioteka-data.json'),'utf8'));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf'};
const server=http.createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405).end();return;}
 let f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!f.startsWith(root+path.sep)&&f!==root){res.writeHead(404).end();return;}
 if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');
 if(!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;const writes=[];
 try{
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:'chrome',headless:true});
 const protect=async(page,failData=false)=>page.route('**/*',route=>{
  const req=route.request();
  if(req.method()!=='GET')writes.push(req.method()+' '+req.url());
  if(failData && new URL(req.url()).pathname.endsWith('/biblioteka-data.json'))return route.fulfill({status:503,body:'Unavailable'});
  return req.method()==='GET'&&new URL(req.url()).origin===origin ? route.continue():route.abort();
 });
 for(const width of [320,390,1440]){
   const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
   await protect(page);
   await page.goto(origin+'/biblioteka/',{waitUntil:'load'});
   await page.waitForFunction(n=>document.querySelectorAll('.lib-item').length===n,data.documents.length);
   const search=page.locator('#libSearch'),clear=page.locator('#libSearchClear');
   for(const [q,needle] of [['№ 421н','Приказ 421н'],['ПП РФ № 1684','ПП РФ 1684'],['N 421 n','Приказ 421н'],['ГОСТ Р ИСО 14155 2022','14155-2022'],['ISO 10993','10993'],['Решение № 29','Правилах проведения клинических']]){
    await search.fill(q);
    const titles=await page.locator('.lib-item-title').allTextContents();
    assert(titles.some(t=>t.toLowerCase().includes(needle.toLowerCase())),q+' missing '+needle+': '+titles.join('|'));
    assert.equal(await clear.isEnabled(),true);
    assert.equal(new URL(page.url()).search,'');
    console.log('Library query OK',width,q,titles.length);
   }
   await search.fill('не_существует_123987456');
   assert(await page.locator('#libEmpty').isVisible());
   await clear.click();
   assert.equal(await search.inputValue(),'');assert.equal(await search.evaluate(e=>document.activeElement===e),true);
   assert.equal(await page.locator('.lib-item').count(),data.documents.length);
   await page.locator('.lib-chip[data-slug="ispytaniya"]').click();
   await search.fill('№ 421н');
   assert.equal(await page.locator('.lib-item').count(),1);
   await page.locator('.lib-item-btn').click();
   assert(await page.locator('#libModalOverlay').isVisible());
   assert.equal(await page.locator('#libModalDownload').getAttribute('href'),'/biblioteka/files/ispytaniya/prikaz-421n.pdf');
   await page.keyboard.press('Escape');assert(!(await page.locator('#libModalOverlay').isVisible()));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Library overflow '+width);
   await page.close();
 }
 const fail=await browser.newPage();await protect(fail,true);
 await fail.goto(origin+'/biblioteka/',{waitUntil:'load'});
 await fail.locator('#libLoadError').waitFor({state:'visible'});
 assert(await fail.locator('#libLoadError').isVisible());assert.equal(await fail.locator('#libLoadError a').getAttribute('href'),'/npa/');
 assert(await fail.locator('#libAskForm').isVisible());
 console.log('Library fetch failure route OK');
 assert.deepEqual(writes,[]);
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
