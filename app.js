{
const $=i=>document.getElementById(i), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const p2=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const dt=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const plus=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const D=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const nice=s=>{const d=dt(s);return D[d.getDay()]+' '+d.getDate()+' '+M[d.getMonth()]};
const hhmm=m=>p2(m/60|0)+':'+p2(m%60), mins=t=>{const[h,m]=t.split(':').map(Number);return h*60+m};
const clock=m=>((m/60|0)%12||12)+':'+p2(m%60)+(m<720?' am':' pm');
const span=m=>m<60?m+' min':(m/60|0)+' h'+(m%60?' '+m%60+' min':'');
const nowM=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()}, today=()=>iso(new Date());

const T=[['Check-up',15,/\bcheck[\s-]?ups?\b/],['Consultation',15,/\b(consultation|consult)\b/],['Cleaning',30,/\b(cleaning|scaling|polishing)\b/],['Filling',30,/\bfillings?\b/],['Root canal',60,/\b(root canal|rct)\b/],['Extraction',45,/\b(extraction|tooth removal)\b/],['Crown',45,/\b(crown|cap fitting|crown fitting)\b/],['Braces',20,/\b(braces|aligners?)( check)?\b/],['Whitening',45,/\bwhitening\b/],['Other',30,/\bother\b/]];
const S={booked:'Booked',confirmed:'Confirmed',arrived:'Arrived',chair:'In chair',done:'Done',noshow:'No-show'};
const NEXT={booked:['confirmed','Confirm'],confirmed:['arrived','Arrived'],arrived:['chair','In chair'],chair:['done','Done']};
$('e-treat').innerHTML=T.map(t=>`<option>${t[0]}</option>`).join('');
$('e-status').innerHTML=Object.entries(S).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');

let C={name:'',open:570,close:1110,l1:810,l2:870,fy:1,off:[0],hol:[]}, A=new Map(), db=null, ready=false, pend=0, held=null, editId=null, undoSet=null, warned=false, pays=[], per='month';
let date=nowM()>=C.close?plus(today(),1):today(); if(dt(date).getDay()===0)date=plus(date,1);

const shut=d=>{const h=C.hol.find(h=>d>=h.f&&d<=h.t);return h?h.why||'Closed':C.off.includes(dt(d).getDay())?'Closed':''};
const live=a=>a.status!=='cancelled';
const onDay=d=>[...A.values()].filter(a=>a.date===d&&live(a)).sort((x,y)=>x.start-y.start);
const busy=(d,s,dur,skip)=>onDay(d).find(a=>a.id!==skip&&a.status!=='noshow'&&s<a.start+a.dur&&a.start<s+dur);
function fits(d,s,dur,skip){return s>=C.open&&s+dur<=C.close&&!(s<C.l2&&C.l1<s+dur)&&!(d===today()&&s<nowM())&&d>=today()&&!shut(d)&&!busy(d,s,dur,skip)}
/* why a time needs a second look; a time that has passed is fine, since visits are often added afterwards */
function clash(d,s,dur,skip){const e=s+dur,b=busy(d,s,dur,skip);return shut(d)?'The clinic is closed that day.':b?`This overlaps ${b.name}, ${rng(b.start,b.dur)}.`:s<C.l2&&C.l1<e?`This runs into lunch, ${clock(C.l1)} to ${clock(C.l2)}.`:s<C.open?`The clinic opens at ${clock(C.open)}.`:e>C.close?`This ends at ${clock(e)}, after the clinic closes at ${clock(C.close)}.`:''}
function slot(d,from,to,dur,skip){for(let s=Math.ceil(Math.max(from,C.open)/15)*15;s+dur<=Math.min(to,C.close);s+=15)if(fits(d,s,dur,skip))return s;return null}

/* ---- saving ---- */
let q=Promise.resolve();
function commit(ch,label){
  if(!ready){toast('The diary is still opening. Try again in a moment.');return false}
  const before=ch.map(c=>({id:c.id,doc:A.get(c.id)||null}));
  apply(ch); undoSet=before; toast(label,true); store(ch,before); return true}
function apply(ch){for(const c of ch)c.doc?A.set(c.id,c.doc):A.delete(c.id);draw()}
function store(ch,before){
  if(!db)return; pend++;
  q=q.then(async()=>{for(const c of ch){const r=db.doc('appts/'+c.id);c.doc?await r.set(c.doc):await r.delete()}})
   .catch(()=>{apply(before);undoSet=null;toast('That change could not be saved, so it was put back.')})
   .finally(()=>{if(!--pend&&held){const h=held;held=null;load(h)}})}
function load(docs){A=new Map(docs.filter(a=>a&&a.id&&a.date).map(a=>[a.id,a]));draw()}
let tid;function toast(t,u){$('tt').textContent=t;$('tu').hidden=!u;$('toast').hidden=false;clearTimeout(tid);tid=setTimeout(()=>$('toast').hidden=true,7000)}
$('tu').onclick=()=>{if(!undoSet)return;const u=undoSet,b=u.map(c=>({id:c.id,doc:A.get(c.id)||null}));undoSet=null;apply(u);store(u,b);toast('Undone')};

/* ---- money: each payment counts on the day it was received ---- */
const rs=n=>'₹'+Number(n||0).toLocaleString('en-IN'),paid=a=>(a.pays||[]).reduce((t,p)=>t+(+p.amt||0),0);
const seen=a=>live(a)&&a.status!=='noshow',owed=a=>a.status==='done'?Math.max(0,(a.fee||0)-paid(a)):0;
const pIn=(a,f,t)=>(a.pays||[]).filter(p=>p.date>=f&&p.date<=t),sumP=l=>l.reduce((t,p)=>t+(+p.amt||0),0);
const got=(f,t)=>{let n=0;for(const a of A.values())n+=sumP(pIn(a,f,t));return n};
const feeText=a=>{const p=paid(a);return p&&p>=(a.fee||0)?' · Paid '+rs(p):p?` · ${rs(p)} of ${rs(a.fee)} paid`:a.fee?' · Due '+rs(a.fee):a.status==='done'?' · No fee added':''};
const mEnd=(y,m)=>iso(new Date(y,m+1,0));
function bounds(k){const y=+date.slice(0,4),m=+date.slice(5,7)-1;if(k==='day')return[date,date,nice(date)];if(k==='month')return[iso(new Date(y,m,1)),mEnd(y,m),M[m]+' '+y];
  const s=C.fy===4?3:0,y0=m<s?y-1:y;return[iso(new Date(y0,s,1)),mEnd(y0,s+11),s?`Apr ${y0} to Mar ${y0+1}`:'Year '+y0]}
const pkey=a=>a.name.trim().toLowerCase()+'|'+(a.phone||'');
function drawRev(){
  const D1=$('dayrev');D1.hidden=view!=='day'||!ready;
  if(view==='day'){const P=[...A.values()].flatMap(a=>pIn(a,date,date)),by={};for(const p of P)by[p.how]=(by[p.how]||0)+p.amt;const o=onDay(date).filter(owed);
    D1.innerHTML=`<div><h2>Received this day</h2><p class="big" style="margin-top:8px">${rs(sumP(P))}</p></div>`+(P.length?`<div class="lines">${Object.entries(by).map(([k,v])=>`<div><span>${esc(k)}</span><b>${rs(v)}</b></div>`).join('')}</div>`:'<p class="small">Payments appear here once a visit is marked done and its fee is added.</p>')
     +(o.length?`<div class="lines"><b>Still to collect</b>${o.map(a=>`<div><span>${esc(a.name)}</span><span class="duec">${rs(owed(a))}</span></div>`).join('')}</div>`:'')+(date===today()&&latePlan(15).some(a=>a.start!==A.get(a.id).start)?'<button data-late>Running late: move the rest by 15 min</button>':'')}
  $('rev').hidden=view!=='rev'||!ready;if(view!=='rev'||!ready)return;
  const [f,t,lab]=bounds(per);$('day').textContent=lab;$('sum').textContent='';
  $('per').innerHTML=['day','month','year'].map(k=>{const b=bounds(k);return`<button data-p="${k}" aria-pressed="${k===per}">${b[2]}<b>${rs(got(b[0],b[1]))}</b></button>`}).join('');
  let B=[];if(per==='year'){const a=dt(f);for(let i=0;i<12;i++){const x=new Date(a.getFullYear(),a.getMonth()+i,1);B.push([M[x.getMonth()],iso(x),mEnd(x.getFullYear(),x.getMonth())])}}else if(per==='month')for(let d=f;d<=t;d=plus(d,1))B.push([dt(d).getDate(),d,d]);
  const V=B.map(b=>got(b[1],b[2])),mx=Math.max(1,...V),hi=V.indexOf(Math.max(...V));
  $('chart').innerHTML=B.length?`<h2>${per==='year'?'Received each month':'Received each day'}</h2><p class="small" style="margin:4px 0 10px">${V[hi]?`Highest: ${per==='year'?B[hi][0]:nice(B[hi][1])}, ${rs(V[hi])}`:'No payments recorded yet'}</p><div class="bars ${per==='month'?'month30':''}">${B.map((b,i)=>`<button class="${V[i]?'':'z'}" data-go="${b[1]}" aria-label="${b[0]}, ${rs(V[i])}" title="${rs(V[i])}"><u style="height:${V[i]?Math.max(3,V[i]/mx*150):2}px"></u><small>${b[0]}</small></button>`).join('')}</div>`:'';
  const P=new Map();for(const a of A.values()){const inn=a.date>=f&&a.date<=t&&seen(a),pp=pIn(a,f,t);const k=pkey(a);const p=P.get(k)||{k,name:a.name,n:0,bill:0,got:0,due:0,on:false};if(inn){p.n++;p.bill+=a.fee||0}p.got+=sumP(pp);p.due+=owed(a);p.on=p.on||inn||pp.length>0;P.set(k,p)}
  const q=$('pq').value.trim().toLowerCase(),L=[...P.values()].filter(p=>p.on&&p.name.toLowerCase().includes(q)).sort((a,b)=>b.got-a.got||b.due-a.due||a.name.localeCompare(b.name));
  $('pth').textContent='Patients, '+lab;
  $('ptab').innerHTML=L.length?`<table><thead><tr><th>Patient</th><th>Visits</th><th>Fees</th><th>Received</th><th>Due now</th></tr></thead><tbody>${L.map(p=>`<tr><td><button data-pk="${esc(p.k)}">${esc(p.name)}</button></td><td>${p.n}</td><td>${rs(p.bill)}</td><td><b>${rs(p.got)}</b></td><td class="${p.due?'duec':''}">${rs(p.due)}</td></tr>`).join('')}</tbody></table>`:`<p class="small">${q?'No patient by that name in this period.':'No visits or payments in this period.'}</p>`}
function openPatient(k){const L=[...A.values()].filter(a=>pkey(a)===k&&(live(a)||paid(a))).sort((x,y)=>y.date.localeCompare(x.date));if(!L.length)return;$('pdh').textContent=L[0].name;
  $('pdb').innerHTML=`<div class="lines"><div><b>Received in all</b><b>${rs(L.reduce((t,a)=>t+paid(a),0))}</b></div><div><span>Due now</span><span class="duec">${rs(L.reduce((t,a)=>t+owed(a),0))}</span></div></div>`+L.map(a=>`<div class="lines" style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px"><div><b>${nice(a.date)} ${a.date.slice(0,4)}, ${esc(a.treat)}</b><span>${rs(a.fee)}</span></div>${live(a)?'':`<div style="align-items:center"><span class="small">Cancelled, payment kept</span><button data-wipe="${esc(a.id)}">Remove from revenue</button></div>`}${(a.pays||[]).map(p=>`<div class="small"><span>${nice(p.date)}, ${esc(p.how)}</span><span>${rs(p.amt)}</span></div>`).join('')}</div>`).join('');$('pd').showModal()}
function latePlan(n){const L=onDay(date).filter(a=>!['done','noshow'].includes(a.status)),ch=[],c=L.find(a=>a.status==='chair');let end=0,first=!c;
  if(c){end=c.start+c.dur+n;ch.push({...c,dur:c.dur+n})}
  for(const a of L){if(a===c||c&&a.start<c.start||!c&&a.start+a.dur<nowM())continue;let s=a.start;if(first){s+=n;first=false}s=Math.max(s,Math.ceil(end/5)*5);if(s!==a.start)ch.push({...a,start:s});end=s+a.dur}return ch}

/* ---- week and month ---- */
let view='day';try{const v=localStorage.getItem('view');if(['day','week','month','rev'].includes(v))view=v}catch{}
const monday=d=>plus(d,-(dt(d).getDay()+6)%7),many=n=>n+' patient'+(n===1?'':'s');
function days(){if(view==='day'||view==='rev')return[date];if(view==='week')return Array.from({length:7},(_,i)=>plus(monday(date),i));
  const a=date.slice(0,8)+'01',n=new Date(+date.slice(0,4),+date.slice(5,7),0).getDate();return Array.from({length:n},(_,i)=>plus(a,i))}
function setView(v){view=v;try{localStorage.setItem('view',v)}catch{}draw()}
function drawRange(){
  document.body.dataset.view=view;for(const b of $('views').children)b.setAttribute('aria-pressed',b.dataset.v===view);
  const R=days(),wide=view!=='day';
  const w=view==='rev'?per:view;$('prev').setAttribute('aria-label','Previous '+w);$('next').setAttribute('aria-label','Next '+w);
  $('grid').hidden=$('hint').hidden=wide||!ready;$('range').hidden=!wide||!ready||view==='rev';if(!wide)return;if(view==='rev')return;
  const all=R.flatMap(onDay),room=Math.max(1,C.close-C.open-(C.l2-C.l1));
  $('day').textContent=view==='week'?dt(R[0]).getDate()+' '+M[dt(R[0]).getMonth()]+' to '+dt(R[6]).getDate()+' '+M[dt(R[6]).getMonth()]:dt(date).toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  $('sum').textContent=ready?many(all.length)+(all.length?`, ${all.filter(a=>a.status==='booked'&&a.date>=today()).length} not confirmed yet, ${rs(got(R[0],R[R.length-1]))} received`:''):'';
  const cls=(d,n)=>(d===today()?' is':'')+(shut(d)?' off':'');
  $('range').className=view;
  $('range').innerHTML=view==='week'?R.map(d=>{const L=onDay(d);return`<div class="${cls(d,L.length)}"><button class="dh" data-day="${d}"><b>${nice(d)}</b><span>${shut(d)?esc(shut(d))+(L.length?', '+many(L.length)+' booked':''):many(L.length)}${got(d,d)?'<br>'+rs(got(d,d)):''}</span></button>${L.map(a=>`<button class="chip ${esc(a.status)}" data-ed="${esc(a.id)}">${esc(a.name)}<span>${clock(a.start)} · ${S[a.status]||''}</span></button>`).join('')}</div>`}).join('')
   :['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<p>${x}</p>`).join('')+'<span></span>'.repeat((dt(R[0]).getDay()+6)%7)+R.map(d=>{const L=onDay(d),f=Math.min(100,Math.round(L.filter(a=>a.status!=='noshow').reduce((t,a)=>t+a.dur,0)/room*100));return`<button class="cell${cls(d,L.length)}" data-day="${d}" aria-label="${nice(d)}, ${shut(d)?'closed':many(L.length)+', '+f+'% full'}"><b>${dt(d).getDate()}</b>${L.length?`<span>${L.length}<em> patient${L.length>1?'s':''}</em></span>${got(d,d)?`<em>${rs(got(d,d))}</em>`:''}<i><u style="width:${f}%"></u></i>`:shut(d)?`<em>${esc(shut(d))}</em>`:''}</button>`}).join('')}
/* ---- day grid ---- */
const PX=2;let g0=570,g1=1110,drag=null,after=false;
const top_=m=>(m-g0)*PX,rng=(s,d)=>clock(s)+' to '+clock(s+d);
function lanes(L){const out=new Map();let grp=[],end=-1;const put=()=>{const ends=[];for(const a of grp){let i=ends.findIndex(e=>e<=a.start);if(i<0)i=ends.length;ends[i]=a.start+a.dur;out.set(a.id,[i])}for(const a of grp)out.get(a.id).push(ends.length);grp=[]};
  for(const a of L){if(grp.length&&a.start>=end)put();end=grp.length?Math.max(end,a.start+a.dur):a.start+a.dur;grp.push(a)}put();return out}
function drawGrid(L){
  g0=Math.floor(Math.min(C.open,...L.map(a=>a.start))/30)*30;g1=Math.ceil(Math.max(C.close,...L.map(a=>a.start+a.dur))/30)*30;
  let h='';const zone=(a,b,t)=>{if(b>a)h+=`<div class="off" style="top:${top_(a)}px;height:${(b-a)*PX}px">${t}</div>`};
  if(shut(date))zone(g0,g1,esc(shut(date)));else{zone(g0,C.open,'');zone(C.l1,C.l2,'Lunch');zone(C.close,g1,'')}
  for(let m=g0;m<=g1;m+=30){const hr=m%60===0;h+=`<div class="ln${hr?'':' half'}" style="top:${top_(m)}px"></div>`;if(hr||m===g0||m===g1)h+=`<time style="top:${top_(m)}px">${clock(m)}</time>`}
  const n=nowM();if(date===today()&&n>=g0&&n<=g1)h+=`<div class="now" style="top:${top_(n)}px"></div>`;
  const W=lanes(L);
  h+='<div id="evs">'+L.map(a=>{const[i,c]=W.get(a.id),x=NEXT[a.status],b=x?`<button class="step" data-step="${esc(a.id)}">${x[1]}</button>`:a.status==='done'&&(!a.fee||owed(a))?`<button class="step" data-fee="${esc(a.id)}">${a.fee?'Collect':'Add fee'}</button>`:'';
    return`<div class="ev ${esc(a.status)}${a.dur<30?' sm':a.dur<40?' md':''}" data-id="${esc(a.id)}" style="top:${top_(a.start)+1}px;height:${Math.max(22,a.dur*PX-2)}px;left:${i/c*100}%;width:calc(${100/c}% - 3px)"><button class="who" data-ed="${esc(a.id)}"><b>${esc(a.name)}</b>${a.dur>=30&&a.dur<40?`<span><i class="tm" style="font-style:normal">${rng(a.start,a.dur)}</i> · ${esc(a.treat)} · ${S[a.status]||''}${feeText(a)}</span>`:`<span class="tm">${rng(a.start,a.dur)}</span>`}${a.dur>=30&&a.dur<40?'':a.dur>=30?`<span>${esc(a.treat)} · ${S[a.status]||''}${feeText(a)}</span>`:`<span>${esc(a.treat)}</span>`}</button>${b}<div class="grip"></div></div>`}).join('')+'</div>';
  $('grid').style.height=(g1-g0)*PX+12+'px';$('grid').innerHTML=h}
const snap=(m,f)=>Math[f](m/15)*15,atY=y=>g0+(y-$('grid').getBoundingClientRect().top)/PX;
function begin(){const p=drag;p.on=true;if(p.mode==='new'){p.el=document.createElement('div');p.el.className='ev ghost drag';p.el.style.cssText='left:0;width:calc(100% - 3px)';$('evs').append(p.el)}else{p.el.classList.add('drag');p.el.style.left='0';p.el.style.width='calc(100% - 3px)'}paint()}
function paint(){const p=drag,m=atY(p.y);
  if(p.mode==='new'){const k=snap(p.m0,'floor');if(m>=k){p.s=k;p.d=Math.max(15,snap(Math.min(m,g1),'ceil')-k)}else{p.s=Math.max(g0,snap(m,'floor'));p.d=k+15-p.s}p.el.textContent=rng(p.s,p.d)}
  else{const df=snap(m-p.m0,'round'),a=p.a;if(p.mode==='move'){p.s=Math.max(g0,Math.min(g1-a.dur,a.start+df));p.d=a.dur}else{p.s=a.start;p.d=Math.max(15,Math.min(g1-a.start,a.dur+df))}p.el.querySelector('.tm').textContent=rng(p.s,p.d)}
  p.el.style.top=top_(p.s)+1+'px';p.el.style.height=Math.max(22,p.d*PX-2)+'px'}
function stop(save){const p=drag;if(!p)return;clearTimeout(p.t);drag=null;if(!p.on)return;after=true;setTimeout(()=>after=false,80);draw();if(!save)return;
  if(p.mode==='new')return openEd(null,p.s,p.d);
  const a=A.get(p.a.id);if(!a||a.start===p.s&&a.dur===p.d)return;
  if(clash(a.date,p.s,p.d,a.id)){openEd(a);$('e-time').value=hhmm(p.s);$('e-dur').value=p.d;$('ef').requestSubmit();return}
  commit([{id:a.id,doc:{...a,start:p.s,dur:p.d}}],a.name+': '+rng(p.s,p.d))}
$('grid').onpointerdown=e=>{if(drag||e.button||!e.target.closest('#evs')||e.target.closest('.step'))return;const el=e.target.closest('.ev'),grip=e.target.closest('.grip');
  drag={mode:el?grip?'size':'move':'new',el,a:el&&A.get(el.dataset.id),y:e.clientY,y0:e.clientY,x0:e.clientX,m0:atY(e.clientY),pid:e.pointerId,touch:e.pointerType!=='mouse',on:false};
  if(drag.touch){if(grip)begin();else drag.t=setTimeout(begin,350)}};
addEventListener('pointermove',e=>{const p=drag;if(!p||e.pointerId!==p.pid)return;p.y=e.clientY;const far=Math.hypot(e.clientY-p.y0,e.clientX-p.x0);if(!p.on){if(p.touch){if(far>8)stop(false);return}if(far<5)return;begin()}paint()});
addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pid)stop(true)});addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pid)stop(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&drag)stop(false)});
$('grid').addEventListener('touchmove',e=>{if(drag?.on)e.preventDefault()},{passive:false});
$('grid').oncontextmenu=e=>{if(drag?.touch)e.preventDefault()};
setInterval(()=>{if(!drag&&view==='day'&&date===today()&&!$('grid').contains(document.activeElement))drawGrid(onDay(date))},60000);
/* ---- drawing ---- */
function draw(){
  $('day').textContent=date===today()?'Today, '+nice(date):nice(date); if($('date').value!==date)$('date').value=date;
  $('clinic').textContent=C.name||'Dental diary';
  const L=onDay(date);let free=0;for(let m=C.open;m<C.close;m+=5)if(!(m>=C.l1&&m<C.l2)&&!busy(date,m,5))free+=5;
  if(!drag)drawGrid(L);
  const left=L.filter(a=>!['done','noshow'].includes(a.status)).length;
  $('sum').textContent=ready&&shut(date)?(shut(date)==='Closed'?'Clinic closed':'Clinic closed: '+shut(date))+(L.length?`, but ${many(L.length)} booked`:''):ready&&L.length?`${L.length} patient${L.length>1?'s':''}, ${left} still to see, ${span(free)} free`:'';
  drawRange();drawRev();
}
$('grid').onclick=e=>{if(after)return;const b=e.target.closest('button');if(!b){if(e.target.id==='evs')openEd(null,snap(atY(e.clientY),'floor'),30);return}const x=b.dataset;
  if(x.ed)openEd(A.get(x.ed));else if(x.step){const a=A.get(x.step),n=NEXT[a.status];if(n&&commit([{id:a.id,doc:{...a,status:n[0]}}],a.name+': '+S[n[0]])&&n[0]==='done'&&(!a.fee||paid(a)<a.fee))openFee(a.id)}else if(x.fee)openFee(x.fee)};

/* ---- day controls ---- */
const goDay=d=>{date=d;draw()};
$('dayrev').onclick=e=>{if(e.target.closest('[data-late]')){const c=latePlan(15);commit(c.map(a=>({id:a.id,doc:a})),'Day moved back')}};
$('per').onclick=e=>{const b=e.target.closest('button');if(b){per=b.dataset.p;draw()}};
$('chart').onclick=e=>{const b=e.target.closest('button');if(b){date=b.dataset.go;per=per==='year'?'month':'day';draw()}};
$('ptab').onclick=e=>{const b=e.target.closest('[data-pk]');if(b)openPatient(b.dataset.pk)};
$('pq').oninput=()=>drawRev();$('pdc').onclick=()=>$('pd').close();
const step=n=>{const u=view==='rev'?per:view;if(u==='year'){const x=dt(date);return goDay(iso(new Date(x.getFullYear()+n,x.getMonth(),1)))}if(u!=='month')return goDay(plus(date,n*(view==='week'?7:1)));const x=dt(date),y=new Date(x.getFullYear(),x.getMonth()+n,1),f=iso(y);goDay(f.slice(0,7)===today().slice(0,7)?today():f)};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('views').onclick=e=>{const b=e.target.closest('button');if(b)setView(b.dataset.v)};
$('range').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.ed)openEd(A.get(b.dataset.ed));else{date=b.dataset.day;setView('day')}};$('today').onclick=()=>goDay(today());
$('date').onchange=e=>{if(e.target.value)goDay(e.target.value)};

/* ---- booking form ---- */
let durSet=false;
function openEd(a,start,dur){durSet=!!dur;editId=a?.id||null;warned=false;$('eq').hidden=$('ew').hidden=true;$('esave').textContent='Save';
  $('edh').textContent=a?'Edit booking':'New booking';$('edel').hidden=!a;
  const s=a?a.start:start??slot(date,C.open,C.close,30)??C.open;
  $('e-name').value=a?.name||'';$('e-phone').value=a?.phone||'';$('e-treat').value=a?.treat||'Check-up';$('e-date').value=a?.date||date;$('e-time').value=hhmm(s);$('e-dur').value=a?.dur||dur||15;$('e-status').value=a?.status||'booked';$('e-fee').value=a?.fee??'';$('e-pay').value='';$('e-pdate').value=a&&!a.fee?a.date:today();pays=[...(a?.pays||[])];drawPays();lastFee();feeMode(false);
  const w=a&&/^[6-9]\d{9}$/.test(a.phone||'');$('ewa').hidden=!w;if(w)$('ewa').href='https://wa.me/91'+a.phone+'?text='+encodeURIComponent(`Hello ${a.name.split(' ')[0]}, your appointment at ${C.name||'the dental clinic'} is on ${nice(a.date)} at ${clock(a.start)}. Reply here if you need to change it.`);$('ed').showModal()}
/* the fee shows once the visit is done; a first payment is taken as paid in full on the visit day unless changed */
let mirror=false;
function feeMode(only){const a=editId&&A.get(editId);$('fees').hidden=$('e-status').value!=='done'&&!pays.length;mirror=!pays.length&&!(a&&a.fee);$('ef').classList.toggle('feeonly',!!only);if(only)$('edh').textContent='Fee for '+a.name}
function openFee(id){openEd(A.get(id));feeMode(true);$('edel').hidden=true;$('ewa').hidden=true;const a=A.get(id);if(a.fee)$('e-pay').value=owed(a)||'';$(a.fee?'e-pay':'e-fee').focus()}
$('e-status').onchange=()=>feeMode(false);$('e-date').onchange=()=>{if(mirror)$('e-pdate').value=$('e-date').value};
$('e-fee').oninput=()=>{if(mirror)$('e-pay').value=$('e-fee').value};$('e-pay').oninput=()=>{mirror=false};
function lastFee(){const l=[...A.values()].filter(a=>a.treat===$('e-treat').value&&a.fee).sort((x,y)=>y.date.localeCompare(x.date))[0];$('e-fee').placeholder=l?'Last time '+l.fee:''}
function drawPays(){$('epays').innerHTML=pays.map((p,i)=>`<div style="align-items:center"><span>${rs(p.amt)}, ${esc(p.how)}, ${nice(p.date)}</span><button type="button" data-rp="${i}">Remove</button></div>`).join('')}
$('epays').onclick=e=>{const b=e.target.closest('[data-rp]');if(b){pays.splice(+b.dataset.rp,1);drawPays()}};
$('add').onclick=()=>openEd();$('ecancel').onclick=()=>$('ed').close();
$('e-dur').oninput=()=>{durSet=true};
$('e-treat').onchange=e=>{if(!durSet)$('e-dur').value=T.find(t=>t[0]===e.target.value)[1];lastFee()};
$('ef').oninput=()=>{warned=false;$('ew').hidden=true;$('esave').textContent='Save'};
const cleanPhone=v=>{let d=v.replace(/\D/g,'');if(d.length===12&&d.startsWith('91'))d=d.slice(2);if(d.length===11&&d[0]==='0')d=d.slice(1);return d};
$('ef').onsubmit=e=>{e.preventDefault();const o=editId&&A.get(editId),ph=cleanPhone($('e-phone').value);
  const n={date:$('e-date').value,start:mins($('e-time').value),dur:+$('e-dur').value,name:$('e-name').value.trim(),phone:ph,treat:$('e-treat').value,status:$('e-status').value};
  const say=t=>{$('ew').textContent=t;$('ew').hidden=false};
  if(!n.name)return say('Add the patient\'s name.');
  if(ph&&ph.length!==10)return say('The mobile number needs 10 digits.');
  const now=Math.round(+$('e-pay').value||0),all=now>0?[...pays,{amt:now,how:$('e-how').value,date:$('e-pdate').value||today()}]:pays,tot=sumP(all);
  let fee=$('e-fee').value===''?0:Math.round(+$('e-fee').value);if(!fee)fee=tot;
  if(tot>fee)return say(`Payments come to ${rs(tot)}, more than the ${rs(fee)} fee. Raise the fee or correct the payment.`);
  if(now>0&&$('e-pdate').value>today()&&$('e-pdate').value>n.date)return say('The payment date is in the future.');
  const moved=!o||o.date!==n.date||o.start!==n.start;
  const why=clash(n.date,n.start,n.dur,editId);
  if(!warned&&(moved||o.dur!==n.dur)&&why){const f=slot(n.date,n.start,C.close,n.dur,editId);
    say(why+(f!=null?` Next free time that day: ${clock(f)}.`:''));warned=true;$('esave').textContent='Save anyway';return}
  const id=editId||crypto.randomUUID();
  if(commit([{id,doc:{...(o||{}),...n,id,fee,pays:all}}],n.name+(o?' updated':' booked for '+nice(n.date)+', '+clock(n.start)))){$('ed').close();goDay(n.date)}};
const cancelIt=wipe=>{const a=A.get(editId);if(a&&commit([{id:a.id,doc:{...a,status:'cancelled',...(wipe?{pays:[],fee:0}:{})}}],a.name+' cancelled'+(paid(a)?wipe?`, ${rs(paid(a))} taken off revenue`:`, ${rs(paid(a))} kept in revenue`:'')))$('ed').close()};
$('edel').onclick=()=>{const a=A.get(editId);if(!a)return;if(!paid(a))return cancelIt(false);$('eqt').textContent=`${a.name} has ${rs(paid(a))} recorded as received. What should happen to it?`;$('eq').hidden=false;$('eqr').focus()};
$('eqr').onclick=()=>cancelIt(true);$('eqk').onclick=()=>cancelIt(false);
$('pdb').onclick=e=>{const b=e.target.closest('[data-wipe]'),a=b&&A.get(b.dataset.wipe);if(a&&commit([{id:a.id,doc:{...a,pays:[],fee:0}}],rs(paid(a))+' taken off revenue'))$('pd').close()};

/* ---- settings ---- */
$('setb').onclick=()=>{$('sw').hidden=true;$('s-name').value=C.name;$('s-open').value=hhmm(C.open);$('s-close').value=hhmm(C.close);$('s-l1').value=hhmm(C.l1);$('s-l2').value=hhmm(C.l2);$('s-fy').value=C.fy;$('s-cal').value=C.cal||'';$('s-gfull').checked=!!C.gfull;$('calrow').hidden=!C.cal;$('sd').showModal()};
$('caltest').onclick=()=>db.calSoon(0);
$('scancel').onclick=()=>$('sd').close();
$('sf').onsubmit=async e=>{e.preventDefault();const n={...C,name:$('s-name').value.trim(),open:mins($('s-open').value),close:mins($('s-close').value),l1:mins($('s-l1').value),l2:mins($('s-l2').value),fy:+$('s-fy').value,cal:$('s-cal').value.trim(),gfull:$('s-gfull').checked};
  const no=t=>{$('sw').textContent=t;$('sw').hidden=false};
  if(!(n.open<n.close&&n.l1<=n.l2))return no('Closing must be after opening, and lunch must end after it starts.');
  if(n.cal&&!/^[^\s@]+@[^\s@]+$/.test(n.cal))return no('That is not a calendar ID. It looks like an email address, often ending in @group.calendar.google.com.');
  if(!ready)return no('The diary is still opening. Try again in a moment.');
  try{if(db)await db.doc('settings/clinic').set(n);C=n;$('sd').close();draw()}catch{no('Settings could not be saved. Check the internet connection.')}};

/* ---- closed days ---- */
async function saveC(n){if(!ready)return cwarn('The diary is still opening. Try again in a moment.');try{if(db)await db.doc('settings/clinic').set(n);C=n;draw();drawC();const hit=[...A.values()].filter(a=>live(a)&&a.date>=today()&&!['done','noshow'].includes(a.status)&&shut(a.date));cwarn(hit.length?'Already booked on closed days: '+hit.slice(0,6).map(a=>a.name+', '+nice(a.date)).join('; ')+'. Move or cancel them.':'')}catch{cwarn('That could not be saved. Try again.')}}
const cwarn=t=>{$('cw').textContent=t;$('cw').hidden=!t};
function drawC(){$('wk').innerHTML=[1,2,3,4,5,6,0].map(i=>`<button data-w="${i}" aria-pressed="${C.off.includes(i)}">${D[i]}</button>`).join('');
  const L=C.hol.map((h,i)=>[h,i]).filter(x=>x[0].t>=today());$('hl').innerHTML=L.length?L.map(([h,i])=>`<div><span>${nice(h.f)}${h.t!==h.f?' to '+nice(h.t):''}${h.why?', '+esc(h.why):''}</span><button data-h="${i}">Remove</button></div>`).join(''):'<p class="small">No extra closed days coming up.</p>'}
$('cdb').onclick=()=>{cwarn('');drawC();$('c-from').value=date;$('c-to').value='';$('c-why').value='';$('cd').showModal()};$('cdc').onclick=()=>$('cd').close();
$('wk').onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=+b.dataset.w;if(!C.off.includes(i)&&C.off.length===6)return cwarn('Keep at least one day open.');saveC({...C,off:C.off.includes(i)?C.off.filter(x=>x!==i):[...C.off,i]})};
$('hl').onclick=e=>{const b=e.target.closest('button');if(b)saveC({...C,hol:C.hol.filter((_,i)=>i!==+b.dataset.h)})};
$('cform').onsubmit=e=>{e.preventDefault();const f=$('c-from').value,t=$('c-to').value||f;if(t<f)return cwarn('The last day is before the first.');saveC({...C,hol:[...C.hol,{f,t,why:$('c-why').value.trim()}].sort((a,b)=>a.f.localeCompare(b.f))});$('c-to').value='';$('c-why').value=''};
/* ---- start ---- */
function start(st){
  if(st?.d)date=st.d;if(st?.per)per=st.per;draw();
  if(st?.e){const e=st.e;openEd(null);editId=e.id;$('edh').textContent=e.id?'Edit booking':'New booking';$('edel').hidden=!e.id;pays=e.p||[];drawPays();for(const k in e.v)$(k).value=e.v[k];feeMode(false)}
}
const h=null;
h?.snapshot?.(()=>({d:date,per,e:$('ed').open?{id:editId,p:pays,v:Object.fromEntries(['e-name','e-phone','e-treat','e-date','e-time','e-dur','e-status','e-fee','e-pay','e-how','e-pdate'].map(k=>[k,$(k).value]))}:null}));
h?.ready?h.ready(start):start(h?.data);
/* ---- login and saving in Supabase ---- */
const cfg=window.DIARY||{},lsay=t=>{$('lw').textContent=t;$('lw').hidden=!t};
function open_(sb){
  let ver=0,busyW=0,again=false,running=false,first=true;const subs={};
  async function pull(){
    if(running){again=true;return}running=true;
    do{again=false;const v=ver;let rows=[],bad=null;
      for(let from=0;;from+=1000){const{data,error}=await sb.from('diary').select('id,kind,data').order('id').range(from,from+999);if(error){bad=error;break}rows=rows.concat(data);if(data.length<1000)break}
      if(bad){if(first)$('state').textContent='The diary could not be opened. '+(/diary/.test(bad.message||'')&&/(find|exist|permission)/.test(bad.message)?'Run setup.sql in Supabase first.':'Check the internet connection. Trying again shortly.');else $('state').textContent='No connection. Showing the last saved version.';break}
      if(v!==ver||busyW){again=!busyW;continue}
      first=false;$('state').textContent='';
      const st=rows.find(x=>x.kind==='settings');subs.settings?.({exists:!!st,data:()=>st&&st.data});
      subs.appts?.({docs:rows.filter(x=>x.kind==='appt').map(x=>({id:x.id,data:()=>x.data}))});
    }while(again);running=false}
  const write=async f=>{ver++;busyW++;try{const{error}=await f();if(error)throw error}finally{ver++;if(!--busyW)setTimeout(pull,300)}calSoon()};
  /* Google Calendar: the server compares the whole diary, so a missed run is made up by the next one */
  let ct,cr=false,cm=false;const calSay=(t,bad)=>{$('calmsg').textContent=t;$('gs').textContent=bad?'Google Calendar not updated. '+t:'';$('gs').hidden=!bad};
  const calSoon=(ms=400)=>{clearTimeout(ct);ct=setTimeout(calRun,ms)};
  async function calRun(){if(!C.cal){calSay('');return}if(cr){cm=true;return}cr=true;calSay('Updating…');
    let bad='';try{const{data,error}=await sb.functions.invoke('calendar-sync',{body:{}});
      if(error)bad=error.context?.status===404?'The calendar-sync function is not set up in Supabase yet.':error.context?.status===401?'Supabase refused the request. Check the JWT setting of the calendar-sync function.':'The calendar service could not be reached.';else if(data?.error)bad=data.error}catch{bad='The calendar service could not be reached.'}
    cr=false;bad?calSay(bad,true):calSay('Up to date at '+clock(nowM())+'.');if(cm){cm=false;calSoon()}else if(bad)calSoon(300000)}
  sb.channel('diary').on('postgres_changes',{event:'*',schema:'public',table:'diary'},()=>pull()).subscribe();
  addEventListener('online',pull);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pull()});setInterval(()=>{if(!document.hidden)pull()},60000);
  return{pull,calSoon,doc:p=>{const[c,id]=p.split('/'),kind=c==='appts'?'appt':'settings';return{
      set:d=>write(()=>sb.from('diary').upsert({id,kind,data:d,updated_at:new Date().toISOString()},{onConflict:'owner,id'})),
      delete:()=>write(()=>sb.from('diary').delete().eq('id',id).eq('kind',kind)),
      onSnapshot:f=>{subs.settings=f}}},
    collection:()=>({onSnapshot:f=>{subs.appts=f}})}}
(async()=>{
  if(!cfg.url||!cfg.key){$('lt').textContent='Setup is not finished: add your Supabase URL and publishable key to config.js.';$('lb').disabled=true;return}
  if(/^sb_secret_/.test(cfg.key)){lsay('config.js holds a secret key. Replace it with the publishable key, and delete that secret key in Supabase.');$('lb').disabled=true;return}
  const sb=supabase.createClient(cfg.url.trim().replace(/\/+$/,''),cfg.key.trim());
  let on=false;
  const enter=()=>{if(on)return;on=true;document.body.classList.add('in');db=open_(sb);
    db.doc('settings/clinic').onSnapshot(s=>{if(s.exists)C={...C,...s.data()}});
    db.collection('appts').onSnapshot(s=>{const L=s.docs.map(x=>({...x.data(),id:x.id}));if(!ready)db.calSoon();ready=true;pend?held=L:load(L)});
    db.pull()};
  $('lf').onsubmit=async e=>{e.preventDefault();lsay('');$('lb').disabled=true;$('lb').textContent='Signing in…';
    let error;try{({error}=await sb.auth.signInWithPassword({email:$('l-mail').value.trim(),password:$('l-pass').value}))}catch(x){error=x}
    $('lb').disabled=false;$('lb').textContent='Sign in';$('l-pass').value='';
    if(error)return lsay(error.status===400?'That email or password is not right.':'Could not reach the diary. Check the internet connection and the values in config.js.');enter()};
  sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'&&on)location.reload()});
  $('out').onclick=()=>sb.auth.signOut({scope:'local'});
  $('pf').onsubmit=async e=>{e.preventDefault();const{error}=await sb.auth.updateUser({password:$('p-new').value});$('p-new').value='';$('pm').textContent=error?'Password not changed: '+error.message:'Password changed.'};
  const{data}=await sb.auth.getSession();if(data.session)enter()
})();
/* ---- a copy to keep: one row per payment, or per visit with none ---- */
$('copy').onclick=()=>{if(!ready)return;const c=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};
  const R=[['Date','Start','Minutes','Patient','Mobile','Treatment','Status','Fee','Received','Received on','Paid by']];
  for(const a of[...A.values()].sort((x,y)=>x.date.localeCompare(y.date)||x.start-y.start))(a.pays?.length?a.pays:[{}]).forEach((p,i)=>R.push([a.date,hhmm(a.start),a.dur,a.name,a.phone,a.treat,S[a.status]||'Cancelled',i?'':a.fee||0,p.amt||0,p.date,p.how]));
  const u=URL.createObjectURL(new Blob(['\ufeff'+R.map(r=>r.map(c).join(',')).join('\r\n')],{type:'text/csv'})),l=document.createElement('a');l.href=u;l.download='dental-diary-'+today()+'.csv';l.click();setTimeout(()=>URL.revokeObjectURL(u),5000)};

}
