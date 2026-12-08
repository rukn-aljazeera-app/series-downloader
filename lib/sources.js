// Source plugins. Each plugin: {id,name,matches(url),analyze(url,fetchPage)}.
// Rules: only open pages, no login/CAPTCHA/Cloudflare/DRM bypass. Protected pages => error 'protected'.
const VIDEO=/\.(mp4|mkv|webm|m4v)(\?|#|$)/i;
const {safeFetch}=require('./net');
class SourceError extends Error{constructor(code,msg){super(msg);this.code=code}}
function absolute(h,base){try{return new URL(h,base).href}catch{return null}}
const decode=s=>s.replace(/&amp;/g,'&').replace(/&#0?39;/g,"'").replace(/&quot;/g,'"');
function parseEp(name){
  let m=name.match(/s(\d{1,2})[\s._-]*e(\d{1,3})/i);if(m)return{season:+m[1],ep:+m[2]};
  m=name.match(/(\d{1,2})x(\d{2,3})/i);if(m)return{season:+m[1],ep:+m[2]};
  m=name.match(/(?:ep|episode|e|الحلقة)[\s._-]*(\d{1,3})/i);if(m)return{season:1,ep:+m[1]};
  m=name.match(/(\d{1,3})(?=\D*$)/);return m?{season:1,ep:+m[1]}:null}
// Plugin 1: open pages that list direct video-file links (same page, no JS needed).
const openLinks={id:'open-links',name:'روابط ملفات فيديو مباشرة في الصفحة',
 matches:()=>true,
 async analyze(url,page){
  const html=page.html,files=[];
  const re=/(?:href|src)=["']([^"']+)["']/gi;let m;
  while((m=re.exec(html))){const u=absolute(decode(m[1]),url);if(u&&VIDEO.test(u))files.push(u)}
  const uniq=[...new Set(files)];
  if(!uniq.length)throw new SourceError('no_links','مفيش روابط ملفات فيديو مباشرة ومفتوحة في الصفحة دي، فمش مدعومة.');
  const title=(html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)||html.match(/<title[^>]*>([^<]+)/i)||[,'مسلسل'])[1];
  const img=(html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)||[])[1];
  const eps=new Map();
  for(const u of uniq){const fn=decodeURIComponent(new URL(u).pathname.split('/').pop());
   const pe=parseEp(fn);if(!pe)continue;const q=(fn.match(/(2160|1440|1080|720|480|360)p/i)||[])[1];
   const key=pe.season+'-'+pe.ep;if(!eps.has(key))eps.set(key,{season:pe.season,ep:pe.ep,title:'الحلقة '+String(pe.ep).padStart(2,'0'),options:[]});
   eps.get(key).options.push({quality:q?q+'p':'unknown',url:u,ext:(fn.match(/\.(\w+)$/)||[,'mp4'])[1].toLowerCase()})}
  if(!eps.size)throw new SourceError('no_episodes','لقيت ملفات فيديو بس مقدرتش أحدد أرقام الحلقات منها.');
  const seasons=[...new Set([...eps.values()].map(e=>e.season))].sort((a,b)=>a-b).map(n=>({n,eps:[...eps.values()].filter(e=>e.season===n).sort((a,b)=>a.ep-b.ep)}));
  return{plugin:'open-links',name:decode(title).trim().slice(0,120),image:img?absolute(img,url):null,seasons}}};
const plugins=[openLinks];
async function fetchPage(url){
  const u=new URL(url);if(!/^https?:$/.test(u.protocol))throw new SourceError('bad_url','الرابط لازم يبدأ بـ http أو https');
  // robots.txt respect
  try{const r=await safeFetch(u.origin+'/robots.txt',{signal:AbortSignal.timeout(8000)});if(r.ok){const t=await r.text();let ua=false;
   for(const l of t.split('\n')){const s=l.trim();if(/^user-agent:\s*\*/i.test(s))ua=true;else if(/^user-agent:/i.test(s))ua=false;
    else if(ua&&/^disallow:/i.test(s)){const p=s.slice(9).trim();if(p&&u.pathname.startsWith(p))throw new SourceError('robots','الموقع بيمنع الأدوات الآلية من الصفحة دي (robots.txt)، فمش هكمل.')}}}}catch(e){if(e instanceof SourceError)throw e}
  const r=await safeFetch(u.href,{headers:{'User-Agent':'SeriesDownloader/0.2 (+personal use)'},signal:AbortSignal.timeout(15000)});
  const html=await r.text();
  const protectedPage=r.status===403||r.status===429||r.status===503||r.headers.get('cf-mitigated')||/Just a moment|cf-chl|challenge-platform|captcha/i.test(html.slice(0,6000));
  if(protectedPage)throw new SourceError('protected','الصفحة دي محمية (تحقق/Cloudflare/حظر). البرنامج مش بيتخطى الحماية، فالمصدر ده مش مدعوم.');
  if(!r.ok)throw new SourceError('http','الصفحة رجّعت خطأ '+r.status);
  if(/type=["']password["']/i.test(html))throw new SourceError('login','الصفحة محتاجة تسجيل دخول، ومش هتخطاه.');
  return{html,status:r.status}}
async function analyze(url){const page=await fetchPage(url);let last;
  for(const p of plugins){try{return await p.analyze(url,page)}catch(e){last=e}}throw last}
module.exports={analyze,SourceError,parseEp,plugins};
