/* 菜單頁（Vue 3）：向伺服器的 GET /api/menu 取得菜單（資料庫 menu_items），再依分類篩選顯示。
   Vue 從 CDN 載入（menu.html 裡先載入 Vue，再載入這支）；Vue 載不到時，改顯示一段說明文字。 */
(function () {
  'use strict';
  var root = document.getElementById('menuApp');
  if (!root) return;

  function fail(msg) {
    root.innerHTML = '<h2 class="sr">挑選口味</h2><p class="mfail">' + msg + '</p>';
  }
  if (!window.Vue || typeof window.Vue.createApp !== 'function') {
    fail('菜單元件沒有載入成功，請重新整理頁面，或直接看下方的完整菜單圖片。');
    return;
  }

  var FILTERS = [
    { id: 'all', label: '全部' },
    { id: 'classic', label: '經典人氣' },
    { id: 'meat', label: '肉類／海鮮' },
    { id: 'veg', label: '鮮蔬' }
  ];

  var TEMPLATE =
    '<h2 class="sr">挑選口味</h2>' +
    '<div class="filters" role="group" aria-label="口味分類">' +
      '<button v-for="f in filters" :key="f.id" class="ftab" type="button" :aria-pressed="pressed(f.id)" @click="filter = f.id">{{ f.label }}</button>' +
    '</div>' +
    '<p class="mcount" role="status">{{ status }}</p>' +
    '<div v-if="error" class="mfail">' +
      '<p>菜單暫時載入失敗。請稍後再試，或直接看下方的完整菜單圖片。</p>' +
      '<button class="btn ghost" type="button" @click="load">重新載入</button>' +
    '</div>' +
    '<div v-else class="dishes">' +
      '<article v-for="d in shown" :key="d.id" class="dish" :id="\'dish-\' + d.id">' +
        '<div class="dhead"><h3>{{ d.name }} <small v-if="d.nameEn">{{ d.nameEn }}</small></h3><span class="pr">NT$ {{ d.price }}</span></div>' +
        '<span v-if="d.badge" class="badge">{{ d.badge }}</span>' +
        '<p>{{ d.desc }}</p>' +
        '<div class="actions">' +
          '<a class="btn ghost" :href="\'builder.html?preset=\' + d.id">在 3D 工坊試配</a>' +
          '<a class="btn ghost" href="reserve.html">前往訂位</a>' +
        '</div>' +
      '</article>' +
    '</div>';

  window.Vue.createApp({
    template: TEMPLATE,
    data: function () {
      return { items: [], filter: 'all', loading: true, error: false, filters: FILTERS };
    },
    computed: {
      shown: function () {
        var f = this.filter;
        return this.items.filter(function (d) { return f === 'all' || d.cats.indexOf(f) > -1; });
      },
      status: function () {
        if (this.loading) return '菜單載入中…';
        if (this.error) return '';
        return '顯示 ' + this.shown.length + ' 款';
      }
    },
    methods: {
      pressed: function (id) { return this.filter === id ? 'true' : 'false'; },
      load: function () {
        var vm = this;
        vm.loading = true; vm.error = false;
        fetch('api/menu', { cache: 'no-cache' })
          .then(function (r) { if (!r.ok) throw new Error('menu'); return r.json(); })
          .then(function (j) {
            if (!j || !Array.isArray(j.items)) throw new Error('menu');
            vm.items = j.items;
            vm.loading = false;
            vm.$nextTick(vm.jumpToHash);
          })
          .catch(function () { vm.loading = false; vm.error = true; });
      },
      /* 網址帶 #dish-xxx 時，捲到那一款（先切回「全部」，避免被篩選擋住） */
      jumpToHash: function () {
        var h = location.hash;
        if (!/^#dish-[a-z0-9_-]+$/i.test(h)) return;
        var id = h.slice(1);
        var found = this.items.some(function (d) { return 'dish-' + d.id === id; });
        if (!found) return;
        this.filter = 'all';
        this.$nextTick(function () {
          var el = document.getElementById(id);
          if (el && el.scrollIntoView) el.scrollIntoView();
        });
      }
    },
    mounted: function () { this.load(); }
  }).mount(root);
})();
