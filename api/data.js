import crypto from 'crypto';
const URL_=(process.env.SUPABASE_URL||'').replace(/\/rest\/v1\/?$/,'').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET;
async function db(path,opt={}){
  let r=await fetch(URL_+'/rest/v1/'+path,{...opt,headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=representation',...(opt.headers||{})}});
  let t=await r.text();
  if(!r.ok) throw new Error(r.status+' '+t);
  return t?JSON.parse(t):[];
}
async function syncGithub(){
  try{
    const token=process.env.GITHUB_TOKEN, repo=process.env.GITHUB_REPO;
    if(!token||!repo) return;
    const rows=await db('idch?select=newsletter');
    const isi=JSON.stringify(rows.map(x=>x.newsletter),null,2);
    const api=`https://api.github.com/repos/${repo}/contents/Channel.json`;
    const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'marga-xvntroy'};
    let sha;
    const cek=await fetch(api,{headers});
    if(cek.ok) sha=(await cek.json()).sha;
    const put=await fetch(api,{method:'PUT',headers,body:JSON.stringify({message:'sync Channel.json',content:Buffer.from(isi).toString('base64'),...(sha?{sha}:{})})});
    console.log('sync github status:',put.status);
    if(!put.ok) console.log(await put.text());
  }catch(e){console.log('sync gagal',e)}
}
const valid=(u,t)=>t===u+'.'+crypto.createHmac('sha256',KEY).update(u).digest('hex');
async function isOwner(username){
  if(username==='kanz-xvn') return true;
  let [u]=await db('users?username=ilike.'+encodeURIComponent(username)+'&select=*');
  return !!u&&/owner|admin/i.test(String(u.role||''));
}
export default async function handler(req,res){
  try{
    if(req.method!=='POST') return res.status(405).json({error:'Method'});
    let {action,username,newsletter,q,target,token}=req.body||{};
    username=(username||'').trim().toLowerCase();
    target=(target||'').trim().toLowerCase();
    if(!username||!valid(username,token)) return res.json({error:'Sesi habis, keluar lalu login lagi'});
    if(action==='search'){
      let data=await db('idch?newsletter=ilike.*'+encodeURIComponent(q||'')+'*&select=*&limit=50');
      return res.json({data});
    }
    if(action==='list'){
      let data=await db('idch?username=ilike.'+encodeURIComponent(username)+'&select=*');
      let settings={add_open:true};
      try{let s=await db('settings?select=*&limit=1'); if(s[0]) settings=s[0];}catch(e){}
      return res.json({data,settings});
    }
    if(action==='add'){
      let id=String(newsletter||'').trim();
      if(!/^\d+@newsletter$/.test(id)) return res.json({error:'Format ID salah'});
      try{let s=await db('settings?select=*&limit=1'); if(s[0]&&s[0].add_open===false) return res.json({error:'Add ID lagi ditutup admin'});}catch(e){}
      let [user]=await db('users?username=ilike.'+encodeURIComponent(username)+'&select=kuota');
      if(!user) return res.json({error:'User tidak ditemukan: '+username});
      let mine=await db('idch?username=ilike.'+encodeURIComponent(username)+'&select=id');
      if(mine.length>=user.kuota) return res.json({error:'Kuota habis'});
      let dup=await db('idch?newsletter=eq.'+encodeURIComponent(id)+'&select=id');
      if(dup.length) return res.json({error:'ID sudah ada di database'});
      await db('idch',{method:'POST',body:JSON.stringify({username,newsletter:id})});
      await syncGithub();
      return res.json({ok:true});
    }
    if(action==='delete'){
      let rows=await db('idch?username=ilike.'+encodeURIComponent(username)+'&newsletter=eq.'+encodeURIComponent(newsletter),{method:'DELETE'});
      if(!rows.length) return res.json({error:'ID itu bukan punya kamu, gak bisa dihapus'});
      await syncGithub();
      return res.json({ok:true,deleted:rows.length});
    }
    if(action.startsWith('admin_')){
      if(!await isOwner(username)) return res.json({error:'Khusus Owner'});
      if(action==='admin_list'){
        let data=await db('idch?select=*&order=username.asc');
        return res.json({data});
      }
      if(action==='admin_delete'){
        let rows=await db('idch?newsletter=eq.'+encodeURIComponent(newsletter),{method:'DELETE'});
        await syncGithub();
        return res.json({ok:true,deleted:rows.length});
      }
      if(action==='admin_delete_user'){
        if(!target) return res.json({error:'Target kosong'});
        let rows=await db('idch?username=ilike.'+encodeURIComponent(target),{method:'DELETE'});
        await syncGithub();
        return res.json({ok:true,deleted:rows.length});
      }
      if(action==='admin_delete_all'){
        let rows=await db('idch?newsletter=like.*',{method:'DELETE'});
        await syncGithub();
        return res.json({ok:true,deleted:rows.length});
      }
    }
    return res.json({error:'Action salah'});
  }catch(e){return res.status(500).json({error:String(e.message||e)})}
}
