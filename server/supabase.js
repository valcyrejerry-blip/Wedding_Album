const {createClient}=require('@supabase/supabase-js');

function checked(result){
  if(result.error) throw result.error;
  return result.data;
}
module.exports=function supabaseStore(){
  const client=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  });
  const bucket=client.storage.from('astra-wedding');
  const paths=id=>[id+'/photo.jpg',id+'/thumb.jpg'];
  const prints=()=>client.from('astra_prints');
  const settings=()=>client.from('astra_settings');
  const existing=async id=>checked(await prints().select('removed').eq('id',id).maybeSingle());
  async function upload(path,data){
    const result=await bucket.upload(path,Buffer.from(data,'base64'),{contentType:'image/jpeg',upsert:false});
    if(result.error && result.error.error!=='Duplicate' && result.error.code!=='ResourceAlreadyExists' && String(result.error.statusCode)!=='409') throw result.error;
  }
  return {
    async save(id,data){
      const previous=await existing(id);
      if(previous){
        if(previous.removed) checked(await bucket.remove(paths(id)));
        return;
      }
      const [photo,thumb]=paths(id);
      await upload(photo,data.photo);
      await upload(thumb,data.thumb);
      checked(await prints().upsert({id,name:data.name,wish:data.wish,preview:data.preview},{onConflict:'id',ignoreDuplicates:true}));
      // A removal racing either upload wins, including on a later retry.
      if((await existing(id))?.removed) checked(await bucket.remove(paths(id)));
    },
    async remove(id){
      checked(await prints().upsert({id,removed:true,name:null,wish:null,preview:null}));
      checked(await bucket.remove(paths(id)));
    },
    async schedule(reveal,now){
      return checked(await settings().update({reveal,changed:now}).eq('id',1).lte('changed',now-3600000).select('id')).length>0;
    },
    async setting(){return checked(await settings().select('reveal,changed').eq('id',1).single());},
    async list(open){
      const rows=[];
      const fields=open?'id,created,preview,name,wish':'id,created,preview';
      let after='';
      for(;;){
        const page=checked(await prints().select(fields).eq('removed',false).gt('id',after).order('id').limit(200));
        if(!page.length)break;
        rows.push(...page);after=page.at(-1).id;
      }
      return rows.sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
    },
    async image(id,type){
      const row=await existing(id);
      if(!row||row.removed)return null;
      const blob=checked(await bucket.download(id+'/'+type+'.jpg'));
      return Buffer.from(await blob.arrayBuffer());
    }
  };
};

