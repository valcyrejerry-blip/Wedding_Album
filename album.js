'use strict';
const el=id=>document.getElementById(id);
let password='', album=null, baseline=0, refreshing=false, signature='', viewerTicket=0;
let originalURL, retryAfter=0;
const thumbs=new Set();
const dateLabel=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const now=()=>album.now+performance.now()-baseline;
function duration(ms){
  const s=Math.max(0,Math.ceil(ms/1000));
  return Math.floor(s/86400)+'d '+[Math.floor(s/3600)%24,Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
async function api(action,options={}){
  const response=await fetch('api/album?action='+action,{...options,cache:'no-store',headers:{Authorization:'Bearer '+password,...options.headers}});
  if(!response.ok){const details=await response.json().catch(()=>({}));throw Error(details.error||'Could not reach the album server.');}
  return response;
}
function closePrint(){
  viewerTicket++;
  if(originalURL)URL.revokeObjectURL(originalURL);
  originalURL=null;el('original').removeAttribute('src');el('download').removeAttribute('href');el('download').hidden=true;
}
async function view(row){
  const ticket=++viewerTicket;
  el('viewer').showModal();el('author').textContent=row.name||'Wedding guest';el('message').textContent=row.wish;el('download').hidden=true;
  try{
    const image=await (await api('photo&id='+row.id)).blob();
    if(ticket!==viewerTicket)return;
    originalURL=URL.createObjectURL(image);el('original').src=originalURL;el('download').href=originalURL;
    el('download').download='Wedding-'+(row.name||'guest').replace(/[^\p{L}\p{N} -]/gu,'')+'-'+row.id.slice(0,8)+'.jpg';
    el('download').hidden=false;
  }catch(error){if(ticket===viewerTicket){el('viewer').close();el('notice').textContent=error.message;}}
}
const lazy=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting){
    lazy.unobserve(target);
    (async()=>{
      try{
        const blob=await (await api('thumb&id='+target.dataset.id)).blob();
        if(!target.isConnected)return;
        const url=URL.createObjectURL(blob);thumbs.add(url);target.src=url;
      }catch{if(target.isConnected)target.alt='Open to view photograph';}
    })();
  }
},{rootMargin:'120px'});
function renderPrints(){
  const key=JSON.stringify([album.open,album.prints.map(row=>row.id)]);
  if(key===signature)return;
  signature=key;lazy.disconnect();
  for(const url of thumbs)URL.revokeObjectURL(url);
  thumbs.clear();el('prints').replaceChildren();
  if(!album.open&&el('viewer').open)el('viewer').close();
  for(const [index,row] of album.prints.entries()){
    const card=document.createElement(album.open?'button':'div');card.className='print-card'+(album.open?'':' sealed');
    const img=new Image();img.alt='';img.src='data:image/jpeg;base64,'+row.preview;
    const label=document.createElement('b');label.textContent=album.open?(row.name||'Wedding guest'):'Sealed print '+String(index+1).padStart(2,'0');
    card.append(img,label);
    if(album.open){
      img.dataset.id=row.id;lazy.observe(img);card.onclick=()=>view(row);
      if(row.wish){const wish=document.createElement('em');wish.className='wish';wish.textContent=row.wish;card.append(wish);}
    }
    el('prints').append(card);
  }
}
async function refresh(){
  if(refreshing)return;
  refreshing=true;
  try{
    album=await (await api('album')).json();baseline=performance.now();
    el('login').hidden=true;el('password').value='';el('collection').hidden=false;el('tools').hidden=false;
    el('count').textContent=album.prints.length+' '+(album.prints.length===1?'photograph':'photographs');
    el('empty').hidden=album.prints.length>0;
    el('zipAll').hidden=!album.open || !album.prints.length;
    el('sealTitle').textContent=album.open?'The album is open':album.reveal?'Until the photographs unfold':'The album is sealed';
    el('revealDate').textContent=album.reveal?dateLabel(album.reveal):'Choose a reveal time in settings.';
    renderPrints();tick();el('notice').textContent='';
  }catch(error){el('notice').textContent=error instanceof SyntaxError?'Start the wedding album server to open this page.':error.message;}
  finally{refreshing=false;}
}
function tick(){
  if(!album)return;
  const t=now(),locked=album.editableAt>t;
  el('clock').textContent=album.reveal&&!album.open?duration(album.reveal-t):'';
  el('cool').textContent=locked?'You can change the reveal again in '+duration(album.editableAt-t)+'.':'Saving locks the reveal settings for one hour.';
  el('date').disabled=locked;el('save').disabled=locked;
  if(album.reveal&&!album.open&&t>=album.reveal && performance.now()>retryAfter&&!refreshing){retryAfter=performance.now()+3000;void refresh();}
}
el('login').onsubmit=e=>{e.preventDefault();password=el('password').value;void refresh();};
el('settings').onclick=()=>{
  const value=new Date(album.reveal||Date.now()+86400000);
  el('date').value=new Date(value-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
  el('zone').textContent='Local time · '+Intl.DateTimeFormat().resolvedOptions().timeZone;
  el('scheduleError').textContent='';el('preferences').showModal();
};
el('schedule').onsubmit=async e=>{
  e.preventDefault();el('save').disabled=true;
  try{
    await api('schedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reveal:new Date(el('date').value).getTime()})});
    el('preferences').close();await refresh();
  }catch(error){el('scheduleError').textContent=error.message;await refresh();}
};
function wishes(){document.body.classList.toggle('hide-wishes',el('hide').checked);}
try{el('hide').checked=localStorage.getItem('astra-hide-wishes')==='yes';}catch{}
wishes();
el('hide').onchange=()=>{wishes();try{localStorage.setItem('astra-hide-wishes',el('hide').checked?'yes':'no');}catch{}};
for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>btn.closest('dialog').close();
el('viewer').addEventListener('close',closePrint);
el('guestURL').value=new URL('index.html',location.href).href;
function drawQR(){
  const canvas=el('code');
  try{
    const url=new URL(el('guestURL').value);
    if(!/^https?:$/.test(url.protocol))throw Error();
    const qr=new WeddingQR(-1,0);qr.addData(url.href);qr.make();
    const n=qr.getModuleCount(), unit=12;
    canvas.width=canvas.height=(n+8)*unit;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#211f1d';
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*unit,(y+4)*unit,unit,unit);
    canvas.hidden=false;el('downloadQR').disabled=false;
    el('qrNote').textContent=['localhost','127.0.0.1','[::1]'].includes(url.hostname)?'Enter the published guest URL before printing. This address opens only on this computer.':'';
  }catch{canvas.hidden=true;el('downloadQR').disabled=true;el('qrNote').textContent='Enter a valid guest invitation URL.';}
}
el('share').onclick=()=>{drawQR();el('qr').showModal();};el('guestURL').oninput=drawQR;
el('downloadQR').onclick=()=>{const a=document.createElement('a');a.href=el('code').toDataURL('image/png');a.download='Doiblila-and-Richard-guest-QR.png';a.click();};
setInterval(tick,250);
setInterval(()=>{if(album&&!document.hidden)void refresh();},15000);
document.addEventListener('visibilitychange',()=>{if(album&&!document.hidden)void refresh();});
el('zipAll').onclick=async()=>{
  const button=el('zipAll'), status=el('zipStatus');
  button.disabled=true;
  const filename='Doiblila-and-Richard-wedding-photos.zip';
  let stream;
  try{
    if(window.showSaveFilePicker){
      const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'Photo archive',accept:{'application/zip':['.zip']}}]});
      stream=await handle.createWritable();
    }
    const snapshot=await (await api('album')).json();
    if(!snapshot.open||!snapshot.prints.length)throw Error('The album must be open and contain photos.');
    const parts=[];
    await writePhotoArchive(snapshot.prints,
      async row=>(await api('photo&id='+row.id)).arrayBuffer(),
      part=>stream?stream.write(part):parts.push(part),
      (index,count)=>{status.textContent='Preparing photo '+index+' of '+count+'…';});
    if(stream){await stream.close();stream=null;}
    else{
      const url=URL.createObjectURL(new Blob(parts,{type:'application/zip'}));
      const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    status.textContent='Prepared '+snapshot.prints.length+' photos for download.';
  }catch(error){
    if(stream)await stream.abort().catch(()=>{});
    status.textContent=error.name==='AbortError'?'Download cancelled.':'Download interrupted. '+error.message+' You can retry.';
  }finally{button.disabled=false;}
};

