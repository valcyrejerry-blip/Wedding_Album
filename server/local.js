const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const album=require('../api/album');
if (!process.env.COUPLE_PASSWORD) {
  process.env.COUPLE_PASSWORD=randomBytes(12).toString('hex');
  console.log('Couple password for this session:',process.env.COUPLE_PASSWORD);
}
const root=path.join(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/album') return album(req,res);
  const name=url.pathname.slice(1)||'index.html';
  if(!/^(?:(?:index|camera|couple|album)\.html|(?:camera|script|album)\.js|(?:camera|style|album)\.css|assets\/[\w./-]+)$/.test(name)||name.includes('..')) {res.writeHead(404);res.end();return;}
  fs.readFile(path.join(root,name),(err,bytes)=>{
    res.writeHead(err?404:200,{'Content-Type':types[path.extname(name)]||'application/octet-stream'});
    res.end(err?'Page unavailable':bytes);
  });
}).listen(process.env.PORT||3000,()=>console.log('Couple entrance: http://localhost:'+(process.env.PORT||3000)+'/couple.html'));
