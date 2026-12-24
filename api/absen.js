import crypto from 'crypto';
const URL_=(process.env.SUPABASE_URL||'').replace(/\/rest\/v1\/?$/,'').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET;
const BOT=process.env.TELEGRAM_BOT_TOKEN;
const OWNER=process.env.OWNER_CHAT_ID;
const MAKS=7, BUKA=7, TUTUP=22;
async function db(path,opt={}){
  const r=await fetch(`${URL_}/rest/v1/${path}`,{...opt,headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,'Content-Type':'application/json',Prefer:'return=representation',...(opt.headers||{})}});
  const t=await r.text();
  if(!r.ok) throw new Error(r.status+' '+t);
  return t?JSON.parse(t):[];
}
async function kirimTele(row,ke,bukti,catatan){
  const caption=`📋 ABSEN MASUK (ke-${ke} hari ini)\nUsername: ${row.username}\nTanggal: ${row.tanggal}`+(catatan?`\nCatatan: ${catatan}`:'')+`\nStatus: menunggu persetujuan`;
  const markup=JSON.stringify({inline_keyboard:[[
    {text:'✅ Setujui',callback_data:'absen_ok:'+row.id},
    {text:'❌ Tolak',callback_data:'absen_no:'+row.id}
  ]]});
  try{
    const base64=String(bukti).split(',')[1];
    const form=new FormData();
    form.append('chat_id',OWNER);
    form.append('caption',caption);
    form.append('reply_markup',markup);
    form.append('photo',new Blob([Buffer.from(base64,'base64')]),'bukti.jpg');
    const r=await fetch(`https://api.telegram.org/bot${BOT}/sendPhoto`,{method:'POST',body:form});
    if(r.ok) return;
  }catch{}
  try{
    await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      chat_id:OWNER,text:caption+'\n(Foto bukti gagal kekirim, cek Panel Admin di web)',
      reply_markup:JSON.parse(markup)
    })});
  }catch{}
}
const valid=(u,t)=>t===u+'.'+crypto.createHmac('sha256',KEY).update(u).digest('hex');
function streakDari(tanggals,hariIni){
  const set=new Set(tanggals);
  let d=new Date(hariIni+'T00:00:00Z');
  if(!set.has(hariIni)) d.setUTCDate(d.getUTCDate()-1);
  let s=0;
  while(set.has(d.toISOString().slice(0,10))){s++;d.setUTCDate(d.getUTCDate()-1)}
  return s;
}
const jamDari=ts=>ts?new Date(ts).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hour12:false}).replace(':','.'):'';
export default async function handler(req,res){
  try{
    const {action,username,token,bukti,catatan,id,status,tanggal:tg,teks}=req.body||{};
    if(!username||!valid(username,token)) return res.json({error:'Sesi habis, keluar lalu login lagi'});
    const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Jakarta'}));
    const tanggal=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    const jam=now.getHours();
    const u=encodeURIComponent(username);
    const isOwner=async()=>{
      if(username.toLowerCase()==='kanz-xvn') return true;
      const [me]=await db(`users?username=eq.${u}&select=role`);
      return me&&/owner|admin/i.test(me.role||'');
    };
    const absenNyala=async()=>{
      try{
        const [set]=await db('settings?id=eq.1&select=absen_open');
        return !(set&&set.absen_open===false);
      }catch{return true}
    };
    async function ringkasan(tgl){
      const users=await db('users?select=username,role&order=username.asc');
      const hari=await db(`absen?tanggal=eq.${tgl}&select=*&order=id.asc`);
      const approved=await db('absen?status=eq.disetujui&select=username,tanggal');
      const perUser={};
      approved.forEach(x=>{(perUser[x.username]=perUser[x.username]||[]).push(x.tanggal)});
      const streak={};
      users.forEach(x=>streak[x.username]=streakDari(perUser[x.username]||[],tanggal));
      const accHari=hari.filter(x=>x.status==='disetujui');
      const hitung={},terakhir={};
      accHari.forEach(x=>{hitung[x.username]=(hitung[x.username]||0)+1;terakhir[x.username]=jamDari(x.created_at)});
      const sudah=Object.keys(hitung).map(n=>({username:n,jumlah:hitung[n],jam:terakhir[n],streak:streak[n]||0,
        role:(users.find(x=>x.username===n)||{}).role||'Member'})).sort((a,b)=>b.jumlah-a.jumlah);
      const belum=users.filter(x=>!hitung[x.username]).map(x=>({username:x.username,role:x.role||'Member',streak:streak[x.username]||0}));
      return {users,hari,sudah,belum,streak,
        pending:hari.filter(x=>x.status==='pending'),
        slotTerkunci:sudah.filter(x=>x.jumlah>=MAKS).length};
    }
    if(action==='cek'){
      const r=await ringkasan(tanggal);
      const mine=r.hari.filter(x=>x.username===username);
      const [set]=await db('settings?id=eq.1&select=*');
      return res.json({ok:true,jam,tanggal,maks:MAKS,buka:BUKA,tutup:TUTUP,
        absenOpen:!(set&&set.absen_open===false),
        teks:(set&&set.teks_share)||'TEKS SHARE MARGA XVNTROY\n(nanti diganti Owner)',
        hariIni:mine.map(x=>({id:x.id,status:x.status,jam:jamDari(x.created_at)})),
        jumlahHariIni:mine.filter(x=>x.status!=='ditolak').length,
        poin:(await db(`absen?username=eq.${u}&status=eq.disetujui&select=id`)).length,
        streak:r.streak[username]||0,sudah:r.sudah,belum:r.belum.map(x=>x.username)});
    }
    if(action==='absen'){
      if(!await absenNyala()) return res.json({error:'Absen lagi dimatiin Owner'});
      if(jam<BUKA||jam>=TUTUP) return res.json({error:'Absen dibuka jam 07.00-22.00 WIB'});
      if(!bukti||!String(bukti).startsWith('data:')) return res.json({error:'Upload bukti screenshot dulu'});
      if(String(bukti).length>900000) return res.json({error:'Bukti kegedean, coba screenshot ulang'});
      const cek=await db(`absen?username=eq.${u}&tanggal=eq.${tanggal}&status=neq.ditolak&select=id`);
      if(cek.length>=MAKS) return res.json({error:'Udah '+MAKS+'x absen hari ini, besok lagi ya'});
      const [row]=await db('absen',{method:'POST',body:JSON.stringify({username,tanggal,status:'pending',bukti,catatan:catatan||null})});
      await kirimTele(row,cek.length+1,bukti,catatan);
      return res.json({ok:true,pesan:'Absen ke-'+(cek.length+1)+' terkirim, nunggu persetujuan Owner'});
    }
    if(action==='admin_cek'){
      if(!await isOwner()) return res.json({error:'Khusus Owner/Admin'});
      const tgl=/^\d{4}-\d{2}-\d{2}$/.test(tg||'')?tg:tanggal;
      const r=await ringkasan(tgl);
      return res.json({ok:true,tanggal:tgl,maks:MAKS,
        sudah:r.sudah,belum:r.belum,slotTerkunci:r.slotTerkunci,
        pending:r.pending.map(x=>({id:x.id,username:x.username,bukti:x.bukti,catatan:x.catatan||'',jam:jamDari(x.created_at),streak:r.streak[x.username]||0}))});
    }
    if(action==='verif'){
      if(!await isOwner()) return res.json({error:'Khusus Owner/Admin'});
      if(!['disetujui','ditolak'].includes(status)) return res.json({error:'Status salah'});
      await db(`absen?id=eq.${Number(id)}`,{method:'PATCH',body:JSON.stringify({status})});
      return res.json({ok:true});
    }
    if(action==='set_teks'){
      if(!await isOwner()) return res.json({error:'Khusus Owner/Admin'});
      await db('settings?id=eq.1',{method:'PATCH',body:JSON.stringify({teks_share:String(teks||'')})});
      return res.json({ok:true,pesan:'Teks share tersimpan'});
    }
    return res.json({error:'Action salah'});
  }catch(e){return res.status(500).json({error:String(e.message||e)})}
}
