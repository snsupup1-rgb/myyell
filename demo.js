// Myエール 管理画面のデモ用データ（架空）。?demo=agency / ?demo=ops のときだけ読み込まれます。
(function(){
const now=Date.now(),DAY=864e5;
let seed=20261216;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648};
const jstDay=(t=now)=>new Date(t+9*3600e3).toISOString().slice(0,10);
const at=(daysAgo,h)=>new Date(Date.parse(jstDay(now-daysAgo*DAY)+'T00:00:00+09:00')+h*3600e3+Math.floor(rnd()*3600e3)).toISOString();
const id=()=>Math.random().toString(36).slice(2,10);
const A=[{id:'ag1',name:'HIKARIZE（架空）',contact:'担当 山田（架空）',sheet_url:'https://script.google.com/macros/s/DEMO/exec',login_id:'ADEMO1',active:true,created_at:at(40,10),slug:'hikarize',liff_id:'2000000001-DEMOhkrz',line_channel_id:'2000000001',token_set:true,line_add_url:'https://lin.ee/DEMO-hikarize',maintenance:false,maint_msg:'',win_rate:null},
         {id:'ag2',name:'STELLA BOX（架空）',contact:'担当 佐藤（架空）',sheet_url:'',login_id:'ADEMO2',active:true,created_at:at(35,10),slug:'stellabox',liff_id:'2000000002-DEMOstlb',line_channel_id:'2000000002',token_set:false,line_add_url:'',maintenance:false,maint_msg:'',win_rate:0.08}];
// 問い合わせ（架空）
const Q=[{id:'q1',agency_id:'ag2',kind:'request',title:'お詫びガチャの景品を追加したい',body:'チェキ券をもう10枚ふやしたいです。',status:'open',reply:'',created_at:at(0,15)},
 {id:'q2',agency_id:'ag1',kind:'trouble',title:'候補生がログインできない',body:'早瀬がパスワードを忘れたそうです。',status:'doing',reply:'新しいパスワードを発行して、担当の山田さんにお送りします。',created_at:at(1,11)},
 {id:'q3',agency_id:'ag1',kind:'question',title:'景品の受け渡し日について',body:'デビュー日が延期になった場合はどうなりますか？',status:'done',reply:'デビュー日を変えると、受け取り日も自動で同じ日に変わります。',created_at:at(5,18)}];
let GMAINT=false,GMSG='';
const T=[{stage:'trainee',id:'t1',agency_id:'ag1',name:'天野 ソラ',debut:'2027-02-14',pr:'ダンス未経験からスタート。苦手なターンを毎日100回練習中。',photo_url:'demo_t1.webp',color:'#B79CE8',public:true,sort:0,login_id:'TDEMO1',pace:.9,pop:1.3},
         {stage:'trainee',id:'t2',agency_id:'ag1',name:'七瀬 ハル',debut:'2027-02-14',pr:'歌が好きで、高音をのばすのが目標。ムードメーカー担当。',photo_url:'demo_t2.webp',color:'#8FCBA8',public:true,sort:1,login_id:'TDEMO2',pace:.75,pop:1.0},
         {stage:'trainee',id:'t3',agency_id:'ag1',name:'早瀬 リク',debut:'2027-03-21',pr:'人前で話すのが苦手。でも日記なら素直に書ける。',photo_url:'demo_t3.webp',color:'#F4A7BF',public:true,sort:2,login_id:'TDEMO3',pace:.5,pop:.7,stop:3},
         {stage:'trainee',id:'t4',agency_id:'ag2',name:'月島 ユウ',debut:'2027-03-21',pr:'元サッカー部。体力には自信あり。表情の練習をがんばり中。',photo_url:'demo_t4.webp',color:'#9FB8EE',public:true,sort:0,login_id:'TDEMO4',pace:.8,pop:1.1},
         {stage:'left',id:'t5',agency_id:'ag1',name:'白石 カイ',debut:'2027-02-14',pr:'',photo_url:'icon.png',color:'#C9C2CE',public:false,sort:3,login_id:'',pace:.6,pop:.5,stop:14}];
// 景品の受け取り：デビュー日の当日だけ。辞めた子の景品は、事務所のライブがある日に無料で
const recvOf=k=>{const t=T.find(x=>x.id===k.trainee_id);if(k.used_at)return 'used';if(!t||t.stage==='left')return 'live';if(!t.debut)return 'tbd';const d=jstDay();return d<t.debut?'wait':d===t.debut?'ready':'expired'};
const BODIES=['今日はターンの練習。昨日より1回多く回れた。','ボイトレで高い音が少し出た！','グループで自己紹介の練習。緊張したけど笑ってもらえた。','筋肉痛がすごい。でもがんばる。','表情の練習。先生にほめられた。','振り付けを1曲まるごと覚えた！','今日は少し失敗。明日リベンジします。','ストレッチを毎日続けて1か月。体がやわらかくなってきた。'];
const HITO=[['t1','今日も見にきてくれてありがとう。明日もがんばれそう！',38],['t1','ターン、昨日より1回多く回れたよ。見ててね。',21],['t1','デビューの日、いちばん最初に手をふるね。',52],
 ['t2','エール見たよ！声が出るようになってきた気がする。',17],['t2','いつも応援ありがとう。ちゃんと届いてるよ。',29],['t3','日記を読んでくれる人がいるの、うれしいです。',12],['t4','笑顔の練習、鏡の前で100回やった！',19],['t4','今日もエールありがとう。力になってます。',14]];
const D=[],Y=[],O=[],G=[],H=[],K=[],P=[];
HITO.forEach(([t,b,s],i)=>H.push({id:'h'+i,trainee_id:t,body:b,status:'approved',saves:s,created_at:at(30,12)}));
H.push({id:'hp1',trainee_id:'t3',body:'緊張しやすいけど、少しずつ慣れてきました。',status:'pending',saves:0,created_at:at(0,15)});
H.push({id:'hp2',trainee_id:'t2',body:'今日はちょっと失敗したけど、明日またリベンジ！',status:'pending',saves:0,created_at:at(1,20)});
T.forEach(t=>{for(let d=34;d>=0;d--){const growth=1+(34-d)/20;
  if(!(t.stop&&d<t.stop)&&rnd()<t.pace){const di={id:id(),trainee_id:t.id,body:BODIES[Math.floor(rnd()*BODIES.length)],photo_url:(rnd(),t.id==='t5'?'icon.png':`snap_${t.id}_${1+D.length%3}.webp`),hidden:false,written_by:'trainee',created_at:at(d,19)};D.push(di);
   const n=Math.round((8+rnd()*10)*t.pop*growth);for(let k=0;k<n;k++)Y.push({diary_id:di.id,fan:'f'+Math.floor(rnd()*240),staff:null,created_at:at(Math.max(0,d-(rnd()<.2?1:0)),20)});
   if(rnd()<.6)Y.push({diary_id:di.id,fan:null,staff:'ag:'+t.agency_id,created_at:at(d,21)})}
  const no=Math.round((1.5+rnd()*2.5)*t.pop*growth);for(let k=0;k<no;k++)O.push({trainee_id:t.id,fan:'f'+Math.floor(rnd()*400),since:jstDay(now-d*DAY)});
  const g=Math.round((6+rnd()*6)*t.pop*growth);for(let k=0;k<g;k++){const h=H.filter(x=>x.trainee_id===t.id&&x.status==='approved');G.push({trainee_id:t.id,hitokoto_id:h.length?h[Math.floor(rnd()*h.length)].id:null,created_at:at(d,12)})}}});
P.push({id:'p1',agency_id:'ag1',trainee_id:null,name:'サイン入りポストカード',stock:12,active:true,created_at:at(30,10)},{id:'p2',agency_id:'ag1',trainee_id:'t1',name:'ライブ無料券',stock:2,active:true,created_at:at(30,10)},
 {id:'p3',agency_id:'ag1',trainee_id:null,name:'チェキ券5枚',stock:0,active:true,created_at:at(30,10)},{id:'p4',agency_id:'ag2',trainee_id:null,name:'限定スマホ壁紙',stock:50,active:true,created_at:at(25,10)},
 {id:'p5',agency_id:'ag1',trainee_id:null,kind:'owabi',name:'チェキ券5枚＋ライブ無料券',stock:19,active:true,created_at:at(20,10)});
P.forEach(x=>{x.kind=x.kind||'normal'});
const FN=['ゆい','みさき','さき','あや','りな','まい','かな','ももか','ひな','なつみ'];
for(let i=0;i<26;i++){const p=P[Math.floor(rnd()*P.length)];const d=Math.floor(rnd()*70);const t=p.trainee_id||T.filter(x=>x.agency_id===p.agency_id)[Math.floor(rnd()*(p.agency_id==='ag1'?3:1))].id;
 {K.push({no:'MY-'+String(Math.floor(rnd()*1e4)).padStart(4,'0')+'-'+String(Math.floor(rnd()*1e4)).padStart(4,'0'),prize:p.name,agency_id:p.agency_id,trainee_id:t,fan_name:FN[i%FN.length]+'（架空）',won_at:at(d,13),used_at:null})}}
K.push({no:'MY-5021-7730',prize:'チェキ券5枚＋ライブ無料券',agency_id:'ag1',trainee_id:'t5',fan_name:'かな（架空）',won_at:at(20,13),used_at:null});
K.sort((a,b)=>b.won_at.localeCompare(a.won_at));
let WIN=.05;
const ag=n=>A.find(a=>a.id===n),tr=n=>T.find(t=>t.id===n);
const d7=jstDay(now-6*DAY),d14=jstDay(now-13*DAY),d30=jstDay(now-29*DAY);
const dayOf=iso=>jstDay(Date.parse(iso));
const fail=m=>{throw new Error(m)};
function scopeT(S,p){return T.filter(t=>S.role==='ops'?(!p||t.agency_id===p):t.agency_id===S.agency_id)}
function analytics(S,p){const ts=scopeT(S,p),tid=new Set(ts.map(t=>t.id)),dmap=new Map(D.filter(d=>tid.has(d.trainee_id)).map(d=>[d.id,d]));
 const ys=Y.filter(y=>dmap.has(y.diary_id)),os=O.filter(o=>tid.has(o.trainee_id)),gs=G.filter(g=>tid.has(g.trainee_id)),ds=[...dmap.values()];
 const days=[];for(let i=29;i>=0;i--){const day=jstDay(now-i*DAY);const yd=ys.filter(y=>dayOf(y.created_at)===day);
  days.push({day,yells:yd.filter(y=>y.fan).length,staff_yells:yd.filter(y=>y.staff).length,active_fans:new Set(yd.filter(y=>y.fan).map(y=>y.fan)).size,new_oshi:os.filter(o=>o.since===day).length,diaries:ds.filter(d=>dayOf(d.created_at)===day).length,gacha:gs.filter(g=>dayOf(g.created_at)===day).length})}
 const yOf=t=>ys.filter(y=>dmap.get(y.diary_id).trainee_id===t);
 const trainees=ts.map(t=>{const td=ds.filter(d=>d.trainee_id===t.id),ty=yOf(t.id),d30s=td.filter(d=>dayOf(d.created_at)>=d30);
  return {id:t.id,name:t.name,photo_url:t.photo_url,debut:t.debut,public:t.public,stage:t.stage,oshi:os.filter(o=>o.trainee_id===t.id).length,oshi_7d:os.filter(o=>o.trainee_id===t.id&&o.since>=d7).length,
   yells:ty.length,yells_7d:ty.filter(y=>dayOf(y.created_at)>=d7).length,yells_prev7d:ty.filter(y=>dayOf(y.created_at)>=d14&&dayOf(y.created_at)<d7).length,diaries:td.length,diaries_30d:d30s.length,
   diary_days_30:new Set(d30s.map(d=>dayOf(d.created_at))).size,yells_on_30d_diaries:ty.filter(y=>dayOf(dmap.get(y.diary_id).created_at)>=d30).length,
   last_diary:td.length?td.map(d=>d.created_at).sort().pop():null,hito_ok:H.filter(h=>h.trainee_id===t.id&&h.status==='approved').length,hito_saves:H.filter(h=>h.trainee_id===t.id).reduce((a,h)=>a+h.saves,0)}});
 const topHito=H.filter(h=>tid.has(h.trainee_id)&&h.status==='approved').map(h=>({body:h.body,trainee:tr(h.trainee_id).name,saves:h.saves,draws:gs.filter(g=>g.hitokoto_id===h.id).length})).sort((a,b)=>b.saves-a.saves||b.draws-a.draws).slice(0,8);
 const topDiaries=ds.filter(d=>!d.hidden&&dayOf(d.created_at)>=d30).map(d=>({id:d.id,body:d.body,created_at:d.created_at,trainee:tr(d.trainee_id).name,yells:ys.filter(y=>y.diary_id===d.id).length})).sort((a,b)=>b.yells-a.yells).slice(0,5);
 const ks=K.filter(k=>S.role==='ops'?(!p||k.agency_id===p):k.agency_id===S.agency_id);const pm={};ks.forEach(k=>{const r=pm[k.prize]||(pm[k.prize]={prize:k.prize,won:0,used:0,expired:0});r.won++;if(k.used_at)r.used++;else if(recvOf(k)==='expired')r.expired++});
 const fy=ys.filter(y=>y.fan);
 return {days,trainees,topHito,topDiaries,owabi:(()=>{const ts=T.filter(t=>t.stage==='left'&&tid.has(t.id)).map(t=>t.id);return {granted:O.filter(o=>ts.includes(o.trainee_id)).length,used:K.filter(k=>ts.includes(k.trainee_id)).length}})(),prizes:Object.values(pm).sort((a,b)=>b.won-a.won),
  fans:{fans:new Set(os.map(o=>o.fan)).size,fans_new_7d:new Set(os.filter(o=>o.since>=d7).map(o=>o.fan)).size,active_7d:new Set(fy.filter(y=>dayOf(y.created_at)>=d7).map(y=>y.fan)).size,active_prev7d:new Set(fy.filter(y=>dayOf(y.created_at)>=d14&&dayOf(y.created_at)<d7).map(y=>y.fan)).size},today:jstDay()}}
function diaryRows(S,list){const key=S.role==='ops'?'ops':'ag:'+S.agency_id;return list.sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,60).map(d=>{const t=tr(d.trainee_id);const ys=Y.filter(y=>y.diary_id===d.id);return {...d,trainee:t.name,trainee_photo:t.photo_url,yells:ys.length,mine:false,staff_mine:ys.some(y=>y.staff===key)}})}
window.DEMO_API=async function(S,a,p){await new Promise(r=>setTimeout(r,120));
 const myAg=S.role==='agency'?S.agency_id:null;const inScope=t=>!myAg||tr(t)?.agency_id===myAg;
 switch(a){
 case 'me':return {role:S.role,name:S.name};
 case 'analytics':return analytics(S,p.agency_id);
 case 'dash':{const x=analytics(S,null);const today=x.days[x.days.length-1];
  return {counts:{fans:x.fans.fans,fans_new:0,oshi:x.trainees.reduce((s,t)=>s+t.oshi,0),yells_today:today.yells+today.staff_yells,diaries_today:today.diaries,spins_today:S.role==='ops'?412:0,
   tickets_open:K.filter(k=>!k.used_at&&(!myAg||k.agency_id===myAg)).length,hito_pending:H.filter(h=>h.status==='pending'&&inScope(h.trainee_id)).length},
   days:x.days.slice(-7).map(d=>({d:d.day.slice(5).replace('-','/'),n:Math.round(d.new_oshi*1.3)})),
   status:x.trainees.map(t=>({id:t.id,name:t.name,agency:ag(tr(t.id).agency_id).name,public:t.public,stage:tr(t.id).stage,last_diary:t.last_diary,yells:t.yells,oshi:t.oshi})),today:jstDay()}}
 case 'agencies':return {agencies:A.map(a=>({...a,trainees:T.filter(t=>t.agency_id===a.id).length}))};
 case 'trainees':return {trainees:T.filter(t=>S.role==='ops'?(!p.agency_id||t.agency_id===p.agency_id):t.agency_id===myAg).map(t=>({...t,agency:ag(t.agency_id).name,oshi:O.filter(o=>o.trainee_id===t.id).length}))};
 case 'diaries':return {diaries:diaryRows(S,D.filter(d=>inScope(d.trainee_id)))};
 case 'diary_add':{if(!inScope(p.trainee_id))fail('この操作はできません');D.push({id:id(),trainee_id:p.trainee_id,body:p.body,photo_url:p.photo||'',hidden:false,written_by:S.role,created_at:new Date().toISOString()});return {ok:true}}
 case 'staff_yell':Y.push({diary_id:p.diary_id,fan:null,staff:S.role==='ops'?'ops':'ag:'+myAg,created_at:new Date().toISOString()});return {ok:true};
 case 'diary_hide':{const d=D.find(x=>x.id===p.id);if(d)d.hidden=!!p.hidden;return {ok:true}}
 case 'hito':return {items:H.filter(h=>inScope(h.trainee_id)).sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(h=>({...h,trainee:tr(h.trainee_id).name,trainee_photo:tr(h.trainee_id).photo_url,agency:ag(tr(h.trainee_id).agency_id).name}))};
 case 'hito_add':H.push({id:id(),trainee_id:p.trainee_id,body:p.body,status:'approved',saves:0,created_at:new Date().toISOString()});return {ok:true};
 case 'hito_set':{const h=H.find(x=>x.id===p.id);if(h)h.status=p.status;return {ok:true}}
 case 'prizes':return {win_rate:WIN,prizes:P.filter(x=>!myAg||x.agency_id===myAg).map(x=>({...x,agency:ag(x.agency_id).name,trainee:x.trainee_id?tr(x.trainee_id).name:null}))};
 case 'prize_save':{const agid=myAg||p.agency_id;if(p.id){const x=P.find(z=>z.id===p.id);Object.assign(x,{name:p.name,stock:p.stock,trainee_id:p.trainee_id||null,active:p.active,kind:p.kind==='owabi'?'owabi':'normal'})}else P.push({id:id(),agency_id:agid,trainee_id:p.trainee_id||null,name:p.name,stock:p.stock,active:p.active,kind:p.kind==='owabi'?'owabi':'normal',created_at:new Date().toISOString()});return {ok:true}}
 case 'win_rate':WIN=p.value;return {ok:true};
 case 'tickets':return {tickets:K.filter(k=>S.role==='ops'?(!p.agency_id||k.agency_id===p.agency_id):k.agency_id===myAg).map(k=>({...k,agency:ag(k.agency_id).name,trainee:tr(k.trainee_id).name,debut:tr(k.trainee_id).debut,stage:tr(k.trainee_id).stage,recv:recvOf(k)}))};
 case 'ticket_use':{const k=K.find(x=>x.no===p.no&&(!myAg||x.agency_id===myAg));if(!k)fail('このチケット番号はありません');if(p.used!==false){const st=recvOf({...k,used_at:null}),d=(tr(k.trainee_id).debut||'').replace(/-/g,'/');if(st==='wait')fail(`この景品は ${d}（デビュー日）にお渡しします`);if(st==='tbd')fail('デビュー日がまだ決まっていないので、お渡しできません');if(st==='expired')fail(`受け取りはデビュー日（${d}）だけでした`)}const was=!!k.used_at;k.used_at=p.used===false?null:new Date().toISOString();return {ok:true,no:k.no,prize:k.prize,fan:k.fan_name,was_used:was}}
 case 'trainee_issue':case 'agency_issue':return {login_id:'DEMO-ID',pass:'デモなので発行しません'};
 case 'agency_save':case 'trainee_save':return {ok:true};
 case 'trainee_stage':{const t=T.find(x=>x.id===p.id&&inScope(x.id));if(!t)fail('この操作はできません');const was=t.stage;t.stage=p.stage;if(p.stage==='left')t.public=false;const n=O.filter(o=>o.trainee_id===t.id).length;return {ok:true,owabi:p.stage==='left'&&was!=='left'?{granted:n,notified:n,line:true}:null}}
 case 'broadcast':fail('デモでは配信できません');
 case 'center':{if(S.role!=='ops')fail('この操作はできません');return {maintenance:GMAINT,maint_msg:GMSG,win_rate:WIN,agencies:A.map(a=>{const ts=T.filter(t=>t.agency_id===a.id).map(t=>t.id);const fans=new Set(O.filter(o=>ts.includes(o.trainee_id)).map(o=>o.fan)).size;const ld=D.filter(d=>ts.includes(d.trainee_id)).map(d=>d.created_at).sort().pop()||null;
  return {id:a.id,name:a.name,slug:a.slug,active:a.active,maintenance:a.maintenance,maint_msg:a.maint_msg,liff_id:a.liff_id,line_channel_id:a.line_channel_id,line_add_url:a.line_add_url,token_set:a.token_set,win_rate:a.win_rate,trainees:T.filter(t=>t.agency_id===a.id&&t.stage!=='left').length,fans,active_7d:Math.round(fans*.62),last_diary:ld,open_inq:Q.filter(q=>q.agency_id===a.id&&q.status!=='done').length}})}}
 case 'agency_line_save':{const a=A.find(x=>x.id===p.id);if(!a)fail('事務所が見つかりません');if(!/^[a-z0-9-]{2,30}$/.test(p.slug||''))fail('URL名は半角の英小文字・数字・ハイフンで2〜30文字にしてください');if(A.some(x=>x.slug===p.slug&&x.id!==a.id))fail('このURL名はほかの事務所が使っています');
  Object.assign(a,{slug:p.slug,liff_id:p.liff_id||'',line_channel_id:p.line_channel_id||'',line_add_url:p.line_add_url||'',win_rate:p.win_rate??null});if(p.line_token)a.token_set=true;return {ok:true}}
 case 'maintenance':{if(p.scope==='all'){GMAINT=!!p.on;GMSG=p.msg||'';return {ok:true}}const a=A.find(x=>x.id===p.agency_id);a.maintenance=!!p.on;a.maint_msg=p.msg||'';return {ok:true}}
 case 'inq_list':return {inquiries:Q.filter(q=>S.role==='ops'||q.agency_id===myAg).map(q=>({...q,agency:ag(q.agency_id).name,updated_at:q.created_at})).sort((x,y)=>(x.status==='done')-(y.status==='done')||y.created_at.localeCompare(x.created_at))};
 case 'inq_add':{Q.unshift({id:id(),agency_id:myAg||p.agency_id,kind:p.kind,title:p.title,body:p.body,status:'open',reply:'',created_at:new Date().toISOString()});return {ok:true}}
 case 'inq_set':{const q=Q.find(x=>x.id===p.id);Object.assign(q,{status:p.status,reply:p.reply||''});return {ok:true}}
 case 'myapp':{const a=ag(myAg);return {app:{name:a.name,slug:a.slug,line_add_url:a.line_add_url,maintenance:a.maintenance}}}
 }
 fail('デモではこの操作はできません')};
})();
