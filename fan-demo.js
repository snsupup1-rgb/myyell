// Myエール ファン画面のデモ（架空データ・このスマホの中だけに保存）
(function(){
const K='myyellFanDemoV2';
const DAY=864e5,jst=(t=Date.now())=>new Date(t+9*3600e3).toISOString().slice(0,10);
const T=[
 {id:'t1',color:'#B79CE8',name:'天野 ソラ',agency:'HIKARIZE（架空）',agency_id:'ag1',debut:'2027-02-14',photo_url:'demo_t1.webp',pr:'ダンス未経験からスタート。苦手なターンを毎日100回練習中。',
  lines:['今日も見にきてくれてありがとう。明日もがんばれそう！','ターン、昨日より1回多く回れたよ。見ててね。','デビューの日、いちばん最初に手をふるね。']},
 {id:'t2',color:'#8FCBA8',name:'七瀬 ハル',agency:'HIKARIZE（架空）',agency_id:'ag1',debut:'2027-02-14',photo_url:'demo_t2.webp',pr:'歌が好きで、高音をのばすのが目標。ムードメーカー担当。',
  lines:['エール見たよ！声が出るようになってきた気がする。','今日はちょっと失敗したけど、明日またリベンジ！','いつも応援ありがとう。ちゃんと届いてるよ。']},
 {id:'t3',color:'#F4A7BF',name:'早瀬 リク',agency:'HIKARIZE（架空）',agency_id:'ag1',debut:'2027-03-21',photo_url:'demo_t3.webp',pr:'人前で話すのが苦手。でも日記なら素直に書ける。',
  lines:['日記を読んでくれる人がいるの、うれしいです。','緊張しやすいけど、少しずつ慣れてきました。','デビューまで、いっしょに走ってください。']},
 {id:'t4',color:'#9FB8EE',name:'月島 ユウ',agency:'HIKARIZE（架空）',agency_id:'ag1',debut:'2027-03-21',photo_url:'demo_t4.webp',pr:'元サッカー部。体力には自信あり。表情の練習をがんばり中。',
  lines:['笑顔の練習、鏡の前で100回やった！','体力だけは負けない。見ててください。','今日もエールありがとう。力になってます。']}];
const D=[
 {photo:'snap_t1_1.webp',id:'d1',trainee_id:'t1',ago:0,h:20,body:'今日はターンの練習。先生に「軸がぶれてる」と言われて、帰ってからも部屋で練習しました。\nまだ下手だけど、昨日の自分よりは回れてる気がする。',base:40},
 {photo:'snap_t2_2.webp',id:'d2',trainee_id:'t2',ago:0,h:19,body:'ボイトレで初めて高いレが出た！\nうれしくてプロデューサーさんとハイタッチしました。',base:54},
 {photo:'snap_t3_1.webp',id:'d3',trainee_id:'t3',ago:1,h:21,body:'グループで自己紹介の練習。緊張して名前をかみました…。\nでもみんな笑ってくれて、少し楽になった。',base:23},
 {photo:'snap_t1_2.webp',id:'d4',trainee_id:'t1',ago:1,h:22,body:'筋肉痛がすごい。階段がつらい。\nでもデビューまであと少し、がんばります。',base:46},
 {photo:'snap_t2_3.webp',id:'d6',trainee_id:'t2',ago:1,h:18,body:'今日は少し声がかれてしまった。のどを休めながら、ダンスの復習をしました。',base:42},
 {photo:'snap_t4_1.webp',id:'d5',trainee_id:'t4',ago:3,h:20,body:'表情の練習。笑うと目が細くなるのがコンプレックスだったけど、先生にほめられた。',base:32}];
// お詫びガチャの景品（推しが辞めたとき。ふだんより豪華）
const OWABI={ag1:'チェキ券5枚＋ライブ無料券',ag2:'チェキ券5枚＋ライブ無料券'};
const PRIZES={ag1:['チェキ券5枚','ライブ無料券','サイン入りポストカード'],ag2:['チェキ券5枚','ライブ無料券']};
const OSHI_BASE={t1:86,t2:112,t3:41,t4:57};
const fresh=()=>({fan:{nickname:null,chara:null,invite_code:'SORA-7Q2K',invited_count:0,invited:false},bonus:0,oshi:[],yells:{},spinDay:'',spinUsed:0,coll:[],tickets:[],force:0,seq:0,left:{},owabi:{}});
let S=fresh();try{const v=localStorage.getItem(K);if(v)S=Object.assign(fresh(),JSON.parse(v))}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(S))}catch(e){}};
const tr=id=>T.find(t=>t.id===id);
const iso=(ago,h)=>new Date(Date.parse(jst(Date.now()-ago*DAY)+'T00:00:00+09:00')+h*3600e3).toISOString();
const left=()=>{if(S.spinDay!==jst()){S.spinDay=jst();S.spinUsed=0;save()}return Math.max(0,1-S.spinUsed)+S.bonus};
const pubT=()=>T.filter(t=>!S.left[t.id]).map(t=>({id:t.id,name:t.name,debut:t.debut,pr:t.pr,photo_url:t.photo_url,color:t.color,agency:t.agency,agency_id:t.agency_id,diaries:D.filter(d=>d.trainee_id===t.id).length}));
const rnd4=()=>String(Math.floor(Math.random()*1e4)).padStart(4,'0');
const fail=m=>{throw new Error(m)};
window.DEMO_FAN_FORCE=()=>{S.force=1;save()};
window.DEMO_FAN_RESETSPIN=()=>{S.spinUsed=0;save()};
window.DEMO_FAN_FAKEINV=()=>{S.fan.invited_count++;S.bonus++;save()};
window.DEMO_FAN_LEFT=()=>{const o=S.oshi[0];if(!o)return;S.left[o.trainee_id]=1;S.owabi[o.trainee_id]='open';save()};
window.DEMO_FAN_WIPE=()=>{S=fresh();save()};
window.DEMO_FAN_API=async function(a,p){await new Promise(r=>setTimeout(r,80));
 switch(a){
 case 'boot':return {agency:{name:'HIKARIZE（架空）',slug:'demo',liff_id:''},fan:{...S.fan,name:S.fan.nickname||''},trainees:pubT(),oshi:S.oshi,spinsLeft:left(),stats:{yells:Object.keys(S.yells).length,spins:S.coll.length},today:jst(),
  owabi:Object.keys(S.owabi).filter(id=>S.owabi[id]==='open').map(id=>{const t=tr(id);return {trainee_id:id,trainee:t.name,trainee_photo:t.photo_url,color:t.color,agency:t.agency}})};
 case 'owabi_spin':{const id=p.trainee_id;if(S.owabi[id]!=='open')fail('このお詫びガチャは引けません（もう引いたか、まだありません）');S.owabi[id]='used';const t=tr(id);S.seq++;
  const k={no:`MY-${rnd4()}-${rnd4()}`,prize:OWABI[t.agency_id],trainee_id:t.id,trainee:t.name,trainee_photo:t.photo_url,color:t.color,agency:t.agency,won_at:new Date().toISOString(),debut:t.debut,stage:'left',recv:'live',used_at:null,fan_name:S.fan.nickname};
  S.tickets.push(k);S.coll.unshift({id:S.seq,ticket_no:k.no,trainee_id:t.id,created_at:k.won_at});save();return {result:'win',ticket:k,owabi:true}}
 case 'register':{const n=String(p.nickname||'').trim().slice(0,12);if(!n)fail('ニックネームを入れてください');if(!(p.chara>=1&&p.chara<=10))fail('キャラを選んでください');S.fan.nickname=n;S.fan.chara=+p.chara;save();return {ok:true}}
 case 'diaries':{let ds=D.filter(d=>!S.left[d.trainee_id]);if(p.trainee_id)ds=D.filter(d=>d.trainee_id===p.trainee_id);else if(p.mine&&S.oshi.length)ds=ds.filter(d=>S.oshi.some(o=>o.trainee_id===d.trainee_id));
  if(p.before)return {diaries:[]};
  return {diaries:ds.map(d=>({id:d.id,trainee_id:d.trainee_id,body:d.body,photo_url:d.photo||'',created_at:iso(d.ago,d.h),trainee:tr(d.trainee_id).name,trainee_photo:tr(d.trainee_id).photo_url,yells:d.base+(S.yells[d.id]?1:0),mine:!!S.yells[d.id]})).sort((x,y)=>y.created_at.localeCompare(x.created_at))}}
 case 'oshi':{const id=p.trainee_id;if(!tr(id))fail('この候補生は見つかりません');S.oshi=S.oshi.filter(o=>o.trainee_id!==id);let r=null;if(p.on){r={trainee_id:id,since:jst(),oshi_no:(OSHI_BASE[id]||50)+1};S.oshi.push(r)}save();return {oshi:r}}
 case 'yell':{const d=D.find(x=>x.id===p.diary_id);if(!d)fail('この写メ日記は見つかりません');const was=!!S.yells[d.id];S.yells[d.id]=1;save();return {ok:!was,yells:d.base+1}}
 case 'spin':{if(left()<1)fail('今日のガチャはおわりです。また明日！');if(S.spinUsed<1)S.spinUsed++;else{S.bonus--;S.spinUsed++}
  const act=S.oshi.filter(o=>!S.left[o.trainee_id]);const pool=act.length?act.map(o=>tr(o.trainee_id)):T.filter(t=>!S.left[t.id]);const t=pool[Math.floor(Math.random()*pool.length)];
  const win=S.force||Math.random()<.12;S.force=0;S.seq++;
  if(win){const ps=PRIZES[t.agency_id];const prize=ps[Math.floor(Math.random()*ps.length)];const recv=t.debut>jst()?'wait':t.debut===jst()?'ready':'expired';
   const k={no:`MY-${rnd4()}-${rnd4()}`,prize,trainee_id:t.id,trainee:t.name,trainee_photo:t.photo_url,color:t.color,agency:t.agency,won_at:new Date().toISOString(),debut:t.debut,stage:'trainee',recv,used_at:null,fan_name:S.fan.nickname};
   S.tickets.push(k);S.coll.unshift({id:S.seq,ticket_no:k.no,trainee_id:t.id,created_at:k.won_at});save();return {result:'win',ticket:k,spinsLeft:left(),date:jst()}}
  const body=t.lines[Math.floor(Math.random()*t.lines.length)];S.coll.unshift({id:S.seq,body,trainee_id:t.id,created_at:new Date().toISOString()});save();
  return {result:'msg',hitokoto:{id:'h'+S.seq,body,trainee_id:t.id,trainee:t.name,trainee_photo:t.photo_url,color:t.color},collection_id:S.seq,spinsLeft:left(),date:jst()}}
 case 'collection':return {items:S.coll.map(c=>{const t=tr(c.trainee_id);const k=c.ticket_no?S.tickets.find(x=>x.no===c.ticket_no):null;
  return {id:c.id,body:c.body||'',ticket_no:c.ticket_no||null,created_at:c.created_at,trainee_id:t.id,trainee:t.name,trainee_photo:t.photo_url,color:t.color,prize:k?.prize,debut:k?.debut,stage:k?.stage,recv:k?.recv,used_at:k?.used_at,won_at:k?.won_at,agency:k?.agency}})};
 case 'invite':{const code=String(p.code||'').trim().toUpperCase();if(S.fan.invited)fail('紹介コードはもう使っています');if(code===S.fan.invite_code)fail('自分のコードは使えません');if(!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code))fail('紹介コードが見つかりません');S.fan.invited=true;S.bonus++;save();return {ok:true}}
 case 'saved':return {ok:true};
 }
 fail('デモではこの操作はできません')};
})();
