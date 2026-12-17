const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const url=process.env.LATEST
const origin='https://probarium.ru'
assert(url.startsWith(origin+'/blog/'))
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  const page=await browser.newPage()
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const sm=await page.request.get(origin+'/sitemap.xml')
  assert(sm.ok() && (await sm.text()).includes('<loc>'+url+'</loc>'))
  assert.equal((await page.goto(origin+'/blog/')).status(),200)
  assert.equal(await page.locator('.case-card h3 a[href="'+new URL(url).pathname+'"]').count(),1)
  for(const width of [375,1440]){
   await page.setViewportSize({width,height:850})
   assert.equal((await page.goto(url,{waitUntil:'load'})).status(),200)
   assert.equal(page.url(),url)
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),url)
   assert(await page.locator('h1').isVisible())
   assert(await page.locator('.article-body h2').count()>=5)
   assert(await page.locator('#cta-form').isVisible())
   assert(await page.evaluate(()=>{
    const h=document.querySelector('h1'),b=h.getBoundingClientRect()
    const data=Array.from(document.querySelectorAll('script[type="application/ld+json"]'),s=>JSON.parse(s.textContent))
    return data.some(x=>x.headline===h.textContent) && b.left>=0 && b.right<=innerWidth+1 &&
     document.documentElement.scrollWidth<=innerWidth+2 && [...document.styleSheets].some(s=>s.href?.startsWith(location.origin))
   }),'Layout or metadata '+width)
   const faq=page.locator('.faq-item').first()
   await faq.locator('summary').click()
   assert(await faq.locator('p').isVisible())
   console.log('OK',width,url)
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
