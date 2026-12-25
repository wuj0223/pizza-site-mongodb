/* 菜單頁：口味分類篩選（沒有 JavaScript 時，七款卡片會全部顯示） */
(function(){
  var tabs=[].slice.call(document.querySelectorAll('[data-filter]'));
  var cards=[].slice.call(document.querySelectorAll('.dish'));
  var count=document.getElementById('menuCount');
  if(!tabs.length||!cards.length)return;
  function apply(f){
    var n=0;
    cards.forEach(function(c){
      var on=f==='all'||(' '+c.getAttribute('data-cat')+' ').indexOf(' '+f+' ')>-1;
      c.hidden=!on;if(on)n++;
    });
    tabs.forEach(function(t){t.setAttribute('aria-pressed',t.getAttribute('data-filter')===f?'true':'false')});
    count.textContent='顯示 '+n+' 款';
  }
  tabs.forEach(function(t){t.addEventListener('click',function(){apply(t.getAttribute('data-filter'))})});
  apply('all');
})();
