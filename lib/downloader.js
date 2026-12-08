const {safeFetch}=require('./net');const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ORD=['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر'];
const safe=s=>s.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim().slice(0,100)||'_';
const seasonName=n=>'الموسم '+(ORD[n-1]||n);
class Manager{
  constructor(settings){this.s=settings;this.jobs=new Map();this.hist=[];}
  relPath(j){return path.join(safe(j.series),seasonName(j.season),'الحلقة '+String(j.ep).padStart(2,'0')+'.'+j.ext)}
  add(o){ // dedupe by url; also by target path
    for(const j of this.jobs.values())if(j.url===o.url&&!['failed','canceled'].includes(j.status))return j;
    const j={id:crypto.randomBytes(5).toString('hex'),series:o.series,season:o.season,ep:o.ep,quality:o.quality,url:o.url,ext:o.ext||'mp4',
      status:'queued',received:0,total:0,speed:0,error:null,retries:0,ctl:null,created:Date.now()};
    j.rel=this.relPath(j);j.file=path.join(this.s.saveDir,j.rel);
    if(fs.existsSync(j.file)){j.status='done';j.received=j.total=fs.statSync(j.file).size}
    this.jobs.set(j.id,j);this.pump();return j}
  running(){return[...this.jobs.values()].filter(j=>j.status==='running').length}
  pump(){for(const j of this.jobs.values()){if(this.running()>=this.s.concurrent)break;if(j.status==='queued')this.run(j)}}
  pause(id){const j=this.jobs.get(id);if(!j)return;if(j.status==='running'){j.pausing=true;j.ctl&&j.ctl.abort()}else if(j.status==='queued')j.status='paused'}
  resume(id){const j=this.jobs.get(id);if(j&&j.status==='paused'){j.status='queued';this.pump()}}
  retry(id){const j=this.jobs.get(id);if(j&&['failed','canceled'].includes(j.status)){j.status='queued';j.error=null;j.retries=0;this.pump()}}
  cancel(id){const j=this.jobs.get(id);if(!j)return;if(j.status==='running'){j.canceling=true;j.ctl&&j.ctl.abort()}else if(j.status!=='done'){j.status='canceled';try{fs.unlinkSync(j.file+'.part')}catch{}}}
  async run(j){
    j.status='running';j.pausing=j.canceling=false;fs.mkdirSync(path.dirname(j.file),{recursive:true});
    const part=j.file+'.part';
    for(let attempt=0;attempt<=3;attempt++){
      try{
        let start=fs.existsSync(part)?fs.statSync(part).size:0;j.ctl=new AbortController();
        const r=await safeFetch(j.url,{headers:start?{Range:'bytes='+start+'-'}:{},signal:j.ctl.signal});
        if(r.status===416){fs.renameSync(part,j.file);j.status='done';break}
        if(!(r.status===200||r.status===206))throw new Error('HTTP '+r.status);
        if(r.status===200&&start){start=0;fs.writeFileSync(part,'')}
        const len=+r.headers.get('content-length')||0;j.total=len+start;j.received=start;
        const out=fs.createWriteStream(part,{flags:start?'a':'w'});let t0=Date.now(),b0=j.received;
        for await(const ch of r.body){
          if(!out.write(ch))await new Promise(x=>out.once('drain',x));j.received+=ch.length;
          const now=Date.now();if(now-t0>=700){j.speed=(j.received-b0)/((now-t0)/1000);t0=now;b0=j.received}
          const cap=this.s.maxSpeedMBps*1048576;if(cap>0){const need=ch.length/cap*1000;await new Promise(x=>setTimeout(x,need))}}
        await new Promise(x=>out.end(x));
        if(j.total&&j.received!==j.total)throw new Error('الحجم مش مطابق');
        fs.renameSync(part,j.file);j.status='done';j.speed=0;break
      }catch(e){
        j.speed=0;
        if(j.pausing){j.status='paused';break}
        if(j.canceling){j.status='canceled';try{fs.unlinkSync(part)}catch{};break}
        j.retries=attempt+1;
        if(attempt===3){j.status='failed';j.error=String(e.message||e);break}
        await new Promise(x=>setTimeout(x,800*(attempt+1)))}}
    j.finished=Date.now();j.ctl=null;if(j.status==='done'&&this.s.keepHistory)this.hist.push({series:j.series,rel:j.rel,size:j.received,at:new Date().toISOString()});
    this.pump()}
  list(){return[...this.jobs.values()].map(({ctl,...j})=>({...j,file:undefined}))}
}
module.exports={Manager,safe,seasonName};
