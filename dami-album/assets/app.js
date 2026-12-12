/* 우리가 언젠가 같은 별을 바라본다면 · 가족 전용 성장 앨범
   - 이 폰에 저장하는 로컬 모드가 기본 (바로 체험 가능)
   - 공유 서버(Supabase)가 준비되면 같은 화면이 가족 공유 앨범으로 바뀜
   - 사진은 올릴 때 긴 변 1000px · JPEG 0.78 로 자동 압축 */
(function () {
  'use strict';

  /* ── 설정값 ─────────────────────────────────────────────── */
  var APP_VERSION = '1.1.3';
  var ALBUM_TITLE = '우리가 언젠가 같은 별을 바라본다면';
  var SB_URL = 'https://rqfazwivtimpuipuggmp.supabase.co';
  var SB_KEY = 'sb_publishable_NLzopt_kGPQq87vA6Em-Ug_Ao8ItFEM';
  var BUCKET = 'album-photos';

  var MAX_PHOTOS = 10;
  var PHOTO_MAX_SIDE = 1000;
  var PHOTO_QUALITY = 0.78;

  var NICKS = ['다미아빠', '다미엄마', '할머니', '할아버지', '외할머니', '외할아버지'];
  var DEFAULT_BABY = { name: '다미', birth: '2024-06-01' };
  var DEFAULT_FAMILY_CODE = '0601';
  var DEFAULT_COUPLE_CODE = '1004';

  var K = {
    settings: 'damiAlbum.settings.v1',
    session: 'damiAlbum.session.v1',
    likes: 'damiAlbum.likes.v1',
    pins: 'damiAlbum.pins.v1',
    cache: 'damiAlbum.cache.v1'
  };

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var VIS = {
    family: { label: '전체 가족' },
    couple: { label: '부부만' }
  };

  /* 테스트용 오류 수집 */
  window.__albumErrors = [];
  window.addEventListener('error', function (e) { try { window.__albumErrors.push(String(e.message)); } catch (x) {} });
  window.addEventListener('unhandledrejection', function (e) {
    try { window.__albumErrors.push('rejection: ' + ((e.reason && e.reason.message) || e.reason)); } catch (x) {}
  });

  /* ── 작은 도구들 ────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function debounce(fn, ms) {
    var t = 0;
    return function () {
      var self = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function parseISO(s) {
    var p = String(s || '').split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    if (!y) return new Date();
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function fmtDot(iso) {
    var d = parseISO(iso);
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function fmtSlash(iso) {
    var d = parseISO(iso);
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function weekdayOf(iso) { return WEEKDAYS[parseISO(iso).getDay()]; }
  function monthKey(iso) { var d = parseISO(iso); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function monthLabel(key) {
    var p = String(key).split('-');
    return p[0] + '년 ' + parseInt(p[1], 10) + '월';
  }
  function monthsBetween(birthISO, dateISO) {
    var b = parseISO(birthISO), d = parseISO(dateISO);
    var m = (d.getFullYear() - b.getFullYear()) * 12 + (d.getMonth() - b.getMonth());
    if (d.getDate() < b.getDate()) m -= 1;
    return Math.max(0, m);
  }
  function daysBetween(birthISO, dateISO) {
    var b = parseISO(birthISO), d = parseISO(dateISO);
    return Math.floor((d.getTime() - b.getTime()) / 86400000);
  }
  function ageText(dateISO) {
    var m = monthsBetween(settings.baby.birth, dateISO);
    var d = daysBetween(settings.baby.birth, dateISO);
    return { months: m, days: d, text: '생후 ' + m + '개월' };
  }
  function ageBucketKey(months) {
    return (Math.floor(months / 6) * 6) + '-' + (Math.floor(months / 6) * 6 + 5);
  }
  function ageBucketLabel(key) {
    var p = key.split('-');
    return p[0] + '~' + p[1] + '개월';
  }
  function fmtBytes(n) {
    if (!n) return '0 KB';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function relTime(ms) {
    if (!ms) return '';
    var diff = Date.now() - ms;
    if (diff < 60000) return '방금';
    if (diff < 3600000) return Math.round(diff / 60000) + '분 전';
    var d = new Date(ms);
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function josa(word, withBatchim, withoutBatchim) {
    var t = String(word == null ? '' : word).trim();
    if (!t) return withBatchim;
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return withBatchim;
    return ((c - 0xac00) % 28) === 0 ? withoutBatchim : withBatchim;
  }

  function lsGet(k, dflt) {
    try { var v = localStorage.getItem(k); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  /* ── 상태 ──────────────────────────────────────────────── */
  var settings = {
    baby: { name: DEFAULT_BABY.name, birth: DEFAULT_BABY.birth },
    familyCode: DEFAULT_FAMILY_CODE,
    coupleCode: DEFAULT_COUPLE_CODE,
    me: ''
  };
  var pins = {};        // 이 폰에서 올린 글의 4자리 비밀번호 { postId: pin }
  var myLikes = {};     // 이 폰에서 누른 하트 { postId: true }

  var S = {
    server: 'unknown',     // ready | not_setup | offline
    mode: 'local',         // local | shared
    posts: [],
    coupleOn: false,
    loading: false,
    syncing: false,
    lastSync: 0,
    error: '',
    filter: { vis: 'all', age: 'all', month: 'all', q: '' },
    sort: 'desc',
    openComments: {}
  };

  function loadSettings() {
    var s = lsGet(K.settings, null);
    if (s && typeof s === 'object') {
      settings.baby.name = (s.baby && s.baby.name) ? String(s.baby.name) : DEFAULT_BABY.name;
      settings.baby.birth = (s.baby && s.baby.birth) ? String(s.baby.birth) : DEFAULT_BABY.birth;
      settings.familyCode = s.familyCode ? String(s.familyCode) : DEFAULT_FAMILY_CODE;
      settings.coupleCode = s.coupleCode ? String(s.coupleCode) : DEFAULT_COUPLE_CODE;
      settings.me = s.me ? String(s.me) : '';
    }
    pins = lsGet(K.pins, {}) || {};
    myLikes = lsGet(K.likes, {}) || {};
  }
  function saveSettings() {
    lsSet(K.settings, {
      baby: settings.baby,
      familyCode: settings.familyCode,
      coupleCode: settings.coupleCode,
      me: settings.me
    });
  }
  function savePins() { lsSet(K.pins, pins); }
  function saveLikes() { lsSet(K.likes, myLikes); }

  /* ── 이 폰 저장소 (IndexedDB, 실패하면 localStorage) ────── */
  var Store = (function () {
    var DB = 'damiAlbum.db', VER = 1, OS = 'posts';
    var dbp = null, fallback = false;

    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (resolve, reject) {
        if (!('indexedDB' in window)) { reject(new Error('no-idb')); return; }
        var req;
        try { req = indexedDB.open(DB, VER); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(OS)) db.createObjectStore(OS, { keyPath: 'id' });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('idb-error')); };
        req.onblocked = function () { reject(new Error('idb-blocked')); };
      });
      return dbp;
    }

    function tx(mode, fn) {
      return open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var t = db.transaction(OS, mode);
          var store = t.objectStore(OS);
          var out = fn(store, resolve, reject);
          t.onerror = function () { reject(t.error || new Error('tx-error')); };
          return out;
        });
      });
    }

    function lsAll() { return lsGet('damiAlbum.posts.v1', []) || []; }
    function lsSave(list) { return lsSet('damiAlbum.posts.v1', list); }

    return {
      available: function () { return !fallback && 'indexedDB' in window; },
      all: function () {
        if (fallback) return Promise.resolve(lsAll());
        return tx('readonly', function (store, resolve) {
          var r = store.getAll();
          r.onsuccess = function () { resolve(r.result || []); };
          r.onerror = function () { resolve([]); };
        }).catch(function () { fallback = true; return lsAll(); });
      },
      put: function (post) {
        if (fallback) { var l = lsAll(); var i = -1; for (var k = 0; k < l.length; k++) if (l[k].id === post.id) i = k; if (i >= 0) l[i] = post; else l.push(post); return Promise.resolve(lsSave(l)); }
        return tx('readwrite', function (store, resolve) {
          var r = store.put(post);
          r.onsuccess = function () { resolve(true); };
          r.onerror = function () { resolve(false); };
        }).catch(function () { fallback = true; var l = lsAll(); l.push(post); return lsSave(l); });
      },
      del: function (id) {
        if (fallback) { return Promise.resolve(lsSave(lsAll().filter(function (p) { return p.id !== id; }))); }
        return tx('readwrite', function (store, resolve) {
          var r = store.delete(id);
          r.onsuccess = function () { resolve(true); };
          r.onerror = function () { resolve(false); };
        }).catch(function () { return false; });
      },
      clear: function () {
        if (fallback) return Promise.resolve(lsSave([]));
        return tx('readwrite', function (store, resolve) {
          var r = store.clear();
          r.onsuccess = function () { resolve(true); };
          r.onerror = function () { resolve(false); };
        }).catch(function () { return false; });
      }
    };
  })();

  /* ── Supabase (공유 서버) ──────────────────────────────── */
  function sbHeaders(extra) {
    var h = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Accept: 'application/json' };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    return h;
  }

  function sbFetch(path, opts, ms) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      var ctrl = null, timer = 0, done = false;
      function finish(fn, arg) { if (done) return; done = true; clearTimeout(timer); fn(arg); }
      try { if ('AbortController' in window) { ctrl = new AbortController(); opts.signal = ctrl.signal; } } catch (e) {}
      timer = setTimeout(function () {
        try { if (ctrl) ctrl.abort(); } catch (e) {}
        var err = new Error('서버 응답이 느려요'); err.kind = 'timeout';
        finish(reject, err);
      }, ms || 9000);
      fetch(SB_URL + path, opts).then(function (res) {
        return res.text().then(function (text) {
          if (!res.ok) {
            var e = new Error('HTTP ' + res.status);
            e.status = res.status; e.body = text; e.kind = 'http';
            try { var j = JSON.parse(text); e.detail = j.message || j.error || j.hint || ''; } catch (x) { e.detail = ''; }
            finish(reject, e);
          } else {
            var data = null;
            try { data = text ? JSON.parse(text) : null; } catch (x) { data = text; }
            finish(resolve, data);
          }
        });
      }).catch(function (err) {
        err = err || new Error('네트워크 오류');
        err.kind = err.kind || 'network';
        finish(reject, err);
      });
    });
  }

  function rpc(name, args, ms) {
    return sbFetch('/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: sbHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(args || {})
    }, ms);
  }

  function probeServer() {
    return rpc('check_album_couple_code', { p_code: '__probe__' }, 7000)
      .then(function () { return 'ready'; })
      .catch(function (err) {
        if (err && (err.status === 404 || err.status === 400)) return 'not_setup';
        if (err && (err.status === 401 || err.status === 403)) return 'not_setup';
        return 'offline';
      });
  }

  function photoUrl(path) {
    return SB_URL + '/storage/v1/object/public/' + BUCKET + '/' + String(path).split('/').map(encodeURIComponent).join('/');
  }

  function uploadPhotoObject(path, dataUrl) {
    return new Promise(function (resolve, reject) {
      var blob;
      try { blob = dataUrlToBlob(dataUrl); } catch (e) { reject(e); return; }
      var xhr = new XMLHttpRequest();
      xhr.open('POST', SB_URL + '/storage/v1/object/' + BUCKET + '/' + path, true);
      xhr.setRequestHeader('apikey', SB_KEY);
      xhr.setRequestHeader('Authorization', 'Bearer ' + SB_KEY);
      xhr.setRequestHeader('Content-Type', 'image/jpeg');
      xhr.setRequestHeader('x-upsert', 'true');
      xhr.timeout = 30000;
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) resolve(true);
        else reject(new Error('사진 전송 실패 (' + xhr.status + ')'));
      };
      xhr.onerror = function () { reject(new Error('사진 전송 중 연결이 끊겼어요')); };
      xhr.ontimeout = function () { reject(new Error('사진 전송이 너무 느려요')); };
      xhr.send(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1]);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function normalizeRow(row) {
    return {
      id: 's:' + row.id,
      remoteId: row.id,
      takenOn: row.taken_on,
      memo: row.memo || '',
      visibility: row.visibility === 'couple' ? 'couple' : 'family',
      author: row.author || '',
      likes: typeof row.likes === 'number' ? row.likes : (parseInt(row.likes, 10) || 0),
      createdAt: Date.parse(row.created_at) || 0,
      photos: (row.photos || []).map(function (p) { return { id: p.id, path: p.path, sort: p.sort }; }),
      comments: (row.comments || []).map(function (c) {
        return { id: c.id, author: c.author || '', body: c.body || '', createdAt: Date.parse(c.created_at) || 0 };
      }),
      remote: true
    };
  }

  function fetchFeed() {
    var arg = (S.coupleOn && settings.coupleCode) ? settings.coupleCode : '';
    return rpc('album_feed', { p_couple_code: arg }, 12000).then(function (data) {
      var rows = Array.isArray(data) ? data : (data && data.album_feed) || [];
      return rows.map(normalizeRow);
    });
  }

  /* 공유 캐시 (서버가 잠시 쉬어도 앨범이 보이도록) */
  function cacheFeed(posts) {
    try {
      var slim = posts.slice(0, 200).map(function (p) {
        return {
          id: p.remoteId, taken_on: p.takenOn, memo: p.memo, visibility: p.visibility,
          author: p.author, likes: p.likes, created_at: new Date(p.createdAt).toISOString(),
          photos: p.photos.map(function (x) { return { id: x.id, path: x.path, sort: x.sort }; }),
          comments: p.comments.map(function (c) {
            return { id: c.id, author: c.author, body: c.body, created_at: new Date(c.createdAt).toISOString() };
          })
        };
      });
      lsSet(K.cache, slim);
    } catch (e) {}
  }
  function readCache() {
    var rows = lsGet(K.cache, null);
    if (!rows || !rows.length) return [];
    return rows.map(normalizeRow);
  }

  /* ── 사진 압축 ─────────────────────────────────────────── */
  function compressPhoto(file) {
    return new Promise(function (resolve, reject) {
      var type = file.type || '';
      if (type && !/^image\//.test(type)) { reject(new Error('사진 파일이 아니에요')); return; }
      var url;
      try { url = URL.createObjectURL(file); } catch (e) { reject(new Error('사진을 열 수 없어요')); return; }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error('사진 크기를 읽지 못했어요');
          var scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          var ctx = c.getContext('2d');
          if (/png|webp|gif/i.test(type)) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch); }
          ctx.drawImage(img, 0, 0, cw, ch);
          var dataUrl = c.toDataURL('image/jpeg', PHOTO_QUALITY);
          URL.revokeObjectURL(url);
          resolve({ src: dataUrl, w: cw, h: ch });
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        var e = new Error('이 사진 형식은 브라우저가 열 수 없어요');
        e.kind = 'decode';
        reject(e);
      };
      img.src = url;
    });
  }

  /* ── 토스트 / 시트 / 대화상자 ──────────────────────────── */
  var toastTimer = 0;
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
  }

  var openSheets = [];
  function openSheet(opts) {
    var root = $('modal-root');
    var scrim = document.createElement('div');
    scrim.className = 'scrim';
    var sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');

    var head = document.createElement('div');
    head.className = 'sheet-head';
    head.innerHTML = '<div><h2>' + esc(opts.title || '') + '</h2>' +
      (opts.sub ? '<p class="sheet-sub">' + esc(opts.sub) + '</p>' : '') + '</div>' +
      '<button class="sheet-x" type="button" aria-label="닫기">✕</button>';
    sheet.appendChild(head);

    var body = document.createElement('div');
    body.className = 'sheet-body';
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);
    sheet.appendChild(body);

    var foot = null;
    if (opts.foot) {
      foot = document.createElement('div');
      foot.className = 'sheet-foot';
      if (typeof opts.foot === 'string') foot.innerHTML = opts.foot;
      else foot.appendChild(opts.foot);
      sheet.appendChild(foot);
    }

    scrim.appendChild(sheet);
    root.appendChild(scrim);
    document.body.style.overflow = 'hidden';

    var handle = {
      el: sheet, body: body, foot: foot,
      close: function () {
        if (!scrim.parentNode) return;
        scrim.parentNode.removeChild(scrim);
        openSheets = openSheets.filter(function (h) { return h !== handle; });
        if (!openSheets.length) document.body.style.overflow = '';
        if (typeof opts.onClose === 'function') opts.onClose();
      }
    };
    openSheets.push(handle);

    function onScrim(e) { if (e.target === scrim) handle.close(); }
    scrim.addEventListener('click', onScrim);
    head.querySelector('.sheet-x').addEventListener('click', function () { handle.close(); });

    sheet.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); handle.close(); }
    });

    var focusable = sheet.querySelector('input, textarea, button:not(.sheet-x)');
    if (focusable) setTimeout(function () { try { focusable.focus({ preventScroll: true }); } catch (e) {} }, 220);

    return handle;
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var scrim = document.createElement('div');
      scrim.className = 'scrim';
      scrim.style.zIndex = 70;
      var box = document.createElement('div');
      box.className = 'dialog';
      box.innerHTML = '<h3>' + esc(opts.title || '확인') + '</h3>' +
        '<p>' + (opts.html || esc(opts.message || '')) + '</p>' +
        '<div class="dialog-btns"><button class="d-cancel" type="button"></button>' +
        '<button class="d-ok' + (opts.danger ? ' danger' : '') + '" type="button"></button></div>';
      box.querySelector('.d-cancel').textContent = opts.cancelText || '취소';
      box.querySelector('.d-ok').textContent = opts.okText || '확인';
      scrim.appendChild(box);
      $('modal-root').appendChild(scrim);
      document.body.style.overflow = 'hidden';

      function done(v) {
        if (scrim.parentNode) scrim.parentNode.removeChild(scrim);
        if (!openSheets.length && !document.querySelector('.scrim')) document.body.style.overflow = '';
        resolve(v);
      }
      box.querySelector('.d-cancel').addEventListener('click', function () { done(false); });
      box.querySelector('.d-ok').addEventListener('click', function () { done(true); });
      if (!opts.noScrimClose) scrim.addEventListener('click', function (e) { if (e.target === scrim) done(false); });
      setTimeout(function () { try { box.querySelector('.d-ok').focus(); } catch (e) {} }, 60);
    });
  }

  function askPin(opts) {
    return new Promise(function (resolve) {
      var scrim = document.createElement('div');
      scrim.className = 'scrim';
      scrim.style.zIndex = 70;
      var box = document.createElement('div');
      box.className = 'dialog';
      box.innerHTML = '<h3>' + esc(opts.title || '비밀번호 확인') + '</h3>' +
        '<p>' + esc(opts.message || '') + '</p>' +
        '<input class="input" type="tel" inputmode="numeric" maxlength="4" placeholder="0000" aria-label="4자리 비밀번호">' +
        '<div class="dialog-btns"><button class="d-cancel" type="button"></button><button class="d-ok" type="button"></button></div>';
      box.querySelector('.input').value = '';
      box.querySelector('.d-cancel').textContent = '취소';
      box.querySelector('.d-ok').textContent = '확인';
      scrim.appendChild(box);
      $('modal-root').appendChild(scrim);
      document.body.style.overflow = 'hidden';
      var input = box.querySelector('.input');
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 80);

      function done(v) {
        if (scrim.parentNode) scrim.parentNode.removeChild(scrim);
        if (!openSheets.length && !document.querySelector('.scrim')) document.body.style.overflow = '';
        resolve(v);
      }
      box.querySelector('.d-cancel').addEventListener('click', function () { done(null); });
      box.querySelector('.d-ok').addEventListener('click', function () { done(input.value.trim() || null); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') done(input.value.trim() || null); });
    });
  }

  /* ── 화면: 잠금 ───────────────────────────────────────── */
  function isUnlocked() {
    var s = lsGet(K.session, null);
    return !!(s && s.unlocked);
  }

  function showGate() {
    $('gate').hidden = false;
    $('app').hidden = true;
    var hint = $('gate-hint');
    if (settings.familyCode === DEFAULT_FAMILY_CODE) {
      hint.innerHTML = '처음이면 <b>' + DEFAULT_FAMILY_CODE + '</b> 로 들어와요.<br>들어간 뒤 설정에서 우리 가족만 아는 숫자로 바꿔 주세요.';
    } else {
      hint.innerHTML = '초대 코드는 가족에게 물어봐 주세요.';
    }
    var input = $('gate-code');
    input.value = '';
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 200);
  }

  function tryGate() {
    var input = $('gate-code');
    var code = String(input.value || '').replace(/\D/g, '');
    var err = $('gate-err');
    if (!code) { err.textContent = '초대 코드를 넣어 주세요'; return; }
    if (code === String(settings.familyCode)) {
      err.textContent = '';
      lsSet(K.session, { unlocked: true, at: Date.now() });
      startApp();
    } else {
      err.textContent = '코드가 맞지 않아요. 가족에게 물어봐 주세요.';
      input.value = '';
      input.focus();
    }
  }

  /* ── 화면: 앨범 ───────────────────────────────────────── */
  function startApp() {
    $('gate').hidden = true;
    $('app').hidden = false;
    renderAll();
    refresh();
    if (!settings.me) setTimeout(openNicknameSheet, 420);
  }

  function renderAll() {
    var qEl = $('q');
    var qc = $('q-clear');
    if (qEl && qc) qc.hidden = !qEl.value;
    renderHero();
    renderChips();
    renderMonthSelect();
    renderList();
    renderCoupleBanner();
  }

  function renderCoupleBanner() {
    $('couple-banner').hidden = !S.coupleOn;
  }

  function renderHero() {
    $('brand-title').textContent = ALBUM_TITLE;
    $('baby-name').textContent = settings.baby.name;
    var age = ageText(todayISO());
    $('hero-age').textContent = '생후 ' + Math.max(0, monthsBetween(settings.baby.birth, todayISO())) + '개월';
    $('hero-kicker').textContent = fmtDot(todayISO()) + ' (' + weekdayOf(todayISO()) + ') 기준';

    var mine = S.posts.filter(function (p) { return p.visibility !== 'couple' || S.coupleOn; });
    var photoCount = 0, likeCount = 0, dayCount = 0;
    mine.forEach(function (p) {
      photoCount += (p.photos || []).length;
      likeCount += (p.likes || 0);
      dayCount += 1;
    });
    var d = daysBetween(settings.baby.birth, todayISO());
    $('hero-meta').innerHTML = '<span>' + (d >= 0 ? 'D+' + d : 'D' + d) + '</span><span>사진 ' + photoCount + '장</span><span>추억 ' + dayCount + '</span>';
    $('hero-stamp').innerHTML = '<div><b>' + photoCount + '</b><small>사진</small></div>';
  }

  function ageBucketsForData() {
    var maxM = monthsBetween(settings.baby.birth, todayISO());
    S.posts.forEach(function (p) {
      var m = monthsBetween(settings.baby.birth, p.takenOn);
      if (m > maxM) maxM = m;
    });
    maxM = clamp(maxM, 6, 240);
    var out = [];
    for (var m = 0; m <= maxM; m += 6) out.push(m + '-' + (m + 5));
    return out;
  }

  function renderChips() {
    var vis = $('vis-chips');
    var items = [
      { id: 'all', label: '전체' },
      { id: 'family', label: '전체 가족' },
      { id: 'couple', label: S.coupleOn ? '부부만' : '부부만 🔒' }
    ];
    vis.innerHTML = items.map(function (it) {
      return '<button class="fchip' + (it.id === 'couple' && !S.coupleOn ? ' lock-chip' : '') + '" type="button" data-vis="' + it.id + '" aria-pressed="' + (S.filter.vis === it.id) + '">' + esc(it.label) + '</button>';
    }).join('');

    var ages = $('age-chips');
    var buckets = ageBucketsForData();
    var html = '<button class="fchip" type="button" data-age="all" aria-pressed="' + (S.filter.age === 'all') + '">전체 월령</button>';
    buckets.forEach(function (k) {
      html += '<button class="fchip" type="button" data-age="' + k + '" aria-pressed="' + (S.filter.age === k) + '">' + ageBucketLabel(k) + '</button>';
    });
    ages.innerHTML = html;
  }

  function renderMonthSelect() {
    var sel = $('month-sel');
    var keys = {};
    S.posts.forEach(function (p) {
      if (p.visibility === 'couple' && !S.coupleOn) return;
      keys[monthKey(p.takenOn)] = true;
    });
    var list = Object.keys(keys).sort().reverse();
    if (S.filter.month !== 'all' && list.indexOf(S.filter.month) < 0) S.filter.month = 'all';
    var html = '<option value="all">전체</option>' + list.map(function (k) {
      return '<option value="' + k + '"' + (S.filter.month === k ? ' selected' : '') + '>' + monthLabel(k) + '</option>';
    }).join('');
    sel.innerHTML = html;
  }

  function matches(post) {
    if (post.visibility === 'couple' && !S.coupleOn) return false;
    if (S.filter.vis === 'family' && post.visibility !== 'family') return false;
    if (S.filter.vis === 'couple' && post.visibility !== 'couple') return false;
    if (S.filter.age !== 'all' && ageBucketKey(monthsBetween(settings.baby.birth, post.takenOn)) !== S.filter.age) return false;
    if (S.filter.month !== 'all' && monthKey(post.takenOn) !== S.filter.month) return false;
    var q = S.filter.q.trim().toLowerCase();
    if (q) {
      var hay = [post.memo || '', post.author || '', fmtDot(post.takenOn)].concat((post.comments || []).map(function (c) { return c.author + ' ' + c.body; })).join(' ').toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }

  function sortedPosts() {
    var list = S.posts.filter(matches);
    list.sort(function (a, b) {
      var ka = parseISO(a.takenOn).getTime() + (a.createdAt ? a.createdAt % 1000 : 0);
      var kb = parseISO(b.takenOn).getTime() + (b.createdAt ? b.createdAt % 1000 : 0);
      return S.sort === 'desc' ? kb - ka : ka - kb;
    });
    return list;
  }

  function photoSrc(ph) {
    if (!ph) return '';
    if (ph.src) return ph.src;
    if (ph.path) return photoUrl(ph.path);
    return '';
  }

  function photosHtml(post) {
    var phs = post.photos || [];
    var n = phs.length;
    if (!n) return '';
    var g = Math.min(6, n);
    var html = '<div class="photos g' + g + '" data-post="' + esc(post.id) + '">';
    phs.slice(0, 6).forEach(function (ph, i) {
      var more = (i === 5 && n > 6) ? '<span class="ph-more">+' + (n - 5) + '</span>' : '';
      html += '<button class="ph" type="button" data-open="' + esc(post.id) + '" data-i="' + i + '" aria-label="사진 ' + (i + 1) + ' 크게 보기">' +
        '<img src="' + esc(photoSrc(ph)) + '" loading="lazy" decoding="async" alt="' + esc((post.memo || settings.baby.name + ' 사진').slice(0, 40)) + '">' + more + '</button>';
    });
    html += '</div>';
    return html;
  }

  function commentsHtml(post) {
    var open = !!S.openComments[post.id];
    var list = (post.comments || []).slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    var inner = list.length
      ? list.map(function (c) {
          var mine = settings.me && c.author === settings.me;
          return '<div class="cmt"><span class="cmt-author">' + esc(c.author || '가족') + '</span>' +
            '<span class="cmt-body">' + esc(c.body) + '</span>' +
            (mine ? '<button class="cmt-del" type="button" data-delcmt="' + esc(c.id) + '" data-post="' + esc(post.id) + '" aria-label="댓글 삭제">✕</button>' : '') +
            '</div>';
        }).join('')
      : '<p class="cmt-empty">아직 댓글이 없어요. 첫 마음을 남겨 주세요.</p>';
    return '<div class="comments"' + (open ? '' : ' hidden') + ' data-cmtbox="' + esc(post.id) + '">' +
      '<div class="cmt-list">' + inner + '</div>' +
      '<div class="cmt-form"><input type="text" maxlength="200" placeholder="' + esc((settings.me || '가족') + josa(settings.me || '가족', '으로', '로') + ' 댓글 남기기') + '" aria-label="댓글 입력">' +
      '<button type="button" data-sendcmt="' + esc(post.id) + '">남기기</button></div></div>';
  }

  function cardHtml(post) {
    var age = ageText(post.takenOn);
    var likeCount = post.likes || 0;
    var liked = !!myLikes[post.id];
    var cm = (post.comments || []).length;
    var stampBits = [fmtDot(post.takenOn) + ' (' + weekdayOf(post.takenOn) + ')', '생후 ' + age.months + '개월'];
    if (age.days >= 0) stampBits.push('D+' + age.days);
    return '<article class="card" data-card="' + esc(post.id) + '">' +
      '<div class="card-top">' +
      '<span class="author-badge">' + esc(post.author || '우리 가족') + '</span>' +
      (post.visibility === 'couple' ? '<span class="vis-badge">💑 부부만</span>' : '') +
      (post.pending ? '<span class="vis-badge pending">전송 대기</span>' : '') +
      '<button class="more-btn" type="button" data-more="' + esc(post.id) + '" aria-label="더 보기">⋯</button>' +
      '</div>' +
      photosHtml(post) +
      (post.memo ? '<p class="memo">' + esc(post.memo) + '</p>' : '') +
      '<div class="card-foot">' +
      '<span class="stamp">' + stampBits.join(' · ') + '</span>' +
      '<div class="acts">' +
      '<button class="act like' + (liked ? ' liked' : '') + '" type="button" data-like="' + esc(post.id) + '" aria-label="하트">' +
      '<svg viewBox="0 0 24 24" fill="' + (liked ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.1"><path d="M12 20s-7-4.4-7-9.2A4.2 4.2 0 0 1 12 8a4.2 4.2 0 0 1 7 2.8C19 15.6 12 20 12 20z"/></svg>' +
      '<span>' + likeCount + '</span></button>' +
      '<button class="act cmt" type="button" data-cmt="' + esc(post.id) + '" aria-label="댓글">💬 <span>' + cm + '</span></button>' +
      '</div></div>' + commentsHtml(post) + '</article>';
  }

  function hiddenCoupleCount() {
    if (S.coupleOn) return 0;
    return S.posts.filter(function (p) { return p.visibility === 'couple'; }).length;
  }

  function emptyHtml(hidden) {
    if (!S.posts.length) {
      return '<div class="empty"><div class="em-icon">🍼</div><h3>아직 담긴 사진이 없어요</h3>' +
        '<p>' + esc(ALBUM_TITLE) + '<br>여기에 첫 사진을 담아 보세요.<br>올린 날짜로 생후 개월수가 자동으로 붙어요.</p>' +
        '<button class="btn-primary" type="button" id="empty-add">첫 사진 올리기</button></div>';
    }
    if (hidden) {
      return '<div class="empty"><div class="em-icon">💑</div><h3>부부만 보기 사진만 있어요</h3>' +
        '<p>부부 코드를 넣으면 ' + hidden + '장이 열려요.</p>' +
        '<button class="btn-soft" type="button" id="empty-couple">부부 코드로 열기</button></div>';
    }
    return '<div class="empty"><div class="em-icon">🔍</div><h3>조건에 맞는 사진이 없어요</h3>' +
      '<p>검색어나 필터를 바꿔 보세요.</p>' +
      '<button class="btn-soft" type="button" id="reset-filter">필터 초기화</button></div>';
  }

  function syncLine() {
    if (S.loading) return '<div class="sync-note"><span class="dot"></span>사진을 불러오는 중…</div>';
    if (S.mode === 'shared') {
      return '<div class="sync-note"><span class="dot"></span>가족과 함께 보는 중 · ' + (S.lastSync ? relTime(S.lastSync) + ' 동기화' : '동기화됨') + '</div>';
    }
    if (S.server === 'not_setup') {
      return '<div class="sync-note warn"><span class="dot"></span>이 폰에만 저장 중 · 공유 서버는 아직 준비 전이에요</div>';
    }
    if (S.server === 'offline') {
      return '<div class="sync-note warn"><span class="dot"></span>이 폰에만 저장 중 · 공유 서버에 닿지 않아요</div>';
    }
    return '<div class="sync-note"><span class="dot"></span>이 폰에 저장하는 중</div>';
  }

  function renderList() {
    var el = $('timeline');
    var list = sortedPosts();
    var hidden = hiddenCoupleCount();
    var html = syncLine();
    if (!list.length && S.loading) { el.innerHTML = html; return; }
    if (hidden && list.length) {
      html += '<div class="couple-banner" style="margin:0 2px 12px">' +
        '<span>💑 부부만 보기 사진 ' + hidden + '장이 잠겨 있어요</span>' +
        '<button type="button" id="open-couple">부부 코드로 열기</button></div>';
    }
    if (!list.length) {
      html += emptyHtml(hidden);
      el.innerHTML = html;
      var ea = $('empty-add');
      if (ea) ea.addEventListener('click', openUploadSheet);
      var ec = $('empty-couple');
      if (ec) ec.addEventListener('click', toggleCoupleMode);
      var oc0 = $('open-couple');
      if (oc0) oc0.addEventListener('click', toggleCoupleMode);
      var rf = $('reset-filter');
      if (rf) rf.addEventListener('click', function () {
        S.filter = { vis: 'all', age: 'all', month: 'all', q: '' };
        $('q').value = '';
        renderAll();
      });
      return;
    }
    var groups = [];
    var index = {};
    list.forEach(function (p) {
      var mk = monthKey(p.takenOn);
      if (!index[mk]) { index[mk] = { key: mk, posts: [] }; groups.push(index[mk]); }
      index[mk].posts.push(p);
    });
    groups.forEach(function (g) {
      var m = monthsBetween(settings.baby.birth, g.posts[0].takenOn);
      html += '<div class="month-head"><h3>' + monthLabel(g.key) + '</h3>' +
        '<span class="month-age">생후 ' + m + '개월</span>' +
        '<span class="month-count">' + g.posts.length + '개</span></div>';
      g.posts.forEach(function (p) { html += cardHtml(p); });
    });
    el.innerHTML = html;
    var oc = $('open-couple');
    if (oc) oc.addEventListener('click', toggleCoupleMode);
  }

  function softRender() {
    var y = window.scrollY;
    renderHero();
    renderMonthSelect();
    renderList();
    try { window.scrollTo(0, y); } catch (e) {}
  }

  function findPost(id) {
    for (var i = 0; i < S.posts.length; i++) if (S.posts[i].id === id) return S.posts[i];
    return null;
  }

  function persistLocal(post) {
    if (!post || post.remote) return Promise.resolve();
    return Promise.resolve(Store.put(post)).catch(function () {});
  }

  /* ── 데이터 새로고침 ───────────────────────────────────── */
  function localOnly() {
    return Store.all().then(function (posts) {
      return posts.filter(function (p) { return p && p.id; }).sort(function (a, b) {
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
    });
  }

  function refresh(opts) {
    opts = opts || {};
    S.loading = !opts.silent;
    S.error = '';
    if (!opts.silent) renderList();

    return probeServer().then(function (state) {
      S.server = state;
      if (state !== 'ready') {
        S.mode = 'local';
        S.lastSync = 0;
        return localOnly().then(function (posts) { S.posts = posts; });
      }
      S.mode = 'shared';
      return fetchFeed().then(function (feed) {
        cacheFeed(feed);
        S.lastSync = Date.now();
        return localOnly().then(function (locals) {
          var pending = locals.map(function (p) { p.pending = true; return p; });
          S.posts = pending.concat(feed);
          S.loading = false;
          afterLoad();
          return autoRetryPending();
        });
      }).catch(function (err) {
        S.mode = 'local';
        S.error = (err && err.message) || '불러오지 못했어요';
        var cached = readCache();
        return localOnly().then(function (locals) {
          var pending = locals.filter(function (p) { return p.pending; });
          S.posts = pending.concat(cached);
          S.lastSync = cached.length ? S.lastSync : 0;
        });
      });
    }).then(function () {
      S.loading = false;
      S.syncing = false;
      afterLoad();
    });
  }

  function afterLoad() {
    renderAll();
  }

  function autoRetryPending() {
    var pending = S.posts.filter(function (p) { return p.pending && !p.remote; });
    if (!pending.length) return Promise.resolve();
    var chain = Promise.resolve();
    pending.forEach(function (p) {
      chain = chain.then(function () { return pushShared(p).catch(function () {}); });
    });
    return chain;
  }

  /* ── 올리기 ───────────────────────────────────────────── */
  var draft = null;

  function openUploadSheet() {
    if (!settings.me) { openNicknameSheet(openUploadSheet); return; }
    draft = { photos: [], takenOn: todayISO(), memo: '', visibility: 'family', busy: false };

    var body = document.createElement('div');
    body.innerHTML =
      '<div class="pick">' +
      '<button class="pick-btn" type="button" id="pick-album"><span class="pi">🖼️</span>사진 선택</button>' +
      '<button class="pick-btn" type="button" id="pick-camera"><span class="pi">📷</span>지금 찍기</button>' +
      '</div>' +
      '<input type="file" id="file-album" accept="image/*" multiple hidden>' +
      '<input type="file" id="file-camera" accept="image/*" capture="environment" hidden>' +
      '<div class="thumbs" id="thumbs"></div>' +
      '<div class="field"><label for="f-date">촬영 날짜</label><input class="input" type="date" id="f-date" value="' + todayISO() + '" max="' + todayISO() + '"><p class="field-hint" id="date-hint"></p></div>' +
      '<div class="field"><label for="f-memo">한 줄 메모</label><input class="input" type="text" id="f-memo" maxlength="120" placeholder="예: 오늘 첫 걸음마!"></div>' +
      '<div class="field"><span class="field-label">공개 범위</span><div class="seg" id="f-vis">' +
      '<button type="button" data-v="family" aria-pressed="true">전체 가족<small>부모·조부모 모두</small></button>' +
      '<button type="button" data-v="couple" aria-pressed="false">부부만<small>부부 코드로만 열려요</small></button>' +
      '</div><p class="field-hint">사진은 긴 변 ' + PHOTO_MAX_SIDE + 'px로 줄여서 저장해요. 한 번에 ' + MAX_PHOTOS + '장까지.</p></div>';

    var foot = document.createElement('div');
    foot.style.display = 'flex';
    foot.style.gap = '9px';
    foot.style.width = '100%';
    foot.innerHTML = '<button class="btn-soft" type="button" id="up-cancel" style="flex:0 0 auto">취소</button>' +
      '<button class="btn-primary btn-wide" type="button" id="up-save">올리기</button>';

    var sheet = openSheet({ title: '사진 올리기', sub: '여러 장을 한 번에 골라도 돼요', body: body, foot: foot });

    var thumbs = body.querySelector('#thumbs');
    var dateEl = body.querySelector('#f-date');
    var memoEl = body.querySelector('#f-memo');
    var hintEl = body.querySelector('#date-hint');
    var fileAlbum = body.querySelector('#file-album');
    var fileCamera = body.querySelector('#file-camera');
    var saveBtn = foot.querySelector('#up-save');

    function updateHint() {
      var iso = dateEl.value || todayISO();
      var m = monthsBetween(settings.baby.birth, iso);
      var d = daysBetween(settings.baby.birth, iso);
      hintEl.textContent = fmtDot(iso) + ' (' + weekdayOf(iso) + ') · 생후 ' + m + '개월 · D+' + d;
      draft.takenOn = iso;
    }
    updateHint();

    function renderThumbs() {
      thumbs.innerHTML = draft.photos.map(function (ph, i) {
        return '<div class="thumb"><img src="' + esc(ph.src || '') + '" alt="">' +
          '<button type="button" data-rm="' + i + '" aria-label="사진 빼기">✕</button></div>';
      }).join('');
      saveBtn.disabled = draft.busy || draft.photos.length === 0;
      saveBtn.textContent = draft.busy ? '올리는 중…' : (draft.photos.length ? draft.photos.length + '장 올리기' : '올리기');
    }
    renderThumbs();

    function addFiles(files) {
      var list = Array.prototype.slice.call(files || []);
      if (!list.length) return;
      var room = MAX_PHOTOS - draft.photos.length;
      if (room <= 0) { toast('사진은 한 번에 ' + MAX_PHOTOS + '장까지예요'); return; }
      list = list.slice(0, room);
      draft.busy = true;
      saveBtn.disabled = true;
      saveBtn.textContent = '사진 준비 중…';
      var i = 0;
      function next() {
        if (i >= list.length) {
          draft.busy = false;
          renderThumbs();
          return;
        }
        var f = list[i++];
        saveBtn.textContent = '사진 준비 중… (' + i + '/' + list.length + ')';
        compressPhoto(f).then(function (out) {
          draft.photos.push({ id: uid(), src: out.src, w: out.w, h: out.h });
          renderThumbs();
          saveBtn.textContent = '사진 준비 중… (' + i + '/' + list.length + ')';
          next();
        }).catch(function (err) {
          toast(err && err.kind === 'decode' ? '이 사진은 브라우저가 열 수 없어요 (HEIC 사진은 아이폰 설정 → 카메라 → 포맷을 "높은 호환성"으로)' : (err.message || '사진을 읽지 못했어요'), 3600);
          next();
        });
      }
      next();
    }

    body.querySelector('#pick-album').addEventListener('click', function () { fileAlbum.click(); });
    body.querySelector('#pick-camera').addEventListener('click', function () { fileCamera.click(); });
    fileAlbum.addEventListener('change', function () { addFiles(fileAlbum.files); fileAlbum.value = ''; });
    fileCamera.addEventListener('change', function () { addFiles(fileCamera.files); fileCamera.value = ''; });

    thumbs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rm]');
      if (!b) return;
      var i = parseInt(b.getAttribute('data-rm'), 10);
      draft.photos.splice(i, 1);
      renderThumbs();
    });

    dateEl.addEventListener('change', updateHint);
    memoEl.addEventListener('input', function () { draft.memo = memoEl.value; });

    body.querySelector('#f-vis').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]');
      if (!b) return;
      draft.visibility = b.getAttribute('data-v');
      Array.prototype.forEach.call(body.querySelectorAll('#f-vis button'), function (x) {
        x.setAttribute('aria-pressed', String(x === b));
      });
    });

    foot.querySelector('#up-cancel').addEventListener('click', function () { sheet.close(); });

    saveBtn.addEventListener('click', function () {
      if (draft.busy) return;
      if (!draft.photos.length) { toast('사진을 먼저 골라 주세요'); return; }
      draft.memo = memoEl.value.trim();
      draft.takenOn = dateEl.value || todayISO();
      saveBtn.disabled = true;
      draft.busy = true;

      var post = {
        id: uid(),
        takenOn: draft.takenOn,
        memo: draft.memo,
        visibility: draft.visibility,
        author: settings.me || '가족',
        likes: 0,
        createdAt: Date.now(),
        photos: draft.photos.map(function (p) { return { id: p.id, src: p.src, w: p.w, h: p.h }; }),
        comments: [],
        pin: String(Math.floor(1000 + Math.random() * 9000))
      };

      var total = post.photos.length;
      function progress(i) { saveBtn.textContent = '올리는 중… (' + i + '/' + total + ')'; }

      if (S.mode === 'shared') {
        progress(0);
        pushShared(post, progress).then(function () {
          sheet.close();
          toast('가족 앨범에 사진 ' + total + '장을 올렸어요');
          refresh({ silent: true });
        }).catch(function (err) {
          post.pending = true;
          Store.put(post);
          pins[post.id] = post.pin; savePins();
          S.posts.unshift(post);
          sheet.close();
          softRender();
          toast('공유 서버에 못 올려 이 폰에만 저장했어요. 연결되면 자동으로 다시 보내요.', 3200);
        });
      } else {
        Store.put(post).then(function () {
          pins[post.id] = post.pin; savePins();
          S.posts.unshift(post);
          sheet.close();
          softRender();
          toast('사진 ' + total + '장을 앨범에 담았어요');
        }).catch(function () {
          toast('이 폰에 저장하지 못했어요. 저장 공간을 확인해 주세요.', 3000);
        });
      }
    });
  }

  function pushShared(post, onProgress) {
    var photos = post.photos || [];
    var paths = [];
    var i = 0;
    function nextUpload() {
      if (i >= photos.length) return Promise.resolve();
      var idx = i++;
      if (onProgress) onProgress(idx);
      var path = post.id + '/' + pad2(idx) + '.jpg';
      return uploadPhotoObject(path, photos[idx].src).then(function () {
        paths.push({ path: path, sort: idx });
        return nextUpload();
      });
    }
    return nextUpload().then(function () {
      return rpc('create_album_post', {
        p_taken_on: post.takenOn,
        p_memo: post.memo || '',
        p_visibility: post.visibility,
        p_author: post.author || '',
        p_pin: post.pin || null,
        p_photos: paths,
        p_id: post.id
      }, 25000);
    }).then(function (row) {
      if (row && row.id) {
        if (post.id) {
          Store.del(post.id);
          if (post.pin) pins['s:' + row.id] = post.pin;
          delete pins[post.id];
          savePins();
        }
        S.posts = S.posts.filter(function (p) { return p.id !== post.id && (!p.remoteId || p.remoteId !== row.id); });
        S.posts.unshift(normalizeRow(row));
      }
      return row;
    });
  }

  /* ── 하트 / 댓글 ──────────────────────────────────────── */
  function toggleLike(id) {
    var post = findPost(id);
    if (!post) return;
    if (myLikes[id]) { toast('이미 하트를 남겼어요'); return; }
    myLikes[id] = true; saveLikes();
    post.likes = (post.likes || 0) + 1;
    persistLocal(post);
    softRender();
    if (post.remote && S.mode === 'shared' && !post.pending) {
      rpc('like_album_post', { p_id: post.remoteId }, 9000).then(function (n) {
        if (typeof n === 'number') { post.likes = n; softRender(); }
      }).catch(function () {});
    }
  }

  function sendComment(id, input) {
    var post = findPost(id);
    if (!post || !input) return;
    var body = String(input.value || '').trim();
    if (!body) return;
    if (!settings.me) { openNicknameSheet(); return; }
    input.value = '';
    var temp = { id: uid(), author: settings.me, body: body, createdAt: Date.now() };
    post.comments = post.comments || [];
    post.comments.push(temp);
    S.openComments[id] = true;
    persistLocal(post);
    softRender();

    if (post.remote && S.mode === 'shared' && !post.pending) {
      rpc('create_album_comment', { p_post_id: post.remoteId, p_author: settings.me, p_body: body }, 10000).then(function (row) {
        if (row && row.id) {
          temp.id = row.id;
          temp.createdAt = Date.parse(row.created_at) || Date.now();
        }
      }).catch(function () {
        post.comments = post.comments.filter(function (c) { return c !== temp; });
        softRender();
        toast('댓글을 보내지 못했어요. 연결을 확인해 주세요.');
      });
    }
  }

  function deleteComment(postId, cid) {
    var post = findPost(postId);
    if (!post) return;
    var c = (post.comments || []).filter(function (x) { return x.id === cid; })[0];
    if (!c) return;
    confirmDialog({ title: '댓글 지우기', message: '"' + c.body.slice(0, 40) + '" 댓글을 지울까요?', okText: '지우기', danger: true }).then(function (ok) {
      if (!ok) return;
      var prev = post.comments.slice();
      post.comments = post.comments.filter(function (x) { return x.id !== cid; });
      persistLocal(post);
      softRender();
      if (post.remote && S.mode === 'shared' && !post.pending) {
        rpc('delete_album_comment', { p_id: cid, p_author: settings.me }, 10000).catch(function () {
          post.comments = prev;
          softRender();
          toast('댓글을 지우지 못했어요');
        });
      }
    });
  }

  /* ── 수정 / 삭제 ──────────────────────────────────────── */
  var actionPin = {};   // 이번에 직접 입력한 비밀번호 { postId: pin }

  function canAct(post) {
    if (settings.me && post.author && post.author === settings.me) return true;
    if (pins[post.id]) return true;
    if (!post.remote) return !post.pin;
    return false;
  }

  function openMoreSheet(id) {
    var post = findPost(id);
    if (!post) return;
    var body = document.createElement('div');
    body.innerHTML = '<div class="rows">' +
      '<button class="row" type="button" id="m-edit"><span class="row-k">✏️ 메모·날짜·공개 범위 수정</span><span class="chev">›</span></button>' +
      '<button class="row" type="button" id="m-del"><span class="row-k" style="color:#d4604a">🗑 이 사진 기록 지우기</span><span class="chev">›</span></button>' +
      '</div>' +
      '<p class="field-hint" style="margin-top:12px">' + (post.pending ? '아직 서버로 보내지 못한 기록이에요.' : '수정·삭제는 작성자이거나 4자리 비밀번호를 알 때 할 수 있어요.') + '</p>';
    var sheet = openSheet({ title: '이 기록', sub: fmtDot(post.takenOn) + ' · ' + (post.author || '우리 가족'), body: body });
    body.querySelector('#m-edit').addEventListener('click', function () { sheet.close(); guardAction(post, function () { openEditSheet(post); }); });
    body.querySelector('#m-del').addEventListener('click', function () { sheet.close(); guardAction(post, function () { confirmDelete(post); }); });
  }

  function guardAction(post, run) {
    if (canAct(post)) { run(); return; }
    askPin({
      title: '4자리 비밀번호',
      message: '올릴 때 만든 비밀번호를 넣어 주세요. 다른 가족이 올린 기록이에요.'
    }).then(function (pin) {
      if (!pin) return;
      if (post.pending || !post.remote) {
        if (String(pin) === String(post.pin)) { run(); }
        else toast('비밀번호가 맞지 않아요');
        return;
      }
      actionPin[post.id] = String(pin);
      run('');
    });
  }

  function openEditSheet(post) {
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="field"><label for="e-date">촬영 날짜</label><input class="input" type="date" id="e-date" value="' + esc(post.takenOn) + '" max="' + todayISO() + '"></div>' +
      '<div class="field"><label for="e-memo">메모</label><textarea class="input" id="e-memo" maxlength="300">' + esc(post.memo || '') + '</textarea></div>' +
      '<div class="field"><span class="field-label">공개 범위</span><div class="seg" id="e-vis">' +
      '<button type="button" data-v="family" aria-pressed="' + (post.visibility === 'family') + '">전체 가족</button>' +
      '<button type="button" data-v="couple" aria-pressed="' + (post.visibility === 'couple') + '">부부만</button>' +
      '</div></div>' +
      '<p class="field-hint">사진은 바꿀 수 없어요. 사진을 바꾸려면 지우고 다시 올려 주세요.</p>';
    var foot = document.createElement('div');
    foot.style.cssText = 'display:flex;gap:9px;width:100%';
    foot.innerHTML = '<button class="btn-soft" type="button" id="e-cancel" style="flex:0 0 auto">취소</button><button class="btn-primary btn-wide" type="button" id="e-save">저장</button>';
    var sheet = openSheet({ title: '기록 수정', sub: fmtDot(post.takenOn), body: body, foot: foot });
    var vis = post.visibility;

    body.querySelector('#e-vis').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]');
      if (!b) return;
      vis = b.getAttribute('data-v');
      Array.prototype.forEach.call(body.querySelectorAll('#e-vis button'), function (x) {
        x.setAttribute('aria-pressed', String(x === b));
      });
    });
    foot.querySelector('#e-cancel').addEventListener('click', function () { sheet.close(); });
    foot.querySelector('#e-save').addEventListener('click', function () {
      var memo = body.querySelector('#e-memo').value.trim();
      var takenOn = body.querySelector('#e-date').value || post.takenOn;

      if (post.pending || !post.remote) {
        post.memo = memo; post.takenOn = takenOn; post.visibility = vis;
        Store.put(post).then(function () {
          sheet.close();
          toast('수정했어요');
          softRender();
        });
        return;
      }
      var args = { p_id: post.remoteId, p_pin: pins[post.id] || actionPin[post.id] || null, p_author: settings.me || null, p_memo: memo, p_visibility: vis, p_taken_on: takenOn };
      rpc('update_album_post', args, 12000).then(function () {
        post.memo = memo; post.takenOn = takenOn; post.visibility = vis;
        sheet.close();
        toast('수정했어요');
        softRender();
      }).catch(function (err) {
        toast('수정하지 못했어요 · ' + (err.detail || err.message || '권한 확인'), 3200);
      });
    });
  }

  function confirmDelete(post) {
    confirmDialog({
      title: '기록을 지울까요?',
      message: '사진 ' + (post.photos || []).length + '장과 댓글이 함께 사라져요. 되돌릴 수 없어요.',
      okText: '지우기', danger: true, cancelText: '그대로 두기'
    }).then(function (ok) {
      if (!ok) return;
      var id = post.id;
      if (post.pending || !post.remote) {
        Store.del(id).then(function () {
          S.posts = S.posts.filter(function (p) { return p.id !== id; });
          delete pins[id]; savePins();
          softRender();
          toast('지웠어요');
        });
        return;
      }
      rpc('delete_album_post', { p_id: post.remoteId, p_pin: pins[id] || actionPin[id] || null, p_author: settings.me || null }, 15000).then(function () {
        S.posts = S.posts.filter(function (p) { return p.id !== id; });
        delete pins[id]; savePins();
        softRender();
        toast('지웠어요');
      }).catch(function (err) {
        toast('지우지 못했어요 · ' + (err.detail || err.message || '권한 확인'), 3200);
      });
    });
  }

  /* ── 라이트박스 ───────────────────────────────────────── */
  var LB = { photos: [], i: 0, post: null };

  function openLightbox(postId, index) {
    var post = findPost(postId);
    if (!post) return;
    LB.post = post;
    LB.photos = post.photos || [];
    LB.i = clamp(index || 0, 0, Math.max(0, LB.photos.length - 1));
    renderLightbox();
    document.body.style.overflow = 'hidden';
  }

  function renderLightbox() {
    var root = $('lightbox-root');
    if (!LB.photos.length) { root.innerHTML = ''; return; }
    var ph = LB.photos[LB.i];
    var age = ageText(LB.post.takenOn);
    root.innerHTML =
      '<div class="lightbox" id="lb">' +
      '<div class="lb-top"><span class="lb-count">' + (LB.i + 1) + ' / ' + LB.photos.length + '</span>' +
      '<button class="lb-close" type="button" aria-label="닫기">✕</button></div>' +
      '<div class="lb-stage" id="lb-stage">' +
      '<img id="lb-img" src="' + esc(photoSrc(ph)) + '" alt="' + esc(LB.post.memo || '사진') + '">' +
      (LB.i > 0 ? '<button class="lb-nav prev" type="button" aria-label="이전 사진">‹</button>' : '') +
      (LB.i < LB.photos.length - 1 ? '<button class="lb-nav next" type="button" aria-label="다음 사진">›</button>' : '') +
      '</div>' +
      '<div class="lb-bottom">' +
      (LB.post.memo ? '<p class="lb-memo">' + esc(LB.post.memo) + '</p>' : '') +
      '<p class="lb-meta">' + esc(LB.post.author || '우리 가족') + ' · ' + fmtDot(LB.post.takenOn) + ' (' + weekdayOf(LB.post.takenOn) + ') · 생후 ' + age.months + '개월</p>' +
      '</div></div>';

    var lb = $('lb');
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('lb-stage')) closeLightbox();
    });
    var closeBtn = lb.querySelector('.lb-close');
    closeBtn.addEventListener('click', closeLightbox);
    var prev = lb.querySelector('.lb-nav.prev');
    var next = lb.querySelector('.lb-nav.next');
    if (prev) prev.addEventListener('click', function (e) { e.stopPropagation(); lbGo(-1); });
    if (next) next.addEventListener('click', function (e) { e.stopPropagation(); lbGo(1); });

    var stage = lb.querySelector('#lb-stage');
    var startX = 0, startY = 0, tracking = false;
    stage.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      startX = e.touches[0].clientX; startY = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      var t = (e.changedTouches && e.changedTouches[0]) || null;
      if (!t) return;
      var dx = t.clientX - startX, dy = t.clientY - startY;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
      if (dx < 0) lbGo(1); else lbGo(-1);
    }, { passive: true });
  }

  function lbGo(d) {
    var n = LB.i + d;
    if (n < 0 || n >= LB.photos.length) return;
    LB.i = n;
    renderLightbox();
  }

  function closeLightbox() {
    $('lightbox-root').innerHTML = '';
    document.body.style.overflow = openSheets.length ? 'hidden' : '';
  }

  /* ── 닉네임 ───────────────────────────────────────────── */
  function openNicknameSheet(after) {
    var body = document.createElement('div');
    body.innerHTML = '<div class="field"><span class="field-label">빠른 선택</span><div class="nick-grid" id="nick-grid">' +
      NICKS.map(function (n) {
        return '<button type="button" data-nick="' + esc(n) + '" aria-pressed="' + (settings.me === n) + '">' + esc(n) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label for="nick-custom">직접 입력</label><input class="input" type="text" id="nick-custom" maxlength="12" placeholder="예: 큰아빠, 외삼촌" value="' + esc(NICKS.indexOf(settings.me) < 0 ? settings.me : '') + '"></div>' +
      '<p class="field-hint">이 이름이 사진과 댓글에 표시돼요. 이 폰에만 저장됩니다.</p>';
    var foot = document.createElement('div');
    foot.style.width = '100%';
    foot.innerHTML = '<button class="btn-primary btn-wide" type="button" id="nick-save">이 이름으로 쓰기</button>';
    var sheet = openSheet({
      title: '내 닉네임', sub: '가족에게 보이는 이름이에요', body: body, foot: foot,
      onClose: function () { if (typeof after === 'function' && settings.me) setTimeout(after, 60); }
    });

    body.querySelector('#nick-grid').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-nick]');
      if (!b) return;
      var n = b.getAttribute('data-nick');
      settings.me = n; saveSettings();
      Array.prototype.forEach.call(body.querySelectorAll('#nick-grid button'), function (x) {
        x.setAttribute('aria-pressed', String(x === b));
      });
      body.querySelector('#nick-custom').value = '';
    });

    foot.querySelector('#nick-save').addEventListener('click', function () {
      var custom = body.querySelector('#nick-custom').value.trim();
      if (custom) settings.me = custom;
      if (!settings.me) { toast('이름을 골라 주세요'); return; }
      saveSettings();
      sheet.close();
      $('me-chip').textContent = settings.me;
      toast(settings.me + ' 닉네임으로 쓸게요');
      renderList();
      if (typeof after !== 'function' && after !== undefined) return;
    });
  }

  /* ── 설정 ─────────────────────────────────────────────── */
  function openSettings() {
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="settings-block">' +
      '<p class="settings-group">아이 정보</p>' +
      '<div class="rows">' +
      '<div class="row" style="flex-direction:column;align-items:stretch;gap:8px">' +
      '<span class="row-k" style="font-weight:700">이름</span>' +
      '<input class="input" type="text" id="s-name" maxlength="12" value="' + esc(settings.baby.name) + '">' +
      '</div>' +
      '<div class="row" style="flex-direction:column;align-items:stretch;gap:8px">' +
      '<span class="row-k" style="font-weight:700">생년월일</span>' +
      '<input class="input" type="date" id="s-birth" value="' + esc(settings.baby.birth) + '">' +
      '<span class="field-hint" id="s-age"></span>' +
      '</div></div></div>' +

      '<div class="settings-block">' +
      '<p class="settings-group">나</p>' +
      '<div class="rows">' +
      '<button class="row" type="button" id="s-nick"><span class="row-k">내 닉네임</span><span class="row-v">' + esc(settings.me || '정하기') + '</span><span class="chev">›</span></button>' +
      '</div></div>' +

      '<div class="settings-block">' +
      '<p class="settings-group">가족만 들어오기</p>' +
      '<div class="rows">' +
      '<button class="row" type="button" id="s-family"><span class="row-k">가족 초대 코드</span><span class="row-v">' + esc(settings.familyCode) + '</span><span class="chev">›</span></button>' +
      '<button class="row" type="button" id="s-couple"><span class="row-k">부부 코드</span><span class="row-v">••••</span><span class="chev">›</span></button>' +
      '</div>' +
      '<p class="field-hint">초대 코드는 앨범을 여는 화면 잠금이에요. 부부 코드는 "부부만" 사진을 여는 열쇠예요.</p>' +
      '</div>' +

      '<div class="settings-block">' +
      '<p class="settings-group">가족과 함께 보기</p>' +
      '<div id="s-status"></div>' +
      '</div>' +

      '<div class="settings-block">' +
      '<p class="settings-group">이 폰 저장 · 백업</p>' +
      '<div class="rows">' +
      '<div class="row"><span class="row-k">이 폰에 저장된 사진</span><span class="row-v" id="s-usage">-</span></div>' +
      '<button class="row" type="button" id="s-export"><span class="row-k">⬇︎ 백업 파일로 내보내기</span><span class="chev">›</span></button>' +
      '<button class="row" type="button" id="s-import"><span class="row-k">⬆︎ 백업 불러오기</span><span class="chev">›</span></button>' +
      '</div>' +
      '<p class="field-hint">백업은 이 폰에 저장된 사진을 JSON 파일 하나로 담아요. 폰을 바꾸거나 브라우저 데이터를 지우기 전에 받아 두세요.</p>' +
      '<input type="file" id="s-import-file" accept="application/json,.json" hidden>' +
      '</div>' +

      '<div class="settings-block">' +
      '<div class="rows">' +
      '<button class="row" type="button" id="s-lock"><span class="row-k">🔒 앨범 잠그기</span><span class="chev">›</span></button>' +
      '</div>' +
      '<p class="field-hint">잠그면 다시 초대 코드를 넣어야 열려요. 사진은 지워지지 않아요.</p>' +
      '</div>' +

      '<p class="field-hint" style="text-align:center;margin-top:8px">' + esc(ALBUM_TITLE) + ' v' + APP_VERSION + ' · 가족 전용</p>';

    var sheet = openSheet({ title: '설정', body: body });

    var nameEl = body.querySelector('#s-name');
    var birthEl = body.querySelector('#s-birth');
    var ageEl = body.querySelector('#s-age');

    function refreshAge() {
      var iso = birthEl.value || settings.baby.birth;
      var m = monthsBetween(iso, todayISO());
      var d = daysBetween(iso, todayISO());
      ageEl.textContent = '오늘 기준 생후 ' + Math.max(0, m) + '개월 · D+' + d;
    }
    refreshAge();
    nameEl.addEventListener('change', function () {
      var v = nameEl.value.trim();
      if (!v) { nameEl.value = settings.baby.name; return; }
      settings.baby.name = v; saveSettings(); renderAll();
    });
    birthEl.addEventListener('change', function () {
      var v = birthEl.value;
      if (!v) return;
      settings.baby.birth = v; saveSettings(); refreshAge(); renderAll();
    });

    body.querySelector('#s-nick').addEventListener('click', function () { sheet.close(); openNicknameSheet(); });
    body.querySelector('#s-family').addEventListener('click', function () { openCodeSheet('family', sheet); });
    body.querySelector('#s-couple').addEventListener('click', function () { openCodeSheet('couple', sheet); });
    body.querySelector('#s-lock').addEventListener('click', function () {
      confirmDialog({ title: '앨범을 잠글까요?', message: '다시 들어올 때 초대 코드가 필요해요.', okText: '잠그기' }).then(function (ok) {
        if (!ok) return;
        lsDel(K.session);
        sheet.close();
        $('app').hidden = true;
        showGate();
      });
    });

    renderStatus(body.querySelector('#s-status'));

    body.querySelector('#s-export').addEventListener('click', exportBackup);
    body.querySelector('#s-import').addEventListener('click', function () { body.querySelector('#s-import-file').click(); });
    body.querySelector('#s-import-file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      importBackup(f);
      e.target.value = '';
    });

    refreshUsage();
    function refreshUsage() {
      Store.all().then(function (posts) {
        var bytes = 0, photos = 0;
        posts.forEach(function (p) {
          (p.photos || []).forEach(function (x) { photos++; bytes += (x.src ? x.src.length * 0.75 : 0); });
          bytes += JSON.stringify({ m: p.memo, c: p.comments || [] }).length;
        });
        var el = body.querySelector('#s-usage');
        if (el) el.textContent = photos + '장 · 약 ' + fmtBytes(bytes);
      });
    }
    body.__refreshUsage = refreshUsage;
  }

  function renderStatus(container) {
    if (!container) return;
    var server = S.server;
    var html = '';
    if (server === 'ready' && S.mode === 'shared') {
      html = '<div class="status-card ok"><b>🟢 가족과 함께 보는 중</b>올린 사진이 가족 모두의 폰에 함께 보여요.' +
        '<div class="mini">마지막 동기화: ' + (S.lastSync ? relTime(S.lastSync) : '아직') + '</div>' +
        '<div class="status-actions"><button class="btn-soft" type="button" id="s-check">지금 확인</button>' +
        '<button class="btn-soft" type="button" id="s-couple-toggle">' + (S.coupleOn ? '부부 모드 끄기' : '부부 모드 켜기') + '</button></div></div>';
    } else if (server === 'ready') {
      html = '<div class="status-card"><b>🟡 공유 서버는 준비됐어요</b>지금은 이 폰에 저장한 사진을 보여 주고 있어요.' +
        '<div class="status-actions"><button class="btn-soft" type="button" id="s-check">지금 확인</button></div></div>';
    } else if (server === 'not_setup') {
      html = '<div class="status-card"><b>🟡 이 폰에만 저장 중</b>공유 서버(Supabase)에 앨범 표가 아직 없어요. PC에서 <b style="display:inline">sql/family_album_setup.sql</b> 을 한 번 실행하면 가족끼리 함께 볼 수 있어요.' +
        '<div class="status-actions"><button class="btn-soft" type="button" id="s-check">지금 확인</button></div></div>';
    } else if (server === 'offline') {
      html = '<div class="status-card bad"><b>🔴 공유 서버에 닿지 않아요</b>Supabase 프로젝트가 일시정지 상태일 수 있어요. 대시보드에서 재개(Resume)한 뒤 SQL을 실행하고 "지금 확인"을 눌러 주세요. 그전까지는 이 폰에 저장돼요.' +
        '<div class="status-actions"><button class="btn-soft" type="button" id="s-check">지금 확인</button></div></div>';
    } else {
      html = '<div class="status-card"><b>확인 중…</b>공유 서버 상태를 살펴보고 있어요.' +
        '<div class="status-actions"><button class="btn-soft" type="button" id="s-check">지금 확인</button></div></div>';
    }
    container.innerHTML = html;

    var chk = container.querySelector('#s-check');
    if (chk) chk.addEventListener('click', function () {
      chk.textContent = '확인 중…';
      chk.disabled = true;
      S.loading = true;
      probeServer().then(function (state) {
        S.server = state;
        return refresh({ silent: true });
      }).then(function () {
        renderStatus(container);
        toast(S.server === 'ready' ? '공유 서버와 연결됐어요' : '아직 공유 서버를 쓸 수 없어요 · 이 폰에 저장해요');
      });
    });
    var tg = container.querySelector('#s-couple-toggle');
    if (tg) tg.addEventListener('click', function () { toggleCoupleMode(); renderStatus(container); });
  }

  function openCodeSheet(kind, parentSheet) {
    var isFamily = kind === 'family';
    var current = isFamily ? settings.familyCode : settings.coupleCode;
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="field"><label for="c-new">새 코드 (4~8자리 숫자)</label>' +
      '<input class="input" type="tel" inputmode="numeric" maxlength="8" id="c-new" placeholder="0000" value=""></div>' +
      '<div class="field"><label for="c-old">' + (isFamily ? '지금 쓰는 초대 코드' : '지금 쓰는 부부 코드') + ' 확인</label>' +
      '<input class="input" type="tel" inputmode="numeric" maxlength="8" id="c-old" placeholder="••••"></div>' +
      '<p class="field-hint">' + (isFamily
        ? '지금 코드는 ' + esc(current) + ' 이에요. 가족에게 알려 주는 코드입니다.'
        : '이 코드를 아는 사람만 "부부만" 사진을 볼 수 있어요. 바꾸려면 지금 코드를 넣어 주세요. 잊었다면 PC에서 SQL(set_album_couple_code)로 바꿀 수 있어요.') + '</p>';
    var foot = document.createElement('div');
    foot.style.cssText = 'display:flex;gap:9px;width:100%';
    foot.innerHTML = '<button class="btn-soft" type="button" id="c-cancel" style="flex:0 0 auto">취소</button><button class="btn-primary btn-wide" type="button" id="c-save">바꾸기</button>';
    var sheet = openSheet({ title: isFamily ? '가족 초대 코드' : '부부 코드', sub: '숫자만 쓸 수 있어요', body: body, foot: foot });

    foot.querySelector('#c-cancel').addEventListener('click', function () { sheet.close(); });
    foot.querySelector('#c-save').addEventListener('click', function () {
      var nv = String(body.querySelector('#c-new').value || '').replace(/\D/g, '');
      var ov = String(body.querySelector('#c-old').value || '').replace(/\D/g, '');
      if (!/^\d{4,8}$/.test(nv)) { toast('새 코드는 4~8자리 숫자로 정해 주세요'); return; }
      if (isFamily && ov && ov !== String(current)) { toast('지금 쓰는 초대 코드가 맞지 않아요'); return; }
      if (!isFamily && !ov) { toast('지금 쓰는 부부 코드를 넣어 주세요'); return; }

      if (isFamily) {
        settings.familyCode = nv; saveSettings();
        sheet.close();
        toast('가족 초대 코드를 바꿨어요');
        return;
      }
      // 부부 코드: 공유 서버에 있으면 서버 값도 함께 바꿈
      if (S.mode === 'shared' && S.server === 'ready') {
        rpc('set_album_couple_code', { p_old: String(current), p_new: nv }, 10000).then(function () {
          settings.coupleCode = nv; saveSettings();
          sheet.close();
          toast('부부 코드를 바꿨어요 (가족 모두에게 적용)');
        }).catch(function (err) {
          toast('바꾸지 못했어요 · ' + (err.detail || err.message), 3000);
        });
      } else {
        settings.coupleCode = nv; saveSettings();
        sheet.close();
        toast('부부 코드를 바꿨어요 (이 폰 기준)');
      }
    });
  }

  function toggleCoupleMode() {
    if (S.coupleOn) {
      S.coupleOn = false;
      if (S.filter.vis === 'couple') S.filter.vis = 'all';
      renderAll();
      refresh({ silent: true });
      return;
    }
    askPin({
      title: '부부 코드',
      message: '부부만 보기 사진을 열려면 부부 코드가 필요해요.'
    }).then(function (pin) {
      if (!pin) return;
      if (S.mode === 'shared' && S.server === 'ready') {
        rpc('check_album_couple_code', { p_code: String(pin) }, 8000).then(function (ok) {
          if (!ok) { toast('부부 코드가 맞지 않아요'); return; }
          settings.coupleCode = String(pin); saveSettings();
          S.coupleOn = true;
          renderAll();
          refresh({ silent: true });
          toast('부부 모드를 켰어요');
        }).catch(function () {
          if (String(pin) === String(settings.coupleCode)) {
            S.coupleOn = true; renderAll(); refresh({ silent: true });
          } else toast('부부 코드를 확인하지 못했어요');
        });
      } else {
        if (String(pin) === String(settings.coupleCode)) {
          S.coupleOn = true;
          renderAll();
          toast('부부 모드를 켰어요');
        } else {
          toast('부부 코드가 맞지 않아요');
        }
      }
    });
  }

  /* ── 백업 ─────────────────────────────────────────────── */
  function exportBackup() {
    Store.all().then(function (posts) {
      var data = {
        app: 'dami-album',
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        baby: settings.baby,
        posts: posts
      };
      try {
        var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'dami-album-backup-' + todayISO() + '.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          URL.revokeObjectURL(url);
          if (a.parentNode) a.parentNode.removeChild(a);
        }, 1500);
        toast('백업 파일을 만들었어요');
      } catch (e) {
        toast('백업 파일을 만들지 못했어요');
      }
    });
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data = null;
      try { data = JSON.parse(String(reader.result)); } catch (e) { toast('백업 파일을 읽지 못했어요'); return; }
      var posts = (data && Array.isArray(data.posts)) ? data.posts : (Array.isArray(data) ? data : null);
      if (!posts) { toast('이 파일은 이 앨범의 백업이 아니에요'); return; }
      confirmDialog({
        title: '백업을 불러올까요?',
        message: '사진 ' + posts.length + '개 기록을 이 폰에 더할게요. 같은 기록은 두 번 들어가지 않아요.',
        okText: '불러오기'
      }).then(function (ok) {
        if (!ok) return;
        var chain = Promise.resolve();
        var added = 0;
        posts.forEach(function (p) {
          if (!p || !p.id) return;
          chain = chain.then(function () {
            return Store.all().then(function (have) {
              if (have.some(function (x) { return x.id === p.id; })) return;
              added++;
              return Store.put(p);
            });
          });
        });
        chain.then(function () {
          if (data.baby && data.baby.birth && !settings.baby.birth) { settings.baby = data.baby; saveSettings(); }
          toast(added + '개 기록을 불러왔어요');
          var sheetBody = document.querySelector('.sheet-body');
          if (sheetBody && typeof sheetBody.__refreshUsage === 'function') sheetBody.__refreshUsage();
          refresh({ silent: true });
        });
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); };
    reader.readAsText(file);
  }

  /* ── 이벤트 연결 ──────────────────────────────────────── */
  function bindEvents() {
    $('gate-btn').addEventListener('click', tryGate);
    $('gate-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryGate(); });
    $('gate-code').addEventListener('input', function () {
      this.value = String(this.value).replace(/\D/g, '').slice(0, 8);
      $('gate-err').textContent = '';
    });

    $('btn-settings').addEventListener('click', openSettings);
    $('me-chip').addEventListener('click', function () { openNicknameSheet(); });
    $('fab').addEventListener('click', openUploadSheet);
    $('couple-off').addEventListener('click', function () {
      S.coupleOn = false;
      renderAll();
      refresh({ silent: true });
    });

    var onSearch = debounce(function (v) {
      S.filter.q = v;
      renderList();
    }, 180);
    $('q').addEventListener('input', function () {
      var v = this.value;
      $('q-clear').hidden = !v;
      onSearch(v);
    });
    $('q-clear').addEventListener('click', function () {
      $('q').value = '';
      $('q-clear').hidden = true;
      S.filter.q = '';
      renderList();
    });

    $('vis-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-vis]');
      if (!b) return;
      var v = b.getAttribute('data-vis');
      if (v === 'couple' && !S.coupleOn) {
        toggleCoupleMode();
        return;
      }
      S.filter.vis = v;
      renderChips();
      renderList();
    });

    $('age-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-age]');
      if (!b) return;
      S.filter.age = b.getAttribute('data-age');
      renderChips();
      renderList();
    });

    $('month-sel').addEventListener('change', function () {
      S.filter.month = this.value;
      renderList();
    });

    $('sort-btn').addEventListener('click', function () {
      S.sort = S.sort === 'desc' ? 'asc' : 'desc';
      this.textContent = S.sort === 'desc' ? '최신순 ↓' : '오래된순 ↑';
      renderList();
    });

    $('timeline').addEventListener('click', function (e) {
      var t = e.target;
      var open = t.closest('[data-open]');
      if (open) {
        openLightbox(open.getAttribute('data-open'), parseInt(open.getAttribute('data-i'), 10) || 0);
        return;
      }
      var like = t.closest('[data-like]');
      if (like) { toggleLike(like.getAttribute('data-like')); return; }
      var cmt = t.closest('[data-cmt]');
      if (cmt) {
        var id = cmt.getAttribute('data-cmt');
        S.openComments[id] = !S.openComments[id];
        renderList();
        return;
      }
      var send = t.closest('[data-sendcmt]');
      if (send) {
        var pid = send.getAttribute('data-sendcmt');
        var box = document.querySelector('[data-cmtbox="' + pid + '"]');
        var input = box ? box.querySelector('input') : null;
        sendComment(pid, input);
        return;
      }
      var del = t.closest('[data-delcmt]');
      if (del) {
        deleteComment(del.getAttribute('data-post'), del.getAttribute('data-delcmt'));
        return;
      }
      var more = t.closest('[data-more]');
      if (more) { openMoreSheet(more.getAttribute('data-more')); return; }
    });

    $('timeline').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var input = e.target.closest('.cmt-form input');
      if (!input) return;
      e.preventDefault();
      var form = input.closest('.cmt-form');
      var btn = form.querySelector('[data-sendcmt]');
      if (btn) sendComment(btn.getAttribute('data-sendcmt'), input);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('lightbox-root').innerHTML) closeLightbox();
        else if (openSheets.length) openSheets[openSheets.length - 1].close();
      }
      if (($('lightbox-root').innerHTML) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        lbGo(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });

    window.addEventListener('online', function () { if (!$('app').hidden) refresh({ silent: true }); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && !$('app').hidden && (Date.now() - S.lastSync > 120000)) {
        refresh({ silent: true });
      }
    });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function boot() {
    loadSettings();
    bindEvents();
    $('me-chip').textContent = settings.me || '닉네임';
    if (isUnlocked()) {
      startApp();
    } else {
      showGate();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
