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

let items=[],members=[],emails={},myEmail='',payTo='',payDirty=false,owner=false,editId=null,lastDel=null,loaded=false,busy=0,sent={};
const me=()=>auth.id||'';

/* ---------- view prefs (this browser only) ---------- */
let ui={list:'all',layout:'list',filter:'all'};
try{Object.assign(ui,JSON.parse(localStorage.getItem('campListUI')||'{}'))}catch{}
const saveUI=()=>{try{localStorage.setItem('campListUI',JSON.stringify(ui))}catch{}};
const TABS=['add','lists','people','bill'];
let tab=TABS.includes(location.hash.slice(1))?location.hash.slice(1):'add';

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
  if(auth.id&&!s.signedIn){auth={};save();if(loaded){showJoin();toast(ERR.not_signed_in);return}}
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

/* ---------- tabs ---------- */
function setTab(t,focus){tab=t;
 TABS.forEach(k=>{const b=$('tab-'+k),on=k===t;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;$('p-'+k).hidden=!on});
 try{history.replaceState(null,'','#'+t)}catch{}
 if(focus)$('tab-'+t).focus()}
document.querySelectorAll('[role=tab]').forEach(b=>{
 b.addEventListener('click',()=>{setTab(b.dataset.t);if($('app').getBoundingClientRect().top<0)$('app').scrollIntoView({block:'start'})});
 b.addEventListener('keydown',e=>{const i=TABS.indexOf(tab);let n=null;
  if(e.key==='ArrowRight')n=(i+1)%TABS.length;if(e.key==='ArrowLeft')n=(i+TABS.length-1)%TABS.length;if(e.key==='Home')n=0;if(e.key==='End')n=TABS.length-1;
  if(n!==null){e.preventDefault();setTab(TABS[n],true)}})});
$('toLists').addEventListener('click',()=>setTab('lists',true));
setTab(tab);

/* ---------- lists ---------- */
const LISTS=[{k:'all',n:'Everything',c:'#2a5139',f:()=>true},
 ...CATS.map(c=>({k:c.k,n:c.n,c:c.c,f:i=>catOf(i)===c.k,cat:true})),
 {k:'fund',n:'Common fund',c:'#5f8f6f',f:i=>isFund(i)},
 {k:'mine',n:'Yours to buy',c:'#ff7a1a',f:i=>!!i.bring&&i.bring===me()}];
const LMAP=Object.fromEntries(LISTS.map(l=>[l.k,l]));
const curList=()=>LMAP[ui.list]||LISTS[0];
const lineCost=i=>typeof i.price==='number'&&isFinite(i.price)?i.price*num(i.qty):0;
const ICON={edit:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 2.5l3 3L6 13H3v-3z"/></svg>',
 del:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"/></svg>'};

function renderPicker(){
 $('picker').innerHTML=LISTS.map(l=>{const all=items.filter(l.f);const g=all.filter(i=>i.got).length;const cost=all.reduce((a,i)=>a+lineCost(i),0);
  return `<button type="button" class="pick" data-list="${l.k}" aria-pressed="${l.k===curList().k}"><span class="pn"><i class="dot" style="background:${l.c}"></i>${esc(l.n)}</span>
  <span class="ps">${all.length} item${all.length!==1?'s':''}${cost?' · '+money(cost):''}${all.length?' · '+g+' bought':''}</span><span class="meter"><i style="width:${all.length?Math.round(g/all.length*100):0}%"></i></span></button>`}).join('')}

function renderList(){
 const L=curList();const all=items.filter(L.f);const shown=ui.filter==='need'?all.filter(i=>!i.got):all;const got=all.filter(i=>i.got).length;
 $('lTitle').textContent=L.n;
 $('sum').textContent=all.length?`${all.length} item${all.length>1?'s':''} · ${got} bought`:'';
 document.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===ui.filter));
 document.querySelectorAll('[data-l]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.l===ui.layout));
 if(!items.length){$('list').innerHTML='<div class="note">The list is empty. Add the first thing your group needs on the <b>Add items</b> tab.</div>';return}
 if(!all.length){$('list').innerHTML=`<div class="note">${L.k==='mine'?'You haven\'t picked anything to buy yourself. Tick "I\'m buying it" on an item to move it here.':'Nothing in this list yet.'}</div>`;return}
 if(!shown.length){$('list').innerHTML='<div class="note">Everything in this list is bought. Nice.</div>';return}
 const draw=rs=>ui.layout==='grid'?`<div class="tiles">${rs.map(tile).join('')}</div>`:`<ul class="items">${rs.map(row).join('')}</ul>`;
 if(L.cat){$('list').innerHTML=draw(shown);return}
 $('list').innerHTML=CATS.map(c=>{const rs=shown.filter(i=>catOf(i)===c.k);if(!rs.length)return '';const cost=rs.reduce((a,i)=>a+lineCost(i),0);
  return `<section class="grp"><h3><i class="dot" style="background:${c.c}"></i>${esc(c.n)}<small>${rs.length} item${rs.length>1?'s':''}${cost?' · '+money(cost):''}</small></h3>${draw(rs)}</section>`}).join('')}

function renderRecent(){const r=items.map((i,n)=>[i,n]).sort((a,b)=>(b[0].created||0)-(a[0].created||0)||b[1]-a[1]).slice(0,5).map(x=>x[0]);
 $('recent').innerHTML=r.length?r.map(i=>`<li><i class="dot" style="background:${CMAP[catOf(i)].c}"></i><span class="nm">${esc(i.name)}</span>${i.qty&&i.qty!=='1'?`<span class="qty">× ${esc(i.qty)}</span>`:''}<span class="who">${i.by?esc(nameOf(i.by)):''}</span></li>`).join('')
  :'<li class="hint">Nothing yet. Your items will show up here.</li>'}

/* ---------- people ---------- */
const AVC=['#2a5139','#b5476b','#8a5a3b','#c4520a','#3d6b8a','#6b4f9a','#4f7d3a','#9a6b1f'];
const avColor=id=>{let h=0;for(const ch of String(id))h=(h*31+ch.charCodeAt(0))>>>0;return AVC[h%AVC.length]};
const initial=n=>(String(n||'?').trim()[0]||'?').toUpperCase();
const fmtDate=t=>t?new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'}):'';
function renderPeople(){
 const mm=members.find(x=>x.id===me());
 $('meH').textContent=mm?mm.name:'You';$('meE').textContent=myEmail||'';
 $('meAv').textContent=initial(mm&&mm.name);$('meAv').style.setProperty('--c',avColor(me()));
 $('nPeople').textContent=members.length;
 $('pplCount').textContent=members.length?`(${members.length})`:'';
 setHTML('people',members.length?members.map(m=>{const added=items.filter(i=>i.by===m.id).length;const buying=items.filter(i=>i.bring===m.id).length;const you=m.id===me();
  return `<div class="person${you?' you':''}"><span class="av" style="--c:${avColor(m.id)}" aria-hidden="true">${esc(initial(m.name))}</span><div>
  <b>${esc(m.name||'Someone')}${you?' <span class="tag">(you)</span>':''}</b>
  <div class="meta">${m.joined?'Joined '+esc(fmtDate(m.joined))+'<br>':''}Added ${added} item${added!==1?'s':''}${buying?` · buying ${buying} themselves`:''}${owner&&emails[m.id]?'<br>'+esc(emails[m.id]):''}</div></div>
  ${owner&&!you?`<button type="button" class="rm danger" data-rm="${esc(m.id)}" aria-label="Remove ${esc(m.name)}">Remove</button>`:''}</div>`}).join('')
  :'<div class="note">Nobody has joined yet.</div>');
 renderOrgPeople()}

/* ---------- organiser: remove people ---------- */
let rmAsk=null,rmBusy=false;
function renderOrgPeople(){if(!owner){rmAsk=null;return}
 if(rmAsk&&!members.some(m=>m.id===rmAsk))rmAsk=null;
 setHTML('orgPeople',members.length?members.map(m=>{const you=m.id===me();const buying=items.filter(i=>i.bring===m.id).length;
  const ctl=you?'<span class="tag">You (organiser)</span>':rmAsk===m.id
   ?`<span class="ask">Remove ${esc(m.name)}?${buying?` ${buying} item${buying>1?'s':''} they're buying will go back to the fund.`:''}<button type="button" class="danger solid" data-rmyes="${esc(m.id)}" ${rmBusy?'disabled':''}>${rmBusy?'Removing…':'Yes, remove'}</button><button type="button" data-rmno ${rmBusy?'disabled':''}>Cancel</button></span>`
   :`<button type="button" class="danger" data-rm="${esc(m.id)}" aria-label="Remove ${esc(m.name)}">Remove</button>`;
  return `<li><span class="av" style="--c:${avColor(m.id)}" aria-hidden="true">${esc(initial(m.name))}</span><span class="who"><b>${esc(m.name||'Someone')}</b><span>${esc(emails[m.id]||'No email')}${m.paid?' · paid':''}</span></span>${ctl}</li>`}).join('')
  :'<li class="hint">Nobody has joined yet.</li>')}
// Only touch the DOM when the markup changed, so the 10-second refresh can't swallow a click.
function setHTML(id,html){const el=$(id);if(el._h!==html){el._h=html;el.innerHTML=html}}
async function removePerson(id){const m=members.find(x=>x.id===id);if(!m||id===me())return;
 rmBusy=true;$('rmMsg').hidden=true;renderOrgPeople();
 const theirs=items.filter(i=>i.bring===id);let moved=0,err=null;
 try{for(const i of theirs){await call('updateItem',{itemId:i.id,fields:{bring:''}});moved++}
  await call('removeMember',{memberId:id});
  toast(`Removed ${m.name||'them'}.`+(moved?` ${moved} item${moved>1?'s':''} went back to the common fund.`:''))}
 catch(e){err=e}
 rmBusy=false;rmAsk=null;await load();
 if(err){const msg=`Couldn't remove ${m.name||'them'}: `+(err.code==='not_organiser'?'your organiser sign-in has expired. Sign in again at the bottom of the page.':ERR[err.code]||'couldn\'t reach the list. Check your connection and try again.');
  $('rmMsg').hidden=false;$('rmMsg').textContent=msg;toast(msg);if(err.code==='not_organiser'){$('orgBox').hidden=false;$('orgBtn').hidden=true}}}
document.addEventListener('click',ev=>{const t=ev.target.closest('[data-rm],[data-rmyes],[data-rmno]');if(!t||!owner||rmBusy)return;
 if('rm' in t.dataset){rmAsk=t.dataset.rm;if(!$('p-people').hidden){setTab('bill');$('owner').scrollIntoView({block:'start'})}renderOrgPeople();
  const y=document.querySelector(`[data-rmyes="${CSS.escape(rmAsk)}"]`);if(y)y.focus()}
 else if('rmno' in t.dataset){const id=rmAsk;rmAsk=null;renderOrgPeople();const b=document.querySelector(`#orgPeople [data-rm="${CSS.escape(id)}"]`);if(b)b.focus()}
 else removePerson(t.dataset.rmyes)});
function openMe(){$('meView').hidden=true;$('meForm').hidden=false;$('meMsg').textContent='';
 const mm=members.find(x=>x.id===me());$('mn').value=mm?mm.name:'';$('mEm').value=myEmail||'';$('mn').focus()}
function closeMe(){$('meForm').hidden=true;$('meView').hidden=false;$('meMsg').textContent=''}
$('meEdit').addEventListener('click',openMe);
$('meCancel').addEventListener('click',()=>{closeMe();$('meEdit').focus()});
$('meForm').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();$('meCancel').click()}});
$('meForm').addEventListener('submit',async ev=>{ev.preventDefault();
 const name=$('mn').value.trim().slice(0,60),email=$('mEm').value.trim().slice(0,120);
 if(!name){$('meMsg').textContent='Enter your name.';$('mn').focus();return}
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){$('meMsg').textContent='Enter a valid email.';$('mEm').focus();return}
 $('meMsg').textContent='Saving…';$('meSave').disabled=true;
 try{await call('updateMe',{name,email});
  const mm=members.find(x=>x.id===me());if(mm)mm.name=name;myEmail=email.toLowerCase();
  closeMe();render();toast('Your details are saved.');$('meEdit').focus();load()}
 catch(e){if(e.code==='not_signed_in'){fail(e)}else $('meMsg').textContent=ERR[e.code]||'Couldn\'t save. Check your connection and try again.'}
 finally{$('meSave').disabled=false}});

/* ---------- render ---------- */
function render(){
 const sh=shares();const fundN=items.filter(isFund).length;
 $('nItems').textContent=items.length;const mm=members.find(x=>x.id===me());$('meName').textContent=mm?mm.name:'';
 renderPicker();renderList();renderRecent();renderPeople();
 $('tTotal').textContent=money(sh.total);
 $('tPriced').textContent=items.length?`${fundN} item${fundN!==1?'s':''} in the fund`+(sh.unpriced?` · ${sh.unpriced} need${sh.unpriced>1?'':'s'} a price`:'')+(sh.own?` · ${sh.own} bought separately`:''):'Nothing on the list yet';
 $('tPeople').textContent=members.length;$('tAvg').textContent=members.length?'Fund splits evenly between everyone':'';
 const mine=sh.res[me()];$('tMine').textContent=money(mine?mine.total:0);
 const myOwn=items.filter(i=>i.bring&&i.bring===me()).length;$('tMineSub').textContent=myOwn?`Plus ${myOwn} item${myOwn>1?'s':''} you're buying yourself`:'Your part of the common fund';
 $('owner').hidden=!owner;$('emailTh').hidden=!owner;$('orgBtn').hidden=owner;if(owner)$('orgBox').hidden=true;
 $('ppl').querySelector('tbody').innerHTML=members.length?members.map(m=>{const s=sh.res[m.id];const own=items.filter(i=>i.bring===m.id).map(i=>i.name);
  return `<tr data-m="${esc(m.id)}"><td data-l="Name"><strong>${esc(m.name||'Someone')}</strong>${m.id===me()?' <span class="tag">(you)</span>':''}</td>${owner?`<td data-l="Email">${esc(emails[m.id]||'—')}</td>`:''}
  <td data-l="Buying">${own.length?esc(own.join(', ')):'—'}</td>
  <td class="n" data-l="Owes the fund">${money(s.total)}</td><td data-l="Paid">${owner?`<input type="checkbox" data-p ${m.paid?'checked':''} aria-label="${esc(m.name)} has paid">`:(m.paid?'Paid':'Not yet')}${sent[m.id]==='sent'||m.emailed?' <span class="tag">emailed</span>':''}</td></tr>`}).join(''):'<tr><td colspan="5">Nobody has joined yet.</td></tr>'}

function parts(i){
 const link=/^https?:\/\//i.test(i.url||'');
 const nm=link?`<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.name)}</a>`:esc(i.name);
 const n=num(i.qty);const priced=typeof i.price==='number'&&isFinite(i.price);
 const cost=priced?`<span class="cost">${money(i.price*n)}</span>${n!==1?` (${money(i.price)} each)`:''}${i.store==='estimate'?' <span class="est">estimate</span>':i.store?' at '+esc(i.store):''}`:'No price yet';
 const where=link?esc(domain(i.url)):`<a class="find" href="${esc(hebUrl(i.name))}" target="_blank" rel="noopener noreferrer">Find on H-E-B</a>`;
 const other=i.bring&&i.bring!==me();
 const who=i.bring?`<span class="chip own">${i.bring===me()?'You\'re':esc(nameOf(i.bring))+' is'} buying it</span>`:'<span class="chip fund">Common fund</span>';
 const qty=i.qty?`<span class="qty">× ${esc(i.qty)}</span>`:'';
 const ck=`<label class="ck" title="Bought"><input type="checkbox" data-a="got" ${i.got?'checked':''} aria-label="Mark ${esc(i.name)} as bought"></label>`;
 const acts=`<label class="mybuy"><input type="checkbox" data-a="bring" ${i.bring===me()?'checked':''} ${other&&!owner?'disabled':''}> ${other?'Move to fund':'I\'m buying it'}</label>
 <button type="button" class="ib" data-a="edit" aria-label="Edit ${esc(i.name)}" title="Edit">${ICON.edit}</button><button type="button" class="ib del" data-a="del" aria-label="Delete ${esc(i.name)}" title="Delete">${ICON.del}</button>`;
 return {nm,cost,where,who,qty,ck,acts,by:i.by?'added by '+esc(nameOf(i.by)):''}}

function row(i){const p=parts(i);
 return `<li class="${i.got?'done':''}" data-id="${esc(i.id)}">${p.ck}
 <div><div class="line1"><span class="nm">${p.nm}</span>${p.qty}${p.who}</div><div class="meta line2">${[p.cost,p.where,p.by].filter(Boolean).join(' · ')}</div></div>
 <div class="acts">${p.acts}</div></li>`}

function tile(i){const p=parts(i);const c=CMAP[catOf(i)];
 return `<article class="tile ${i.got?'done':''}" data-id="${esc(i.id)}" style="--c:${c.c}">
 <div class="tt">${p.ck}<span class="catl">${esc(c.n)}</span></div>
 <div class="nm">${p.nm}</div><div class="tq">${p.qty}${p.who}</div>
 <div class="meta">${p.cost}<br>${p.where}${p.by?'<br>'+p.by:''}</div>
 <div class="acts">${p.acts}</div></article>`}

function toast(msg,undoable){$('tmsg').textContent=msg;$('undo').hidden=!undoable;$('toast').classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.remove('on'),6000)}

/* ---------- join / sign out ---------- */
function showJoin(){$('loading').hidden=true;$('join').hidden=false;$('app').hidden=true;$('jerr').textContent='';$('jgo').disabled=false;closeMe();$('jn').focus()}
function showApp(){$('loading').hidden=true;$('join').hidden=true;$('app').hidden=false;render()}
$('editMe').addEventListener('click',()=>{setTab('people');$('app').scrollIntoView({block:'start'});openMe()});
$('join').addEventListener('submit',async ev=>{ev.preventDefault();const name=$('jn').value.trim().slice(0,60),email=$('je').value.trim().slice(0,120);
 if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){$('jerr').textContent='Enter your name and a valid email.';return}
 $('jerr').textContent='Joining…';$('jgo').disabled=true;
 try{const r=await call('join',{name,email});auth={id:r.id,token:r.token};save();$('jerr').textContent='';await load();showApp();toast(`Welcome, ${name}!`)}
 catch(e){$('jerr').textContent=ERR[e.code]||(e.code==='not_set_up'?'The list isn\'t connected yet.':'Couldn\'t join. Check your connection and try again.')}
 finally{$('jgo').disabled=false}});
$('signOut').addEventListener('click',()=>{auth={};adminKey='';owner=false;myEmail='';save();$('jn').value='';$('je').value='';showJoin()});

/* ---------- items ---------- */
$('f').addEventListener('submit',async ev=>{ev.preventDefault();
 let url=$('ur').value.trim();if(url&&!/^https?:\/\//i.test(url))url='https://'+url;
 const name=$('nm').value.trim()||nameFromUrl(url)||domain(url);if(!name){$('nm').focus();toast('Give the item a name or paste a link.');return}
 const cat=$('ct').value==='auto'?guess(name,url):$('ct').value;const qty=$('qt').value.trim()||'1';const price=parsePrice($('pr').value);const mineChk=$('mine').checked;
 $('sv').disabled=true;$('sv').textContent='Saving…';
 if(editId){const old=items.find(i=>i.id===editId)||{};const store=price===null?'':(old.price===price?old.store||'':(url?domain(url):''));
  const bring=mineChk?(old.bring||me()):'';const fields={name,qty,url,cat,price,store};if(bring!==(old.bring||''))fields.bring=bring&&old.bring&&old.bring!==me()?old.bring:bring;
  await act('updateItem',{itemId:editId,fields},'Saved.');resetForm();$('sv').disabled=false;setTab('lists',true);return}
 else await act('addItem',{item:{name,qty,url,cat,price,store:price===null?'':(url?domain(url):''),mine:mineChk}},mineChk?'Added. You\'re buying it yourself.':`Added to the common fund (${CMAP[cat].n}).`);
 $('sv').disabled=false;resetForm();$('nm').focus()});
function resetForm(){editId=null;$('f').reset();$('qt').value='1';$('nm').placeholder='e.g. Hot dog buns';$('ftitle').textContent='Add an item';$('sv').textContent='Add to list';$('cx').hidden=true;upGuess()}
$('cx').addEventListener('click',()=>{resetForm();setTab('lists',true)});
$('list').addEventListener('click',async ev=>{const b=ev.target.closest('[data-a]');if(!b||b.tagName==='SELECT')return;
 const id=b.closest('[data-id]').dataset.id;const it=items.find(i=>i.id===id);if(!it)return;const a=b.dataset.a;
 if(a==='got'){it.got=b.checked;render();await act('updateItem',{itemId:id,fields:{got:b.checked}})}
 if(a==='bring'){const v=it.bring?'':me();it.bring=v;render();await act('updateItem',{itemId:id,fields:{bring:v}},v?`You're buying “${it.name}” yourself. It's out of the common fund.`:`“${it.name}” is back in the common fund.`)}
 if(a==='edit'){editId=id;$('nm').value=it.name;$('qt').value=it.qty||'';$('pr').value=typeof it.price==='number'?it.price.toFixed(2):'';$('ur').value=it.url||'';$('ct').value=catOf(it);$('mine').checked=!!it.bring;
  $('ftitle').textContent='Edit item';$('sv').textContent='Save changes';$('cx').hidden=false;upGuess();setTab('add');$('app').scrollIntoView({block:'start'});$('nm').focus()}
 if(a==='del'){items=items.filter(i=>i.id!==id);render();const r=await act('deleteItem',{itemId:id});if(r&&r.item){lastDel=r.item;toast(`Deleted “${it.name}”.`,true)}}});
$('undo').addEventListener('click',async()=>{if(!lastDel)return;const d=lastDel;lastDel=null;$('toast').classList.remove('on');await act('restoreItem',{item:d},'Restored.')});
$('picker').addEventListener('click',ev=>{const b=ev.target.closest('[data-list]');if(!b)return;ui.list=b.dataset.list;saveUI();renderPicker();renderList()});
document.querySelectorAll('[data-f]').forEach(b=>b.addEventListener('click',()=>{ui.filter=b.dataset.f;saveUI();renderList()}));
document.querySelectorAll('[data-l]').forEach(b=>b.addEventListener('click',()=>{ui.layout=b.dataset.l;saveUI();renderList()}));
$('cp').addEventListener('click',async()=>{const L=curList();const txt=CATS.map(c=>{const r=items.filter(i=>L.f(i)&&catOf(i)===c.k&&!i.got);if(!r.length)return '';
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
