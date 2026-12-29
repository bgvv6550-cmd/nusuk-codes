(() => {
  'use strict';

  const CFG = Object.assign({
    APP_NAME: 'أكواد نسك',
    APP_SUBTITLE: 'شارك كود إحالة نسك بتاعك، وخد كود من غيرك',
    FOUNDER_CODE: 'NG-dVqx5BVl',
    FOUNDER_LABEL: 'كود صاحب المبادرة',
    FOUNDER_URL: 'https://services.nusuk.sa/app?p=27&id=NG-dVqx5BVl',
    LINK_TEMPLATE: 'https://services.nusuk.sa/app?p=27&id={CODE}',
    WHATSAPP_NUMBER: '966552916417',
    WHATSAPP_DISPLAY: '+966 55 291 6417',
    WHATSAPP_MESSAGE: 'السلام عليكم، محتاج مساعدة بخصوص تطبيق أكواد نسك',
    APP_SHARE_URL: '',
    BACKEND_URL: '',
    PAGE_SIZE: 40,
    MAX_BULK_ADD: 5000,
  }, window.APP_CONFIG || {});

  const $ = id => document.getElementById(id);
  const nf = new Intl.NumberFormat('ar-EG');
  const fmtNum = v => (v === undefined || v === null || Number.isNaN(v)) ? '٠' : nf.format(v);

  const STORE_KEYS = {
    LOCKED: 'an_locked_v1',     // { [code]: timestamp } — الأكواد المقفولة نهائيًا على الجهاز
    LOCAL_ADDED: 'an_added_v1', // [ { code, at, o } ] — الأكواد المضافة محليًا
    MINE: 'an_mine_v1',         // [code, ...] — أكواد المستخدم نفسه
    OPENS: 'an_opens_v1',       // { [code]: count } — عداد فتح الكود محليًا
    VIEWS: 'an_views_v1',       // عدد زيارات الجهاز للتطبيق
    SID: 'an_sid_v1',
    THEME: 'an_theme_v1',
  };

  const store = {
    get(k, fallback) {
      try {
        const raw = localStorage.getItem(k);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(k, val) {
      try { localStorage.setItem(k, JSON.stringify(val)); } catch (e) {}
    }
  };

  // الجلسة وعدد الزيارات
  let sessionId = store.get(STORE_KEYS.SID, '') || (Math.random().toString(36).slice(2) + Date.now().toString(36));
  store.set(STORE_KEYS.SID, sessionId);

  let localViews = Number(store.get(STORE_KEYS.VIEWS, 0)) || 0;
  localViews += 1;
  store.set(STORE_KEYS.VIEWS, localViews);

  // البيانات المحلية
  let lockedMap = store.get(STORE_KEYS.LOCKED, {});
  if (!lockedMap || typeof lockedMap !== 'object' || Array.isArray(lockedMap)) lockedMap = {};

  let localAdded = store.get(STORE_KEYS.LOCAL_ADDED, []);
  if (!Array.isArray(localAdded)) localAdded = [];

  let mine = store.get(STORE_KEYS.MINE, []);
  if (!Array.isArray(mine)) mine = [];

  let localOpens = store.get(STORE_KEYS.OPENS, {});
  if (!localOpens || typeof localOpens !== 'object' || Array.isArray(localOpens)) localOpens = {};

  // حالة التطبيق
  let remoteCodes = [];
  let remoteStats = null;
  let remoteMineOpens = null;
  let initialCodes = Array.isArray(window.INITIAL_CODES) ? window.INITIAL_CODES : [];

  let activeTab = 'list';
  let listFilter = 'avail'; // 'avail' | 'locked'
  let shown = CFG.PAGE_SIZE;
  let busyCodeLock = false;
  let firstRemoteLoad = true;

  // Helpers
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function linkFor(code) {
    if (!code) return '';
    if (code === CFG.FOUNDER_CODE && CFG.FOUNDER_URL) return CFG.FOUNDER_URL;
    return CFG.LINK_TEMPLATE ? CFG.LINK_TEMPLATE.replace('{CODE}', encodeURIComponent(code)) : '';
  }

  function isLocked(code) {
    return Object.prototype.hasOwnProperty.call(lockedMap, code);
  }

  function isSameDay(ts) {
    if (!ts) return false;
    const d1 = new Date(ts), d2 = new Date();
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  }

  function ago(ts) {
    if (!ts) return 'متاح الآن';
    const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (m < 1) return 'دلوقتي';
    if (m < 60) return 'من ' + nf.format(m) + ' دقيقة';
    const h = Math.round(m / 60);
    if (h < 24) return 'من ' + nf.format(h) + ' ساعة';
    return 'من ' + nf.format(Math.round(h / 24)) + ' يوم';
  }

  function extractCodes(text) {
    const out = [];
    const seen = new Set();
    const re = /NG-((?:(?!NG-)[A-Za-z0-9]){1,60})/g;
    const s = String(text || '');
    let m;
    while ((m = re.exec(s))) {
      let body = m[1].replace(/https?$/i, '');
      while (body.length > 8 && body.slice(-2) === 'NG') body = body.slice(0, -2);
      const c = body.length >= 4 && body.length <= 20 ? 'NG-' + body : '';
      if (c && !seen.has(c)) {
        seen.add(c);
        out.push(c);
      }
    }
    return out;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove();
      return ok;
    }
  }

  // تجميع قائمة الأكواد بترتيب موحّد (كود صاحب المبادرة أولًا)
  function buildCodeMap() {
    const map = new Map();
    if (CFG.FOUNDER_CODE) {
      map.set(CFG.FOUNDER_CODE, { code: CFG.FOUNDER_CODE, at: Date.now(), pinned: true, o: localOpens[CFG.FOUNDER_CODE] || 0 });
    }
    localAdded.forEach(item => {
      if (item && item.code && !map.has(item.code)) {
        map.set(item.code, { code: item.code, at: item.at || 0, o: localOpens[item.code] || item.o || 0, local: true });
      }
    });
    remoteCodes.forEach(item => {
      if (item && item.code && !map.has(item.code)) {
        map.set(item.code, { code: item.code, at: item.at || 0, o: Number(item.o) || 0 });
      } else if (item && item.code && map.has(item.code)) {
        const cur = map.get(item.code);
        cur.o = Math.max(cur.o || 0, Number(item.o) || 0);
      }
    });
    initialCodes.forEach(item => {
      const c = typeof item === 'string' ? item : item && item.code;
      const at = typeof item === 'object' && item ? (item.at || 0) : 0;
      if (c && !map.has(c)) {
        map.set(c, { code: c, at, o: localOpens[c] || 0 });
      }
    });
    return map;
  }

  function orderedCodes(map) {
    const m = map || buildCodeMap();
    return Array.from(m.keys());
  }

  function availableCodes(map) {
    const mineSet = new Set(mine);
    return orderedCodes(map).filter(c => !isLocked(c) && !mineSet.has(c));
  }

  function lockedCodesList() {
    return Object.entries(lockedMap)
      .sort((a, b) => (b[1] || 0) - (a[1] || 0))
      .map(([code, at]) => ({ code, at }));
  }

  function nextAvailableCode() {
    return availableCodes()[0] || '';
  }

  // قفل الكود نهائيًا على الجهاز بعد النسخ أو الفتح
  function lockCode(code) {
    if (!code) return false;
    if (isLocked(code)) return false;

    lockedMap[code] = Date.now();
    store.set(STORE_KEYS.LOCKED, lockedMap);

    // تحديث عداد الفتح المحلي للكود
    localOpens[code] = (Number(localOpens[code]) || 0) + 1;
    store.set(STORE_KEYS.OPENS, localOpens);

    // إرسال حدث الفتح للسيرفر المشترك إن كان مربوطًا
    if (CFG.BACKEND_URL && !mine.includes(code)) {
      remoteCall('markUsed', { code, sid: sessionId }).catch(() => {});
    }
    return true;
  }

  function getOpenCount(code, map) {
    if (remoteMineOpens && Object.prototype.hasOwnProperty.call(remoteMineOpens, code)) {
      return Number(remoteMineOpens[code]) || 0;
    }
    const m = map || buildCodeMap();
    const row = m.get(code);
    return Math.max(Number(localOpens[code]) || 0, row ? (Number(row.o) || 0) : 0);
  }

  // ربط اختياري بـ Google Apps Script Web App لمشاركة الأكواد وعدادات الفتح بين الجميع
  async function remoteCall(action, payload) {
    if (!CFG.BACKEND_URL) return null;
    if (action === 'state') {
      const qs = new URLSearchParams({
        action: 'state',
        sid: sessionId,
        first: firstRemoteLoad ? '1' : '0',
        mine: mine.join(','),
      });
      const res = await fetch(CFG.BACKEND_URL + '?' + qs.toString(), { method: 'GET' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }
    const res = await fetch(CFG.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload || {})),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function syncRemote() {
    if (!CFG.BACKEND_URL) return;
    try {
      const data = await remoteCall('state');
      firstRemoteLoad = false;
      if (data && Array.isArray(data.codes)) remoteCodes = data.codes;
      if (data && data.stats) remoteStats = data.stats;
      if (data && data.mineOpens) remoteMineOpens = data.mineOpens;
      render();
    } catch (e) {
      // يظل التطبيق يعمل بسلاسة بالأكواد المحلية عند عدم توفر الإنترنت
    }
  }

  // تحميل codes.json كاحتياطي إضافي إذا لم يكن codes-data.js محملًا
  async function ensureInitialCodes() {
    if (initialCodes.length > 0) return;
    try {
      const res = await fetch('./codes.json');
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          initialCodes = list;
          render();
        }
      }
    } catch (e) {}
  }

  // Renderers
  function renderStats(map) {
    const all = orderedCodes(map);
    const localToday = localAdded.filter(x => isSameDay(x.at)).length;
    const total = remoteStats && remoteStats.total ? Math.max(remoteStats.total, all.length) : all.length;
    const today = remoteStats && remoteStats.today !== undefined ? Math.max(remoteStats.today, localToday) : localToday;
    const online = remoteStats && remoteStats.online ? remoteStats.online : 1;
    const views = remoteStats && remoteStats.views ? Math.max(remoteStats.views, localViews) : localViews;

    $('sTotal').textContent = fmtNum(total);
    $('sToday').textContent = fmtNum(today);
    $('sOnline').textContent = fmtNum(online);
    $('sViews').textContent = fmtNum(views);
  }

  function renderMine(map) {
    const strip = $('mineStatus');
    const has = mine.length > 0;
    strip.hidden = !has;

    const myBox = $('myCodesBox');
    myBox.hidden = !has;
    if (!has) return;

    const latest = mine[mine.length - 1];
    const totalOpens = mine.reduce((sum, c) => sum + getOpenCount(c, map), 0);

    $('mineCode').textContent = mine.length > 1 ? latest + ' +' + (mine.length - 1) : latest;
    if (totalOpens > 0) {
      $('mineSub').innerHTML = '· اتفتح <b>' + fmtNum(totalOpens) + '</b> ' + (totalOpens === 1 ? 'مرة' : 'مرات');
    } else {
      $('mineSub').textContent = '· هيجيلك مفاتيح إن شاء الله';
    }

    $('myCodesTotal').textContent = 'إجمالي الفتح: ' + fmtNum(totalOpens);
    $('myCodesList').innerHTML = mine.slice().reverse().map(c => {
      const cnt = getOpenCount(c, map);
      return '<div class="my-code-item">' +
        '<code>' + escapeHtml(c) + '</code>' +
        '<span>اتفتح <b>' + fmtNum(cnt) + '</b> ' + (cnt === 1 ? 'مرة' : 'مرات') + '</span>' +
        '</div>';
    }).join('');
  }

  function renderHero(map) {
    const mineSet = new Set(mine);
    const pool = orderedCodes(map).filter(c => !mineSet.has(c));
    const totalPool = pool.length;
    const lockedCount = pool.filter(c => isLocked(c)).length;
    const avail = pool.filter(c => !isLocked(c));
    const code = avail[0] || '';
    const link = linkFor(code);

    $('heroEyebrow').textContent = lockedCount ? 'استخدم الكود اللي بعده في نسك' : 'استخدم الكود ده في نسك';
    $('nextCode').textContent = code || 'خلّصت كل الأكواد المتاحة';

    const isFounder = Boolean(code && code === CFG.FOUNDER_CODE);
    $('pinNote').hidden = !isFounder;
    if (isFounder) {
      $('pinLabel').textContent = CFG.FOUNDER_LABEL;
      $('pinLink').href = CFG.FOUNDER_URL || link;
    }

    const go = $('goBtn');
    const cp = $('copyBtn');
    go.setAttribute('aria-disabled', code ? 'false' : 'true');
    cp.setAttribute('aria-disabled', code ? 'false' : 'true');
    cp.disabled = !code;
    go.href = link || '#';
    $('goLabel').textContent = code ? 'افتح الكود في نسك' : 'انتهت الأكواد المتاحة';

    const denom = Math.max(1, totalPool);
    $('progText').textContent = 'فتحت ' + fmtNum(lockedCount) + ' من ' + fmtNum(totalPool);
    $('leftText').textContent = avail.length ? 'فاضل ' + fmtNum(avail.length) : 'لا توجد أكواد متاحة';
    $('progBar').style.width = Math.min(100, (lockedCount / denom) * 100) + '%';
  }

  function renderList(map) {
    const q = $('q').value.trim().toLowerCase();
    const availAll = availableCodes(map);
    const lockedAll = lockedCodesList();

    $('cntAvail').textContent = fmtNum(availAll.length);
    $('cntLocked').textContent = fmtNum(lockedAll.length);

    $('filterAvail').setAttribute('aria-pressed', String(listFilter === 'avail'));
    $('filterLocked').setAttribute('aria-pressed', String(listFilter === 'locked'));

    const listEl = $('list');
    if (listFilter === 'avail') {
      let items = availAll.filter(c => !q || c.toLowerCase().includes(q));
      const total = items.length;
      items = items.slice(0, shown);

      if (!total) {
        listEl.innerHTML = '<div class="empty">' +
          (q ? 'مفيش كود متاح بالحروف دي.' : 'ممتاز! استخدمت كل الأكواد المتاحة حاليًا. تقدر تضيف أكواد جديدة أو تتواصل مع الدعم.') +
          '</div>';
      } else {
        listEl.innerHTML = items.map(code => {
          const info = map.get(code) || {};
          const isPin = code === CFG.FOUNDER_CODE;
          const link = linkFor(code);
          const safeCode = escapeHtml(code);
          const metaTag = isPin
            ? '<span class="tag pin">' + escapeHtml(CFG.FOUNDER_LABEL) + '</span>'
            : (info.local
              ? '<span class="tag mine">أضفته</span><span>' + escapeHtml(ago(info.at)) + '</span>'
              : '<span>' + escapeHtml(ago(info.at)) + '</span>');

          return '<div class="row">' +
            '<div class="c">' +
              '<span class="code">' + safeCode + '</span>' +
              '<div class="meta">' + metaTag + '</div>' +
            '</div>' +
            '<div class="acts">' +
              '<button class="icon-btn" type="button" data-copy="' + safeCode + '" aria-label="نسخ ' + safeCode + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>' +
                '</svg>' +
              '</button>' +
              '<a class="open-btn" href="' + escapeHtml(link) + '" target="_blank" rel="noopener" data-open="' + safeCode + '">افتح</a>' +
            '</div>' +
          '</div>';
        }).join('');
      }
      $('moreBtn').hidden = total <= shown;
      $('lockNote').textContent = 'أي كود بتنسخه أو بتفتحه بيتقفل تلقائيًا على جهازك ومش بيظهر تاني ضمن الأكواد المتاحة علشان ما يتكررش معاك.';
    } else {
      let items = lockedAll.filter(x => !q || x.code.toLowerCase().includes(q));
      const total = items.length;
      items = items.slice(0, shown);

      if (!total) {
        listEl.innerHTML = '<div class="empty">' +
          (q ? 'مفيش كود مقفول بالحروف دي.' : 'لسه ما نسختش أو فتحت أي كود على الجهاز ده.') +
          '</div>';
      } else {
        listEl.innerHTML = items.map(item => {
          const safeCode = escapeHtml(item.code);
          return '<div class="row locked">' +
            '<div class="c">' +
              '<span class="code">' + safeCode + '</span>' +
              '<div class="meta">' +
                '<span class="tag done">تم استخدامه</span>' +
                '<span>' + escapeHtml(ago(item.at)) + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="acts">' +
              '<span class="locked-badge" aria-label="الكود مقفول">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>' +
                '</svg>' +
                'مقفول' +
              '</span>' +
            '</div>' +
          '</div>';
        }).join('');
      }
      $('moreBtn').hidden = total <= shown;
      $('lockNote').textContent = 'الأكواد دي للعرض فقط ومقفولة نهائيًا على جهازك علشان ما تتنسخش مرتين بالغلط.';
    }
  }

  function render() {
    const map = buildCodeMap();
    renderStats(map);
    renderMine(map);
    renderHero(map);
    renderList(map);
  }

  // إجراءات النسخ والفتح مع القفل الفوري
  async function handleCopyAndLock(code, opts) {
    if (!code) return;
    if (isLocked(code)) {
      toast('الكود ده اتنسخ واتقفل قبل كده — اختار كود تاني');
      return;
    }
    if (busyCodeLock) return;
    busyCodeLock = true;

    const ok = await copyText(code);
    lockCode(code);
    render();

    if (opts && opts.silent) {
      // فتح الرابط يتم تلقائيًا في نسك
    } else {
      toast(ok ? 'اتنسخ ' + code + ' واتقفل عندك — الصقه في نسك' : 'انسخ الكود يدويًا: ' + code + ' (تم قفله عندك)');
    }
    setTimeout(() => { busyCodeLock = false; }, 220);
  }

  // الأحداث الرئيسية
  $('goBtn').addEventListener('click', e => {
    const code = nextAvailableCode();
    if (!code || isLocked(code)) {
      e.preventDefault();
      toast(code ? 'الكود ده اتقفل قبل كده' : 'خلّصت كل الأكواد المتاحة حاليًا');
      render();
      return;
    }
    copyText(code).catch(() => {});
    lockCode(code);
    toast('جارٍ فتح ' + code + ' في نسك وتم قفله عندك');
    setTimeout(render, 250);
  });

  $('copyBtn').addEventListener('click', () => {
    const code = nextAvailableCode();
    handleCopyAndLock(code);
  });

  $('pinLink').addEventListener('click', () => {
    if (CFG.FOUNDER_CODE && !isLocked(CFG.FOUNDER_CODE)) {
      copyText(CFG.FOUNDER_CODE).catch(() => {});
      lockCode(CFG.FOUNDER_CODE);
      setTimeout(render, 250);
    }
  });

  $('list').addEventListener('click', e => {
    const cp = e.target.closest('[data-copy]');
    const op = e.target.closest('[data-open]');
    if (cp) {
      handleCopyAndLock(cp.dataset.copy);
    } else if (op) {
      const code = op.dataset.open;
      if (isLocked(code)) {
        e.preventDefault();
        toast('الكود ده اتنسخ واتقفل قبل كده — اختار كود تاني');
        render();
        return;
      }
      copyText(code).catch(() => {});
      lockCode(code);
      toast('جارٍ فتح ' + code + ' في نسك وتم قفله عندك');
      setTimeout(render, 200);
    }
  });

  $('filterAvail').addEventListener('click', () => {
    listFilter = 'avail';
    shown = CFG.PAGE_SIZE;
    render();
  });
  $('filterLocked').addEventListener('click', () => {
    listFilter = 'locked';
    shown = CFG.PAGE_SIZE;
    render();
  });
  $('q').addEventListener('input', () => {
    shown = CFG.PAGE_SIZE;
    render();
  });
  $('moreBtn').addEventListener('click', () => {
    shown += CFG.PAGE_SIZE;
    render();
  });

  // التبويبات
  const tabs = [
    { key: 'list', btn: 'tabList', panel: 'panelList' },
    { key: 'add', btn: 'tabAdd', panel: 'panelAdd' },
    { key: 'faq', btn: 'tabFaq', panel: 'panelFaq' },
    { key: 'support', btn: 'tabSupport', panel: 'panelSupport' },
  ];
  function setTab(key) {
    activeTab = key;
    tabs.forEach(t => {
      const active = t.key === key;
      $(t.btn).setAttribute('aria-selected', String(active));
      $(t.panel).hidden = !active;
    });
  }
  tabs.forEach(t => $(t.btn).addEventListener('click', () => setTab(t.key)));

  $('mineMore').addEventListener('click', () => {
    setTab('add');
    $('panelAdd').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('codesInput').focus();
  });

  // إضافة الأكواد
  $('addForm').addEventListener('submit', async e => {
    e.preventDefault();
    const raw = $('codesInput').value;
    const resEl = $('addResult');
    const found = extractCodes(raw);

    if (!found.length) {
      resEl.className = 'result bad';
      resEl.hidden = false;
      resEl.textContent = 'ملقيناش أي كود. الكود بيبدأ بـ NG- وبعده حروف وأرقام، أو الصق رابط الإحالة الكامل.';
      return;
    }
    if (found.length > CFG.MAX_BULK_ADD) {
      resEl.className = 'result bad';
      resEl.hidden = false;
      resEl.textContent = 'الحد الأقصى ' + fmtNum(CFG.MAX_BULK_ADD) + ' كود في المرة الواحدة.';
      return;
    }

    const btn = $('addBtn');
    btn.setAttribute('aria-disabled', 'true');
    btn.textContent = 'جارٍ الإضافة…';

    try {
      const map = buildCodeMap();
      const fresh = found.filter(c => !map.has(c));
      const dupes = found.length - fresh.length;
      const now = Date.now();

      fresh.slice().reverse().forEach(c => {
        localAdded.unshift({ code: c, at: now, o: 0 });
      });
      store.set(STORE_KEYS.LOCAL_ADDED, localAdded);

      // لو أضاف المستخدم 1-3 أكواد نعتبرهم أكواده الشخصية لمتابعة عداد فتحهم
      if (found.length <= 3) {
        mine = Array.from(new Set(mine.concat(found)));
        store.set(STORE_KEYS.MINE, mine);
      }

      if (CFG.BACKEND_URL) {
        await remoteCall('addCodes', { text: fresh.join('\n') || raw });
        await syncRemote();
      }

      resEl.className = 'result ok';
      resEl.hidden = false;
      resEl.textContent = 'اتضاف ' + fmtNum(fresh.length) + ' كود' +
        (dupes ? ' — و' + fmtNum(dupes) + ' كانوا موجودين قبل كده' : '') +
        '. جزاك الله خيرًا!';

      $('codesInput').value = '';
      render();
      toast('تمت إضافة الأكواد بنجاح');
    } catch (err) {
      resEl.className = 'result bad';
      resEl.hidden = false;
      resEl.textContent = 'حصلت مشكلة أثناء الإضافة. جرب تاني بعد شوية.';
    } finally {
      btn.removeAttribute('aria-disabled');
      btn.textContent = 'أضف الأكواد';
    }
  });

  // مشاركة التطبيق
  async function shareApp() {
    const shareUrl = CFG.APP_SHARE_URL || (location.protocol.startsWith('http') ? location.href.split('#')[0] : '');
    const shareData = {
      title: CFG.APP_NAME,
      text: 'تطبيق ' + CFG.APP_NAME + ' — شارك كود إحالة نسك وخد كود من غيرك بدون تكرار',
      url: shareUrl || undefined,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    const textToCopy = shareUrl || shareData.text;
    const ok = await copyText(textToCopy);
    toast(ok ? 'تم نسخ رابط التطبيق — تقدر تبعته لأي حد' : 'انسخ الرابط من شريط المتصفح');
  }
  $('shareAppBtn').addEventListener('click', shareApp);
  $('shareSupportBtn').addEventListener('click', shareApp);

  // نسخ رقم الواتساب
  $('copyWaBtn').addEventListener('click', async () => {
    const ok = await copyText('+' + CFG.WHATSAPP_NUMBER);
    toast(ok ? 'تم نسخ رقم الواتساب: ' + CFG.WHATSAPP_DISPLAY : CFG.WHATSAPP_DISPLAY);
  });

  // الوضع الليلي / النهاري
  function applyTheme(t) {
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const isDark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    $('themeIcon').innerHTML = isDark
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
  let savedTheme = store.get(STORE_KEYS.THEME, '');
  applyTheme(savedTheme);
  $('themeBtn').addEventListener('click', () => {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const currentDark = savedTheme ? savedTheme === 'dark' : prefersDark;
    savedTheme = currentDark ? 'light' : 'dark';
    store.set(STORE_KEYS.THEME, savedTheme);
    applyTheme(savedTheme);
  });

  // تطبيق الإعدادات الديناميكية على العناصر (يدعم تعديل كل النصوص والأسئلة والخطوات من config.js)
  function hydrateConfig() {
    document.title = CFG.APP_NAME;
    $('appTitle').textContent = CFG.APP_NAME;
    $('appSubtitle').textContent = CFG.APP_SUBTITLE;

    const waUrl = 'https://wa.me/' + encodeURIComponent(CFG.WHATSAPP_NUMBER) +
      (CFG.WHATSAPP_MESSAGE ? '?text=' + encodeURIComponent(CFG.WHATSAPP_MESSAGE) : '');
    $('waBtn').href = waUrl;
    $('waDisplay').textContent = CFG.WHATSAPP_DISPLAY;

    $('founderBoxLabel').textContent = CFG.FOUNDER_LABEL;
    $('founderBoxCode').textContent = CFG.FOUNDER_CODE;
    $('founderBoxLink').href = CFG.FOUNDER_URL || linkFor(CFG.FOUNDER_CODE);

    // الخطوات الثلاثة من config.js
    const stepsEl = document.querySelector('.steps');
    if (stepsEl && Array.isArray(CFG.STEPS) && CFG.STEPS.length) {
      stepsEl.innerHTML = CFG.STEPS.map(s =>
        '<li><span><b>' + escapeHtml(s.bold || '') + '</b> ' + escapeHtml(s.rest || '') + '</span></li>'
      ).join('');
    }

    // الأسئلة الشائعة من config.js
    const faqEl = document.querySelector('.faq-list');
    if (faqEl && Array.isArray(CFG.FAQ_ITEMS) && CFG.FAQ_ITEMS.length) {
      faqEl.innerHTML = CFG.FAQ_ITEMS.map((item, idx) =>
        '<details class="faq-item"' + (idx === 0 ? ' open' : '') + '>' +
          '<summary>' + escapeHtml(item.q || '') + '</summary>' +
          '<div class="faq-body">' + escapeHtml(item.a || '') + '</div>' +
        '</details>'
      ).join('');
    }

    // التذييل من config.js
    const duaEl = document.querySelector('footer .dua');
    if (duaEl && CFG.FOOTER_TITLE) duaEl.textContent = CFG.FOOTER_TITLE;

    // بانر إعلاني اختياري (مخفي افتراضيًا حتى يُفعّل من config.js)
    const oldAd = $('dynamicAnnouncement');
    if (oldAd) oldAd.remove();
    const ann = CFG.ANNOUNCEMENT;
    if (ann && ann.enabled && ann.title) {
      const a = document.createElement('a');
      a.id = 'dynamicAnnouncement';
      a.className = 'founder-box';
      a.style.textDecoration = 'none';
      a.href = /^https?:\/\//i.test(ann.url || '') ? ann.url : '#';
      if (ann.url) { a.target = '_blank'; a.rel = 'noopener'; }
      a.innerHTML = '<div class="f-meta"><b>' + escapeHtml(ann.title) + '</b>' +
        (ann.text ? '<span style="font-size:12.5px;color:var(--muted);display:block">' + escapeHtml(ann.text) + '</span>' : '') +
        '</div>' + (ann.url ? '<span style="background:var(--accent);color:var(--accent-ink);font-size:12.5px;font-weight:700;padding:6px 13px;border-radius:99px;white-space:nowrap">' + escapeHtml(ann.cta || 'اعرف أكتر') + '</span>' : '');
      const statsEl = $('stats');
      if (statsEl && statsEl.parentNode) statsEl.parentNode.insertBefore(a, statsEl.nextSibling);
    }

    $('syncNote').hidden = Boolean(CFG.BACKEND_URL);
  }

  // تسجيل Service Worker للعمل كـ PWA + بدون إنترنت
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // التشغيل الأولي
  hydrateConfig();
  render();
  ensureInitialCodes();
  if (CFG.BACKEND_URL) {
    syncRemote();
    setInterval(syncRemote, 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) syncRemote();
    });
  }
})();
