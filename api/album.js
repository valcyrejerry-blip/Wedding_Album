const {createHash,timingSafeEqual} = require('node:crypto');
let storage;
function openStore(){
  if(process.env.SUPABASE_URL || process.env.SUPABASE_SECRET_KEY || process.env.VERCEL) {
    if(!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) throw Error('Configure Supabase');
    return require('../server/supabase')();
  }
  return require('../server/sqlite')();
}
const digest = value => createHash('sha256').update(value).digest();
function json(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json'});
  res.end(JSON.stringify(data));
}
async function body(req) {
  if (req.body) return typeof req.body==='string' ? JSON.parse(req.body) : req.body;
  const chunks=[]; let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>4100000) throw Error('Request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
module.exports = async function album(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const url=new URL(req.url,'http://localhost');
  const action=url.searchParams.get('action') || 'album';
  const method=req.method;
  try {
    if (action!=='submit' || method!=='POST') {
      const pass=process.env.COUPLE_PASSWORD;
      if (!pass) return json(res,503,{error:'Set the couple password on the server first.'});
      if (!timingSafeEqual(digest(req.headers.authorization || ''),digest('Bearer '+pass))) return json(res,401,{error:'Enter the couple password.'});
    }
    storage ||= openStore();
    if(action==='submit' && method==='POST') {
      let data;
      try { data=await body(req); } catch { return json(res,400,{error:'Invalid upload.'}); }
      if(!data || !/^[0-9a-f]{48}$/.test(data.key) || !Number.isInteger(data.slot) || data.slot<1 || data.slot>7) return json(res,400,{error:'Invalid guest frame.'});
      const id=digest(data.key+'-'+data.slot).toString('hex');
      if(data.removed===true) {
        await storage.remove(id);
      } else {
        if(typeof data.photo!=='string'|| data.photo.length>3800000 || !data.photo.startsWith('/9j/') || typeof data.thumb!=='string'|| !data.thumb.startsWith('/9j/') || data.thumb.length>90000 || typeof data.preview!=='string'|| !data.preview.startsWith('/9j/') || data.preview.length>1500 || typeof data.name!=='string'|| data.name.length>80 || typeof data.wish!=='string'||data.wish.length>500) return json(res,400,{error:'Invalid photograph.'});
        await storage.save(id,data);
      }
      return json(res,200,{saved:true});
    }
    const now=Date.now();
    if(action==='schedule' && method==='POST') {
      let data;
      try { data=await body(req); } catch { return json(res,400,{error:'Invalid date.'}); }
      const reveal=data?.reveal;
      if(!Number.isSafeInteger(reveal)||reveal<=now ||reveal>8640000000000000) return json(res,400,{error:'Choose a future date and time.'});
      const saved=await storage.schedule(reveal,now);
      return json(res,saved?200:409,saved?{saved:true}:{error:'An hour must pass between reveal changes.'});
    }
    if(method!=='GET') return json(res,405,{error:'Unsupported method.'});
    const setting=await storage.setting();
    const open=setting.reveal!==null && now>=setting.reveal;
    if(action==='photo' || action==='thumb') {
      if(!open) return json(res,423,{error:'The album is sealed.'});
      const id=url.searchParams.get('id');
      if(!/^[0-9a-f]{64}$/.test(id))return json(res,404,{error:'Photo unavailable.'});
      const image=await storage.image(id,action);
      if(!image)return json(res,404,{error:'Photo unavailable.'});
      const latest=await storage.setting();
      if(latest.reveal===null || latest.reveal>Date.now())return json(res,423,{error:'The album is sealed.'});
      res.writeHead(200,{'Content-Type':'image/jpeg'});res.end(image);return;
    }
    if(action!=='album') return json(res,404,{error:'Unknown request.'});
    const rows=await storage.list(open);
    const latest=await storage.setting();
    if(open && (latest.reveal===null || latest.reveal>Date.now())) {
      return json(res,200,{now:Date.now(),reveal:latest.reveal,editableAt:latest.changed+3600000,open:false,prints:rows.map(({id,preview})=>({id,preview}))});
    }
    return json(res,200,{now,reveal:setting.reveal,editableAt:setting.changed+3600000,open,prints:rows});
  } catch(error) {
    console.error('Album request failed:',{
      name:error&&error.name||typeof error,
      code:error&&error.code,
      statusCode:error&&error.statusCode
    });
    json(res,503,{error:'The wedding album is temporarily unavailable.'});
  }
};


