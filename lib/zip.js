// Streaming ZIP (store, UTF-8 names, known total length so phones get a progress bar). Files < 4GB each.
const fs=require('fs'),zlib=require('zlib');
async function crcOf(f){let c=0;for await(const ch of fs.createReadStream(f))c=zlib.crc32(ch,c);return c>>>0}
async function plan(entries){const out=[];let off=0;
  for(const e of entries){const size=fs.statSync(e.file).size;if(size>0xFFFFFFFE)throw new Error('file too large for zip32');
    const name=Buffer.from(e.name,'utf8');out.push({...e,size,name,crc:await crcOf(e.file),pos:off});off+=30+name.length+size}
  const cdSize=out.reduce((a,c)=>a+46+c.name.length,0);return{items:out,cdStart:off,total:off+cdSize+22}}
async function writeZip(pl,w){let off=0;
  const write=b=>new Promise((r,j)=>{off+=b.length;w.write(b,e=>e?j(e):r())});
  for(const c of pl.items){const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x0800,6);h.writeUInt16LE(0x21,12);
    h.writeUInt32LE(c.crc,14);h.writeUInt32LE(c.size,18);h.writeUInt32LE(c.size,22);h.writeUInt16LE(c.name.length,26);
    await write(h);await write(c.name);for await(const ch of fs.createReadStream(c.file))await write(ch)}
  for(const c of pl.items){const h=Buffer.alloc(46);h.writeUInt32LE(0x02014b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(20,6);h.writeUInt16LE(0x0800,8);h.writeUInt16LE(0x21,14);
    h.writeUInt32LE(c.crc,16);h.writeUInt32LE(c.size,20);h.writeUInt32LE(c.size,24);h.writeUInt16LE(c.name.length,28);h.writeUInt32LE(c.pos,42);await write(h);await write(c.name)}
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(pl.items.length,8);end.writeUInt16LE(pl.items.length,10);end.writeUInt32LE(off-pl.cdStart,12);end.writeUInt32LE(pl.cdStart,16);
  await write(end);await new Promise(r=>w.end(r))}
module.exports={plan,writeZip};
