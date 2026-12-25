(function(){
var R=3;
var stage=document.getElementById('stage');
var hint=document.getElementById('hint');
/* ---------- data ---------- */
var CRUSTS=[{id:'thick',name:'加厚餅皮',sub:'鬆軟厚實',price:280,k:1,color:'#f0aa45'},{id:'thin',name:'薄脆餅皮',sub:'酥脆輕盈',price:260,k:.45,color:'#ffc866'}];
var BASE=[{id:'cheese',name:'起司',price:30,color:'#ffd23a'}];
var MEATS=[{id:'pepperoni',name:'臘腸',price:40,color:'#d4231a',n:8,size:.38},{id:'ham',name:'火腿',price:40,color:'#ff7f8f',n:6,size:.4},
 {id:'shrimp',name:'蝦仁',price:60,color:'#ff9a66',n:7,size:.3},{id:'chicken',name:'雞肉塊',price:45,color:'#e0903a',n:8,size:.3},{id:'bacon',name:'培根',price:45,color:'#e0402a',n:6,size:.4}];
var VEG=[{id:'tomato',name:'番茄',price:15,color:'#ff3b20',n:6,size:.38},{id:'olive',name:'橄欖',price:20,color:'#2a3a14',n:10,size:.18},
 {id:'basil',name:'羅勒葉',price:15,color:'#1fae3a',n:7,size:.34},{id:'onion',name:'洋蔥',price:15,color:'#d9a0f0',n:12,size:.27},
 {id:'green',name:'青椒',price:15,color:'#3ccf2a',n:9,size:.24},{id:'red',name:'紅椒',price:20,color:'#ff2a14',n:9,size:.2},
 {id:'mushroom',name:'蘑菇',price:20,color:'#f2dcae',n:8,size:.3},{id:'pineapple',name:'鳳梨',price:20,color:'#ffd51f',n:8,size:.32}];
var TOPS=MEATS.concat(VEG);
/* 經典配方（對照菜單上的食材說明；醬底不另計，所以不在配料清單裡） */
var PRESETS={
  margherita:{name:'經典瑪格麗特',ids:['cheese','basil']},
  pepperoni:{name:'經典美式臘腸',ids:['cheese','pepperoni']},
  hawaiian:{name:'夏威夷鮮果',ids:['cheese','ham','pineapple']},
  baconchicken:{name:'燻香培根雞肉',ids:['cheese','chicken','bacon','onion']},
  seafood:{name:'漁夫海鮮總匯',ids:['cheese','shrimp','red','onion','olive']},
  supreme:{name:'總匯超級豪華',ids:['cheese','pepperoni','ham','bacon','mushroom','green','red','onion','olive']},
  garden:{name:'田園鮮蔬蘑菇',ids:['cheese','tomato','mushroom','green','red','onion','olive']}
};
var QUICK=['margherita','hawaiian','supreme','seafood']; /* 面板上顯示的快捷鍵 */
var NAMES={};BASE.concat(TOPS).forEach(function(t){NAMES[t.id]=t.name});
var state={crust:null,sel:{}};
var presetTimer=0;
/* ---------- UI ---------- */
var btns={};
function chip(item,parent,sub,onclick){
  var b=document.createElement('button');b.type='button';b.className='chip';b.setAttribute('aria-pressed','false');
  b.innerHTML='<i class="sw" style="background:'+item.color+'"></i><span class="t"><b>'+item.name+'</b><span class="p">'+(sub||'')+'NT$ '+item.price+'</span></span><span class="tick">已選</span>';
  b.onclick=function(){onclick(item)};parent.appendChild(b);btns[item.id]=b;return b;
}
CRUSTS.forEach(function(c){chip(c,document.getElementById('crusts'),c.sub+' · ',pickCrust)});
BASE.forEach(function(c){chip(c,document.getElementById('base'),'+',pickTop)});
MEATS.forEach(function(c){chip(c,document.getElementById('meats'),'+',pickTop)});
VEG.forEach(function(c){chip(c,document.getElementById('veg'),'+',pickTop)});
var presetBtns={};
QUICK.forEach(function(k){
  var p=PRESETS[k],names=p.ids.map(function(i){return NAMES[i]});
  var sub=names.slice(0,3).join('、')+(names.length>3?'…共 '+names.length+' 樣':'');
  var b=document.createElement('button');b.type='button';b.className='chip preset';b.setAttribute('aria-pressed','false');
  b.innerHTML='<span class="t"><b></b><span class="p"></span></span><span class="tick">已選</span>';
  b.querySelector('b').textContent=p.name;b.querySelector('.p').textContent=sub;
  b.onclick=function(){window.pizzaPreset(p.ids)};
  document.getElementById('presets').appendChild(b);presetBtns[k]=b;
});
function refreshUI(){
  CRUSTS.forEach(function(c){btns[c.id].setAttribute('aria-pressed',state.crust===c.id)});
  var all=BASE.concat(TOPS),n=0,sum=0,names=[];
  all.forEach(function(t){var on=!!state.sel[t.id];btns[t.id].setAttribute('aria-pressed',on);btns[t.id].disabled=!state.crust;
    if(on){n++;sum+=t.price;names.push(t.name)}});
  document.getElementById('lock').style.display=state.crust?'none':'';
  var c=CRUSTS.filter(function(x){return x.id===state.crust})[0];
  document.getElementById('sumTitle').textContent=c?c.name:'尚未選擇餅皮';
  document.getElementById('sumSub').textContent=c?(n?names.join('、'):'還沒加配料'):'\u00a0';
  document.getElementById('price').textContent='NT$ '+(c?c.price+sum:0);
  hint.classList.toggle('gone',!!state.crust);
  var chosen=all.filter(function(t){return state.sel[t.id]});
  Object.keys(presetBtns).forEach(function(k){
    var ids=PRESETS[k].ids;
    var on=!!state.crust&&ids.length===chosen.length&&ids.every(function(i){return state.sel[i]});
    presetBtns[k].setAttribute('aria-pressed',on);
  });
  document.getElementById('toReserve').disabled=!state.crust;
}
/* 把目前的披薩整理成一句備註，帶到訂位頁 */
function orderNote(){
  var c=CRUSTS.filter(function(x){return x.id===state.crust})[0];if(!c)return '';
  var names=[],sum=0;
  BASE.concat(TOPS).forEach(function(t){if(state.sel[t.id]){names.push(t.name);sum+=t.price}});
  return '客製披薩：'+c.name+(names.length?'｜'+names.join('、'):'')+'（預估 NT$ '+(c.price+sum)+'）';
}
document.getElementById('toReserve').onclick=function(){
  var note=orderNote();if(!note)return;
  var url='reserve.html';
  try{sessionStorage.setItem('pizza-order-note',JSON.stringify({note:note,t:Date.now()}))}
  catch(e){url+='?note='+encodeURIComponent(note)} /* 瀏覽器不給用 sessionStorage 時，改用網址傳遞 */
  location.href=url;
};
function pickCrust(c){
  state.crust=(state.crust===c.id)?null:c.id;
  if(gl)applyCrust();
  refreshUI();
}
function pickTop(t){
  if(!state.crust)return;
  state.sel[t.id]=!state.sel[t.id];
  if(gl)applyTop(t.id);
  refreshUI();
}
document.getElementById('clear').onclick=function(){
  clearTimeout(presetTimer);
  state.crust=null;
  Object.keys(state.sel).forEach(function(k){if(state.sel[k]){state.sel[k]=false;if(gl)applyTop(k)}});
  if(gl)applyCrust();refreshUI();
};
/* ---------- 3D ---------- */
var gl=false,renderer,scene,camera,pizza,body,rim,sauce,cheese,root,plate;
var pieces=[],byKind={};
function Sp(v,k,c){this.v=v;this.t=v;this.x=0;this.k=k||110;this.c=c||10}
Sp.prototype.step=function(dt){var a=this.k*(this.t-this.v)-this.c*this.x;this.x+=a*dt;this.v+=this.x*dt};
var popS=new Sp(0,80,8),jumpY=new Sp(2.5,60,7),spinX=new Sp(4,40,6),kS=new Sp(1,120,9);
var cheeseS=new Sp(0,90,9),cheeseY=new Sp(2,60,7),cheeseOff=new Sp(0,120,14);
var spinBase=0,elev=.85,dragging=false,clock=0,lastCrustK=1;
var matCache={};
function M(color,rough,metal){var key=color+rough+metal;return matCache[key]||(matCache[key]=new THREE.MeshStandardMaterial({color:color,roughness:rough==null?.6:rough,metalness:metal||0}))}
function rng(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var rand=rng(20261217);
function lump(geo,amp){
  var p=geo.attributes.position,n=geo.attributes.normal;
  for(var i=0;i<p.count;i++){var x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    var d=amp*(Math.sin(x*5.3+y*2.1)+Math.sin(y*6.7-z*4.2));
    p.setXYZ(i,x+n.getX(i)*d,y+n.getY(i)*d,z+n.getZ(i)*d)}
  geo.computeVertexNormals();return geo;
}
function mesh(geo,mat,y){var m=new THREE.Mesh(geo,mat);if(y)m.position.y=y;return m}
function flatTorus(r,tube,arc,mat){
  var g=new THREE.TorusGeometry(r,tube,8,20,arc);var m=new THREE.Mesh(g,mat);m.rotation.x=Math.PI/2;m.position.y=tube;
  var h=new THREE.Group();h.add(m);return h;
}
function cyl(r,h,mat){var g=new THREE.CylinderGeometry(r,r,h,24);g.translate(0,h/2,0);return new THREE.Mesh(g,mat)}
function build(kind){
  var g=new THREE.Group(),i,m;
  if(kind==='tomato'){g.add(cyl(.38,.07,M('#e01e10',.5)));g.add(cyl(.31,.075,M('#ff4a2a',.4)));
    for(i=0;i<3;i++){m=cyl(.07,.08,M('#ffc9a0',.5));var a=i*2.094;m.position.set(Math.cos(a)*.15,0,Math.sin(a)*.15);g.add(m)}}
  else if(kind==='olive'){g.add(flatTorus(.14,.06,Math.PI*2,M('#2a3a14',.3)))}
  else if(kind==='ham'){
    var pts=[],n=9;for(i=0;i<=n;i++){var a=i/n*Math.PI*2,r=.4*(1+.25*(rand()-.5));pts.push(new THREE.Vector2(Math.cos(a)*r,Math.sin(a)*r*.9))}
    var s=new THREE.Shape(new THREE.SplineCurve(pts).getPoints(40));
    var eg=new THREE.ExtrudeGeometry(s,{depth:.05,bevelEnabled:false});eg.rotateX(-Math.PI/2);
    g.add(new THREE.Mesh(eg,M('#ff7f8f',.45)));
    m=cyl(.1,.056,M('#ffa8b4',.5));m.position.set(.1,0,-.05);m.scale.set(1.6,1,.6);g.add(m);}
  else if(kind==='pepperoni'){g.add(cyl(.38,.06,M('#d4231a',.4)));
    for(i=0;i<5;i++){m=cyl(.05,.064,M('#8f0f08',.5));var a2=rand()*6.28,r2=rand()*.24;m.position.set(Math.cos(a2)*r2,0,Math.sin(a2)*r2);g.add(m)}}
  else if(kind==='basil'){
    var sh=new THREE.Shape();sh.moveTo(0,0);sh.bezierCurveTo(.28,.1,.32,.45,0,.75);sh.bezierCurveTo(-.32,.45,-.28,.1,0,0);
    var lg=new THREE.ExtrudeGeometry(sh,{depth:.025,bevelEnabled:false});lg.rotateX(-Math.PI/2);lg.translate(0,0,.375);
    var leaf=new THREE.Mesh(lg,M('#1fae3a',.55));leaf.rotation.z=.12;g.add(leaf);
    var rib=new THREE.Mesh(new THREE.BoxGeometry(.015,.01,.68),M('#7fe07a',.6));rib.position.set(0,.028,0);g.add(rib);}
  else if(kind==='onion'){g.add(flatTorus(.27,.035,4.2+rand()*1.6,M('#f4d9ff',.5)));
    var in2=flatTorus(.17,.035,3.6+rand()*1.8,M('#d9a0f0',.5));in2.rotation.y=rand()*6;g.add(in2)}
  else if(kind==='green'){g.add(flatTorus(.2,.055,3.6+rand()*1.4,M('#3ccf2a',.35)))}
  else if(kind==='red'){m=new THREE.Mesh(new THREE.BoxGeometry(.3,.07,.15),M('#ff2a14',.35));m.position.y=.035;g.add(m)}
  else if(kind==='mushroom'){var ms=new THREE.Shape();ms.moveTo(-.1,-.28);ms.lineTo(.1,-.28);ms.lineTo(.1,-.04);ms.bezierCurveTo(.4,-.04,.36,.3,0,.3);ms.bezierCurveTo(-.36,.3,-.4,-.04,-.1,-.04);ms.lineTo(-.1,-.28);
    var mg=new THREE.ExtrudeGeometry(ms,{depth:.06,bevelEnabled:false});mg.rotateX(-Math.PI/2);g.add(new THREE.Mesh(mg,M('#f2dcae',.6)));
    var mc=new THREE.ExtrudeGeometry(ms,{depth:.02,bevelEnabled:false});mc.rotateX(-Math.PI/2);mc.scale(.7,1,.55);mc.translate(0,.06,-.08);g.add(new THREE.Mesh(mc,M('#b98652',.6)));}
  else if(kind==='pineapple'){var ps=new THREE.Shape();ps.absarc(0,0,.4,0,1.9,false);ps.absarc(0,0,.14,1.9,0,true);
    var pg=new THREE.ExtrudeGeometry(ps,{depth:.1,bevelEnabled:false});pg.rotateX(-Math.PI/2);g.add(new THREE.Mesh(pg,M('#ffd51f',.4)));}
  else if(kind==='shrimp'){g.add(flatTorus(.2,.07,4.3,M('#ff9a66',.4)));
    m=new THREE.Mesh(new THREE.SphereGeometry(.1,10,8),M('#ff4d2e',.45));m.scale.set(1.5,.6,.8);m.position.set(Math.cos(4.3)*.2,.06,Math.sin(4.3)*.2);g.add(m);}
  else if(kind==='chicken'){m=new THREE.Mesh(new THREE.BoxGeometry(.34,.12,.27),M('#c97a2a',.55));m.position.y=.06;g.add(m);
    var ct=new THREE.Mesh(new THREE.BoxGeometry(.28,.02,.21),M('#f5cf8e',.5));ct.position.y=.125;g.add(ct);}
  else if(kind==='bacon'){for(var ln=-1;ln<=1;ln++){for(var sg=0;sg<8;sg++){
    var bm=new THREE.Mesh(new THREE.BoxGeometry(.1,.05,.07),M(ln===0?'#ffc7b0':'#e02b20',.5));
    bm.position.set(-.35+sg*.1+.05,.025,ln*.07+Math.sin(sg*.9)*.05);g.add(bm)}}}
  return g;
}
function layout(){
  var placed=[],f=1;
  TOPS.forEach(function(t){byKind[t.id]=[];
    for(var i=0;i<t.n;i++){
      var x,z,ok=false,tries=0;
      while(!ok){
        var a=rand()*6.283,r=Math.sqrt(rand())*(2.45-t.size*.8);x=Math.cos(a)*r;z=Math.sin(a)*r;ok=true;
        for(var j=0;j<placed.length;j++){var dx=placed[j].x-x,dz=placed[j].z-z;
          if(Math.sqrt(dx*dx+dz*dz)<(placed[j].s+t.size)*.72*f){ok=false;break}}
        if(!ok&&++tries>50){tries=0;f*=.92}
      }
      placed.push({x:x,z:z,s:t.size});
      var g=build(t.id);g.visible=false;root.add(g);
      var p={g:g,kind:t.id,x:x,z:z,rot:rand()*6.283,tum:rand()-.5,rest:(t.id==='basil'?.03:t.id==='ham'?.01:0)+i*.0015,
        y:new Sp(4,70,7.5),sc:new Sp(0,120,13),on:false,t0:0,act:false};
      pieces.push(p);byKind[t.id].push(p);
    }});
}
function applyCrust(){
  var c=CRUSTS.filter(function(x){return x.id===state.crust})[0];
  if(c){
    if(popS.t===0){popS.v=0;popS.x=0;jumpY.v=2.5;jumpY.x=0;spinX.v=4;spinX.x=0;kS.v=c.k;kS.x=0;spinBase+=0}
    popS.t=1;jumpY.t=0;spinX.t=0;kS.t=c.k;
    body.material.color.set(c.color);
  }else{popS.t=0;jumpY.t=1.5;}
}
function applyTop(id){
  if(id==='cheese'){var on=!!state.sel.cheese;
    if(on&&cheeseS.t===0){cheeseS.v=0;cheeseS.x=0;cheeseY.v=2;cheeseY.x=0}
    cheeseS.t=on?1:0;cheeseY.t=on?0:1.2;cheeseOff.t=on?.05:0;return}
  var on2=!!state.sel[id];
  byKind[id].forEach(function(p,i){
    p.on=on2;p.act=true;
    if(on2){p.t0=clock+i*.07;p.y.v=4;p.y.x=0;p.y.t=0;p.sc.v=0;p.sc.x=0;p.sc.t=1}
    else{p.t0=clock;p.y.t=1.2;p.sc.t=0}
  });
}
function init(){
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
  }catch(e){document.getElementById('nogl').style.display='grid';return}
  gl=true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.LinearToneMapping;renderer.toneMappingExposure=.95;
  stage.appendChild(renderer.domElement);
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(38,1,.1,100);
  scene.add(new THREE.HemisphereLight(0xffd9b0,0x3a1008,.8));
  var key=new THREE.DirectionalLight(0xffe2bd,1.5);key.position.set(3,8,4);scene.add(key);
  var back=new THREE.PointLight(0xff6a20,1.6,30);back.position.set(-4,3,-5);scene.add(back);
  var fill=new THREE.PointLight(0xff9a50,.8,30);fill.position.set(5,2,5);scene.add(fill);
  plate=new THREE.Group();
  var pb=mesh(new THREE.CylinderGeometry(3.9,3.8,.12,64),M('#2b2623',.45,.6),-.06);plate.add(pb);
  var pr=new THREE.Mesh(new THREE.TorusGeometry(3.88,.06,8,64),M('#4a403a',.4,.6));pr.rotation.x=Math.PI/2;plate.add(pr);
  scene.add(plate);
  pizza=new THREE.Group();scene.add(pizza);
  var bg=new THREE.CylinderGeometry(R-.2,R-.2,1,48);bg.translate(0,0,0);
  body=new THREE.Mesh(bg,M('#f0aa45',.8));pizza.add(body);
  rim=new THREE.Mesh(lump(new THREE.TorusGeometry(R-.25,.3,16,64),.018),M('#e8872a',.75));rim.rotation.x=Math.PI/2;pizza.add(rim);
  sauce=mesh(new THREE.CylinderGeometry(R-.5,R-.5,.03,48),M('#e0301c',.5));pizza.add(sauce);
  cheese=new THREE.Group();
  var cb=mesh(new THREE.CylinderGeometry(R-.55,R-.55,.05,48),M('#ffd23a',.5),.025);cheese.add(cb);
  for(var i=0;i<34;i++){var a=rand()*6.283,r=Math.sqrt(rand())*(R-.8);
    var bl=new THREE.Mesh(new THREE.SphereGeometry(.2+rand()*.12,10,8),M(rand()<.25?'#f0a81c':'#ffe14d',.45));
    bl.scale.y=.28;bl.position.set(Math.cos(a)*r,.05,Math.sin(a)*r);cheese.add(bl)}
  pizza.add(cheese);cheese.visible=false;
  root=new THREE.Group();pizza.add(root);
  layout();
  pizza.visible=false;
  var down=null;
  var el=renderer.domElement;
  el.addEventListener('pointerdown',function(e){dragging=true;down={x:e.clientX,y:e.clientY};try{el.setPointerCapture(e.pointerId)}catch(_){}});
  el.addEventListener('pointermove',function(e){if(!dragging||!down)return;
    spinBase+=(e.clientX-down.x)*.01;if(e.pointerType==='mouse')elev=Math.max(.35,Math.min(1.35,elev+(e.clientY-down.y)*.005));down={x:e.clientX,y:e.clientY}});
  function up(){dragging=false;down=null}
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  window.addEventListener('resize',resize);resize();
  if(window.ResizeObserver)new ResizeObserver(resize).observe(stage);
  if(window.IntersectionObserver)new IntersectionObserver(function(e){inView=e[0].isIntersecting}).observe(stage);
  var last=performance.now();
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tick(now){
    requestAnimationFrame(tick);
    if(!inView){last=now;return}
    var dt=Math.min(.033,(now-last)/1000);last=now;clock+=dt;
    if(!dragging&&!reduce)spinBase+=dt*.25;
    popS.step(dt);jumpY.step(dt);spinX.step(dt);kS.step(dt);cheeseS.step(dt);cheeseY.step(dt);cheeseOff.step(dt);
    var s=Math.max(.0001,popS.v);
    pizza.scale.setScalar(s);pizza.position.y=jumpY.v;pizza.rotation.y=spinBase+spinX.v;
    pizza.visible=popS.v>.01||popS.t>0;
    var k=Math.max(.2,kS.v);
    body.scale.y=.5*k;body.position.y=.25*k;
    rim.scale.z=k;rim.position.y=.3*k;
    sauce.position.y=.5*k+.012;
    var cs=Math.max(.0001,cheeseS.v);
    cheese.visible=cheeseS.v>.01||cheeseS.t>0;
    cheese.scale.set(1,cs,1);cheese.scale.x=cheese.scale.z=.6+.4*Math.min(cs,1.2);
    cheese.position.y=.5*k+.015+cheeseY.v;
    root.position.y=.5*k+.02+cheeseOff.v;
    for(var i=0;i<pieces.length;i++){var p=pieces[i];if(!p.act)continue;
      if(clock<p.t0){p.g.visible=false;continue}
      p.y.step(dt);p.sc.step(dt);
      p.g.visible=true;
      p.g.position.set(p.x,p.rest+p.y.v,p.z);
      p.g.rotation.set(p.y.v*.5*p.tum,p.rot+p.y.v*.6,p.y.v*.4*p.tum);
      p.g.scale.setScalar(Math.max(.0001,p.sc.v));
      if(!p.on&&p.sc.v<.02){p.g.visible=false;p.act=false}
    }
    camera.position.set(0,Math.sin(elev)*camD,Math.cos(elev)*camD);camera.lookAt(0,.2,0);
    renderer.render(scene,camera);
  }
  requestAnimationFrame(tick);
}
var camD=12,inView=true;
function resize(){
  var w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  camD=13/Math.min(1,w/h*1.15);
}
window.pizzaPreset=function(ids){
  var want={},fresh=!state.crust;ids.forEach(function(i){want[i]=1});
  clearTimeout(presetTimer); /* 連點不同配方時，只保留最後一次 */
  if(fresh){state.crust=CRUSTS[0].id;if(gl)applyCrust()}
  function go(){if(!state.crust)return;BASE.concat(TOPS).forEach(function(t){var on=!!want[t.id];
    if(!!state.sel[t.id]!==on){state.sel[t.id]=on;if(gl)applyTop(t.id)}});refreshUI()}
  refreshUI();
  if(fresh)presetTimer=setTimeout(go,700);else go();
};
refreshUI();
if(window.THREE)init();else document.getElementById('nogl').style.display='grid';
/* 從菜單頁點「在 3D 工坊試配」進來：builder.html?preset=hawaiian */
(function(){
  var k=null;try{k=new URLSearchParams(location.search).get('preset')}catch(e){}
  if(k&&Object.prototype.hasOwnProperty.call(PRESETS,k))window.pizzaPreset(PRESETS[k].ids);
})();
})();
