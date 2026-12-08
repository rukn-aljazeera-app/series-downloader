const $=s=>document.querySelector(s);let series=null,sel=new Set(),jobs=[];
const ORD=['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر'];
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>show(b.dataset.t));
function show(t){document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x.id===t));document.querySelectorAll('#tabs button').forEach(x=>x.classList.toggle('on',x.dataset.t===t))}
const api=(p,b)=>fetch(p,b!==undefined?{method:'POST',body:JSON.stringify(b)}:{}).then(async r=>({ok:r.ok,j:await r.json()}));
$('#f').onsubmit=async e=>{e.preventDefault();analyze($('#url').value)};
async function analyze(url){$('#msg').textContent='جاري التحليل...';const r=await api('/api/analyze',{url});
 if(!r.ok){$('#msg').textContent=r.j.message||'حصل خطأ';$('#card').hidden=true;return}
 $('#msg').textContent='';series=r.j;sel.clear();render()}
const key=(s,e)=>s+'-'+e;
const qs=()=>[...new Set(series.seasons.flatMap(s=>s.eps.flatMap(e=>e.options.map(o=>o.quality))))];
const jobOf=(s,e)=>jobs.find(j=>j.season===s&&j.ep===e);
const ST={queued:'بالانتظار',running:'بيحمّل',paused:'متوقف',done:'مكتملة',failed:'فشلت',canceled:'ملغاة'};
function render(){const ec=series.seasons.reduce((a,s)=>a+s.eps.length,0);
 $('#card').hidden=false;$('#sname').textContent=series.name;$('#sc').textContent=series.seasons.length+' مواسم';$('#ec').textContent=ec+' حلقة';
 $('#plug').textContent='المصدر: '+(series.plugin==='open-links'?'روابط ملفات مباشرة':series.plugin);
 if(series.image){$('#poster').style.cssText=`background:url(${series.image}) center/cover`;$('#poster').textContent=''}
 const cur=$('#q').value;$('#q').innerHTML=qs().map(q=>`<option ${q===cur?'selected':''}>${q}</option>`).join('');
 $('#list').innerHTML='';series.seasons.forEach(s=>{const d=document.createElement('div');d.className='glass season';
  d.innerHTML=`<h3>الموسم ${ORD[s.n-1]||s.n}<button class="btn sm ghost" data-s="${s.n}">تحديد الموسم</button></h3>`+s.eps.map(e=>{const j=jobOf(s.n,e.ep),st=j?ST[j.status]:'جاهزة';
   return `<div class="ep"><input type="checkbox" data-k="${key(s.n,e.ep)}" ${sel.has(key(s.n,e.ep))?'checked':''}><b>${String(e.ep).padStart(2,'0')}</b><span>${e.title}</span><span class="pill ql">${e.options.map(o=>o.quality).join(' · ')}</span><span class="pill sz">${j&&j.total?(j.total/1048576).toFixed(1)+' MB':'—'}</span><span class="pill ${j?(j.status=='done'?'ok':j.status=='queued'||j.status=='paused'?'q':j.status=='failed'?'bad':'run'):''}">${st}</span></div>`}).join('');$('#list').append(d)});
 document.querySelectorAll('#list [data-k]').forEach(c=>c.onchange=()=>c.checked?sel.add(c.dataset.k):sel.delete(c.dataset.k));
 document.querySelectorAll('#list [data-s]').forEach(b=>b.onclick=()=>{series.seasons[b.dataset.s-1]&&series.seasons.find(s=>s.n==b.dataset.s).eps.forEach(e=>sel.add(key(b.dataset.s,e.ep)));render()})}
$('#goeps').onclick=()=>show('eps');
const all=v=>{if(!series)return;series.seasons.forEach(s=>s.eps.forEach(e=>v?sel.add(key(s.n,e.ep)):sel.delete(key(s.n,e.ep))));render()};
$('#selAll').onclick=()=>all(true);$('#selNone').onclick=()=>all(false);
const dl=async b=>{await api('/api/download',{quality:$('#q').value,...b});await poll();show('dl')};
$('#dlSel').onclick=()=>series&&dl({items:[...sel].map(k=>{const[s,e]=k.split('-');return{season:+s,ep:+e}})});
$('#dlAll').onclick=()=>series&&dl({all:true});
$('#zip').onclick=()=>series&&dl({all:true});
const fmt=b=>b>1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(1)+' MB';
const eta=j=>j.speed>0&&j.total?new Date((j.total-j.received)/j.speed*1000).toISOString().substr(14,5):'—';
async function poll(){const r=await api('/api/jobs');jobs=r.j.jobs;$('#cnt').textContent=jobs.filter(j=>j.status!=='done'&&j.status!=='canceled').length;
 $('#queue').innerHTML=jobs.length?jobs.map(j=>{const p=j.total?Math.floor(j.received/j.total*100):0;
  return `<div class="glass item"><b>${j.series} - الموسم ${j.season} - الحلقة ${String(j.ep).padStart(2,'0')} (${j.quality})</b> <span class="pill ${j.status=='done'?'ok':j.status=='failed'?'bad':'run'}">${ST[j.status]}</span><div class="prog"><i style="width:${p}%"></i></div>
  <div class="row"><span>${p}%</span><span>السرعة: ${j.speed?fmt(j.speed)+'/s':'—'}</span><span>${j.total?fmt(j.received)+' / '+fmt(j.total):'—'}</span><span>المتبقي: ${eta(j)}</span>${j.error?`<span class="err">${j.error}</span>`:''}
  <span class="acts">${j.status=='running'||j.status=='queued'?`<button data-a="pause" data-id="${j.id}">⏸ إيقاف</button>`:''}${j.status=='paused'?`<button data-a="resume" data-id="${j.id}">▶ استئناف</button>`:''}${j.status=='failed'||j.status=='canceled'?`<button data-a="retry" data-id="${j.id}">🔁 إعادة</button>`:''}${j.status!='done'&&j.status!='canceled'?`<button data-a="cancel" data-id="${j.id}">✖ إلغاء</button>`:''}</span></div></div>`}).join(''):'<div class="glass empty">مفيش تحميلات.</div>';
 document.querySelectorAll('#queue [data-a]').forEach(b=>b.onclick=async()=>{await api(`/api/jobs/${b.dataset.id}/${b.dataset.a}`,{});poll()});
 if(series){const mine=jobs.filter(j=>j.series===series.name),done=mine.filter(j=>j.status==='done');
  const z=$('#zipget');z.hidden=!done.length;z.href='/api/zip?series='+encodeURIComponent(series.name);z.textContent=`جاهز: نزّل ${done.length} حلقة في ZIP`;if($('#eps').classList.contains('on')||1)render()}}
setInterval(poll,1000);poll();
async function loadSettings(){const s=(await api('/api/settings')).j,f=$('#sf');f.saveDir.value=s.saveDir;f.concurrent.value=s.concurrent;f.quality.value=s.quality;f.maxSpeedMBps.value=s.maxSpeedMBps;f.keepHistory.checked=s.keepHistory;if(s.hosted){$('#dirl').hidden=true;const n=$('#hostnote');n.hidden=false;n.textContent=`الملفات مؤقتة على السيرفر وبتتمسح تلقائياً بعد ${s.ttlMinutes} دقيقة من اكتمالها. المستخدم: ${s.usedMB} MB من ${s.capMB} MB. نزّل الـ ZIP على موبايلك أول ما يخلص.`}}
loadSettings();
$('#demo').onclick=()=>{$('#url').value=location.origin+'/demo/series';analyze($('#url').value)};
$('#clear').onclick=async()=>{if(confirm('تمسح كل الحلقات المؤقتة؟')){await api('/api/clear',{});poll();loadSettings()}};
$('#sf').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
 await api('/api/settings',{saveDir:f.get('saveDir'),concurrent:+f.get('concurrent'),quality:f.get('quality'),maxSpeedMBps:+f.get('maxSpeedMBps'),keepHistory:!!f.get('keepHistory')});$('#saved').textContent=' ✓ تم الحفظ'};
{const q=new URLSearchParams(location.search);(async()=>{if(q.get('url'))await analyze(q.get('url'));if(q.get('autodl')){await dl({all:true})}if(q.get('tab'))show(q.get('tab'))})()}
