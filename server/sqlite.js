const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
module.exports=function localStore(){
  const dir=process.env.ASTRA_DATA || path.join(require('node:os').homedir(),'.astra-wedding');
  fs.mkdirSync(dir,{recursive:true});
  const db=new DatabaseSync(path.join(dir,'album.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY,reveal INTEGER,changed INTEGER); INSERT OR IGNORE INTO settings VALUES(1,NULL,0); CREATE TABLE IF NOT EXISTS prints (id TEXT PRIMARY KEY,name TEXT,wish TEXT,preview TEXT,thumb TEXT,photo BLOB,removed INTEGER,created INTEGER)');
  return {
    save(id,data){db.prepare('INSERT OR IGNORE INTO prints VALUES(?,?,?,?,?,?,0,?)').run(id,data.name,data.wish,data.preview,data.thumb,Buffer.from(data.photo,'base64'),Date.now());},
    remove(id){db.prepare('INSERT INTO prints(id,removed,created) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET removed=1,photo=NULL,thumb=NULL,preview=NULL,name=NULL,wish=NULL').run(id,Date.now());},
    schedule(reveal,now){return db.prepare('UPDATE settings SET reveal=?,changed=? WHERE id=1 AND changed<=?').run(reveal,now,now-3600000).changes>0;},
    setting(){return db.prepare('SELECT reveal,changed FROM settings WHERE id=1').get();},
    list(open){const fields=open?'id,preview,name,wish':'id,preview';return db.prepare('SELECT '+fields+' FROM prints WHERE removed=0 ORDER BY created,id').all();},
    image(id,type){const column=type==='thumb'?'thumb':'photo';const row=db.prepare('SELECT '+column+' AS image FROM prints WHERE id=? AND removed=0').get(id);return row?Buffer.from(row.image,'base64'):null;}
  };
};
