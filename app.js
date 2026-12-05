/* Camping trip list — talks to the Google Apps Script backend in apps-script/Code.gs */
{
// Paste the Web app URL from Apps Script (Deploy → Manage deployments) here:
const API_URL = 'https://script.google.com/macros/s/AKfycbzXJeVj3G1GGUsztxbVnwsGTyzOtEE9Hqc1ZTmgQBF_sWwjnwBrF3Dzw0AEciRvZqPs/exec';

const CATS=[
 {k:'food',n:'Food & drink',c:'#e0a526',w:'hot dog,hotdog,bun,burger,patty,patties,chip,marshmallow,graham,chocolate,hershey,smore,steak,chicken,sausage,brat,bratwurst,egg,bacon,bread,cheese,pancake,syrup,fruit,apple,banana,orange,grape,berries,trail mix,jerky,snack,granola,cereal,oatmeal,pasta,rice,bean,chili,ketchup,mustard,mayo,relish,salt,pepper,spice,seasoning,butter,oil,tortilla,salsa,guac,guacamole,dip,cookie,candy,nut,peanut,jelly,sandwich,turkey,ham,potato,corn,onion,meat,fish,shrimp,taco,pizza,cracker,pretzel,popcorn,soup,noodle,ramen,watermelon,veggie,vegetable,lettuce,tomato,avocado,beef,pork,ribs,wing,hummus,yogurt,milk,cream,creamer,sugar,water,water bottle,seltzer water,sparkling water,soda,coke,pepsi,sprite,dr pepper,gatorade,powerade,juice,lemonade,coffee,tea,la croix,lacroix,bubly,ice,mixer,tonic,club soda,ginger ale,energy drink,red bull,monster,cocoa,food,drink'},
 {k:'alc',n:'Alcohol',c:'#b5476b',w:'beer,ipa,lager,ale,stout,pilsner,wine,whiskey,whisky,bourbon,scotch,vodka,tequila,rum,gin,seltzer,hard seltzer,white claw,truly,high noon,cider,hard cider,champagne,prosecco,mezcal,sake,liquor,booze,coors,coors light,bud light,budweiser,miller,miller lite,modelo,corona,michelob,busch,busch light,pbr,natty,keystone,shiner,lone star,fireball,jack daniels,jameson,titos,casamigos,margarita,twisted tea,mikes hard,shot'},
 {k:'cig',n:'Cigars',c:'#8a5a3b',w:'cigar,cigarillo,cigar cutter,cutter,humidor,boveda,tobacco,swisher,backwoods,cohiba,padron,montecristo,arturo fuente,fuente,romeo y julieta,oliva,macanudo,ashtray,torch lighter,cigarette'}];
const CMAP=Object.fromEntries(CATS.map(c=>[c.k,c]));
const catOf=i=>CMAP[i.cat]?i.cat:'food';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>'$'+(Math.round((v||0)*100)/100).toFixed(2);
const num=q=>{const m=String(q||'').match(/\d+(\.\d+)?/);return m?parseFloat(m[0]):1};
const RX=CATS.map(c=>({k:c.k,list:c.w.split(',').map(w=>w.trim().toLowerCase()).filter(Boolean)}));
const norm=t=>' '+String(t||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ')+' ';
function urlWords(u){try{const x=new URL(u);return x.hostname.replace(/^www\./,'').split('.')[0]+' '+decodeURIComponent(x.pathname)}catch{return ''}}
function guess(name,url){const t=norm(name+' '+urlWords(url));let best='food',len=0;
 for(const c of RX)for(const w of c.list){const n=norm(w).trim();if((t.includes(' '+n+' ')||t.includes(' '+n+'s ')||t.includes(' '+n+'es '))&&n.length>len){best=c.k;len=n.length}}
 return best}
function nameFromUrl(u){try{const x=new URL(u);const segs=x.pathname.split('/').map(s=>decodeURIComponent(s).replace(/\.[a-z]{2,5}$/i,''));
 const c=segs.filter(s=>/[a-z]{3}/i.test(s)&&/[-_+]/.test(s)).sort((a,b)=>b.length-a.length)[0];
 return c?c.replace(/[-_+]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80).replace(/\b\w/g,m=>m.toUpperCase()):''}catch{return ''}}
const domain=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}};
const hebUrl=n=>'https://www.heb.com/search?q='+encodeURIComponent(n);
const pageUrl=()=>location.href.split('#')[0].split('?')[0];
const $=id=>document.getElementById(id);
$('ct').innerHTML='<option value="auto">Auto-sort</option>'+CATS.map(c=>`<option value="${c.k}">${esc(c.n)}</option>`).join('');

/* ---------- saved sign-in (this browser only) ---------- */
let auth={},adminKey='';
try{const s=JSON.parse(localStorage.getItem('campList')||'{}');auth=s.auth||{};adminKey=s.key||''}catch{}
const save=()=>{try{localStorage.setItem('campList',JSON.stringify({auth,key:adminKey}))}catch{}};

let items=[],members=[],emails={},myEmail='',payTo='',payDirty=false,owner=false,view='all',editId=null,lastDel=null,loaded=false,busy=0,sent={};
const me=()=>auth.id||'';

/* ---------- backend ---------- */
const ERR={not_signed_in:'Please sign in again with your name and email.',name_and_email_required:'Enter your name and a valid email.',email_taken:'Someone else already joined with that email.',
 only_organiser_can_change:'Only the organiser can move someone else\'s item back to the fund.',not_organiser:'That passcode isn\'t right.',item_not_found:'That item was already deleted.',name_required:'Give the item a name.'};
async function call(action,data={}){
 if(!API_URL)throw Object.assign(new Error('not_set_up'),{code:'not_set_up'});
 busy++;
 try{const r=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,id:auth.id,token:auth.token,key:adminKey,...data})});
  const j=await r.json();if(j.error)throw Object.assign(new Error(j.error),{code:j.error});return j}
 finally{busy--}}
function fail(e){const c=e&&e.code;if(c==='not_signed_in'){auth={};save();showJoin(false)}
 toast(ERR[c]||(c==='not_set_up'?'The organiser hasn\'t finished connecting the Google Sheet yet.':'Couldn\'t reach the list. Check your connection and try again.'))}
async function load(){
 try{const s=await call('state');
  items=s.items||[];members=(s.members||[]).sort((a,b)=>a.joined-b.joined);payTo=s.payTo||'';emails=s.emails||{};myEmail=s.myEmail||'';
  if(adminKey&&!s.admin){adminKey='';save()}owner=!!s.admin;
  if(auth.id&&!s.signedIn){auth={};save()}
  if(!payDirty&&document.activeElement!==$('payTo'))$('payTo').value=payTo;
  if(!loaded){loaded=true;auth.id?showApp():showJoin(false)}else render()}
 catch(e){if(!loaded){$('loading').querySelector('h2').textContent=e.code==='not_set_up'?'Almost ready':'Can\'t reach the list';
  $('loadmsg').textContent=e.code==='not_set_up'?'The organiser still needs to connect the Google Sheet. Check back soon.':'Check your connection, then reload the page.'}}}
setInterval(()=>{if(loaded&&!document.hidden&&!busy)load()},10000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&loaded&&!busy)load()});
async function act(action,data,ok){try{const r=await call(action,data);if(ok)toast(ok);await load();return r||true}catch(e){fail(e);await load();return null}}

/* ---------- form helpers ---------- */
function upGuess(){const g=$('ct').value==='auto'?guess($('nm').value,$('ur').value):$('ct').value;$('guess').textContent=CMAP[g].n}
$('nm').addEventListener('input',upGuess);$('ct').addEventListener('change',upGuess);
$('ur').addEventListener('input',()=>{if(!$('nm').value.trim()){const n=nameFromUrl($('ur').value.trim());if(n)$('nm').placeholder=n}upGuess()});
upGuess();
const parsePrice=v=>{const x=parseFloat(String(v).replace(/[^0-9.]/g,''));return isFinite(x)&&String(v).trim()!==''?Math.round(x*100)/100:null};

/* ---------- money ---------- */
const nameOf=id=>{const m=members.find(x=>x.id===id);return id===me()?'you':(m&&m.name)||'Someone'};
const isFund=i=>!i.bring;
function shares(){const res={};members.forEach(m=>res[m.id]={food:0,alc:0,cig:0,total:0});let total=0,unpriced=0,own=0;const byCat={food:0,alc:0,cig:0};
 for(const i of items){if(!isFund(i)){own++;continue}if(typeof i.price!=='number'||!isFinite(i.price)){unpriced++;continue}
  const line=i.price*num(i.qty);total+=line;byCat[catOf(i)]+=line}
 const n=members.length||1;members.forEach(m=>{for(const c in byCat)res[m.id][c]=byCat[c]/n;res[m.id].total=total/n});
 return {total,unpriced,own,res}}

/* ---------- render ---------- */
function render(){
 const sh=shares();const fundN=items.filter(isFund).length;
 $('tTotal').textContent=money(sh.total);
 $('tPriced').textContent=items.length?`${fundN} item${fundN!==1?'s':''} in the fund`+(sh.unpriced?` · ${sh.unpriced} need${sh.unpriced>1?'':'s'} a price`:'')+(sh.own?` · ${sh.own} bought separately`:''):'Nothing on the list yet';
 $('tPeople').textContent=members.length;$('tAvg').textContent=members.length?'Fund splits evenly between everyone':'';
 const mine=sh.res[me()];$('tMine').textContent=money(mine?mine.total:0);
 const myOwn=items.filter(i=>i.bring&&i.bring===me()).length;$('tMineSub').textContent=myOwn?`Plus ${myOwn} item${myOwn>1?'s':''} you're buying yourself`:'Your part of the common fund';
 $('owner').hidden=!owner;$('emailTh').hidden=!owner;$('orgBtn').hidden=owner;if(owner)$('orgBox').hidden=true;
 $('ppl').querySelector('tbody').innerHTML=members.length?members.map(m=>{const s=sh.res[m.id];const own=items.filter(i=>i.bring===m.id).map(i=>i.name);
  return `<tr data-m="${esc(m.id)}"><td><strong>${esc(m.name||'Someone')}</strong>${m.id===me()?' <span class="tag">(you)</span>':''}</td>${owner?`<td>${esc(emails[m.id]||'—')}</td>`:''}
  <td>${own.length?esc(own.join(', ')):'—'}</td>
  <td class="n">${money(s.total)}</td><td>${owner?`<input type="checkbox" data-p ${m.paid?'checked':''} aria-label="${esc(m.name)} has paid">`:(m.paid?'Paid':'Not yet')}${sent[m.id]==='sent'||m.emailed?' <span class="tag">emailed</span>':''}</td></tr>`}).join(''):'<tr><td colspan="5">Nobody has joined yet.</td></tr>';
 const got=items.filter(i=>i.got).length;
 $('sum').textContent=items.length?`${items.length} item${items.length>1?'s':''} · ${got} bought`:'No items yet';
 if(!items.length){$('list').innerHTML='<div class="note">The list is empty. Add the first thing your group needs: hot dogs, ice, a case of something cold.</div>';return}
 const shown=view==='need'?items.filter(i=>!i.got):items;
 $('list').innerHTML=CATS.map(c=>{const all=items.filter(i=>catOf(i)===c.k);const rows=shown.filter(i=>catOf(i)===c.k);if(!rows.length)return '';
  const g=all.filter(i=>i.got).length;const cost=all.reduce((a,i)=>a+(isFund(i)&&typeof i.price==='number'?i.price*num(i.qty):0),0);
  return `<section class="cat"><h3><span class="dot" style="background:${c.c}"></span>${esc(c.n)}<small>${money(cost)} in fund · ${g} of ${all.length} bought</small></h3>
  <div class="meter"><i style="width:${all.length?Math.round(g/all.length*100):0}%"></i></div><ul>${rows.map(row).join('')}</ul></section>`}).join('')||'<div class="note">Everything on the list is bought. Nice.</div>'}

function row(i){
 const link=/^https?:\/\//i.test(i.url||'');
 const nm=link?`<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.name)}</a>`:esc(i.name);
 const n=num(i.qty);const priced=typeof i.price==='number'&&isFinite(i.price);
 const cost=priced?`<span class="cost">${money(i.price)}${n!==1?' each · '+money(i.price*n):''}</span>${i.store==='estimate'?' <span class="est">estimate</span>':i.store?' at '+esc(i.store):''}`:'no price yet';
 const meta=[cost,link?esc(domain(i.url)):`<a class="find" href="${esc(hebUrl(i.name))}" target="_blank" rel="noopener noreferrer">Find on H-E-B</a>`,
  i.by?`added by ${esc(nameOf(i.by))}`:''].filter(Boolean).join(' · ');
 const other=i.bring&&i.bring!==me();
 const who=i.bring?`<span class="chip own">${i.bring===me()?'You\'re':esc(nameOf(i.bring))+' is'} buying it</span>`:'<span class="chip fund">Common fund</span>';
 return `<li class="${i.got?'done':''}" data-id="${esc(i.id)}"><label class="ck" title="Bought"><input type="checkbox" data-a="got" ${i.got?'checked':''} aria-label="Mark ${esc(i.name)} as bought"></label>
 <div><span class="nm">${nm}</span>${i.qty?`<span class="qty">× ${esc(i.qty)}</span>`:''} ${who}<div class="meta">${meta}</div></div>
 <div class="acts"><label class="mybuy"><input type="checkbox" data-a="bring" ${i.bring===me()?'checked':''} ${other&&!owner?'disabled':''}> ${other?'Move to fund':'I\'m buying it'}</label>
 <select data-a="cat" aria-label="Category">${CATS.map(c=>`<option value="${c.k}" ${c.k===catOf(i)?'selected':''}>${esc(c.n)}</option>`).join('')}</select>
 <button type="button" data-a="edit">Edit</button><button type="button" data-a="del" aria-label="Delete ${esc(i.name)}">Delete</button></div></li>`}

function toast(msg,undoable){$('tmsg').textContent=msg;$('undo').hidden=!undoable;$('toast').classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.remove('on'),6000)}

/* ---------- join / sign out ---------- */
function showJoin(edit){$('loading').hidden=true;$('join').hidden=false;$('app').hidden=!edit;$('jtitle').textContent=edit?'Edit my details':'Join the trip';$('jgo').textContent=edit?'Save':'Join the list';$('jcx').hidden=!edit;
 const m=members.find(x=>x.id===me());if(edit&&m){$('jn').value=m.name||'';$('je').value=myEmail}if(edit)$('join').scrollIntoView({behavior:'smooth',block:'center'});$('jn').focus()}
function showApp(){$('loading').hidden=true;$('join').hidden=true;$('app').hidden=false;render()}
$('jcx').addEventListener('click',showApp);$('editMe').addEventListener('click',()=>showJoin(true));
$('join').addEventListener('submit',async ev=>{ev.preventDefault();const name=$('jn').value.trim().slice(0,60),email=$('je').value.trim().slice(0,120);
 if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){$('jerr').textContent='Enter your name and a valid email.';return}
 $('jerr').textContent='Saving…';$('jgo').disabled=true;const editing=!!auth.id&&!$('jcx').hidden;
 try{if(editing){await call('updateMe',{name,email});toast('Saved.')}
  else{const r=await call('join',{name,email});auth={id:r.id,token:r.token};save();toast(`Welcome, ${name}!`)}
  $('jerr').textContent='';await load();showApp()}
 catch(e){$('jerr').textContent=ERR[e.code]||(e.code==='not_set_up'?'The list isn\'t connected yet.':'Couldn\'t save. Try again.')}
 $('jgo').disabled=false});
$('signOut').addEventListener('click',()=>{auth={};adminKey='';owner=false;save();$('jn').value='';$('je').value='';showJoin(false)});

/* ---------- items ---------- */
$('f').addEventListener('submit',async ev=>{ev.preventDefault();
 let url=$('ur').value.trim();if(url&&!/^https?:\/\//i.test(url))url='https://'+url;
 const name=$('nm').value.trim()||nameFromUrl(url)||domain(url);if(!name){$('nm').focus();toast('Give the item a name or paste a link.');return}
 const cat=$('ct').value==='auto'?guess(name,url):$('ct').value;const qty=$('qt').value.trim()||'1';const price=parsePrice($('pr').value);const mineChk=$('mine').checked;
 $('sv').disabled=true;$('sv').textContent='Saving…';
 if(editId){const old=items.find(i=>i.id===editId)||{};const store=price===null?'':(old.price===price?old.store||'':(url?domain(url):''));
  const bring=mineChk?(old.bring||me()):'';const fields={name,qty,url,cat,price,store};if(bring!==(old.bring||''))fields.bring=bring&&old.bring&&old.bring!==me()?old.bring:bring;
  await act('updateItem',{itemId:editId,fields},'Saved.')}
 else await act('addItem',{item:{name,qty,url,cat,price,store:price===null?'':(url?domain(url):''),mine:mineChk}},mineChk?'Added. You\'re buying it yourself.':`Added to the common fund (${CMAP[cat].n}).`);
 $('sv').disabled=false;resetForm();$('nm').focus()});
function resetForm(){editId=null;$('f').reset();$('qt').value='1';$('nm').placeholder='e.g. Hot dog buns';$('ftitle').textContent='Add an item';$('sv').textContent='Add to list';$('cx').hidden=true;upGuess()}
$('cx').addEventListener('click',resetForm);
$('list').addEventListener('click',async ev=>{const b=ev.target.closest('[data-a]');if(!b||b.tagName==='SELECT')return;
 const id=b.closest('li').dataset.id;const it=items.find(i=>i.id===id);if(!it)return;const a=b.dataset.a;
 if(a==='got'){it.got=b.checked;render();await act('updateItem',{itemId:id,fields:{got:b.checked}})}
 if(a==='bring'){const v=it.bring?'':me();it.bring=v;render();await act('updateItem',{itemId:id,fields:{bring:v}},v?`You're buying “${it.name}” yourself. It's out of the common fund.`:`“${it.name}” is back in the common fund.`)}
 if(a==='edit'){editId=id;$('nm').value=it.name;$('qt').value=it.qty||'';$('pr').value=typeof it.price==='number'?it.price.toFixed(2):'';$('ur').value=it.url||'';$('ct').value=catOf(it);$('mine').checked=!!it.bring;
  $('ftitle').textContent='Edit item';$('sv').textContent='Save changes';$('cx').hidden=false;upGuess();$('f').scrollIntoView({behavior:'smooth',block:'center'});$('nm').focus()}
 if(a==='del'){items=items.filter(i=>i.id!==id);render();const r=await act('deleteItem',{itemId:id});if(r&&r.item){lastDel=r.item;toast(`Deleted “${it.name}”.`,true)}}});
$('list').addEventListener('change',async ev=>{const s=ev.target;if(s.dataset.a!=='cat')return;const id=s.closest('li').dataset.id;const it=items.find(i=>i.id===id);if(it){it.cat=s.value;render()}await act('updateItem',{itemId:id,fields:{cat:s.value}})});
$('undo').addEventListener('click',async()=>{if(!lastDel)return;const d=lastDel;lastDel=null;$('toast').classList.remove('on');await act('restoreItem',{item:d},'Restored.')});
document.querySelectorAll('.seg button').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.v;document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b));render()}));
$('cp').addEventListener('click',async()=>{const txt=CATS.map(c=>{const r=items.filter(i=>catOf(i)===c.k&&!i.got);if(!r.length)return '';
  return c.n.toUpperCase()+'\n'+r.map(i=>`- ${i.name}${i.qty&&i.qty!=='1'?' x'+i.qty:''}${typeof i.price==='number'?' ('+money(i.price*num(i.qty))+')':''}${i.bring?' [buying: '+((members.find(m=>m.id===i.bring)||{}).name||'someone')+']':' [fund]'}${i.url?' '+i.url:''}`).join('\n')}).filter(Boolean).join('\n\n');
 try{await navigator.clipboard.writeText(txt||'Nothing left to buy!');toast('Shopping list copied (unbought items only).')}catch{toast('Your browser blocked copying.')}});

/* ---------- organiser ---------- */
$('ppl').addEventListener('change',async ev=>{const t=ev.target;const tr=t.closest('tr');if(!tr||!('p' in t.dataset))return;await act('setPaid',{memberId:tr.dataset.m,paid:t.checked})});
$('orgBtn').addEventListener('click',()=>{$('orgBox').hidden=false;$('orgKey').focus()});
$('orgF').addEventListener('submit',async ev=>{ev.preventDefault();const k=$('orgKey').value.trim();if(!k)return;adminKey=k;$('orgMsg').textContent='Checking…';
 try{const r=await call('checkAdmin');if(r.ok){save();$('orgMsg').textContent='';$('orgKey').value='';await load();toast('Organiser tools unlocked.')}else{adminKey='';$('orgMsg').textContent='That passcode isn\'t right.'}}
 catch(e){adminKey='';$('orgMsg').textContent='Couldn\'t check the passcode.'}});
$('orgOut').addEventListener('click',()=>{adminKey='';owner=false;save();render()});
let payT;$('payTo').addEventListener('input',()=>{payDirty=true;clearTimeout(payT);const v=$('payTo').value.trim().slice(0,200);
 payT=setTimeout(async()=>{await act('setPayTo',{payTo:v});if($('payTo').value.trim().slice(0,200)===v)payDirty=false},900)});
function mailBody(m,sh){const s=sh.res[m.id];const note=$('mNote').value.trim();const pay=$('payTo').value.trim();const own=items.filter(i=>i.bring===m.id).map(i=>i.name);
 return [`Hi ${m.name||'there'},`,'',`The camping trip common fund came to ${money(sh.total)}, split evenly between ${members.length} people.`,'',`Your share: ${money(s.total)}`,
  `  Food & drink: ${money(s.food)}`,...(s.alc?[`  Alcohol: ${money(s.alc)}`]:[]),...(s.cig?[`  Cigars: ${money(s.cig)}`]:[]),'',
  ...(own.length?[`You said you're buying these yourself, so they're not in your share: ${own.join(', ')}`,'']:[]),
  ...(pay?[`How to pay: ${pay}`,'']:[]),...(note?[note,'']:[]),`See the full list: ${pageUrl()}`].join('\n')}
const mailTargets=()=>members.filter(m=>emails[m.id]&&m.id!==me());
function drawMail(){const sh=shares();const list=mailTargets();const noMail=members.filter(m=>!emails[m.id]&&m.id!==me()).map(m=>m.name||'Someone');
 $('mList').innerHTML=(noMail.length?`<p class="hint"><b>No email on file:</b> ${esc(noMail.join(', '))}. They won't get one.</p>`:'')+(sh.unpriced?`<p class="hint"><b>${sh.unpriced} item${sh.unpriced>1?'s have':' has'} no price</b> and ${sh.unpriced>1?'aren\'t':'isn\'t'} counted in these totals.</p>`:'')+
  (list.length?list.map(m=>`<div class="mail"><span class="st ${sent[m.id]==='sent'?'ok':sent[m.id]?'bad':''}">${esc(sent[m.id]==='sent'?'Sent':sent[m.id]||'')}</span><strong>${esc(m.name)}</strong> · ${esc(emails[m.id])} · <strong>${money(sh.res[m.id].total)}</strong><pre>${esc(mailBody(m,sh))}</pre></div>`).join(''):'<p class="note">Nobody else has an email on file yet.</p>');
 const left=list.filter(m=>sent[m.id]!=='sent').length;$('mSend').textContent=left?`Send ${left} email${left>1?'s':''}`:'All sent';$('mSend').disabled=!left}
$('mailBtn').addEventListener('click',()=>{$('mMsg').textContent='';$('mailDlg').hidden=false;drawMail();$('mSub').focus()});
$('mClose').addEventListener('click',()=>{$('mailDlg').hidden=true;$('mailBtn').focus()});
$('mNote').addEventListener('input',drawMail);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('mailDlg').hidden)$('mClose').click()});
$('mSend').addEventListener('click',async()=>{$('mSend').disabled=true;$('mMsg').textContent='Sending…';const sh=shares();
 const msgs=mailTargets().filter(m=>sent[m.id]!=='sent').map(m=>({id:m.id,body:mailBody(m,sh)}));
 try{const r=await call('send',{subject:$('mSub').value.trim()||'Camping trip: what you owe',messages:msgs});Object.assign(sent,r.results||{});
  const bad=msgs.filter(m=>sent[m.id]!=='sent').length;$('mMsg').textContent=bad?`${bad} didn't send. You can press Send again for those.`:'All sent from your Gmail.'}
 catch(e){$('mMsg').textContent=ERR[e.code]||'Sending may not have finished. Check your Gmail Sent folder before trying again.'}
 drawMail();await load()});

load();
}
