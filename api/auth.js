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
const token=u=>u+'.'+crypto.createHmac('sha256',KEY).update(u).digest('hex');
export default async function handler(req,res){
  try{
    if(req.method!=='POST') return res.status(405).json({error:'Method'});
    let {action,username,password,token:t}=req.body||{};
    username=(username||'').trim().toLowerCase();
    if(action==='login'){
      let [user]=await db('users?username=ilike.'+encodeURIComponent(username)+'&select=*');
      if(!user||user.password!==hash(password||'')) return res.json({error:'Username atau password salah'});
      delete user.password;
      return res.json({user,token:token(user.username.toLowerCase())});
    }
    if(action==='register'){
      // cuma owner yang lagi login yang boleh bikin akun
      let pemanggil=String(t||'').split('.')[0];
      if(!pemanggil||t!==token(pemanggil)) return res.json({error:'Sesi habis, login lagi'});
      let [me]=await db('users?username=ilike.'+encodeURIComponent(pemanggil)+'&select=role');
      if(pemanggil!=='kanz-xvn'&&!(me&&/owner|admin/i.test(me.role||''))) return res.json({error:'Khusus Owner/Admin'});
      if(!/^[a-z0-9_.-]{3,20}$/.test(username)) return res.json({error:'Username 3-20 karakter, huruf/angka/-/_/. aja'});
      if(!password||password.length<4) return res.json({error:'Password minimal 4 karakter'});
      let cek=await db('users?username=ilike.'+encodeURIComponent(username)+'&select=id');
      if(cek.length) return res.json({error:'Username sudah dipakai'});
      let [user]=await db('users',{method:'POST',body:JSON.stringify({
        uid:'XV-'+Math.random().toString(36).slice(2,8).toUpperCase(),
        username,password:hash(password),role:'Member',titel:'Member',kuota:10})});
      delete user.password;
      return res.json({user});
    }
    return res.json({error:'Action salah'});
  }catch(e){return res.status(500).json({error:String(e.message||e)})}
}
