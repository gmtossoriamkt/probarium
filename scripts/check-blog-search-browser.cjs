// Browser tests for progressive enhancement and local article search.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../dist');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.avif':'image/avif'};
const server=http.createServer((req,res)=>{
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  let file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(404).end();return;}
  if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try {
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true});
  const route=(p)=>p.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  const noJS=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:850}});
  const plain=await noJS.newPage();
  await route(plain);
  await plain.goto(origin+'/blog/',{waitUntil:'load'});
  const total=await plain.locator('#blog-article-list .case-card').count();
  assert(total>5);
  assert.equal(await plain.locator('#blog-article-list .case-card:visible').count(),total);
  assert.equal(await plain.locator('.blog-search').isVisible(),false);
  assert.equal(await plain.locator('.blog-list-controls').isVisible(),false);
  await noJS.close();
  console.log('All '+total+' article cards are available without JavaScript.');

  const page=await browser.newPage({reducedMotion:'reduce'});
  const transferred=[];
  const token='qzx-noarticle-771';
  page.on('request',r=>{if(r.url().includes(token)||r.postData()?.includes(token))transferred.push(r.url());});
  await route(page);
  for(const width of [320,1440]){
    await page.setViewportSize({width,height:850});
    assert.equal((await page.goto(origin+'/blog/',{waitUntil:'load'})).status(),200);
    const search=page.locator('#blog-search-input');
    const clear=page.locator('#blog-search-clear');
    const toggle=page.locator('.blog-list-controls button');
    const count=()=>page.locator('#blog-article-list .case-card:visible').count();
    assert(await search.isVisible());
    assert.equal(await count(),5);
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    const expected=async text=>page.evaluate(q=>{
      const n=s=>s.toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
      const terms=n(q).split(' ');
      return [...document.querySelectorAll('#blog-article-list .case-card')].filter(card=>{
        const value=n([...card.querySelectorAll('h3,p,.tag')].map(x=>x.textContent).join(' '));
        return terms.every(t=>value.includes(t));
      }).length;
    },text);
    for(const q of ['  CRO  ','расчет','клинических испытаний']){
      const matches=await expected(q);assert(matches>0);
      await search.fill(q);
      assert.equal(await count(),matches);
      assert((await page.locator('#blog-search-status').textContent()).includes('Найдено '+matches+' из '+total));
      assert.equal(await toggle.isVisible(),false);
      assert.equal(page.url(),origin+'/blog/');
    }
    await search.fill(token);
    assert.equal(await count(),0);
    assert((await page.locator('#blog-search-status').textContent()).includes('Найдено 0 из '+total));
    await clear.focus();await clear.press('Enter');
    assert.equal(await search.inputValue(),'');
    assert(await search.evaluate(el=>document.activeElement===el));
    assert.equal(await count(),5);
    await toggle.click();
    assert.equal(await count(),total);
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    await search.fill('CRO');
    assert.equal(await count(),await expected('CRO'));
    await clear.click();
    assert.equal(await count(),total);
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    await toggle.click();
    assert.equal(await count(),5);
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Blog horizontal overflow '+width);
    console.log('Blog search, no results, keyboard clear, 5/all mode and layout OK '+width);
  }
  assert.deepEqual(transferred,[]);
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
