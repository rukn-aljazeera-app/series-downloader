// Series Downloader v0.2 - no external deps. Run: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const {analyze,SourceError}=require('./lib/sources'),{Manager,safe}=require('./lib/downloader'),{plan,writeZip}=require('./lib/zip');
const crypto=require('crypto');
const PORT=process.env.PORT||3000,HOST=process.env.HOST||'127.0.0.1',PUB=path.join(__dirname,'public');
const CFG=path.join(__dirname,'settings.json');
const settings={saveDir:path.join(__dirname,'downloads'),concurrent:3,quality:'1080p',maxSpeedMBps:0,keepHistory:true};
try{Object.assign(settings,JSON.parse(fs.readFileSync(CFG,'utf8')))}catch{}
const HOSTED=process.env.HOSTED==='1',PASSWORD=process.env.APP_PASSWORD||'';
const TTL_MIN=+process.env.TTL_MINUTES||60,CAP_MB=+process.env.CAP_MB||1500;
if(HOSTED){settings.saveDir=path.join(os.tmpdir(),'sd-data');settings.keepHistory=false}
const SECRET=crypto.randomBytes(32),sign=v=>crypto.createHmac('sha256',SECRET).update(v).digest('hex');
const fails=new Map();
const authed=req=>{if(!HOSTED)return true;const m=(req.headers.cookie||'').match(/sd=(\d+)\.([0-9a-f]{64})/);return !!m&&Date.now()-m[1]<7*864e5&&crypto.timingSafeEqual(Buffer.from(m[2]),Buffer.from(sign(m[1])))};
const mgr=new Manager(settings);
function dirSize(d){let t=0;try{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);t+=e.isDirectory()?dirSize(p):fs.statSync(p).size}}catch{}return t}
function cleanup(force){const now=Date.now();
  for(const [id,j] of mgr.jobs){if(['done','failed','canceled'].includes(j.status)&&(force||now-(j.finished||j.created)>TTL_MIN*60000)){try{fs.rmSync(path.join(settings.saveDir,j.rel),{force:true});fs.rmSync(path.join(settings.saveDir,j.rel+'.part'),{force:true})}catch{};mgr.jobs.delete(id)}}
  (function prune(d){try{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()){prune(p);if(!fs.readdirSync(p).length)fs.rmdirSync(p)}}}catch{}})(settings.saveDir)}
if(HOSTED)setInterval(()=>cleanup(false),60000).unref();
const LOGIN=`<!doctype html><html lang=ar dir=rtl><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Series Downloader</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0e1a;color:#fff;font-family:Tahoma,sans-serif}form{box-sizing:border-box;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(18px);border-radius:20px;padding:28px;width:min(92vw,360px);display:grid;gap:14px}input,button{font:inherit;font-size:16px;padding:14px;border-radius:12px;border:1px solid #556;background:#0006;color:#fff}button{background:linear-gradient(135deg,#7c5cff,#3ec6e0);border:0;font-weight:700}.e{color:#fca5a5;min-height:20px}</style><form method=post action=/login><h2 style="margin:0;font-size:20px;text-align:center">Series Downloader</h2><input type=password name=password placeholder="كلمة السر" autofocus required><div class=e>__E__</div><button>دخول</button></form>`;let current=null;
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript'};
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch{r({})}})});
function pick(opts,q){const order=['2160p','1440p','1080p','720p','480p','360p','unknown'];
  const ex=opts.find(o=>o.quality===q);if(ex)return ex;
  const want=order.indexOf(q);return [...opts].sort((a,b)=>Math.abs(order.indexOf(a.quality)-want)-Math.abs(order.indexOf(b.quality)-want))[0]}
http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://x'),p=u.pathname;
  if(HOSTED&&!PASSWORD){res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Locked: APP_PASSWORD is not set.')}
  if(p==='/api/health')return send(res,200,{ok:true,version:'0.3'});
  if(p.startsWith('/demo/'))return demo(req,res,p);
  if(p==='/login'&&req.method==='POST'){const ip=req.headers['x-forwarded-for']||req.socket.remoteAddress,f=fails.get(ip)||{n:0,t:0};
    if(f.n>=5&&Date.now()-f.t<15*60000){res.writeHead(429,{'Content-Type':'text/html; charset=utf-8'});return res.end(LOGIN.replace('__E__','محاولات كتير. جرّب بعد ١٥ دقيقة.'))}
    let b='';req.on('data',d=>b+=d);await new Promise(r=>req.on('end',r));const pw=new URLSearchParams(b).get('password')||'';
    const a=crypto.createHash('sha256').update(pw).digest(),c=crypto.createHash('sha256').update(PASSWORD).digest();
    if(crypto.timingSafeEqual(a,c)){fails.delete(ip);const t=Date.now()+'';res.writeHead(302,{Location:'/','Set-Cookie':`sd=${t}.${sign(t)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`});return res.end()}
    fails.set(ip,{n:f.n+1,t:Date.now()});res.writeHead(401,{'Content-Type':'text/html; charset=utf-8'});return res.end(LOGIN.replace('__E__','كلمة السر غلط'))}
  if(!authed(req)){if(p.startsWith('/api/')||req.method!=='GET')return send(res,401,{error:'auth',message:'سجّل دخول الأول'});res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(LOGIN.replace('__E__',''))}
  if(p==='/api/clear'&&req.method==='POST'){cleanup(true);return send(res,200,{ok:true})}
  if(p==='/api/settings'){if(req.method==='POST'){const b=await body(req);
     if(b.saveDir&&!HOSTED)settings.saveDir=path.resolve(String(b.saveDir));
     if(b.concurrent)settings.concurrent=Math.min(10,Math.max(1,+b.concurrent|0));
     if(['2160p','1080p','720p','480p'].includes(b.quality))settings.quality=b.quality;
     if(b.maxSpeedMBps!=null)settings.maxSpeedMBps=Math.max(0,+b.maxSpeedMBps||0);
     if(b.keepHistory!=null)settings.keepHistory=!!b.keepHistory;
     if(!HOSTED)fs.writeFileSync(CFG,JSON.stringify(settings,null,1));mgr.pump()}
    return send(res,200,{...settings,hosted:HOSTED,ttlMinutes:TTL_MIN,capMB:CAP_MB,usedMB:Math.round(dirSize(settings.saveDir)/1048576)})}
  if(p==='/api/analyze'&&req.method==='POST'){const{url}=await body(req);
    try{current=await analyze(String(url||''));current.url=url;return send(res,200,current)}
    catch(e){if(e instanceof SourceError)return send(res,422,{error:e.code,message:e.message});
      if(e.code==='blocked')return send(res,422,{error:'blocked',message:'العنوان ده داخلي أو غير مسموح بيه.'});
      return send(res,502,{error:'fetch_failed',message:'مقدرتش أفتح الرابط: '+(e.cause&&e.cause.code||e.message)})}}
  if(p==='/api/download'&&req.method==='POST'){ // {items:[{season,ep}]|all:true, quality}
    if(HOSTED&&dirSize(settings.saveDir)>CAP_MB*1048576)return send(res,507,{error:'cap',message:'المساحة المؤقتة على السيرفر امتلأت. نزّل اللي خلص أو دوس مسح الكل.'});
    if(!current)return send(res,400,{error:'no_series',message:'حلّل رابط الأول'});
    const b=await body(req),q=b.quality||settings.quality,added=[];
    for(const s of current.seasons)for(const e of s.eps){
      if(!b.all&&!(b.items||[]).some(i=>i.season===s.n&&i.ep===e.ep))continue;
      const o=pick(e.options,q);added.push(mgr.add({series:current.name,season:s.n,ep:e.ep,quality:o.quality,url:o.url,ext:o.ext}).id)}
    return send(res,200,{added})}
  if(p==='/api/jobs')return send(res,200,{jobs:mgr.list(),history:mgr.hist});
  let m=p.match(/^\/api\/jobs\/(\w+)\/(pause|resume|retry|cancel)$/);
  if(m&&req.method==='POST'){mgr[m[2]](m[1]);return send(res,200,{ok:true})}
  if(p==='/api/zip'){ // ?series=name : zip every finished episode of that series
    const name=u.searchParams.get('series')||(current&&current.name);
    const done=mgr.list().filter(j=>j.series===name&&j.status==='done');
    if(!done.length)return send(res,409,{error:'nothing',message:'مفيش حلقات مكتملة لتجميعها'});
    const pl=await plan(done.map(j=>({name:j.rel.split(path.sep).join('/'),file:path.join(settings.saveDir,j.rel)})));
    const fn=encodeURIComponent(safe(name)+'.zip');
    res.writeHead(200,{'Content-Type':'application/zip','Content-Length':pl.total,'Content-Disposition':`attachment; filename*=UTF-8''${fn}`});
    await writeZip(pl,res);return}
  const f=path.join(PUB,p==='/'?'index.html':p);
  if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(res,404,{error:'not_found'});
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
}catch(e){if(res.headersSent){res.destroy();return}send(res,500,{error:'server',message:String(e.message)})}}).listen(PORT,HOST,()=>console.log('Series Downloader: http://'+(HOST==='0.0.0.0'?'localhost':HOST)+':'+PORT));

function demo(req,res,p){ // public self-test source: tiny random files, served with Range support
  const mk=n=>crypto.createHash('sha256').update('demo'+n).digest().toString('hex').repeat(n);
  const names=[];for(const s of [1,2])for(let e=1;e<=2;e++)for(const q of ['720p','1080p'])names.push(`Demo.S0${s}E0${e}.${q}.mp4`);
  if(p==='/demo/series'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<title>مسلسل تجريبي (ملفات عشوائية)</title>'+names.map(n=>`<a href="/demo/f/${n}">${n}</a>`).join(''))}
  const m=p.match(/^\/demo\/f\/(.+)$/);if(!m||!names.includes(m[1])){res.writeHead(404);return res.end()}
  const b=Buffer.from(mk(m[1].includes('1080p')?30000:15000)),rg=(req.headers.range||'').match(/bytes=(\d+)-/),s=rg?+rg[1]:0;
  const h={'Accept-Ranges':'bytes','Content-Length':b.length-s};if(rg)h['Content-Range']=`bytes ${s}-${b.length-1}/${b.length}`;
  res.writeHead(rg?206:200,h);res.end(b.subarray(s))}
