import crypto from 'crypto';
const URL_=(process.env.SUPABASE_URL||'').replace(/\/rest\/v1\/?$/,'').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET;
const BOT=process.env.TELEGRAM_BOT_TOKEN;
const OWNER=String(process.env.OWNER_CHAT_ID||'');
async function db(path,opt={}){
  let r=await fetch(URL_+'/rest/v1/'+path,{...opt,headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=representation',...(opt.headers||{})}});
  let t=await r.text();
  if(!r.ok) throw new Error(r.status+' '+t);
  return t?JSON.parse(t):[];
}
async function tg(method,body){
  await fetch(`https://api.telegram.org/bot${BOT}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}
async function kirimPanjang(chat,teks){
  for(let i=0;i<teks.length;i+=3500){
    await tg('sendMessage',{chat_id:chat,text:teks.slice(i,i+3500)});
  }
}
async function ambilOwners(){
  try{return await db('bot_owners?select=*&order=created_at.asc')}catch{return[]}
}
async function isOwner(id){
  if(String(id)===OWNER) return true;
  let rows=await ambilOwners();
  return rows.some(r=>String(r.chat_id)===String(id));
}
async function ambilIdch(){
  const rows=await db('idch?select=*&limit=10000');
  return {tabel:'idch',rows};
}
const kolomId=r=>['newsletter','idch','id_channel','channel_id','channel','link','url'].find(k=>r[k])||'id';
const idDari=r=>r[kolomId(r)]||r.id||'-';
const userDari=r=>r.username||r.owner||r.pemilik||'-';
async function hapusBaris(tabel,r){
  if(r.id!==undefined&&r.id!==null){
    return db(`${tabel}?id=eq.${encodeURIComponent(r.id)}`,{method:'DELETE'});
  }
  const k=kolomId(r);
  return db(`${tabel}?${k}=eq.${encodeURIComponent(r[k])}`,{method:'DELETE'});
}
async function syncGithub(){
  const token=process.env.GITHUB_TOKEN, repo=process.env.GITHUB_REPO;
  if(!token||!repo) throw new Error('GITHUB_TOKEN / GITHUB_REPO belum diisi di Vercel');
  const {rows}=await ambilIdch();
  const isi=JSON.stringify(rows.map(r=>idDari(r)),null,2);
  const api=`https://api.github.com/repos/${repo}/contents/Channel.json`;
  const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'marga-xvntroy'};
  let sha;
  const cek=await fetch(api,{headers});
  if(cek.ok) sha=(await cek.json()).sha;
  const put=await fetch(api,{method:'PUT',headers,body:JSON.stringify({message:'sync Channel.json',content:Buffer.from(isi).toString('base64'),...(sha?{sha}:{})})});
  if(!put.ok) throw new Error('Sync gagal '+put.status+' '+(await put.text()));
  return rows.length;
}
const hash=p=>crypto.createHash('sha256').update(KEY+':'+p).digest('hex');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const HELP=`👑 <b>MARGA XVNTROY</b>
━━━━━━━━━━━━━━━━━━━━
Selamat datang, <b>Owner</b> 👑
Panel kendali akun, absen & database IDCH.

👥 <b>KELOLA AKUN</b>
/buat username password member 50
/buat username password admin 500
/users — daftar semua akun
/hapus username
/kuota username 500
/role username admin

👑 <b>OWNER BOT</b> (khusus owner utama)
/addowner 123456789 nama
/delowner 123456789
/listowner — daftar owner bot

🗂 <b>DATABASE IDCH</b>
/listidch — total & jumlah per member
/listidch username — IDCH punya member
/cekidch 120363xxx@newsletter
/delidch 120363xxx@newsletter
/hapusidch username — hapus IDCH member
/hapusidch semua — hapus semua IDCH
/syncidch — samain Channel.json GitHub sama database

⚙️ <b>SAKLAR SISTEM</b>
/absen_on — 🟢 nyalain absen
/absen_off — 🔴 matiin absen
/add_on — 🟢 nyalain add ID
/add_off — 🔴 matiin add ID
/status — 📊 cek status sistem

━━━━━━━━━━━━━━━━━━━━
🌐 https://marga-xvntroy.vercel.app/`;
export default async function handler(req,res){
  try{
    let u=req.body||{};
    if(u.callback_query){
      let cb=u.callback_query;
      if(!(await isOwner(cb.from.id))) return res.json({ok:true});
      let [jenis,id]=String(cb.data||'').split(':');
      let status=jenis==='absen_ok'?'disetujui':'ditolak';
      let [row]=await db('absen?id=eq.'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({status})});
      await tg('answerCallbackQuery',{callback_query_id:cb.id,text:'Absen '+status});
      await tg('editMessageText',{chat_id:cb.message.chat.id,message_id:cb.message.message_id,
        text:`${status==='disetujui'?'✅':'❌'} Absen ${row?row.username:''} ${status} (${row?row.tanggal:''})`});
      return res.json({ok:true});
    }
    let msg=u.message;
    if(!msg||!msg.text) return res.json({ok:true});
    let chat=msg.chat.id;
    let pengirim=String(msg.from.id);
    let utama=pengirim===OWNER;
    if(!(await isOwner(pengirim))){
      await tg('sendMessage',{chat_id:chat,text:'Bot ini khusus Owner MARGA XVNTROY.\n\nID Telegram kamu: '+pengirim+'\nKirim ID itu ke owner utama kalau mau diangkat jadi owner.'});
      return res.json({ok:true});
    }
    let p=msg.text.trim().split(/\s+/);
    let cmd=p[0].toLowerCase().split('@')[0];
    if(cmd==='/start'||cmd==='/help'){
      await tg('sendMessage',{chat_id:chat,text:HELP,parse_mode:'HTML',disable_web_page_preview:true});
    }else if(cmd==='/addowner'||cmd==='/delowner'||cmd==='/listowner'){
      if(!utama){
        await tg('sendMessage',{chat_id:chat,text:'❌ Perintah ini khusus owner utama.'});
        return res.json({ok:true});
      }
      if(cmd==='/listowner'){
        let rows=await ambilOwners();
        await tg('sendMessage',{chat_id:chat,text:'👑 OWNER BOT\n\n1. '+OWNER+' (owner utama)\n'+(rows.map((r,i)=>`${i+2}. ${r.chat_id}${r.nama?' — '+r.nama:''}`).join('\n')||'Belum ada owner tambahan')});
      }else{
        let target=(p[1]||'').replace(/[^0-9]/g,'');
        if(!target){await tg('sendMessage',{chat_id:chat,text:'Format:\n/addowner 123456789 nama\n/delowner 123456789\n\nOrangnya chat bot ini dulu, nanti ID-nya muncul.'});return res.json({ok:true});}
        if(target===OWNER){await tg('sendMessage',{chat_id:chat,text:'Itu owner utama, gak bisa diubah.'});return res.json({ok:true});}
        if(cmd==='/addowner'){
          let nama=p.slice(2).join(' ')||'';
          let cek=await db('bot_owners?chat_id=eq.'+target+'&select=chat_id');
          if(cek.length){await tg('sendMessage',{chat_id:chat,text:'ID '+target+' udah jadi owner.'});return res.json({ok:true});}
          await db('bot_owners',{method:'POST',body:JSON.stringify({chat_id:target,nama})});
          await tg('sendMessage',{chat_id:chat,text:'👑 Owner baru ditambahin\nID: '+target+(nama?'\nNama: '+nama:'')+'\n\nSekarang dia bisa /buat akun dan semua perintah owner.'});
          await tg('sendMessage',{chat_id:target,text:'👑 Kamu diangkat jadi Owner MARGA XVNTROY.\nKetik /start buat liat menu.'}).catch(()=>{});
        }else{
          let rows=await db('bot_owners?chat_id=eq.'+target,{method:'DELETE'});
          await tg('sendMessage',{chat_id:chat,text:rows.length?'🗑 Owner '+target+' dicabut, dia gak bisa akses bot lagi.':'ID '+target+' bukan owner.'});
        }
      }
    }else if(cmd==='/syncidch'){
      let total=await syncGithub();
      await tg('sendMessage',{chat_id:chat,text:`✅ GitHub ke-sync ulang\nChannel.json sekarang ${total} ID, sama kayak database`});
    }else if(cmd==='/listidch'){
      let {rows}=await ambilIdch();
      let target=(p[1]||'').toLowerCase();
      if(target){
        let punya=rows.filter(r=>String(userDari(r)).toLowerCase()===target);
        await kirimPanjang(chat,`🗂 IDCH ${target} (${punya.length})\n\n`+(punya.map((r,i)=>`${i+1}. ${idDari(r)}`).join('\n')||'Belum ada IDCH kedaftar'));
      }else{
        let hitung={};
        rows.forEach(r=>{let n=userDari(r);hitung[n]=(hitung[n]||0)+1});
        let daftar=Object.entries(hitung).sort((a,b)=>b[1]-a[1]);
        await kirimPanjang(chat,`🗂 DATABASE IDCH\nTotal: ${rows.length} ID dari ${daftar.length} member\n\n`+(daftar.map(([n,j],i)=>`${i+1}. ${n} — ${j} ID`).join('\n')||'Masih kosong')+'\n\nDetail per member: /listidch username');
      }
    }else if(cmd==='/cekidch'){
      let cari=(p[1]||'').trim().toLowerCase();
      if(!cari){await tg('sendMessage',{chat_id:chat,text:'Format: /cekidch 120363xxx@newsletter'});return res.json({ok:true});}
      let {rows}=await ambilIdch();
      let ketemu=rows.filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(cari)));
      await kirimPanjang(chat,ketemu.length
        ?`✅ KEDAFTAR (${ketemu.length})\n\n`+ketemu.map((r,i)=>`${i+1}. ${idDari(r)}\n   Pemilik: ${userDari(r)}`).join('\n')
        :`❌ ${p[1]}\nBelum kedaftar di database IDCH`);
    }else if(cmd==='/delidch'){
      let cari=(p[1]||'').trim().toLowerCase();
      if(!cari){await tg('sendMessage',{chat_id:chat,text:'Format: /delidch 120363xxx@newsletter'});return res.json({ok:true});}
      let {tabel,rows}=await ambilIdch();
      let ketemu=rows.filter(r=>String(idDari(r)).toLowerCase()===cari);
      if(!ketemu.length){await tg('sendMessage',{chat_id:chat,text:`❌ ${p[1]} gak kedaftar, gak ada yang dihapus`});return res.json({ok:true});}
      for(const r of ketemu) await hapusBaris(tabel,r);
      await syncGithub().catch(()=>{});
      await tg('sendMessage',{chat_id:chat,text:`🗑 ${ketemu.length} ID dihapus:\n`+ketemu.map(r=>`${idDari(r)} (punya ${userDari(r)})`).join('\n')});
    }else if(cmd==='/hapusidch'){
      let target=(p[1]||'').toLowerCase();
      if(!target){await tg('sendMessage',{chat_id:chat,text:'Format:\n/hapusidch username\n/hapusidch semua'});return res.json({ok:true});}
      let {tabel,rows}=await ambilIdch();
      if(target==='semua'){
        if((p[2]||'').toLowerCase()!=='yakin'){
          await tg('sendMessage',{chat_id:chat,text:`⚠️ Yakin hapus SEMUA ${rows.length} IDCH?\nGak bisa dibalikin bos.\n\nKetik: /hapusidch semua yakin`});
          return res.json({ok:true});
        }
        let hasil=await db(tabel+'?id=gte.0',{method:'DELETE'});
        await syncGithub().catch(()=>{});
        await tg('sendMessage',{chat_id:chat,text:`🗑 Semua IDCH dihapus (${hasil.length} ID). Database kosong.`});
      }else{
        let punya=rows.filter(r=>String(userDari(r)).toLowerCase()===target);
        if(!punya.length){await tg('sendMessage',{chat_id:chat,text:`${target} gak punya IDCH kedaftar`});return res.json({ok:true});}
        for(const r of punya) await hapusBaris(tabel,r);
        await syncGithub().catch(()=>{});
        await tg('sendMessage',{chat_id:chat,text:`🗑 ${punya.length} IDCH punya ${target} dihapus semua`});
      }
    }else if(['/absen_on','/absen_off','/add_on','/add_off'].includes(cmd)){
      let kolom=cmd.startsWith('/absen')?'absen_open':'add_open';
      let nilai=cmd.endsWith('_on');
      await db('settings?id=eq.1',{method:'PATCH',body:JSON.stringify({[kolom]:nilai})});
      let nama=kolom==='absen_open'?'Absen':'Add ID';
      await tg('sendMessage',{chat_id:chat,text:(nilai?'🟢 ':'🔴 ')+nama+(nilai?' DINYALAIN, member bisa '+(kolom==='absen_open'?'upload bukti lagi.':'add ID lagi.'):' DIMATIIN, member gak bisa '+(kolom==='absen_open'?'upload bukti.':'add ID.'))});
    }else if(cmd==='/status'){
      let [set]=await db('settings?id=eq.1&select=add_open,absen_open');
      let total='?';
      try{total=(await ambilIdch()).rows.length}catch{}
      await tg('sendMessage',{chat_id:chat,text:'📊 STATUS MARGA XVNTROY\n\n'+
        ((set&&set.absen_open===false)?'🔴 Absen: MATI':'🟢 Absen: NYALA')+'\n'+
        ((set&&set.add_open)?'🟢 Add ID: NYALA':'🔴 Add ID: MATI')+'\n'+
        '🗂 Total IDCH: '+total});
    }else if(cmd==='/buat'){
      let username=(p[1]||'').toLowerCase(), password=p[2]||'', role=(p[3]||'member').toLowerCase();
      if(!/^[a-z0-9_.-]{3,20}$/.test(username)||password.length<4||!['member','admin','owner'].includes(role)){
        await tg('sendMessage',{chat_id:chat,text:'Format: /buat username password member|admin kuota'});
        return res.json({ok:true});
      }
      let cek=await db('users?username=eq.'+encodeURIComponent(username)+'&select=id');
      if(cek.length){await tg('sendMessage',{chat_id:chat,text:'Username sudah dipakai'});return res.json({ok:true});}
      let Role=role[0].toUpperCase()+role.slice(1);
      let kuota=parseInt(p[4])||(role==='owner'?9999:role==='admin'?100:10);
      let [user]=await db('users',{method:'POST',body:JSON.stringify({uid:'XV-'+Math.random().toString(36).slice(2,8).toUpperCase(),username,password:hash(password),role:Role,titel:Role,kuota})});
      await tg('sendMessage',{chat_id:chat,parse_mode:'HTML',text:`✅ Akun Marga-Xvntroy Berhasil Dibuat.\n\n<pre>    MARGA-XVNTROY ACCESS\n━━━━━━━━━━━━━━━━━━━━\nUID       : ${esc(user.uid)}\nUsername  : ${esc(user.username)}\nPassword  : ${esc(password)}\nRole      : ${esc(user.role)}\n━━━━━━━━━━━━━━━━━━━━</pre>\nLogin     : https://marga-xvntroy.vercel.app/`});
    }else if(cmd==='/users'){
      let users=await db('users?select=username,uid,role,kuota&order=id.asc');
      await tg('sendMessage',{chat_id:chat,text:'👥 DAFTAR AKUN ('+users.length+')\n\n'+(users.map((x,i)=>`${i+1}. ${x.username}\n   ${x.role} | ${x.uid} | kuota ${x.kuota}`).join('\n')||'Kosong')});
    }else if(cmd==='/hapus'){
      let username=(p[1]||'').toLowerCase();
      if(!username||username==='kanz-xvn'){await tg('sendMessage',{chat_id:chat,text:'Format: /hapus username (akun kanz-xvn tidak bisa dihapus)'});return res.json({ok:true});}
      let rows=await db('users?username=eq.'+encodeURIComponent(username),{method:'DELETE'});
      await tg('sendMessage',{chat_id:chat,text:rows.length?`🗑 Akun ${username} dihapus`:'Username tidak ditemukan'});
    }else if(cmd==='/kuota'){
      let username=(p[1]||'').toLowerCase(), kuota=parseInt(p[2]);
      if(!username||isNaN(kuota)||kuota<0){await tg('sendMessage',{chat_id:chat,text:'Format: /kuota username 500'});return res.json({ok:true});}
      let rows=await db('users?username=eq.'+encodeURIComponent(username),{method:'PATCH',body:JSON.stringify({kuota})});
      await tg('sendMessage',{chat_id:chat,text:rows.length?`✅ Kuota ${username} jadi ${kuota}`:'Username tidak ditemukan'});
    }else if(cmd==='/role'){
      let username=(p[1]||'').toLowerCase(), role=(p[2]||'').toLowerCase();
      if(!username||!['member','admin','owner'].includes(role)){await tg('sendMessage',{chat_id:chat,text:'Format: /role username member|admin|owner'});return res.json({ok:true});}
      let Role=role[0].toUpperCase()+role.slice(1);
      let rows=await db('users?username=eq.'+encodeURIComponent(username),{method:'PATCH',body:JSON.stringify({role:Role,titel:Role})});
      await tg('sendMessage',{chat_id:chat,text:rows.length?`✅ Role ${username} jadi ${Role}`:'Username tidak ditemukan'});
    }else{
      await tg('sendMessage',{chat_id:chat,text:'❌ Perintah tidak dikenal.\n\n'+HELP,parse_mode:'HTML',disable_web_page_preview:true});
    }
    return res.json({ok:true});
  }catch(e){
    try{await tg('sendMessage',{chat_id:OWNER,text:'Error bot: '+String(e.message||e)})}catch{}
    return res.json({ok:true});
  }
}
