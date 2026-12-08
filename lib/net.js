// SSRF guard + redirect-safe fetch. Hosted mode blocks private/internal addresses.
const dns=require('dns').promises,net=require('net');
const ALLOW_PRIVATE=process.env.ALLOW_PRIVATE==='1';
function isPrivate(ip){if(net.isIPv6(ip)){const l=ip.toLowerCase();return l==='::1'||l.startsWith('fc')||l.startsWith('fd')||l.startsWith('fe80')||l.startsWith('::ffff:')&&isPrivate(l.slice(7))}
  const p=ip.split('.').map(Number);return p[0]===10||p[0]===127||p[0]===0||(p[0]===169&&p[1]===254)||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)||(p[0]===100&&p[1]>=64&&p[1]<=127)}
async function guard(url){const u=new URL(url);if(!/^https?:$/.test(u.protocol))throw Object.assign(new Error('bad protocol'),{code:'bad_url'});
  if(ALLOW_PRIVATE)return;const h=u.hostname.replace(/^\[|\]$/g,'');
  const ips=net.isIP(h)?[h]:(await dns.lookup(h,{all:true})).map(a=>a.address);
  if(!ips.length||ips.some(isPrivate))throw Object.assign(new Error('blocked address'),{code:'blocked'})}
async function safeFetch(url,opts={},hops=0){await guard(url);
  const r=await fetch(url,{...opts,redirect:'manual'});
  if(r.status>=300&&r.status<400&&r.headers.get('location')){if(hops>=4)throw new Error('too many redirects');
    try{await r.body?.cancel()}catch{};return safeFetch(new URL(r.headers.get('location'),url).href,opts,hops+1)}
  return r}
module.exports={safeFetch,guard};
