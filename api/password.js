import crypto from 'crypto';
const URL_=(process.env.SUPABASE_URL||'').replace(/\/rest\/v1\/?$/,'').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET;
async function db(path,opt={}){
  let r=await fetch(URL_+'/rest/v1/'+path,{...opt,headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=representation',...(opt.headers||{})}});
  let t=await r.text();
  if(!r.ok) throw new Error(r.status+' '+t);
  return t?JSON.parse(t):[];
}
const hash=p=>crypto.createHash('sha256').update(KEY+':'+p).digest('hex');
const valid=(u,t)=>t===u+'.'+crypto.createHmac('sha256',KEY).update(u).digest('hex');
export default async function handler(req,res){
  try{
    if(req.method!=='POST') return res.status(405).json({error:'Method'});
    let {username,lama,baru,token}=req.body||{};
    username=(username||'').trim().toLowerCase();
    if(!username||!valid(username,token)) return res.json({error:'Sesi habis, login lagi'});
    if(!baru||baru.length<4) return res.json({error:'Password baru minimal 4 karakter'});
    let [user]=await db('users?username=ilike.'+encodeURIComponent(username)+'&select=password');
    if(!user||user.password!==hash(lama||'')) return res.json({error:'Password lama salah'});
    await db('users?username=ilike.'+encodeURIComponent(username),{method:'PATCH',body:JSON.stringify({password:hash(baru)})});
    return res.json({ok:true});
  }catch(e){return res.status(500).json({error:String(e.message||e)})}
}
