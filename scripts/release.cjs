const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const assert = require('node:assert/strict')
process.chdir(require('node:path').resolve(__dirname,'..'))
const read = p => fs.readFileSync(p,'utf8').replaceAll('\r','')
const site = 'https://probarium.ru'
const sample = 'kontrol-raboty-cro-ki-medizdeliya'
const template = read('blog/'+sample+'/index.html')
const ref = {
 A:['Росздравнадзор: требования к медицинским организациям, проводящим КИ медицинских изделий','https://roszdravnadzor.gov.ru/medproducts/clinical/requirements'],
 V:['Росздравнадзор: передача результатов клинических испытаний в АИС','https://roszdravnadzor.gov.ru/spec/news/44716'],
 L:['Новый публичный сервис ЕЛК: разрешения по заявлениям после 01.03.2025','https://elk.roszdravnadzor.gov.ru/widget/solutions-registry'],
 E:['Росздравнадзор: реестр разрешений и уведомлений по ЕАЭС','https://roszdravnadzor.gov.ru/services/mi_eek'],
 Y:['Росздравнадзор: порядок клинических и клинико-лабораторных исследований по ЕАЭС','https://roszdravnadzor.gov.ru/medproducts/registrationEAEU/clinical'],
 S:['Росздравнадзор: где искать зарегистрированные медицинские изделия','https://roszdravnadzor.gov.ru/medproducts/registration/faq/c1034/54'],
 R:['ПП РФ от 30.11.2024 № 1684 — Росздравнадзор','https://roszdravnadzor.gov.ru/documents/86353'],
 D:['Росздравнадзор: реестровая запись и выписка как подтверждение государственной регистрации по п. 25 Правил','https://roszdravnadzor.gov.ru/spec/news/50324'],
 T:['Решение Совета ЕЭК от 12.02.2016 № 28 — технические испытания медицинских изделий','https://docs.eaeunion.org/documents/306/2244/'],
 F:['Росздравнадзор: размещение сведений об испытаниях во ФГИС Росаккредитации (01.12.2026)','https://www.roszdravnadzor.gov.ru/medproducts/questions/faq/c6438/302'],
 N:['Приказ Минздрава России от 13.05.2026 № 421н — Росздравнадзор','https://www.roszdravnadzor.gov.ru/medproducts/clinical/conduct/documents/91431'],
 g:['Решение Совета ЕЭК от 26.01.2024 № 7','https://docs.eaeunion.org/documents/435/8137/'],
 f:['Решение Совета ЕЭК от 12.02.2016 № 46','https://docs.eaeunion.org/documents/306/2370/'],
 k:['Решение Совета ЕЭК от 12.02.2016 № 27','https://docs.eaeunion.org/documents/306/2243/'],
 h:['Рекомендация Коллегии ЕЭК от 23.12.2024 № 27','https://docs.eaeunion.org/documents/431/9790/'],
 I:['ГОСТ Р ИСО 14155-2022 — Росстандарт','https://protect.gost.ru/gost/details/b8cd9a61-5f63-443b-a69e-3ac82313d10b'],
 J:['ISO 14155:2026 — международный стандарт','https://www.iso.org/standard/14155'],
 z:['ISO 10993-1:2025, карточка стандарта','https://www.iso.org/standard/10993-1'],
 r:['Росздравнадзор, клинические испытания и документы','https://roszdravnadzor.gov.ru/medproducts/clinical'],
 n:['Росздравнадзор, порядок оценки соответствия','https://roszdravnadzor.gov.ru/medproducts/clinical/documents/91431'],
 p:['Реестр выданных разрешений Росздравнадзора','https://roszdravnadzor.gov.ru/services/clinic/'],
 e:['Правила ЕАЭС, решение Совета ЕЭК № 29','https://docs.eaeunion.org/documents/306/2245/'],
 c:['IMDRF, клиническая оценка','https://www.imdrf.org/documents/clinical-evaluation'],
 i:['IMDRF, клинические исследования','https://www.imdrf.org/documents/clinical-investigation'],
 ...Object.fromEntries(Object.entries({
 d:['Дизайн клинических исследований изделий','design-considerations-pivotal-clinical-investigations-medical-devices'],
 m:['Мониторинг с учётом рисков','risk-based-approach-monitoring-clinical-investigations-questions-and-answers'],
 s:['Электронные первичные данные','electronic-source-data-clinical-investigations'],
 t:['Технологии удалённого сбора данных','digital-health-technologies-remote-data-acquisition-clinical-investigations'],
 b:['Биологическая оценка и управление рисками','use-international-standard-iso-10993-1-biological-evaluation-medical-devices-part-1-evaluation-and']
 }).map(([k,[title,url]])=>[k,['FDA, '+title,'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/'+url]]))
}
const escape = s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const list = read('scripts/articles.txt').trim().split(/\n\n+/).map(block=>{
 const [head,desc,lead,...lines]=block.split('\n')
 const [num,slug,title,h1,refs,links,published,modified]=head.split('|')
 assert(/^[a-z0-9-]+$/.test(slug) && lines.length>=7 && desc.length>=90 && desc.length<=200,head)
 assert(!published && !modified || /^\d{4}-\d{2}-\d{2}$/.test(published) && /^\d{4}-\d{2}-\d{2}$/.test(modified) && published<modified,head)
 return {num,slug,title,h1,refs,links,desc,lead,lines,published,modified,url:site+'/blog/'+slug+'/'}
})
for(const key of ['slug','num','title','h1','desc']) assert.equal(new Set(list.map(a=>a[key])).size,list.length,key)
function table(spec){
 const rows=spec.split(';').map(row=>row.split('~'))
 assert(rows.length>=2 && rows.every(row=>row.length===rows[0].length && row.every(Boolean)),spec)
 const cells=(row,tag)=>'<tr>'+row.map(value=>'<'+tag+(tag==='th'?' scope="col"':'')+'>'+escape(value)+'</'+tag+'>').join('')+'</tr>'
 return '<div class="table-wrap"><table><thead>'+cells(rows[0],'th')+'</thead><tbody>'+rows.slice(1).map(row=>cells(row,'td')).join('')+'</tbody></table></div>'
}
function render(a,date,updated){
 const {slug,title,h1,desc,lead,lines,links,refs}=a
 const faq=[],body=[],toc=[]
 const linkedRefs=new Set()
 const paragraph=text=>escape(text).replace(/\[\[([A-Za-z])\]\]/g,(_,k)=>{
   assert(refs.includes(k) && ref[k] && !linkedRefs.has(k),'Invalid/repeated inline source '+slug+': '+k)
   linkedRefs.add(k)
   return '<a class="inline-link" href="'+escape(ref[k][1])+'">'+escape(ref[k][0])+'</a>'
 })
 let cta
 for(const line of lines){
   const [key,...parts]=line.split('|')
   if(key==='?'){assert.equal(parts.length,2);faq.push({'@type':'Question',name:parts[0],acceptedAnswer:{'@type':'Answer',text:parts[1]}});continue}
   if(key==='!'){cta=parts[0];continue}
   if(key==='@'){
     const [href,label,copy]=parts
     assert(parts.length===3 && /^\/[a-z0-9/-]+\/#[-a-z0-9]+$/.test(href) && label && copy,slug)
     const [target,anchor]=href.split('#')
     assert(read(target.slice(1)+'index.html').includes('id="'+anchor+'"'),href)
     body.push('<p>'+escape(copy)+' <a class="inline-link" href="'+escape(href)+'">'+escape(label)+'</a>.</p>')
     continue
   }
   const id='part-'+(toc.length+1)
   toc.push('<li><a href="#'+id+'">'+escape(key)+'</a></li>')
   body.push('<h2 id="'+id+'">'+escape(key)+'</h2>')
   for(const p of parts) body.push(p.startsWith('=')?table(p.slice(1)):p.startsWith('*')?'<ul>'+p.slice(1).split('~').map(x=>'<li>'+escape(x)+'</li>').join('')+'</ul>':p.startsWith('#')?'<h3>'+escape(p.slice(1))+'</h3>':'<p>'+paragraph(p)+'</p>')
 }
 assert(cta && faq.length>=2 && toc.length>=4 && body.join('').includes('<h3>'),slug)
 const content=['<details class="toc" open><summary>Содержание</summary><ol>'+toc.join('')+'</ol></details>',...body,
 '<h2 id="faq">Частые вопросы</h2>',...faq.map(q=>'<details class="faq-item"><summary>'+escape(q.name)+'</summary><p>'+escape(q.acceptedAnswer.text)+'</p></details>'),
 '<h2 id="sources">Источники</h2>'+(linkedRefs.size?'<p>Прямые ссылки на реестры приведены в разделе о поиске в начале статьи.</p>':'')+'<ul>',...[...refs].filter(k=>!linkedRefs.has(k)).map(k=>'<li><a href="'+ref[k][1]+'">'+ref[k][0]+'</a></li>'),'</ul>',
 /[cimdtsb]/.test(refs)?'<p>Международные рекомендации приведены для разбора методики. Применимые требования зависят от выбранной процедуры регистрации в РФ или ЕАЭС.</p>':''].join('\n')
 const related=links.split(' ').map(link=>{
   const name=read('blog/'+link+'/index.html').match(/<h1[^>]*>(.*?)<\/h1>/s)[1].replace(/<[^>]+>/g,'')
   return '<a class="related-card" href="/blog/'+link+'/">'+name+'</a>'
 }).join('\n')
 const ru=d=>new Date(d).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}).replace(/\sг\.$/,'')
 const stamp=date+'T09:00:00+03:00'
 const modifiedStamp=updated+'T12:30:00+03:00'
 const html=template.replaceAll(sample,slug).replaceAll('2026-12-16T10:00:00+03:00',stamp)
 .replaceAll('Контроль работы CRO',escape(title)).replaceAll(template.match(/<title>(.*?)<\/title>/)[1],escape(title))
 .replaceAll(template.match(/name="description" content="([^"]+)/)[1],escape(desc))
 .replace(/property="og:image:alt" content="[^"]+"/,'property="og:image:alt" content="Probarium"')
 .replace('16 декабря 2026',ru(date)+(updated===date?'':'</span><span>Обновлено: '+ru(updated)))
 .replace(/(<meta property="article:modified_time" content=")[^"]+/,(_,p)=>p+(updated===date?stamp:modifiedStamp))
 .replace('8 мин чтения',Math.max(2,Math.ceil(content.split(/\s+/).length/190))+' мин чтения')
 .replace(/Автор: <strong.*?<\/strong>, генеральный директор Probarium/,'Редакция Probarium')
 .replace(/<h1>.*?<\/h1>/,'<h1>'+escape(h1)+'</h1>').replace(/<p class="lead">.*?<\/p>/,'<p class="lead">'+escape(lead)+'</p>')
 .replace(/<!--enh:toc-->[^]*?(?=<section aria-labelledby="related-h2")/,content+'\n</div></section>\n')
 .replace(/<div class="related-grid">[^]*?<\/div>/,'<div class="related-grid">'+related+'</div></div>')
 .replace(/<h2>Нужен план контроля CRO[^]*?<\/p>/,'<h2>Обсудить проект с Probarium</h2><p>'+escape(cta)+'</p>')
 .replace(/<script type="application\/ld\+json">([^]*?)<\/script>/g,(_,raw)=>{
 const j=JSON.parse(raw)
 if(j['@type']==='BlogPosting') Object.assign(j,{headline:h1,description:desc,dateModified:updated===date?stamp:modifiedStamp,author:{'@type':'Organization',name:'Probarium',url:site+'/'}})
 if(j['@type']==='FAQPage') j.mainEntity=faq
 if(j['@type']==='BreadcrumbList') j.itemListElement.at(-1).name=h1
 return '<script type="application/ld+json">\n'+JSON.stringify(j,null,2)+'\n</script>'
 })
 assert(html.includes(content) && html.includes(escape(cta)) && html.includes(related))
 return html
}
const preview=process.argv[2]==='--preview'
assert(!preview || !process.env.GITHUB_ACTIONS,'Preview only in a disposable local copy')
const previous=preview?'':read(process.argv[2])
const now=new Date(Date.now()+10800000).toISOString()
const today=now.slice(0,10)
const released=[]
for(const a of list){
 if(!previous.includes('<loc>'+a.url+'</loc>')) continue
 const match=previous.match(new RegExp('<loc>'+a.url.replaceAll('.','\\.')+'</loc>\\s*<lastmod>([0-9-]+)</lastmod>'))
 assert(match && a===list[released.length] && match[1]<=today,'Unexpected queue order or date '+a.slug)
 const published=a.published || match[1]
 assert(published<=match[1] && (!a.modified || (match[1]===published || match[1]===a.modified) && a.modified<=today),'Unexpected revision date '+a.slug)
 released.push([a,published])
}
let fresh=false
const next=list[released.length]
const occupied=read('blog/index.html').includes('datetime="'+today+'"') || released.some(([,d])=>d===today)
// Разовые выпуски по поручению редакции; остальные публикации остаются по расписанию.
const editorialDec28=process.env.GITHUB_EVENT_NAME==='push' && today==='2026-12-28' && next?.slug==='klinicheskiy-etap-registracii'
const editorialDec29=process.env.GITHUB_EVENT_NAME==='push' && today==='2026-12-29' && next?.slug==='tehnicheskie-i-klinicheskie-ispytaniya-poryadok'
const editorialDec30=process.env.GITHUB_EVENT_NAME==='push' && today==='2026-12-30' && next?.slug==='registraciya-pod-klyuch-s-ki'
const editorialRelease=editorialDec30 || editorialDec29 || editorialDec28 || (process.env.GITHUB_EVENT_NAME==='push' && ((today==='2026-12-22' && next?.slug==='proverka-pered-startom-ki') || (today==='2026-12-23' && next?.slug==='normativnaya-baza-ki-medizdeliy') || (today==='2026-12-24' && next?.slug==='reestr-razresheniy-ki-medizdeliy') || (today==='2026-12-25' && next?.slug==='sop-kliniki-dlya-ki')))
if(!preview && next && (process.env.GITHUB_EVENT_NAME==='schedule' || editorialRelease || (process.env.GITHUB_EVENT_NAME==='push' && today==='2026-12-17' && !released.length)) && !occupied && today>='2026-12-17' && (now.slice(11,16)>='09:00' || editorialDec28 || editorialDec29 || editorialDec30) && [1,2,3,4,5].includes(new Date(today).getUTCDay())){
 released.push([next,today]);fresh=true
}
if(preview){
 let day=new Date('2026-12-17')
 for(const a of list){
 while([0,6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate()+1)
 released.push([a,day.toISOString().slice(0,10)])
 day.setUTCDate(day.getUTCDate()+1)
 }
}
const deploy=process.env.GITHUB_EVENT_NAME!=='schedule'||fresh
const latest=released.at(-1)?.[0].url||''
const result='deploy='+(deploy?'yes':'no')+'\nfresh='+(fresh?'yes':'no')+'\nlatest='+latest+'\nleft='+(list.length-released.length)+'\n'
console.log(result)
if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,result)
if(!deploy)process.exit(0)
for(const [a,date] of released){
 const dir='blog/'+a.slug
 assert(!fs.existsSync(dir),a.slug)
 fs.mkdirSync(dir)
 const updated=(!preview && a.modified) || date
 fs.writeFileSync(dir+'/index.html',render(a,date,updated))
 execFileSync(process.execPath,['scripts/add-blog-card.js','--slug',a.slug,'--title',a.h1,'--desc',a.desc,'--date',date,...(preview?['--preview-queue']:[])],{stdio:'inherit'})
 if(updated!==date){
   const sm=read('sitemap.xml'), first='<loc>'+a.url+'</loc><lastmod>'
   assert(sm.includes(first+date+'</lastmod>'),a.slug)
   fs.writeFileSync('sitemap.xml',sm.replace(first+date+'</lastmod>',first+updated+'</lastmod>'))
 }
}
// Обратные ссылки только на уже опубликованную статью; в main её ещё нет,
 // поэтому ссылки добавляются при сборке, а даты исходных страниц сохраняются.
if(released.some(([a])=>a.slug==='reestr-razresheniy-ki-medizdeliy')){
 const link=(text)=>'<a class="inline-link" href="/blog/reestr-razresheniy-ki-medizdeliy/">'+text+'</a>'
 for(const [slug,before,after] of [
  ['kak-poluchit-razreshenie-na-ki','После получения разрешения испытания проводятся в медицинской организации-базе строго по утверждённой программе.</p>','После получения разрешения испытания проводятся в медицинской организации-базе строго по утверждённой программе.</p><p>Для сверки реквизитов используйте '+link('реестр разрешений на КИ медизделий')+'.</p>'],
  ['perechen-medorganizaciy-ki-kak-proverit-kliniku','центр вместо Перечня ссылается только на Реестр выданных разрешений;','центр вместо Перечня ссылается только на '+link('Реестр выданных разрешений')+';'],
  ['dokumenty-dlya-razresheniya-ki','после получения разрешения и рассмотрения заявления медорганизацией.</p>','после получения разрешения и рассмотрения заявления медорганизацией.</p><p>После выдачи документа см. '+link('как проверить разрешение в реестре')+'.</p>']
 ]){
  const path='blog/'+slug+'/index.html'
  const html=fs.readFileSync(path,'utf8')
  assert(html.split(before).length===2 && !html.includes('/blog/reestr-razresheniy-ki-medizdeliy/'),'Unexpected backlink source '+slug)
  fs.writeFileSync(path,html.replace(before,after))
 }
}
if(latest){
 const sm=read('sitemap.xml').replace(/(<loc>https:\/\/probarium\.ru\/blog\/<\/loc>\s*<lastmod>)[^<]+/,(_,m)=>m+released.at(-1)[1])
 fs.writeFileSync('sitemap.xml',sm)
}
