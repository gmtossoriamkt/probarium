const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {runInNewContext} = require('node:vm')
const source = readFileSync('assets/js/leads.js', 'utf8')
const settle = () => new Promise(resolve => setImmediate(resolve))
function mock({enabled=false, library=false, blocked=false, code=200, queued=false}={}) {
  const markers = {created:0, sent:[], widgets:[], storage:[], removed:0}
  const data = new Map()
  if(queued) data.set('probarium_lead_queue_v1', JSON.stringify([{t:Date.now(),f:{page:'https://probarium.ru/blog/original/'}}]))
  let loadScript = false
  const obj = {
    location:{origin:'https://probarium.ru',pathname:'/test/'},
    localStorage:{getItem:k=>data.get(k),setItem(k,v){markers.storage.push(v);data.set(k,v)}},
    document:{
      readyState:'complete',
      currentScript:{hasAttribute:()=>library},
      createElement(tag){ return {tag,remove(){markers.removed++}} },
      head:{appendChild(script){loadScript=true;if(blocked)script.onerror();else obj.__probariumSmartCaptchaLoaded()}},
      body:{appendChild(){}},
      querySelectorAll:()=>[],
    },
    fetch:async (_,req)=>{
      markers.sent.push(JSON.parse(req.body))
      return {ok:code===200,status:code,json:async()=>({ok:code===200,error:code===403?'captcha_invalid':undefined})}
    },
    setTimeout,clearTimeout
  }
  const api = {
    render(_,opt){
      assert.equal(opt.sitekey,'TEST-PUBLIC-KEY')
      assert.equal(opt.invisible,true)
      assert.equal(opt.hideShield,undefined)
      markers.widgets.push({opt,events:{},executed:false})
      return markers.widgets.length - 1
    },
    execute(id){ markers.widgets[id].executed=true },
    subscribe(id,event,callback){markers.widgets[id].events[event]=callback},
    destroy(id){markers.widgets[id].destroyed=true}
  }
  if(enabled&&!blocked)obj.smartCaptcha=api
  obj.window=obj
  const testKey = enabled ? 'TEST-PUBLIC-KEY' : ''
  const configured = /var CAPTCHA_SITEKEY = '[^']*';/
  assert(configured.test(source))
  runInNewContext(source.replace(configured, "var CAPTCHA_SITEKEY = '" + testKey + "';"),obj)
  return {obj,markers,get loaded(){return loadScript}, data}
}
async function run(){
  const fields={name:'Mock',email:'mock@example.invalid',consent_pd:'on',consent_offer:'on'}
  const off=mock()
  assert.equal((await off.obj.ProbariumLeads.submit(fields)).ok,true)
  assert.equal(off.loaded,false)
  assert(!('smart-token' in off.markers.sent[0]))
  const on=mock({enabled:true,queued:true})
  await settle()
  assert.equal(on.markers.sent.length,0,'no background replay')
  for (let i=0;i<2;i++){
    const promise=on.obj.ProbariumLeads.submit(fields)
    await settle()
    assert.equal(on.markers.sent.length,i,'no POST before the token')
    assert(on.markers.widgets[i].executed)
    on.markers.widgets[i].opt.callback('test-token-'+i)
    assert.equal((await promise).ok,true)
    assert(on.markers.widgets[i].destroyed)
    assert.equal(on.markers.sent[i]['smart-token'],'test-token-'+i)
    assert.equal(on.markers.sent[i].email,fields.email)
  }
  assert(on.data.has('probarium_lead_queue_v1'))
  assert(!on.markers.storage.some(v=>v.includes('test-token')))
  for(const status of [403,503]){
    const m=mock({enabled:true,code:status})
    const pending=m.obj.ProbariumLeads.submit(fields); await settle()
    m.markers.widgets[0].opt.callback('test-token')
    const result=await pending
    assert.equal(result.ok,false)
    assert(result.known&&result.message.includes('попробуй')||result.message.includes('Попробуй'))
    assert(!m.data.get('probarium_lead_queue_v1')?.includes('test-token'))
  }
  const failed=mock({enabled:true,blocked:true})
  assert.equal((await failed.obj.ProbariumLeads.submit(fields)).ok,false)
  assert.equal(failed.markers.sent.length,0)
  assert(failed.loaded)
  const cancel=mock({enabled:true})
  const pending=cancel.obj.ProbariumLeads.submit(fields); await settle()
  cancel.markers.widgets[0].events['network-error']()
  assert.equal((await pending).ok,false)
  assert.equal(cancel.markers.sent.length,0)
  assert(cancel.markers.widgets[0].destroyed)
  const lib=mock({enabled:true,library:true})
  assert.equal(lib.obj.ProbariumLeads,undefined)
  const ready=lib.obj.ProbariumCaptcha.prepare(fields); await settle()
  lib.markers.widgets[0].opt.callback('library-token')
  assert.equal((await ready)['smart-token'],'library-token')
  assert(!('smart-token' in fields))
  console.log('PASS inactive/active, twice fresh token, 403/503, failed load, widget error, library adapter, no real requests or token storage')
}
run().catch(e=>{console.error(e);process.exitCode=1})
