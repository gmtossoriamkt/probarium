// Public page UX regression checks; all external requests and non-GET requests blocked.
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
  if(fs.existsSync(file)&&fs.statSync(file).isDirectory()) file=path.join(file,'index.html');
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  const writes=[];
  await page.route('**/*',route=>{
   const req=route.request();
   if(req.method()!=='GET') writes.push(req.method()+' '+req.url());
   return req.method()==='GET' && new URL(req.url()).origin===origin ? route.continue() : route.abort();
  });
  const hub='/doklinicheskie-issledovaniya/';
  const tox=hub+'toksikologiya-medizdeliy/';
  const tech='/tehnicheskie-ispytaniya-medizdeliy/';
  const ems=tech+'ems/';
  const software=tech+'validaciya-po/';
  const calc='/kalkulyator/';
  const pages=[hub,tox,'/npa/',tech,ems,software,calc,'/reestry/','/faq/'];
  for(const width of [320,375,1440]){
   await page.setViewportSize({width,height:850});
   for(const endpoint of pages){
    assert.equal((await page.goto(origin+endpoint,{waitUntil:'load'})).status(),200);
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.locator('h1').isVisible());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow: '+endpoint+' at '+width);
    if(endpoint===hub||endpoint===tox){
     assert.equal(await page.locator('main a[href="https://docs.eaeunion.org/documents/306/2287/"]').count(),1);
     assert.equal(await page.locator('main a[href="/podbor-tehispytaniy/"]').count(),1);
     const faq=page.locator('main .faq-item');
     assert.equal(await faq.count(),endpoint===hub?3:5);
     await faq.last().locator('summary').click();
     assert(await faq.last().locator('p').isVisible());
     await page.locator('main .intro-actions a[href="#final-cta"]').first().click();
     assert.equal(new URL(page.url()).hash,'#final-cta');
     assert(await page.locator('#final-cta form').isVisible());
    }
    if(endpoint===tech||endpoint===ems||endpoint===software){
     const faq=page.locator('main .faq-item');
     assert.equal(await faq.count(),endpoint===tech?5:4);
     await faq.first().locator('summary').click();
     assert(await faq.first().locator('p').isVisible());
     if(endpoint===tech){
      assert.equal(await page.locator('main #protocol-h2').count(),1);
      await page.locator('main .intro-guide a[href="#protocol-h2"]').click();
      assert.equal(new URL(page.url()).hash,'#protocol-h2');
     }
     await page.locator('main .intro-actions a[href="#final-cta"]').first().click();
     assert.equal(new URL(page.url()).hash,'#final-cta');
     assert(await page.locator('#final-cta form').isVisible());
    }
    if(endpoint===ems||endpoint===software){
      const dir=endpoint===ems?'ems':'software';
      await page.locator('main .intro-actions a[href="/kalkulyator/?direction='+dir+'#params-h2"]').first().click();
      assert.equal(new URL(page.url()).pathname,calc);
      assert.equal(new URL(page.url()).hash,'#params-h2');
      // The inline calculator builds its select at the end of the new document.
      // Wait for the actual options, not only navigation's commit.
      await page.waitForLoadState('load');
      await page.waitForFunction(()=>document.querySelector('#direction')?.options.length>0,null,{timeout:10000});
      assert.equal(await page.locator('#direction').inputValue(),dir);
      const previous=await page.locator('#price-out').textContent();
      assert(previous && previous.includes('₽'));
      await page.locator('#direction').selectOption('analiz');
      assert.equal(await page.locator('#direction').inputValue(),'analiz');
      assert.notEqual(await page.locator('#price-out').textContent(),previous);
      console.log('Calculator direction editable',width,dir);
    }
    if(endpoint==='/reestry/'){
      const entries=await page.locator('.registry-list li a').evaluateAll(links=>links.map(a=>({name:a.textContent.replace('↗','').trim(),url:a.href,target:a.target,rel:a.rel})));
      assert.equal(entries.length,11);
      assert(entries.every(e=>e.url.startsWith('https://') && e.target==='_blank' && e.rel.includes('noopener')));
      const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='ItemList'));
      assert.deepEqual(schema.itemListElement.map(e=>({name:e.name,url:e.url})),entries.map(({name,url})=>({name,url})));
      assert.equal(await page.locator('#registry-check-h2').count(),1);
      assert.equal(await page.locator('main .form-card a.more').count(),3);
      await page.locator('main .intro-actions a[href="#final-cta"]').click();
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('#final-cta form').isVisible());
    }
    if(endpoint==='/faq/'){
      const faq=page.locator('main .faq-item');
      assert.equal(await faq.count(),12);
      const visible=await faq.evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
      const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
      assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),visible);
      assert.equal(await page.locator('main .faq-topics a').count(),5);
      assert.equal(await page.locator('main .faq-item p a').count(),12);
      await page.locator('main .faq-topics a[href="#faqgroup4-h2"]').click();
      assert.equal(new URL(page.url()).hash,'#faqgroup4-h2');
      for(const href of [calc,hub+'toksikologiya-medizdeliy/','/podbor-ispytaniy/','/podbor-tehispytaniy/','/klinicheskie-bazy/#eligibility-h2','/eticheskiy-komitet/#role-h2']){
        await page.goto(origin+'/faq/',{waitUntil:'load'});
        const details=page.locator('details.faq-item').filter({has:page.locator('a[href="'+href+'"]')});
        await details.locator('summary').click();
        await details.locator('p a[href="'+href+'"]').click();
        await page.waitForLoadState('load');
        assert.equal(page.url(),new URL(href,origin).href);
        assert(await page.locator('main h1').isVisible());
        console.log('FAQ next step reachable',width,href);
      }
      await page.goto(origin+'/faq/',{waitUntil:'load'});
      await page.locator('main .intro-actions a[href="#final-cta"]').click();
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('main #final-cta form').isVisible());
    }
    if(endpoint==='/npa/'){
      assert.equal(await page.locator('main a[href="https://docs.eaeunion.org/documents/306/2287/"]').count(),1);
      assert((await page.locator('main a[href*="n-28-ob-utverzhdenii-pravil-provedeniya-tehnicheskih"]').locator('..').textContent()).includes('технических испытаний'));
      const archive=page.locator('main a[href*="n-29-o-pravilah-provedeniya-klinicheskih"]');
      assert((await archive.textContent()).includes('архивная редакция 24.12.2021'));
      const current=archive.locator('..').locator('a[href="https://docs.eaeunion.org/documents/435/8137/"]');
      assert.equal(await current.count(),1);
      assert.equal(await current.getAttribute('rel'),'noopener');
      console.log('NPA archived/current edition clearly distinguished',width);

    }
    console.log('Service UX OK',width,endpoint);
   }
   await page.goto(origin+hub,{waitUntil:'load'});
   await page.locator('main .intro-actions a[href="/podbor-tehispytaniy/"]').click();
   assert.equal(new URL(page.url()).pathname,'/podbor-tehispytaniy/');
   assert(await page.locator('#typeToxBtn').isVisible());
   console.log('Toxicology selector reachable',width);
  }

  const projectRoutes=[
    '/tehnicheskie-ispytaniya-medizdeliy/validaciya-po/',
    '/tehnicheskie-ispytaniya-medizdeliy/',
    '/tehnicheskie-ispytaniya-medizdeliy/ems/',
    '/registraciya-medizdeliy/',
    '/razrabotka-dokumentatsii/',
    '/klinicheskie-ispytaniya-medizdeliy/s-uchastiem-cheloveka/',
    '/klinicheskie-ispytaniya-medizdeliy/',
    '/klinicheskie-ispytaniya-medizdeliy/in-vitro/',
    '/klinicheskie-ispytaniya-medizdeliy/analiz-dannyh/',
    '/klinicheskie-bazy/',
    '/eticheskiy-komitet/',
    '/doklinicheskie-issledovaniya/toksikologiya-medizdeliy/',
    '/doklinicheskie-issledovaniya/',
  ];
  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    for(const endpoint of projectRoutes){
      assert.equal((await page.goto(origin+endpoint,{waitUntil:'load'})).status(),200);
      if(endpoint==='/klinicheskie-bazy/'||endpoint==='/eticheskiy-komitet/'){
        const isBasis=endpoint==='/klinicheskie-bazy/';
        const faq=page.locator('main .faq-item');
        assert.equal(await faq.count(),4);
        const visible=await faq.evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
        const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
        assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),visible);
        await faq.last().locator('summary').click();
        assert(await faq.last().locator('p').isVisible());
        assert.equal(await page.locator('main a[href="https://docs.eaeunion.org/documents/306/2245/"]').count(),1);
        assert.equal(await page.locator('main a[href="https://www.roszdravnadzor.gov.ru/medproducts/clinical/conduct/documents/91431"]').count(),isBasis?1:2);
        if(isBasis){
          assert.equal(await page.locator('main #eligibility-h2').count(),1);
          assert.equal(await page.locator('main a[href="https://www.roszdravnadzor.gov.ru/opendata/7710537160-organizations"]').count(),1);
          assert.equal(await page.locator('main a[href="https://roszdravnadzor.gov.ru/services/test_clinical"]').count(),1);
          assert(!(await page.locator('main').textContent()).includes('фазы КИ ЛС'));
          await page.locator('main .intro-actions a[href="#prepare-h2"]').click();
          assert.equal(new URL(page.url()).hash,'#prepare-h2');
          await page.locator('section[aria-labelledby="prepare-h2"] a[href="#final-cta"]').click();
          assert.equal(new URL(page.url()).hash,'#final-cta');
        }else{
          assert((await page.locator('section[aria-labelledby="role-h2"]').textContent()).includes('Совет по этике Минздрава'));
          assert((await page.locator('section[aria-labelledby="timing-h2"]').textContent()).includes('30 рабочих дней'));
          await page.locator('main .intro-actions a[href="#role-h2"]').click();
          assert.equal(new URL(page.url()).hash,'#role-h2');
        }
        await page.locator('main .intro-actions a[href="#final-cta"]').click();
        assert.equal(new URL(page.url()).hash,'#final-cta');
        assert(await page.locator('main #final-cta form').isVisible());
        console.log('Clinical route and FAQ verified',width,endpoint);
      }
      const link=page.locator('main .lk-band a');
      assert.equal(await link.getAttribute('href'),'#final-cta');
      assert(!((await page.locator('#lk-h2').textContent()).includes('личном кабинете')));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow: '+endpoint+' at '+width);
      await link.click();
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('#final-cta form').isVisible());
      console.log('Project CTA reachable',width,endpoint);
    }
    for(const portal of ['/lk/','/data-room/']){
      assert.equal((await page.goto(origin+portal,{waitUntil:'load'})).status(),200);
      assert.equal(await page.locator('input[type=password],main form').count(),0);
      assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex, nofollow');
      assert.equal(await page.locator('main .copy h2').textContent(),'Вход пока недоступен');
      assert(await page.locator('main .copy h2').isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      // The link simply opens the existing public contact form; do not fill or submit it.
      await page.locator('main .copy a[href="/kontakty/#final-cta"]').click();
      await page.waitForLoadState('load');
      assert.equal(new URL(page.url()).pathname,'/kontakty/');
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('#final-cta form').isVisible());
      console.log('Unavailable client portal: no credentials, existing consultation reachable',width,portal);
    }
  }
  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    for(const endpoint of ['/registraciya-medizdeliy/','/klinicheskie-ispytaniya-medizdeliy/','/klinicheskie-ispytaniya-medizdeliy/s-uchastiem-cheloveka/','/o-kompanii/']){
      assert.equal((await page.goto(origin+endpoint,{waitUntil:'load'})).status(),200);
      const main=page.locator('main');
      assert(await main.locator('h1').isVisible());
      const words=await main.textContent();
      assert(!/аккредитованных (?:клинических )?баз|Доступ к аккредитованным базам/i.test(words),endpoint);
      assert(!words.includes('до получения положительного заключения'),endpoint);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow: '+endpoint+' at '+width);
      if(endpoint==='/registraciya-medizdeliy/'){
        const steps=main.locator('section[aria-labelledby="stages-h2"]');
        assert((await steps.textContent()).includes('право медорганизации'));
        assert((await steps.textContent()).includes('1 января 2027 года'));
        assert.equal(await steps.locator('a[href="https://www.roszdravnadzor.gov.ru/medproducts/questions/faq/c6438/302"]').count(),1);
        await steps.locator('a[href="/klinicheskie-bazy/#eligibility-h2"]').click();
        await page.waitForLoadState('load');
        assert.equal(new URL(page.url()).pathname,'/klinicheskie-bazy/');
        assert.equal(new URL(page.url()).hash,'#eligibility-h2');
        assert(await page.locator('#eligibility-h2').isVisible());
        await page.goto(origin+endpoint,{waitUntil:'load'});
        await steps.locator('a[href="/tehnicheskie-ispytaniya-medizdeliy/"]').click();
        await page.waitForLoadState('load');
        assert.equal(new URL(page.url()).pathname,'/tehnicheskie-ispytaniya-medizdeliy/');
      }
      if(endpoint==='/klinicheskie-ispytaniya-medizdeliy/s-uchastiem-cheloveka/'){
        const faq=await main.locator('.faq-item').evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
        const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
        assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),faq);
      }
      console.log('Clinical site selection distinction',width,endpoint);
    }
  }
  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    const proof='/licenzii-sertifikaty/#documents-h2';
    for(const endpoint of ['/uslugi/','/tehnicheskie-ispytaniya-medizdeliy/','/razrabotka-dokumentatsii/','/kejsy/']){
      assert.equal((await page.goto(origin+endpoint,{waitUntil:'load'})).status(),200);
      assert.equal(await page.locator('main a[href="/data-room/"]').count(),0);
      const link=page.locator('main a[href="'+proof+'"]');
      assert.equal(await link.count(),1,endpoint);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),endpoint);
      await link.click();
      await page.waitForLoadState('load');
      assert.equal(new URL(page.url()).pathname,'/licenzii-sertifikaty/');
      assert.equal(new URL(page.url()).hash,'#documents-h2');
      assert(await page.locator('#documents-h2').isVisible());
      assert.equal(await page.locator('main a[href="/data-room/"]').count(),0);
      assert.equal(await page.locator('main a[href="https://www.roszdravnadzor.gov.ru/opendata/7710537160-organizations"]').count(),1);
      assert.equal(await page.locator('main a[href="https://roszdravnadzor.gov.ru/services/test_clinical"]').count(),1);
      assert.equal(await page.locator('main a[href="https://pub.fsa.gov.ru/ral"]').count(),1);
      await page.locator('section[aria-labelledby="documents-h2"] a[href="#final-cta"]').click();
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('#final-cta form').isVisible());
      console.log('Vendor evidence and live inquiry route',width,endpoint);
    }
    await page.goto(origin+'/uslugi/',{waitUntil:'load'});
    await page.locator('section[aria-labelledby="proof-h2"] a[href="/komanda/#directions-h2"]').click();
    await page.waitForLoadState('load');
    assert.equal(new URL(page.url()).pathname,'/komanda/');
    assert(await page.locator('#directions-h2').isVisible());
    assert.equal(await page.locator('section[aria-labelledby="directions-h2"] .segment strong a').count(),4);
    await page.locator('section[aria-labelledby="directions-h2"] .segment strong a[href="/registraciya-medizdeliy/#audit-result-h2"]').click();
    await page.waitForLoadState('load');
    assert.equal(new URL(page.url()).pathname,'/registraciya-medizdeliy/');
    assert(await page.locator('#audit-result-h2').isVisible());
    console.log('Team directions linked to service',width);
  }

  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    const nojs=await browser.newPage({javaScriptEnabled:false,viewport:{width,height:850}});
    await nojs.route('**/*',route=>{
      const req=route.request();
      if(req.method()!=='GET')writes.push(req.method()+' '+req.url());
      return req.method()==='GET'&&new URL(req.url()).origin===origin?route.continue():route.abort();
    });
    const normalizeText=s=>s.replace(/\s+/g,' ').trim();
    const rows=p=>p.locator('#range-table-body td').allTextContents().then(cells=>cells.map(normalizeText));
    try{
      assert.equal((await nojs.goto(origin+calc,{waitUntil:'load'})).status(),200);
      assert.equal(await nojs.locator('#range-table-body tr').count(),5);
      assert(await nojs.locator('noscript a[href="#range-h2"]').isVisible());
      await nojs.locator('noscript a[href="#range-h2"]').click();
      assert.equal(new URL(nojs.url()).hash,'#range-h2');
      assert(await nojs.locator('#range-table-body tr').first().isVisible());
      const staticRows=await rows(nojs);
      assert.equal((await page.goto(origin+calc,{waitUntil:'load'})).status(),200);
      await page.waitForFunction(()=>document.querySelector('#direction')?.options.length===5);
      assert.deepEqual(await rows(page),staticRows);
      assert.equal(await page.locator('.table-wrap[aria-labelledby="range-h2"]').getAttribute('tabindex'),'0');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'calculator overflow '+width);
      if(width===320){
        const base={analiz:300000,human:2500000,ivd:900000,ems:400000,software:600000};
        const combinations=await page.evaluate(()=>{
          const out=[];
          const d=document.getElementById('direction'),c=document.getElementById('centers'),p=document.getElementById('doklinika');
          for(const option of d.options)for(let n=1;n<=20;n++)for(const preclinical of [false,true]){
            d.value=option.value;c.value=String(n);p.checked=preclinical;
            out.push({dir:d.value,n,preclinical,count:calculate(),price:document.getElementById('price-out').textContent});
          }
          return out;
        });
        assert.equal(combinations.length,200);
        for(const {dir,n,preclinical,count,price} of combinations){
          const round=x=>Math.round(x/10000)*10000;
          const lo=round(base[dir]*Math.max(1,n*.6)+(preclinical?1500000:0));
          const hi=round(base[dir]*Math.max(1.4,n*1.1)+(preclinical?4000000:0));
          assert.equal(count,n);
          assert.equal(normalizeText(price),normalizeText('от '+lo.toLocaleString('ru-RU')+' до '+hi.toLocaleString('ru-RU')+' ₽'));
        }
      }
      await page.locator('#direction').selectOption('human');
      await page.locator('#doklinika').uncheck();
      const centers=page.locator('#centers');
      for(const [value,safe] of [['99','20'],['-1','1'],['2.5','2'],['','1']]){
        await centers.fill(value);
        assert.equal(await centers.getAttribute('aria-invalid'),'true');
        assert(await page.locator('#centers-error').isVisible());
        await centers.press('Tab');
        assert.equal(await centers.inputValue(),safe);
        assert.equal(await centers.getAttribute('aria-invalid'),'false');
        assert(!(await page.locator('#centers-error').isVisible()));
        const lo=Math.round(2500000*Math.max(1,Number(safe)*.6)/10000)*10000;
        const hi=Math.round(2500000*Math.max(1.4,Number(safe)*1.1)/10000)*10000;
        assert.equal(normalizeText(await page.locator('#price-out').textContent()),normalizeText('от '+lo.toLocaleString('ru-RU')+' до '+hi.toLocaleString('ru-RU')+' ₽'));
      }
      await page.locator('main .calc-result a[href="#final-cta"]').click();
      assert.equal(new URL(page.url()).hash,'#final-cta');
      assert(await page.locator('#final-cta form').isVisible());
      console.log('Calculator fallback + normalized ranges + unchanged formula',width);
      assert.equal((await nojs.goto(origin+'/glossariy/',{waitUntil:'load'})).status(),200);
      assert.equal(await nojs.locator('#glossary-terms .segment:visible').count(),43);
      assert(!(await nojs.locator('#glossary-search-controls').isVisible()));
      assert.equal((await page.goto(origin+'/glossariy/',{waitUntil:'load'})).status(),200);
      const query=page.locator('#glossary-query');
      assert(await query.isVisible());
      assert.equal(await page.locator('#glossary-terms .segment:visible').count(),43);
      for(const q of ['gcp','ИРК','№ 29','Предел обнаружения']){
        await query.fill(q);
        const visible=await page.locator('#glossary-terms .segment:visible').count();
        assert(visible>0&&visible<43,q);
        assert.equal(await page.locator('#glossary-status').textContent(),'Найдено: '+visible+' из 43');
        assert.equal(new URL(page.url()).search,'');
      }
      await query.fill('абракадабра_несуществующий_термин');
      assert.equal(await page.locator('#glossary-terms .segment:visible').count(),0);
      assert(await page.locator('#glossary-empty').isVisible());
      await page.locator('#glossary-clear').click();
      assert.equal(await query.inputValue(),'');
      assert(await query.evaluate(el=>document.activeElement===el));
      assert.equal(await page.locator('#glossary-terms .segment:visible').count(),43);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'glossary overflow '+width);
      await page.locator('main .related-grid a[href="/biblioteka/"]').click();
      await page.waitForLoadState('load');
      assert.equal(new URL(page.url()).pathname,'/biblioteka/');
      console.log('Glossary local search + no-JS + document path',width);
    }finally{await nojs.close();}
  }

  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    assert.equal((await page.goto(origin+'/',{waitUntil:'load'})).status(),200);
    const main=page.locator('main');
    assert((await main.locator('.hero-subtitle').textContent()).includes('клинический центр или испытательную лабораторию'));
    assert(!(await main.textContent()).includes('аккредитованные центры-партнёры'));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Homepage overflow '+width);
    await main.locator('a[href="/klinicheskie-bazy/#eligibility-h2"]').click();
    await page.waitForLoadState('load');
    assert.equal(new URL(page.url()).pathname,'/klinicheskie-bazy/');
    assert.equal(new URL(page.url()).hash,'#eligibility-h2');
    assert(await page.locator('#eligibility-h2').isVisible());
    const ivd='/klinicheskie-ispytaniya-medizdeliy/in-vitro/';
    assert.equal((await page.goto(origin+ivd,{waitUntil:'load'})).status(),200);
    assert.equal(await page.locator('main #project-brief-h2').count(),1);
    assert(!(await main.textContent()).includes('биоматериала из аккредитованных лабораторий'));
    assert(!(await main.textContent()).includes('от нескольких десятков образцов на аналит'));
    const visible=await main.locator('.faq-item').evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
    const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
    assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),visible);
    assert.equal(await main.locator('a[href="https://www.roszdravnadzor.gov.ru/medproducts/clinical/requirements"]').count(),1);
    assert.equal(await main.locator('a[href="https://roszdravnadzor.gov.ru/services/test_clinical"]').count(),1);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'IVD overflow '+width);
    await main.locator('.intro-actions a[href="#project-brief-h2"]').click();
    assert.equal(new URL(page.url()).hash,'#project-brief-h2');
    assert(await page.locator('#project-brief-h2').isVisible());
    const brief=main.locator('section[aria-labelledby="project-brief-h2"]');
    assert.equal(await brief.locator('.segment').count(),4);
    await brief.locator('a[href="#final-cta"]').click();
    assert.equal(new URL(page.url()).hash,'#final-cta');
    assert(await page.locator('#final-cta form').isVisible());
    const analysis='/klinicheskie-ispytaniya-medizdeliy/analiz-dannyh/';
    assert.equal((await page.goto(origin+analysis,{waitUntil:'load'})).status(),200);
    assert(!(await main.textContent()).includes('аккредитованных клинических баз'));
    await main.locator('section[aria-labelledby="bases-h2"] a[href="/licenzii-sertifikaty/#documents-h2"]').click();
    await page.waitForLoadState('load');
    assert.equal(new URL(page.url()).pathname,'/licenzii-sertifikaty/');
    assert.equal(new URL(page.url()).hash,'#documents-h2');
    assert.equal((await page.goto(origin+'/dorozhnaya-karta/',{waitUntil:'load'})).status(),200);
    assert((await main.locator('.page-intro').textContent()).includes('не обязательная линейная последовательность'));
    assert.equal(await main.locator('.table-wrap[aria-labelledby="fallback-h2"]').getAttribute('tabindex'),'0');
    await main.locator('.page-intro a[href="#final-cta"]').click();
    assert.equal(new URL(page.url()).hash,'#final-cta');
    assert(await page.locator('#final-cta form').isVisible());
    await main.locator('a[href="/registraciya-medizdeliy/#stages-h2"]').click();
    await page.waitForLoadState('load');
    assert.equal(new URL(page.url()).pathname,'/registraciya-medizdeliy/');
    assert.equal(new URL(page.url()).hash,'#stages-h2');
    assert(await page.locator('#stages-h2').isVisible());
    console.log('Home + IVD + clinical data rights + project brief + roadmap',width);
  }

  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    const focusIs=async sel=>assert(await page.locator(sel).evaluate(el=>document.activeElement===el),'Focus '+sel+' at '+width);
    const keyActivate=async sel=>{await page.locator(sel).focus();await page.keyboard.press('Enter');};
    const clinical='/podbor-ispytaniy/',technical='/podbor-tehispytaniy/';
    const nojs=await browser.newPage({javaScriptEnabled:false,viewport:{width,height:850}});
    await nojs.route('**/*',route=>{
      const req=route.request();if(req.method()!=='GET')writes.push(req.method()+' '+req.url());
      return req.method()==='GET'&&new URL(req.url()).origin===origin?route.continue():route.abort();
    });
    try{
      for(const [path,count] of [[clinical,8],[technical,9]]){
        assert.equal((await nojs.goto(origin+path,{waitUntil:'load'})).status(),200);
        assert.equal(await nojs.locator('.option-btn:visible').count(),0);
        assert.equal(await nojs.locator('main .fallback-table tbody tr:visible').count(),count);
        await nojs.locator('noscript a[href="#fallback-h2"]').click();
        assert.equal(new URL(nojs.url()).hash,'#fallback-h2');
        assert(await nojs.locator('#fallback-h2').isVisible());
        assert.equal(await nojs.locator('main .table-wrap[role="region"][tabindex="0"]').count(),path===clinical?1:2);
        await nojs.locator('noscript a[href="/kontakty/?service=selection#final-cta"]').click();
        await nojs.waitForLoadState('load');
        assert.equal(new URL(nojs.url()).pathname,'/kontakty/');
        assert.equal(new URL(nojs.url()).hash,'#final-cta');
        assert(await nojs.locator('#final-cta form').isVisible());
      }
    }finally{await nojs.close();}
    assert.equal((await page.goto(origin+clinical,{waitUntil:'load'})).status(),200);
    await keyActivate('button[onclick="answer(\'ivd\',\'no\')"]');
    await focusIs('#wizard .wizard-step[data-step="2"] h3');
    await page.keyboard.press('Tab');
    await focusIs('button[onclick="answer(\'analog\',\'yes\')"]');
    await page.keyboard.press('Enter');
    await focusIs('#wizard .wizard-step[data-step="3"] h3');
    await keyActivate('#wizard .wizard-step[data-step="3"] .wizard-back');
    await focusIs('#wizard .wizard-step[data-step="2"] h3');
    await page.keyboard.press('Tab');await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');await page.keyboard.press('Enter');
    await focusIs('#result-title');
    assert.equal(await page.locator('#result-cta').getAttribute('href'),'/kontakty/?service=clinical-data#final-cta');
    await page.keyboard.press('Tab');await focusIs('#result-cta');
    await Promise.all([page.waitForURL(u=>u.pathname==='/kontakty/'&&u.searchParams.get('service')==='clinical-data'),page.keyboard.press('Enter')]);
    assert(await page.locator('#final-cta form').isVisible());
    assert((await page.locator('#final-cta form [name="message"]').inputValue()).includes('Анализ клинических данных'));
    assert.equal((await page.goto(origin+technical,{waitUntil:'load'})).status(),200);
    await keyActivate('button[onclick="techAnswer(\'active\',\'yes\')"]');
    await focusIs('#wizardTech .wizard-step[data-step="2"] h3');
    await keyActivate('#wizardTech .wizard-step[data-step="2"] .wizard-back');
    await focusIs('#wizardTech .wizard-step[data-step="1"] h3');
    await keyActivate('button[onclick="techAnswer(\'active\',\'yes\')"]');
    await page.keyboard.press('Tab');await page.keyboard.press('Enter');
    await focusIs('#techResultTitle');
    await keyActivate('#wizardTech button[onclick="techRestart()"]');
    await focusIs('#wizardTech .wizard-step[data-step="1"] h3');
    await keyActivate('#typeToxBtn');
    await keyActivate('button[onclick="toxAnswer(\'contact\',\'yes\')"]');
    await focusIs('#wizardTox .wizard-step[data-step="2"] h3');
    await page.keyboard.press('Tab');await page.keyboard.press('Enter');
    await focusIs('#toxResultTitle');
    await page.keyboard.press('Tab');await focusIs('#toxResultCta');
    assert.equal(await page.locator('#toxResultCta').getAttribute('href'),'/kontakty/?service=toxicology#final-cta');
    await Promise.all([page.waitForURL(u=>u.pathname==='/kontakty/'&&u.searchParams.get('service')==='toxicology'),page.keyboard.press('Enter')]);
    assert(await page.locator('#final-cta form').isVisible());
    assert((await page.locator('#final-cta form [name="message"]').inputValue()).includes('Токсикология медизделий'));
    console.log('Keyboard wizard navigation and no-JS lead route',width);
  }

  // Organic-search landing: existing commercial and editorial entry points,
  // crawlable static text and existing inquiry destination (no POST).
  const samd='/klinicheskie-ispytaniya-medizdeliy/klinicheskaya-validaciya-po/';
  const samdSources=['/klinicheskie-ispytaniya-medizdeliy/','/klinicheskie-ispytaniya-medizdeliy/analiz-dannyh/','/tehnicheskie-ispytaniya-medizdeliy/validaciya-po/','/uslugi/','/blog/klinicheskaya-validaciya-ii-medizdeliya/','/blog/dataset-dlya-klinicheskoy-validacii-ii/'];
  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    for(const source of samdSources){
      assert.equal((await page.goto(origin+source,{waitUntil:'load'})).status(),200);
      const link=page.locator('main a[href="'+samd+'"]');
      assert.equal(await link.count(),1,source);
      await Promise.all([page.waitForURL(u=>u.pathname===samd),link.click()]);
      assert(await page.locator('h1').isVisible());
      assert.equal(await page.locator('h1').count(),1);
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://probarium.ru'+samd);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'SaMD landing overflow '+width);
      console.log('SaMD topical source route',width,source);
    }
    assert.equal(await page.locator('main form').count(),0);
    assert.equal(await page.locator('.table-wrap[aria-labelledby="difference-h2"]').getAttribute('tabindex'),'0');
    assert.equal(await page.locator('main .faq-item').count(),5);
    const visible=await page.locator('main .faq-item').evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
    const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
    assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),visible);
    assert.equal(await page.locator('#source-h2').count(),1);
    await page.locator('main .intro-actions a[href="#project-brief-h2"]').click();
    assert.equal(new URL(page.url()).hash,'#project-brief-h2');
    assert(await page.locator('#project-brief-h2').isVisible());
    const cta=page.locator('section[aria-labelledby="project-brief-h2"] a[href="/kontakty/?service=clinical-data#final-cta"]');
    await Promise.all([page.waitForURL(u=>u.pathname==='/kontakty/'&&u.searchParams.get('service')==='clinical-data'),cta.click()]);
    assert(await page.locator('#final-cta form').isVisible());
    assert((await page.locator('#final-cta form [name="message"]').inputValue()).includes('Анализ клинических данных'));
    console.log('SaMD brief + qualified inquiry route',width);
  }
  const nojsSamd=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:850}});
  try{
    await nojsSamd.route('**/*',route=>{
      const req=route.request();if(req.method()!=='GET')writes.push(req.method()+' '+req.url());
      return req.method()==='GET'&&new URL(req.url()).origin===origin?route.continue():route.abort();
    });
    assert.equal((await nojsSamd.goto(origin+samd,{waitUntil:'load'})).status(),200);
    assert(await nojsSamd.locator('h1').isVisible());
    assert(await nojsSamd.locator('#project-brief-h2').isVisible());
    assert.equal(await nojsSamd.locator('main .table-wrap tbody tr').count(),4);
    assert.equal(await nojsSamd.locator('main .faq-item').count(),5);
    await Promise.all([nojsSamd.waitForURL(u=>u.pathname==='/kontakty/'),nojsSamd.locator('main .intro-actions a[href="/kontakty/?service=clinical-data#final-cta"]').first().click()]);
    assert(await nojsSamd.locator('#final-cta form').isVisible());
    console.log('SaMD crawlable content without JavaScript');
  }finally{await nojsSamd.close();}

  const cer='/klinicheskie-ispytaniya-medizdeliy/analiz-dannyh/';
  for(const width of [320,375,1440]){
    await page.setViewportSize({width,height:850});
    for(const source of ['/registraciya-medizdeliy/','/blog/otchet-o-klinicheskoy-ocenke-medizdeliya/']){
      assert.equal((await page.goto(origin+source,{waitUntil:'load'})).status(),200);
      const link=page.locator('main a[href="'+cer+'#cer-h2"]');
      assert.equal(await link.count(),1,source);
      await Promise.all([page.waitForURL(u=>u.pathname===cer&&u.hash==='#cer-h2'),link.click()]);
      assert(await page.locator('#cer-h2').isVisible());
      assert((await page.locator('h1').textContent()).includes('отчёт о клинической оценке'));
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://probarium.ru'+cer);
      console.log('CER report intent entry',width,source);
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'CER overflow '+width);
    assert.equal(await page.locator('main #output-h2').count(),1);
    assert.equal(await page.locator('section[aria-labelledby="docs-difference-h2"] tbody tr').count(),3);
    assert.equal(await page.locator('section[aria-labelledby="docs-difference-h2"] .table-wrap').getAttribute('tabindex'),'0');
    const visible=await page.locator('main .faq-item').evaluateAll(nodes=>nodes.map(n=>({q:n.querySelector('summary').textContent,a:n.querySelector('p').textContent})));
    const schema=await page.locator('script[type="application/ld+json"]').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.textContent)).find(n=>n['@type']==='FAQPage'));
    assert.equal(visible.length,5);
    assert.deepEqual(schema.mainEntity.map(n=>({q:n.name,a:n.acceptedAnswer.text})),visible);
    assert((await page.locator('section[aria-labelledby="pricing-h2"]').textContent()).includes('от 300 000 ₽'));
    await page.locator('section[aria-labelledby="docs-difference-h2"] a[href="#final-cta"]').click();
    assert.equal(new URL(page.url()).hash,'#final-cta');
    assert(await page.locator('#final-cta form').isVisible());
    console.log('CER report outcomes + existing form',width);
  }
  assert.deepEqual(writes,[]);
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
