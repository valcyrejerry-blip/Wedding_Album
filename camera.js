'use strict';

const find = selector => document.querySelector(selector);
const video = find('video');
const proof = find('#proof');
const controls = find('#controls');
const picker = find('#picker');
const total = 7;
let guest;
let photos = new Map();
let db, stream, draft, proofURL, selected;
let facing = 'environment';
let state = 'loading';
let operation = 0;
let canShoot = false;
const number = value => String(value).padStart(2, '0');
const nextSlot = () => Array.from({length:total}, (_,i) => i+1).find(i => !photos.has(i));
const say = message => { find('#status').textContent = message; };

function connect() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('astra-wedding-memories',2);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore('photos');
      request.result.createObjectStore('guest');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(mode, work, table = 'photos') {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(table,mode);
    const request = work(tx.objectStore(table));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

async function loadPhotos() {
  const loaded = new Map();
  await transaction('readonly', store => {
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (row) { loaded.set(row.key,row.value); row.continue(); }
    };
    return cursor;
  });
  photos = loaded;
}

function stopCamera() {
  operation++;
  if (stream) stream.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  stream = null;
  canShoot = false;
}

function clearProof() {
  proof.removeAttribute('src');
  if (proofURL) URL.revokeObjectURL(proofURL);
  proofURL = null;
  draft = null;
  selected = null;
}

function showProof(blob) {
  proofURL = URL.createObjectURL(blob);
  proof.src = proofURL;
}

function button(label, action, primary=false, disabled=false) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = primary ? 'action primary' : 'text-action';
  element.textContent = label;
  element.disabled = disabled;
  element.onclick = action;
  controls.append(element);
}

function download() {
  const a = document.createElement('a');
  a.href = proofURL;
  a.download = 'Doiblila-and-Richard-' + number(selected || nextSlot() || total) + '.jpg';
  document.body.append(a);
  a.click();
  a.remove();
}

const photoBlob = record => record instanceof Blob ? record : record?.blob;
const thumbURLs = new Map();
function renderAlbum() {
  for (const [slot,entry] of thumbURLs) {
    if (photoBlob(photos.get(slot)) !== entry.blob) {
      URL.revokeObjectURL(entry.url);
      thumbURLs.delete(slot);
    }
  }
  const album = find('#album');
  album.replaceChildren();
  for (let slot=1;slot<=total;slot++) {
    const record = photos.get(slot);
    const blob = photoBlob(record);
    const li = document.createElement('li');
    const item = document.createElement(blob ? 'button' : 'span');
    item.className = 'slot';
    if (blob) {
      if (!thumbURLs.has(slot)) thumbURLs.set(slot,{blob,url:URL.createObjectURL(blob)});
      const img = new Image();
      img.alt = '';
      img.src = thumbURLs.get(slot).url;
      const label = document.createElement('small');
      label.textContent = number(slot);
      item.append(img,label);
      item.setAttribute('aria-label','Review photo '+slot);
      item.disabled = ['draft','busy','remove'].includes(state);
      item.onclick = async () => {
        stopCamera(); clearProof(); selected = slot;
        showProof(blob); state = 'busy'; say(''); render();
        try {
          await transaction('readwrite', store => {
            const read = store.get(slot);
            read.onsuccess = () => {
              const row = read.result;
              if (!photoBlob(row)) return;
              const updated = row instanceof Blob ? {blob:row} : row;
              updated.viewers = [...new Set([...(updated.viewers || []), guest.name])];
              store.put(updated, slot);
            };
            return read;
          });
          await loadPhotos();
          if (!photoBlob(photos.get(slot))) { ready('This photo was removed.'); return; }
        } catch { say('Could not record this view.'); }
        state = 'saved'; render();
        find('.print').scrollIntoView({block:'nearest'});
        controls.firstElementChild.focus({preventScroll:true});
      };
    } else {
      item.textContent = record ? 'Removed' : number(slot);
      item.setAttribute('aria-label',(record ? 'Removed frame ' : 'Empty frame ')+slot);
    }
    li.append(item);
    album.append(li);
  }
}

function ready(message='') {
  stopCamera(); clearProof(); state = 'idle'; say(message); render();
}

function render() {
  const full = photos.size >= total;
  find('#remaining').textContent = (total - photos.size) + ' of 7 shots remaining';
  const row = photos.get(selected);
  const credit = find('#credit');
  credit.hidden = state !== 'saved' && state !== 'remove';
  credit.textContent = !credit.hidden && row ? [
    row.name ? 'Photographed by ' + row.name : 'Earlier wedding photo',
    row.wish, row.viewers?.length ? 'Viewed by ' + row.viewers.join(', ') : ''
  ].filter(Boolean).join('\n') : '';
  const showingProof = Boolean(proofURL);
  video.hidden = state !== 'live';
  proof.hidden = !showingProof;
  find('#idle').hidden = !video.hidden || showingProof;
  find('#frameLabel').textContent = selected ? 'Memory ' + number(selected) :
    full ? 'Seven of seven' : 'Frame ' + number(nextSlot()) + ' / 07';
  const messages = {loading:'Opening your album…', opening:'Waiting for the camera…', busy:'Preparing your photograph…'};
  find('#prompt').textContent = messages[state] || (full ? 'Your seven memories are complete.' :
    'Open the camera to frame your ' + (photos.size ? 'next' : 'first') + ' shot.');
  controls.replaceChildren();
  if (state === 'idle' && !full) {
    if (window.isSecureContext && navigator.mediaDevices?.getUserMedia) {
      button('Open camera',openCamera,true);
      button('Use phone camera',() => find('#nativeCamera').click());
    } else {
      button('Open phone camera',() => find('#nativeCamera').click(),true);
    }
    button('Choose a photo',() => picker.click());
  } else if (state === 'opening') {
    button('Cancel',() => ready());
    button('Choose a photo',() => { ready(); picker.click(); });
  } else if (state === 'live') {
    button('Take photo',takePhoto,true,!canShoot);
    button('Flip camera',() => { facing = facing === 'environment' ? 'user' : 'environment'; openCamera(); });
    button('Close camera',() => ready());
  } else if (state === 'draft') {
    button('Keep photo',keepPhoto,true);
    button('Retake',() => ready('Open the camera or choose another photo.'));
    button('Discard',() => ready());
  } else if (state === 'saved') {
    button('Download photo',download,true);
    if (!row?.slot) button('Share with the couple',shareEarlierPhoto);
    button('Back to album',() => ready());
    button('Remove',() => { state = 'remove'; say('Remove this photo? Its shot will still count.'); render(); });
  } else if (state === 'remove') {
    button('Keep it',() => { state='saved'; say(''); render(); },true);
    button('Remove photo',removePhoto);
  } else if (state === 'idle' && full) {
    controls.textContent = 'Select a print below to view or download it.';
  }
  renderAlbum();
}

async function openCamera() {
  stopCamera();
  const ticket = operation;
  state = 'opening'; say(''); render();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable');
    const media = await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1440}},audio:false
    });
    if (ticket !== operation) { media.getTracks().forEach(track => track.stop()); return; }
    stream = media;
    media.getVideoTracks()[0].onended = () => { if (ticket === operation) ready('Camera disconnected. Reopen it or choose a photo.'); };
    video.srcObject = media;
    video.hidden = false;
    await video.play();
    if (ticket !== operation) return;
    state = 'live'; canShoot = video.readyState >= 2;
    render();
  } catch (error) {
    if (ticket !== operation) return;
    ready(error.name === 'NotAllowedError' ? 'Camera access is off. Allow it in your browser settings, or tap Use phone camera.' :
      'Live preview could not start. Tap Use phone camera or choose a photo.');
  }
}
video.addEventListener('loadeddata',() => { if (state === 'live') { canShoot = true; render(); } });

function makeJPEG(image,width,height) {
  const scale = Math.min(1,1920/Math.max(width,height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.round(width*scale));
  canvas.height = Math.max(1,Math.round(height*scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Encoding failed')),'image/jpeg',.9));
}

function review(blob) {
  draft = blob; showProof(blob); state = 'draft'; say('Review your photo before keeping it.'); render();
  controls.firstElementChild.focus({preventScroll:true});
}

async function takePhoto() {
  if (state !== 'live' || !video.videoWidth) return;
  const ticket = operation;
  try {
    // Draw the live frame before releasing the camera.
    const image = makeJPEG(video,video.videoWidth,video.videoHeight);
    state = 'busy'; render();
    const blob = await image;
    if (ticket !== operation) return;
    stopCamera(); review(blob);
  } catch { if (ticket === operation) ready('Could not capture that frame. Please try again.'); }
}

async function importPhoto(event) {
  const input = event.target;
  const file = input.files[0]; input.value = '';
  if (!file || !nextSlot()) return;
  stopCamera(); clearProof();
  const ticket = operation;
  state = 'busy'; render();
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const blob = await makeJPEG(image,image.naturalWidth,image.naturalHeight);
    if (ticket === operation) review(blob);
  } catch { if (ticket === operation) ready('This image could not be opened. Try a JPEG or PNG photo.'); }
  finally { URL.revokeObjectURL(url); }
}
picker.addEventListener('change',importPhoto);
find('#nativeCamera').addEventListener('change',importPhoto);

async function keepPhoto() {
  if (state !== 'draft' || !draft) return;
  state = 'busy'; render();
  try {
    let slot;
    await transaction('readwrite', store => {
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        slot = Array.from({length:total}, (_,i) => i+1).find(i => !keys.result.includes(i));
        if (slot) store.add({slot,pending:true,blob:draft, ...guest, keptAt:Date.now(), viewers:[]},slot);
      };
      return keys;
    });
    await loadPhotos();
    void syncAlbum();
    ready(slot ? 'Photo '+slot+' kept.' : 'All seven shots have been used.');
  } catch {
    state='draft'; render(); button('Download photo',download);
    say('Could not keep this photo. Download a copy or try again.');
  }
}

async function shareEarlierPhoto() {
  const slot=selected;
  state='busy';render();
  try {
    await transaction('readwrite',store=>{
      const read=store.get(slot);
      read.onsuccess=()=>{
        const row=read.result;
        if(!photoBlob(row)||row.slot)return;
        const record=row instanceof Blob?{blob:row}:row;
        store.put({...record,slot,pending:true,name:record.name||'Wedding guest',wish:record.wish||''},slot);
      };
      return read;
    });
    await loadPhotos();ready('Earlier print queued for the couple.');void syncAlbum();
  } catch {state='saved';render();say('Could not queue this photo. Try again.');}
}

async function removePhoto() {
  const slot = selected;
  state='busy'; render();
  try {
    await transaction('readwrite',store => store.put({removed:true,slot,pending:true},slot));
    await loadPhotos(); void syncAlbum(); ready('Photo removed. This shot remains used.');
  } catch { state='saved'; render(); say('Could not remove the photo. Please try again.'); }
}

function release() {
  if (stream || state === 'opening') ready();
}
window.addEventListener('pagehide',release);
document.addEventListener('visibilitychange',() => { if (document.hidden) release(); });
const guestbook = find('#guestbook');
guestbook.addEventListener('submit', async event => {
  event.preventDefault();
  const name = find('#guestName').value.trim();
  if (!name) { find('#guestStatus').textContent = 'Please enter your name.'; find('#guestName').focus(); return; }
  guest = {name, wish:find('#guestWish').value.trim()};
  try {
    await transaction('readwrite',store => store.put(guest,'profile'),'guest');
    await loadPhotos();
    guestbook.hidden = true;
    find('.spread').hidden = false;
    ready();
    controls.firstElementChild?.focus();
  } catch { find('#guestStatus').textContent = 'Could not save your guest entry. Allow site storage and try again.'; }
});
(async () => {
  guestbook.hidden = false;
  const submit = guestbook.querySelector('button');
  submit.disabled = true;
  try {
    db = await connect();
    const previous = await transaction('readonly',store => store.get('profile'),'guest');
    if (previous) {
      find('#guestName').value = previous.name;
      find('#guestWish').value = previous.wish;
    }
    submit.disabled = false; void syncAlbum();
  } catch { find('#guestStatus').textContent = 'Allow site storage and reload to open your wedding album.'; }
})();

let syncing=false;
async function syncAlbum(){
  if(!db || syncing)return;
  syncing=true;
  find('#retrySync').hidden=true;
  try{
    let key;
    await transaction('readwrite',store=>{
      const read=store.get('uploadKey');
      read.onsuccess=()=>{
        key=read.result;
        if(!key){key=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');store.add(key,'uploadKey');}
      };
      return read;
    },'guest');
    while(true){
      const rows=await transaction('readonly',store=>store.getAll());
      const row=rows.find(item=>item?.pending);
      if(!row)break;
      find('#delivery').textContent='Sending your changes to the couple…';
      const payload={key,slot:row.slot,removed:!!row.removed};
      if(!row.removed){
        const img=new Image(),url=URL.createObjectURL(row.blob);
        try{
          img.src=url;await img.decode();
          const encode=(size,quality)=>{
            const canvas=document.createElement('canvas');
            const scale=Math.min(1,size/Math.max(img.width,img.height));
            canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
            canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
            return canvas.toDataURL('image/jpeg',quality).split(',')[1];
          };
          Object.assign(payload,{name:row.name,wish:row.wish,photo:encode(1600,.8),thumb:encode(250,.65),preview:encode(5,.45)});
        }finally{URL.revokeObjectURL(url);}
      }
      const response=await fetch('api/album?action=submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!response.ok || !(await response.json()).saved)throw Error('Pending');
      await transaction('readwrite',store=>{
        const read=store.get(row.slot);
        read.onsuccess=()=>{const latest=read.result;if(latest?.pending && !!latest.removed===!!row.removed)store.put({...latest,pending:false},row.slot);};
        return read;
      });
      find('#delivery').textContent='Your changes reached the couple’s album.';
    }
  }catch{find('#delivery').textContent='Delivery pending. Reopen this page or retry when connected.';find('#retrySync').hidden=false;}
  finally{syncing=false;}
}
find('#retrySync').onclick=syncAlbum;
window.addEventListener('online',syncAlbum);

