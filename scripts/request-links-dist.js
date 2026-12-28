// Static fallback for the generated header/menu links, limited to the marked
// shared header. Keep explicit selector routes and the actual forms unchanged.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
module.exports=function(root){
  let local=0,fallback=0,explicit=0;
  (function walk(dir){
    for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
      const f=path.join(dir,ent.name);
      if(ent.isDirectory()){walk(f);continue;}
      if(!ent.name.endsWith('.html'))continue;
      const html=fs.readFileSync(f,'utf8');
      const section=html.match(/<section\b[^>]*\bid\s*=\s*(?:"final-cta"|'final-cta'|final-cta)(?=[\s>])[^>]*>[\s\S]*?<\/section>/i);
      const form=section && section[0].match(/<form\b(?=[^>]*\bmethod="POST")(?=[^>]*\baction="[^"]+")[^>]*>/i);
      const href=form?'#final-cta':'/kontakty/#final-cta';
      const output=html.replace(/<!--pb:header-->[\s\S]*?<!--\/pb:header-->/,block=>{
        let n=0;
        const next=block.replace(/(<a href=")\/kontakty\/(" class="btn btn-primary (?:header-cta|pb-menu-cta)">Оставить заявку<\/a>)/g,(_,a,b)=>{n++;return a+href+b;});
        if(n){
          assert.equal(n,2,'Incomplete shared request CTA pair: '+f);
          if(form)local++;else fallback++;
        }else if(block.includes('/kontakty/?service=selection#final-cta'))explicit++;
        return next;
      });
      if(output!==html)fs.writeFileSync(f,output);
    }
  })(root);
  assert.ok(local>0 && fallback>0,'Missing shared request routes');
  console.log('request-links-dist: local='+local+', fallback='+fallback+', explicit='+explicit);
};
