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
 const writes=[];
 try{
   const origin='http://127.0.0.1:'+server.address().port;
   browser=await chromium.launch({channel:'chrome',headless:true});
   const protection=async page=>page.route('**/*',route=>{
     const req=route.request();
     if(req.method()!=='GET')writes.push(req.method()+' '+req.url());
     return req.method()==='GET' && new URL(req.url()).origin===origin ? route.continue() : route.abort();
   });
   const page=await browser.newPage({reducedMotion:'reduce'});
   await protection(page);
   const cases=[
     ['/', '#final-cta'],
     ['/tehnicheskie-ispytaniya-medizdeliy/ems/', '#final-cta'],
     ['/blog/perechen-medorganizaciy-ki-kak-proverit-kliniku/','#final-cta'],
     ['/kalkulyator/?direction=ems','#final-cta'],
     ['/uslugi/','/kontakty/#final-cta'],
     ['/podbor-ispytaniy/','/kontakty/?service=selection#final-cta']
   ];
   for(const width of [320,390,1440]){
    await page.setViewportSize({width,height:850});
    for(const [source,href] of cases){
     await page.goto(origin+source,{waitUntil:'load'});
     const header=page.locator('header.site-header a.header-cta');
     const menu=page.locator('#pbMenu a.pb-menu-cta');
     const dock=page.locator('.pb-dock .d-main');
     assert.equal(await header.getAttribute('href'),href);
     assert.equal(await menu.getAttribute('href'),href);
     assert.equal(await dock.getAttribute('href'),href);
     const isCalc=source.startsWith('/kalkulyator/');
     if(isCalc){
       await page.waitForFunction(()=>document.querySelector('#direction')?.options.length>0);
       await page.locator('#direction').selectOption('software');
     }
     let value=isCalc?await page.locator('#direction').inputValue():null;
     if(width<820){
       await page.evaluate(()=>window.scrollTo(0,Math.min(1000,document.documentElement.scrollHeight-innerHeight)));
       await page.waitForFunction(()=>document.querySelector('.pb-dock')?.classList.contains('show'));
       await dock.click();
     }else{
       await header.click();
     }
     await page.waitForLoadState('load');
     const expected=new URL(href,origin+source);
     assert.equal(page.url(),expected.href);
     assert(await page.locator('main #final-cta form[method="POST"]').isVisible());
     if(isCalc)assert.equal(await page.locator('#direction').inputValue(),value);
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),source+' horizontal overflow '+width);
     // The side menu must close and use the same route, not a generic contact page.
     await page.goto(origin+source,{waitUntil:'load'});
     await page.locator('.pb-burger').click();
     await menu.click();
     await page.waitForLoadState('load');
     assert.equal(page.url(),expected.href);
     assert.equal(await page.locator('.pb-burger').getAttribute('aria-expanded'),'false');
     assert(await page.locator('main #final-cta form[method="POST"]').isVisible());
     console.log('Request routes OK',width,source,'->',href);
    }
   }
   // Regression: no 30px form beside the copy at regular iPhone widths.
   // Test the exact contact card, homepage, article and standard service form,
   // plus the calculator variant before any real submission.
   const layoutCases=['/kontakty/','/','/blog/perechen-medorganizaciy-ki-kak-proverit-kliniku/','/tehnicheskie-ispytaniya-medizdeliy/ems/','/kalkulyator/?direction=ems'];
   for(const width of [320,375,390,425,820,1440]){
     await page.setViewportSize({width,height:850});
     for(const source of layoutCases){
       await page.goto(origin+source+'#final-cta',{waitUntil:'load'});
       const card=page.locator('#final-cta .final-cta');
       const form=card.locator(':scope > form');
       await form.scrollIntoViewIfNeeded();
       assert(await form.isVisible(),source+' visible form '+width);
       const geometry=await card.evaluate(card=>{
         const form=card.querySelector(':scope > form');
         const copy=card.querySelector(':scope > .copy');
         const rect=e=>{const {x,y,width,height,right,bottom}=e.getBoundingClientRect();return {x,y,width,height,right,bottom}};
         const fields=[...form.querySelectorAll('input[name="name"], input[name="company"], input[name="phone"], input[name="email"], textarea[name="message"], button[type="submit"]')];
         return {card:rect(card),form:rect(form),copy:rect(copy),fields:fields.map(e=>({name:e.name||'submit',...rect(e)})),scrollWidth:document.documentElement.scrollWidth,innerWidth};
       });
       assert.equal(geometry.fields.length,6,source+' required controls');
       const {card:c,form:f,copy:t,fields}=geometry;
       assert(c.x>=-2 && c.right<=width+2,source+' card viewport '+width);
       assert(f.x>=c.x-2 && f.right<=c.right+2,source+' form bounds '+width);
       assert(geometry.scrollWidth<=geometry.innerWidth+2,source+' horizontal overflow '+width);
       if(width<=820){
         assert(f.y>=t.bottom-2,source+' form must be below copy '+width);
         assert(f.width>=c.width-60,source+' form width '+width+': '+f.width+' vs '+c.width);
         assert(Math.abs(f.x-t.x)<=2,source+' column alignment '+width);
       }else{
         assert(f.x>=t.right-2 && Math.abs(f.y-t.y)<500,source+' desktop columns '+width);
       }
       for(const field of fields){
         assert(field.width>=Math.min(150,f.width-60),source+' actual '+field.name+' width '+field.width+' at '+width);
         assert(field.x>=f.x-2 && field.right<=f.right+2,source+' '+field.name+' bounds '+width);
       }
       const name=form.locator('input[name="name"]');
       await name.fill('Проверка отображения');
       assert.equal(await name.inputValue(),'Проверка отображения');
       console.log('Lead card layout OK',width,source,'form',Math.round(f.width),'px');
     }
   }
   const nojs=await browser.newPage({javaScriptEnabled:false,viewport:{width:1440,height:850}});
   await protection(nojs);
   for(const [source,href] of [['/tehnicheskie-ispytaniya-medizdeliy/ems/','#final-cta'],['/uslugi/','/kontakty/#final-cta']]){
     await nojs.goto(origin+source,{waitUntil:'load'});
     assert.equal(await nojs.locator('header.site-header a.header-cta').getAttribute('href'),href);
     await nojs.locator('header.site-header a.header-cta').click();
     await nojs.waitForLoadState('load');
     assert.equal(nojs.url(),new URL(href,origin+source).href);
     assert(await nojs.locator('main #final-cta form[method="POST"]').isVisible());
     console.log('Static fallback OK',source);
   }
   // These are actual contextual article links, not JS-only routes or menu links.
   const ems='/tehnicheskie-ispytaniya-medizdeliy/ems/';
   const tox='/doklinicheskie-issledovaniya/toksikologiya-medizdeliy/';
   const serviceLinks=[
     ['dannye-ce-mark-dlya-registracii-v-rossii',ems],
     ['klinicheskie-ispytaniya-medizdeliya-pod-klyuch',ems],
     ['stoimost-klinicheskih-ispytanij-medizdeliya',ems],
     ['stoimost-klinicheskih-ispytanij-medizdeliya',tox],
     ['obosnovanie-ekvivalentnosti-medizdeliya',tox],
     ['ki-dlya-analoga',tox]
   ];
   for(const [p,width] of [[page,390],[nojs,1440]]){
     await p.setViewportSize({width,height:850});
     for(const [slug,target] of serviceLinks){
       assert.equal((await p.goto(origin+'/blog/'+slug+'/',{waitUntil:'load'})).status(),200);
       const link=p.locator('.article-body a[href="'+target+'"]');
       assert.equal(await link.count(),1,'contextual anchor '+slug+' '+target);
       assert(await link.isVisible(),slug+' visible service link');
       await link.click();
       await p.waitForLoadState('load');
       assert.equal(p.url(),origin+target);
       assert(await p.locator('main #final-cta form[method="POST"]').isVisible());
       console.log('Article contextual service link OK',width,slug,target);
     }
   }
   assert.deepEqual(writes,[]);
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
