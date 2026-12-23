(function(){
var $=function(id){return document.getElementById(id)};
var SLOTS={lunch:{label:'午間',range:'11:30–14:30',start:'11:30',last:'14:00'},dinner:{label:'晚間',range:'17:30–21:30',start:'17:30',last:'21:00'}};
var KINDS={regular:{label:'一般訂位',sub:'1–6 位',min:1,max:6,def:2},group:{label:'多人聚餐／派對大桌',sub:'7–20 位',min:7,max:20,def:8}};
var SEATS=[{id:'bar',label:'吧檯窯爐區',sub:'可觀看主廚現烤'},{id:'window',label:'靠窗區',sub:'明亮舒適'},{id:'table',label:'一般方桌',sub:'標準座位'},{id:'long',label:'多人長桌',sub:'適合聚餐'}];
var WD=['日','一','二','三','四','五','六'];
var S={date:null,slot:'lunch',time:null,kind:'regular',party:2,seating:'table',child:false,childN:1,utensils:2,uTouched:false,bday:false};
var ENDPOINT=(window.PIZZA_CONFIG&&window.PIZZA_CONFIG.endpoint)||'',MYKEY='pizza-my-reservations',busy=false,pend=null,lkBusy=false,today=new Date(),cur;
var HEALTH=ENDPOINT.replace(/\/reservations\/?$/,'/health'); /* /api/reservations → /api/health */
today.setHours(0,0,0,0);cur={y:today.getFullYear(),m:today.getMonth()};
function ymd(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function parse(s){var p=s.split('-');return new Date(+p[0],+p[1]-1,+p[2])}
function dlabel(s){var d=parse(s);return (d.getMonth()+1)+'/'+d.getDate()+'（週'+WD[d.getDay()]+'）'}
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function toggle(b,on){b.setAttribute('aria-pressed',on?'true':'false')}
var maxDay=new Date(today);maxDay.setDate(maxDay.getDate()+90);

/* ---------- calendar ---------- */
function renderCal(){
  var c=$('cal');c.textContent='';
  var h=mk('div','cal-h');
  var prev=mk('button','step','‹');prev.type='button';prev.setAttribute('aria-label','上個月');
  var next=mk('button','step','›');next.type='button';next.setAttribute('aria-label','下個月');
  prev.disabled=cur.y===today.getFullYear()&&cur.m<=today.getMonth();
  next.disabled=cur.y===maxDay.getFullYear()&&cur.m>=maxDay.getMonth();
  prev.onclick=function(){cur.m--;if(cur.m<0){cur.m=11;cur.y--}renderCal()};
  next.onclick=function(){cur.m++;if(cur.m>11){cur.m=0;cur.y++}renderCal()};
  h.appendChild(prev);h.appendChild(mk('b','',cur.y+' 年 '+(cur.m+1)+' 月'));h.appendChild(next);c.appendChild(h);
  var g=mk('div','cal-g');
  WD.forEach(function(w){g.appendChild(mk('div','cal-w',w))});
  var first=new Date(cur.y,cur.m,1),n=new Date(cur.y,cur.m+1,0).getDate();
  for(var i=0;i<first.getDay();i++)g.appendChild(mk('span'));
  for(var d=1;d<=n;d++){
    var dt=new Date(cur.y,cur.m,d),key=ymd(dt),mon=dt.getDay()===1;
    var b=mk('button','day'+(mon?' off':'')+(+dt===+today?' today':''),String(d));b.type='button';
    b.disabled=mon||dt<today||dt>maxDay;
    b.setAttribute('aria-label',(cur.m+1)+'月'+d+'日'+(mon?'，週一公休':''));
    toggle(b,S.date===key);
    (function(k){b.onclick=function(){S.date=k;if(S.time&&timeDisabled(S.time))S.time=null;renderCal();renderTimes();renderSum()}})(key);
    g.appendChild(b);
  }
  c.appendChild(g);
}
/* ---------- slots, times ---------- */
function timeList(slot){
  var out=[],t=SLOTS[slot],a=t.start.split(':'),z=t.last.split(':');
  var m=+a[0]*60+ +a[1],end=+z[0]*60+ +z[1];
  for(;m<=end;m+=30)out.push(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));
  return out;
}
function timeDisabled(t){
  if(S.date!==ymd(today))return false;
  var now=new Date(),p=t.split(':');return (+p[0]*60+ +p[1])<=now.getHours()*60+now.getMinutes();
}
function renderSlots(){
  var g=$('slots');g.textContent='';
  Object.keys(SLOTS).forEach(function(k){
    var b=mk('button','chip');b.type='button';
    var t=mk('span','t');t.appendChild(mk('b','',SLOTS[k].label));t.appendChild(mk('span','p',SLOTS[k].range));b.appendChild(t);
    toggle(b,S.slot===k);
    b.onclick=function(){S.slot=k;S.time=null;renderSlots();renderTimes();renderSum()};
    g.appendChild(b);
  });
}
function renderTimes(){
  var g=$('times');g.textContent='';
  timeList(S.slot).forEach(function(t){
    var b=mk('button','chip',t);b.type='button';b.disabled=timeDisabled(t);toggle(b,S.time===t);
    b.onclick=function(){S.time=t;renderTimes();renderSum()};g.appendChild(b);
  });
}
/* ---------- party ---------- */
function renderKinds(){
  var g=$('kinds');g.textContent='';
  Object.keys(KINDS).forEach(function(k){
    var b=mk('button','chip');b.type='button';
    var t=mk('span','t');t.appendChild(mk('b','',KINDS[k].label));t.appendChild(mk('span','p',KINDS[k].sub));b.appendChild(t);
    toggle(b,S.kind===k);
    b.onclick=function(){if(S.kind===k)return;S.kind=k;S.party=KINDS[k].def;if(!S.uTouched)S.utensils=S.party;
      if(k==='group')S.seating='long';else if(S.seating==='long')S.seating='table';
      renderKinds();renderParty();renderSeats();renderNeeds();renderSum()};
    g.appendChild(b);
  });
}
function renderParty(){
  var k=KINDS[S.kind];$('pVal').textContent=S.party;
  $('pMinus').disabled=S.party<=k.min;$('pPlus').disabled=S.party>=k.max;
  $('pHint').textContent=S.kind==='group'?'多人聚餐／派對大桌：7–20 位':'一般訂位：1–6 位';
}
function renderSeats(){
  var g=$('seats');g.textContent='';
  SEATS.forEach(function(s){
    var b=mk('button','chip');b.type='button';b.appendChild(mk('b','',s.label));b.appendChild(mk('small','',s.sub));
    toggle(b,S.seating===s.id);b.onclick=function(){S.seating=s.id;renderSeats();renderSum()};g.appendChild(b);
  });
}
function renderNeeds(){
  toggle($('childBtn'),S.child);toggle($('bdayBtn'),S.bday);
  $('childStep').hidden=!S.child;$('cVal').textContent=S.childN;
  $('cMinus').disabled=S.childN<=1;$('cPlus').disabled=S.childN>=4;
  $('uVal').textContent=S.utensils;$('uMinus').disabled=S.utensils<=1;$('uPlus').disabled=S.utensils>=40;
}
/* ---------- summary ---------- */
function row(dl,k,v){dl.appendChild(mk('dt','',k));var d=mk('dd',v?'':'empty',v||'尚未選擇');dl.appendChild(d)}
function seatLabel(id){var s=SEATS.filter(function(x){return x.id===id})[0];return s?s.label:String(id||'')}
function renderSum(){
  var dl=$('sumList');dl.textContent='';
  row(dl,'日期',S.date?dlabel(S.date):'');
  row(dl,'時間',S.time?SLOTS[S.slot].label+' '+S.time:'');
  row(dl,'人數',S.party+' 位（'+KINDS[S.kind].label+'）');
  row(dl,'座位',seatLabel(S.seating));
  var ex=[];if(S.child)ex.push('兒童座椅 '+S.childN+' 張');if(S.bday)ex.push('慶生');ex.push('餐具 '+S.utensils+' 套');
  row(dl,'需求',ex.join('、'));
}
/* ---------- submit ---------- */
function codeGen(){
  var A='ABCDEFGHJKMNPQRSTUVWXYZ23456789',b=new Uint8Array(6);crypto.getRandomValues(b);
  return Array.prototype.map.call(b,function(x){return A[x%A.length]}).join('');
}
function showErr(id,on){var e=$(id);e.hidden=!on}
function validate(){
  var first=null,name=$('name').value.trim(),ph=$('phone').value.replace(/[\s-]/g,'');
  var msg=[];
  if(!S.date)msg.push('請選擇日期');
  if(!S.time)msg.push('請選擇用餐時間');
  showErr('nameErr',!name);$('name').setAttribute('aria-invalid',!name);
  var okp=/^09\d{8}$/.test(ph);showErr('phoneErr',!okp);$('phone').setAttribute('aria-invalid',!okp);
  if(!name)first=first||$('name');if(!okp)first=first||$('phone');
  var fe=$('formErr');
  if(msg.length||first){fe.textContent=msg.length?msg.join('、')+'。':'請檢查標示的欄位。';fe.hidden=false;
    if(msg.length)$('cal').scrollIntoView({block:'center'});else first.focus();return null}
  fe.hidden=true;return {name:name,phone:ph};
}
$('form').addEventListener('submit',function(e){
  e.preventDefault();if(busy)return;
  if(!ENDPOINT){$('dbwarn').hidden=false;return}
  var c=validate();if(!c)return;
  /* 送出失敗後重送：資料沒變就沿用同一個代號，伺服器會當成同一筆，不會重複訂位 */
  var fp=JSON.stringify([S.date,S.time,S.slot,S.party,S.seating,S.child?S.childN:0,S.utensils,S.bday,$('notes').value.trim().slice(0,300),c.name,c.phone]);
  var code=(pend&&pend.fp===fp)?pend.code:codeGen();pend={fp:fp,code:code};
  var rec={code:code,date:S.date,time:S.time,slot:S.slot,kind:S.kind,party:S.party,seating:S.seating,
    childSeats:S.child?S.childN:0,utensils:S.utensils,birthday:S.bday,notes:$('notes').value.trim().slice(0,300),
    name:c.name,phone:c.phone,status:'confirmed',createdAt:Date.now()};
  busy=true;var btn=$('submit');btn.disabled=true;btn.textContent='送出中…';
  /* 超過 4 秒還沒完成，多半是免費主機正在喚醒：改字提醒，避免被當成當機而連點 */
  var slow=setTimeout(function(){btn.textContent='正在喚醒伺服器並送出…'},4000);
  post(rec).then(function(){
    clearTimeout(slow);pend=null;
    saveMine(rec);busy=false;btn.disabled=false;btn.textContent='送出訂位';showDone(rec);renderMine(loadMine());
  },function(err){
    clearTimeout(slow);
    busy=false;btn.disabled=false;btn.textContent='送出訂位';
    var fe=$('formErr');fe.hidden=false;
    var m=err&&err.message;
    fe.textContent=m==='closed_monday'?'週一公休，請改選其他日期。':m==='past_date'?'日期已過，請重新選擇。':m==='timeout'?'伺服器回應逾時（可能正在喚醒），請稍後再試。重送不會重複訂位。':m==='too_many_requests'?'操作太頻繁，請稍等一分鐘再試。':'送出失敗，請稍後再試（可以放心重送，不會重複訂位），或來電 (02) 2345-6789。';
  });
});
function showDone(r){
  $('form').hidden=true;var d=$('done');d.hidden=false;
  $('doneCode').textContent=r.code;
  var dl=$('doneList');dl.textContent='';
  row(dl,'日期',dlabel(r.date));row(dl,'時間',SLOTS[r.slot].label+' '+r.time);
  row(dl,'人數',r.party+' 位');row(dl,'座位',seatLabel(r.seating));
  row(dl,'訂位人',r.name+'　'+r.phone);
  var ex=[];if(r.childSeats)ex.push('兒童座椅 '+r.childSeats+' 張');if(r.birthday)ex.push('慶生');ex.push('餐具 '+r.utensils+' 套');if(r.notes)ex.push('備註：'+r.notes);
  row(dl,'需求',ex.join('、'));
  d.focus();d.scrollIntoView({block:'start'});
}
$('again').onclick=function(){
  $('done').hidden=true;$('form').hidden=false;S.date=null;S.time=null;
  $('notes').value='';$('noteFrom').hidden=true;renderAll();window.scrollTo({top:0});
};
/* ---------- wiring ---------- */
$('pMinus').onclick=function(){S.party--;if(!S.uTouched)S.utensils=S.party;renderParty();renderNeeds();renderSum()};
$('pPlus').onclick=function(){S.party++;if(!S.uTouched)S.utensils=S.party;renderParty();renderNeeds();renderSum()};
$('childBtn').onclick=function(){S.child=!S.child;renderNeeds();renderSum()};
$('bdayBtn').onclick=function(){S.bday=!S.bday;renderNeeds();renderSum()};
$('cMinus').onclick=function(){S.childN--;renderNeeds();renderSum()};
$('cPlus').onclick=function(){S.childN++;renderNeeds();renderSum()};
$('uMinus').onclick=function(){S.utensils--;S.uTouched=true;renderNeeds();renderSum()};
$('uPlus').onclick=function(){S.utensils++;S.uTouched=true;renderNeeds();renderSum()};
$('name').addEventListener('input',function(){showErr('nameErr',false);this.removeAttribute('aria-invalid')});
$('phone').addEventListener('input',function(){showErr('phoneErr',false);this.removeAttribute('aria-invalid')});
function renderAll(){renderCal();renderSlots();renderTimes();renderKinds();renderParty();renderSeats();renderNeeds();renderSum()}
renderAll();

/* ---------- my reservations ---------- */
function post(payload){
  var url=ENDPOINT+(payload.action==='cancel'?'/cancel':payload.action==='lookup'?'/lookup':'');
  var ac=window.AbortController?new AbortController():null,t=setTimeout(function(){if(ac)ac.abort()},75000);
  return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:ac?ac.signal:undefined})
    .then(function(r){return r.json()})
    .then(function(j){if(!j||!j.ok)throw new Error((j&&j.error)||'fail');return j})
    .then(function(j){clearTimeout(t);return j},function(e){clearTimeout(t);if(e&&e.name==='AbortError')throw new Error('timeout');throw e});
}
function loadMine(){try{return JSON.parse(localStorage.getItem(MYKEY)||'[]')}catch(e){return []}}
function storeMine(l){try{localStorage.setItem(MYKEY,JSON.stringify(l))}catch(e){}}
function saveMine(rec){var l=loadMine().filter(function(r){return r.code!==rec.code});l.push(rec);storeMine(l)}
function renderMine(list){
  var box=$('mine');box.hidden=list.length===0;var l=$('mineList');l.textContent='';
  list.sort(function(a,b){return (b.date+b.time).localeCompare(a.date+a.time)}).forEach(function(r){
    var it=mk('div','mrow'+(r.status==='cancelled'?' cx':''));
    var t=mk('div','mt');t.appendChild(mk('b','',dlabel(r.date)+' '+r.time));t.appendChild(mk('span','',r.party+' 位・'+seatLabel(r.seating)+'・代號 '+r.code));it.appendChild(t);
    it.appendChild(mk('span','pill'+(r.status==='cancelled'?' cx':''),r.status==='cancelled'?'已取消':'已訂位'));
    if(r.status!=='cancelled'&&r.date>=ymd(today)){var b=mk('button','btn ghost','取消訂位');b.type='button';
      b.onclick=function(){b.disabled=true;post({action:'cancel',code:r.code,phone:r.phone}).then(function(){
        var l=loadMine();l.forEach(function(x){if(x.code===r.code)x.status='cancelled'});storeMine(l);renderMine(l)},function(){b.disabled=false;b.textContent='取消失敗，請來電'})};it.appendChild(b)}
    l.appendChild(it);
  });
}
function startMine(){renderMine(loadMine())}
if(!ENDPOINT)$('dbwarn').hidden=false;
startMine();

/* ---------- 喚醒提示：進頁面時先叫一次 /api/health ---------- */
(function checkHealth(){
  if(!ENDPOINT)return;
  var w=$('wake'),fin=false;
  var show=setTimeout(function(){if(!fin){w.className='notice';w.textContent='伺服器正在喚醒中，首次連線可能需要幾秒鐘，請稍候…';w.hidden=false}},3500);
  var ac=window.AbortController?new AbortController():null,kill=setTimeout(function(){if(ac)ac.abort()},90000);
  fetch(HEALTH,{cache:'no-store',signal:ac?ac.signal:undefined})
    .then(function(r){return r.json()})
    .then(function(j){if(!j||!j.ok)throw new Error('bad');fin=true;clearTimeout(show);clearTimeout(kill);w.hidden=true},
      function(){fin=true;clearTimeout(show);clearTimeout(kill);w.className='warn';w.textContent='目前連不上訂位伺服器，請稍後再試，或來電 (02) 2345-6789。';w.hidden=false});
})();

/* ---------- 從 3D 工坊帶來的披薩備註 ---------- */
(function(){
  var note='';
  try{var raw=sessionStorage.getItem('pizza-order-note');if(raw){var o=JSON.parse(raw);if(o&&typeof o.note==='string')note=o.note;sessionStorage.removeItem('pizza-order-note')}}catch(e){}
  if(!note){try{var q=new URLSearchParams(location.search).get('note');if(q){note=q;if(history.replaceState)history.replaceState(null,'',location.pathname+location.hash)}}catch(e){}}
  note=note.trim().slice(0,300);
  if(note&&!$('notes').value){$('notes').value=note;$('noteFrom').hidden=false}
})();

/* ---------- 憑證卡：複製代號、列印 ---------- */
$('copyCode').onclick=function(){
  var btn=this,code=$('doneCode').textContent,label=btn.textContent;
  function ok(){btn.textContent='已複製！';$('copyMsg').textContent='已複製訂位代號 '+code;setTimeout(function(){btn.textContent=label;$('copyMsg').textContent=''},2000)}
  function legacy(){
    var ta=document.createElement('textarea');ta.value=code;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);ta.select();var done=false;
    try{done=document.execCommand('copy')}catch(e){}
    document.body.removeChild(ta);
    if(done)ok();else{btn.textContent='請手動複製代號';setTimeout(function(){btn.textContent=label},2500)}
  }
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(code).then(ok,legacy);else legacy();
};
$('printBtn').onclick=function(){window.print()};

/* ---------- 跨裝置：用「代號 + 手機」查詢或取消 ---------- */
function lkMsg(t){var m=$('lkMsg');m.textContent=t||'';m.hidden=!t}
$('lkCode').addEventListener('input',function(){this.value=this.value.toUpperCase().replace(/[^A-Z0-9]/g,'')});
function renderLookup(r,phone){
  var box=$('lkResult');box.textContent='';box.hidden=false;
  var cx=r.status==='cancelled';
  var head=mk('div','lkhead');head.appendChild(mk('b','',dlabel(r.date)+' '+r.time));head.appendChild(mk('span','pill'+(cx?' cx':''),cx?'已取消':'已訂位'));box.appendChild(head);
  var dl=mk('dl');
  row(dl,'代號',r.code);row(dl,'時段',(SLOTS[r.slot]||{}).label||'');row(dl,'人數',r.party+' 位');row(dl,'座位',seatLabel(r.seating));
  row(dl,'訂位人',r.name);
  var ex=[];if(r.childSeats)ex.push('兒童座椅 '+r.childSeats+' 張');if(r.birthday)ex.push('慶生');ex.push('餐具 '+r.utensils+' 套');if(r.notes)ex.push('備註：'+r.notes);
  row(dl,'需求',ex.join('、'));box.appendChild(dl);
  if(!cx&&r.date>=ymd(today)){
    var b=mk('button','btn ghost','取消這筆訂位');b.type='button';var armed=false,tm;
    b.onclick=function(){
      if(!armed){armed=true;b.textContent='再按一次確認取消';tm=setTimeout(function(){armed=false;b.textContent='取消這筆訂位'},5000);return}
      clearTimeout(tm);b.disabled=true;b.textContent='取消中…';
      post({action:'cancel',code:r.code,phone:phone}).then(function(){
        r.status='cancelled';renderLookup(r,phone);
        var l=loadMine();l.forEach(function(x){if(x.code===r.code)x.status='cancelled'});storeMine(l);renderMine(l);
      },function(){b.disabled=false;armed=false;b.textContent='取消失敗，請來電 (02) 2345-6789'});
    };
    box.appendChild(b);
  }else if(!cx){box.appendChild(mk('p','hint','這筆訂位的日期已過，無法在線上取消。'))}
}
$('lookupForm').addEventListener('submit',function(e){
  e.preventDefault();if(lkBusy)return;
  if(!ENDPOINT){$('dbwarn').hidden=false;return}
  var code=$('lkCode').value.trim().toUpperCase(),ph=$('lkPhone').value.replace(/[\s-]/g,'');
  if(!/^[A-Z2-9]{6}$/.test(code)){lkMsg('請輸入 6 碼訂位代號（英文字母與數字）。');$('lkCode').focus();return}
  if(!/^09\d{8}$/.test(ph)){lkMsg('請輸入訂位時留的 09 開頭 10 碼手機號碼。');$('lkPhone').focus();return}
  lkMsg('');$('lkResult').hidden=true;lkBusy=true;
  var btn=$('lkBtn');btn.disabled=true;btn.textContent='查詢中…';
  var slow=setTimeout(function(){btn.textContent='正在喚醒伺服器並查詢…'},4000);
  function end(){clearTimeout(slow);lkBusy=false;btn.disabled=false;btn.textContent='查詢訂位'}
  post({action:'lookup',code:code,phone:ph}).then(function(j){
    end();var r=j.reservation;
    if(!r||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)){lkMsg('查詢結果格式不正確，請來電 (02) 2345-6789。');return}
    renderLookup(r,ph);
    saveMine(Object.assign({},r,{phone:ph}));renderMine(loadMine()); /* 順便加進這台裝置的「我的訂位」 */
  },function(err){
    end();var m=err&&err.message;
    lkMsg(m==='not_found'?'找不到這筆訂位，請確認代號與手機號碼是否正確。':m==='too_many_requests'?'查詢太頻繁，請稍等一分鐘再試。':m==='timeout'?'伺服器回應逾時（可能正在喚醒），請稍後再試。':'查詢失敗，請稍後再試，或來電 (02) 2345-6789。');
  });
});
})();
