/* Uncompressed ZIP writer. JPEGs are already compressed. Only the directory
   and the current image need to stay in memory when saving to a file handle. */
async function writePhotoArchive(entries, readPhoto, write, progress) {
  const encoder = new TextEncoder();
  const directory = [];
  const crcTable = Uint32Array.from({length:256}, (_,value) => {
    for (let bit=0; bit<8; bit++) value=(value>>>1)^((value&1)?0xedb88320:0);
    return value>>>0;
  });
  function header(length,signature) {
    const buffer=new Uint8Array(length);
    const view=new DataView(buffer.buffer);
    view.setUint32(0,signature,true);
    return {buffer,short:(offset,value)=>view.setUint16(offset,value,true),long:(offset,value)=>view.setUint32(offset,value,true)};
  }
  let offset=0;
  if(entries.length>65535)throw Error('This album exceeds the ZIP entry limit.');
  for (const [index,row] of entries.entries()) {
    progress(index+1,entries.length);
    const bytes=new Uint8Array(await readPhoto(row));
    const guest=(row.name||'Guest').replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').trim()||'Guest';
    const name=encoder.encode(String(index+1).padStart(3,'0')+' - '+guest+'.jpg');
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc=(crc^0xffffffff)>>>0;
    const local=header(30,0x04034b50), central=header(46,0x02014b50);
    local.short(4,20);local.short(6,0x800);local.short(12,33);
    local.long(14,crc);local.long(18,bytes.length);local.long(22,bytes.length);local.short(26,name.length);
    central.short(4,20);central.short(6,20);central.short(8,0x800);central.short(14,33);
    central.long(16,crc);central.long(20,bytes.length);central.long(24,bytes.length);central.short(28,name.length);central.long(42,offset);
    offset+=local.buffer.length+name.length+bytes.length;
    if(offset>0xffffffff)throw Error('This album exceeds the 4 GB ZIP limit.');
    await write(local.buffer);await write(name);await write(bytes);
    directory.push(central.buffer,name);
  }
  const size=directory.reduce((sum,part)=>sum+part.length,0);
  if(offset+size+22>0xffffffff)throw Error('This album exceeds the 4 GB ZIP limit.');
  for(const part of directory)await write(part);
  const end=header(22,0x06054b50);
  end.short(8,entries.length);end.short(10,entries.length);end.long(12,size);end.long(16,offset);
  await write(end.buffer);
}
