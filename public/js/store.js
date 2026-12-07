// 실시간강남 가게 상세 (views/store.ejs): 초이스톡 / 가게정보 탭을 화면 이동 없이 바꿈
//   주소는 ?tab= 만 바꿔 둠 (새로고침·공유해도 같은 탭). 초이스톡은 최근 글이 아래라 열 때 맨 아래로
(function () {
  'use strict';
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-store-tab]'));
  if (!tabs.length) return;
  var panels = Array.prototype.slice.call(document.querySelectorAll('[data-store-panel]'));

  var toBottom = function () {
    window.scrollTo(0, document.documentElement.scrollHeight);
  };

  var show = function (key, user) {
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-store-tab') === key;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    panels.forEach(function (p) { p.hidden = p.getAttribute('data-store-panel') !== key; });
    if (key === 'talk' && typeof fillSeps === 'function') fillSeps();
    if (typeof syncDown === 'function') setTimeout(syncDown, 0); // 숨어 있을 땐 폭을 못 재서 보일 때 맞춤
    if (!user) return;
    var u = new URL(location.href);
    u.searchParams.set('tab', key);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    if (key === 'talk') toBottom();
    else {
      window.scrollTo(0, 0);
      window.dispatchEvent(new Event('resize')); // 숨어 있던 지도 크기 다시 맞춤 (store-map.js)
    }
  };

  tabs.forEach(function (t) {
    window.page.on(t, 'click', function (e) {
      e.preventDefault();
      show(t.getAttribute('data-store-tab'), true);
    });
  });

  // 처음 열 때 초이스톡이면 최근 글(맨 아래)부터. 뒤로가기로 돌아와 스크롤 위치가 있으면 그대로
  var talk = document.querySelector('[data-store-panel="talk"]');
  var stickStart = !!(talk && !talk.hidden && window.scrollY < 10);
  if (stickStart) toBottom();
  if (!talk || talk.hasAttribute('data-locked')) return; // 잠김(게시글·댓글 조건 전)이면 글 확인 안 함

  // ── 새 초이스 글 주기적으로 확인 (GET /live/:id/talk?after=마지막 글 id) ──
  //   화면을 보고 있을 때만 15초마다. 새 글은 그 글의 숫자 줄(맞출방…)과 함께 아래에 덧붙임
  //   맨 아래 근처를 보고 있으면 기존 글이 부드럽게 위로 밀려 올라가며 새 글이 아래에서 떠오름
  //   위쪽을 보고 있으면 화면은 그대로 두고 '새 메세지' 버튼만 띄움
  var POLL_MS = 15000;
  var tpl = talk.querySelector('[data-talk-tpl]');
  var empty = talk.querySelector('[data-talk-empty]');
  var newBtn = talk.querySelector('[data-talk-new]');
  var url = location.pathname.replace(/\/$/, '') + '/talk';
  var busy = false;
  var onNewMsg = null; // 검색 중이면 새로 온 글에도 키워드 표시 (아래 검색에서 정함)

  var msgsEls = function () { return talk.querySelectorAll('[data-talk-id]'); };
  var lastId = function () {
    var list = msgsEls();
    return list.length ? list[list.length - 1].getAttribute('data-talk-id') : '';
  };
  var lastDay = function () {
    var days = talk.querySelectorAll('[data-talk-day]');
    return days.length ? days[days.length - 1].getAttribute('data-talk-day') : '';
  };
  var nearBottom = function () {
    return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  };

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var smoothBottom = function () {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  // 새 글이 붙은 뒤: 바로 맨 아래로 옮기고, 글 목록을 늘어난 높이만큼 아래로 내렸다가 제자리로 올림
  //   → 기존 글이 부드럽게 위로 밀려 올라가는 것처럼 보임 (브라우저 부드러운 스크롤에 기대지 않음)
  var pushUp = function (oldHeight) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    var delta = document.documentElement.scrollHeight - oldHeight;
    if (reduceMotion || delta <= 0) return;
    talk.style.transition = 'none';
    talk.style.transform = 'translateY(' + delta + 'px)';
    void talk.offsetHeight; // 위치를 먼저 적용시킨 뒤 움직이기 시작
    talk.style.transition = 'transform .45s cubic-bezier(.2, .8, .2, 1)';
    talk.style.transform = '';
    var done = function () { talk.style.transition = ''; talk.removeEventListener('transitionend', done); };
    talk.addEventListener('transitionend', done);
  };

  // ── 글 아래 ➖ 구분선: 말풍선 폭 안에서 줄바꿈 안 되는 만큼 ➖ 를 채움 ──
  //   구분선(.chat-sep)은 말풍선 폭을 넓히지 않음(style.css). ➖ 한 글자 폭을 한 번 재 두고 폭 ÷ 글자 폭
  var SEP_CH = '\u2796';
  var sepCharW = 0;
  var measureSep = function (ref) {
    if (sepCharW) return sepCharW;
    var probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;letter-spacing:0';
    probe.textContent = new Array(21).join(SEP_CH);
    ref.appendChild(probe);
    sepCharW = probe.getBoundingClientRect().width / 20;
    probe.remove();
    return sepCharW;
  };
  var fillSeps = function (root) {
    if (talk.hidden) return;
    var seps = (root || talk).querySelectorAll('.chat-sep');
    if (!seps.length) return;
    var cw = measureSep(seps[0].parentNode);
    if (!cw) return;
    // 폭을 먼저 다 읽고 나서 글자를 바꿈 (읽기·쓰기를 섞으면 느려짐)
    var widths = Array.prototype.map.call(seps, function (el) { return el.clientWidth; });
    Array.prototype.forEach.call(seps, function (el, i) {
      if (!widths[i]) return;
      var n = Math.max(1, Math.floor((widths[i] + 0.5) / cw));
      if (el.textContent.length !== n) el.textContent = new Array(n + 1).join(SEP_CH);
    });
  };
  var sepTimer = 0;
  window.page.on(window, 'resize', function () {
    clearTimeout(sepTimer);
    sepTimer = setTimeout(function () { fillSeps(); }, 120);
  });
  window.page.cleanup(function () { clearTimeout(sepTimer); });
  // 글꼴이 늦게 들어오면 ➖ 폭이 달라지므로 다시 잼
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (talk.isConnected) { sepCharW = 0; fillSeps(); } });
  fillSeps();

  var dayLine = function (m) {
    var d = document.createElement('p');
    d.className = 'chat-date';
    d.setAttribute('data-talk-day', m.day);
    var sp = document.createElement('span');
    sp.textContent = m.label;
    d.appendChild(sp);
    return d;
  };
  var buildMsg = function (m) {
    var art = tpl.content.firstElementChild.cloneNode(true);
    art.setAttribute('data-talk-id', m.id);
    art.setAttribute('aria-label', art.querySelector('.chat-name').textContent + ' ' + m.time + ' 초이스 글');
    // 말풍선: 글 본문(.chat-text) 다음에 숫자 줄마다 ➖ 구분선 + 그 줄 (views/store.ejs 와 같은 모양)
    var b = art.querySelector('.chat-bubble');
    var tx = document.createElement('span');
    tx.className = 'chat-text';
    tx.textContent = m.msg;
    b.appendChild(tx);
    (m.stats || []).forEach(function (line) {
      var sep = document.createElement('span');
      sep.className = 'chat-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = new Array(10).join(SEP_CH);
      b.appendChild(sep);
      b.appendChild(document.createTextNode(line));
    });
    var t = art.querySelector('.chat-time');
    t.setAttribute('datetime', m.day);
    t.textContent = m.time;
    return art;
  };

  var addMsg = function (m, animate) {
    if (m.day !== lastDay()) {
      var d = dayLine(m);
      if (animate) d.classList.add('chat-in');
      talk.insertBefore(d, tpl);
    }
    var art = buildMsg(m);
    if (animate) {
      art.classList.add('chat-in');
      art.addEventListener('animationend', function () { art.classList.remove('chat-in'); }, { once: true });
    }
    talk.insertBefore(art, tpl);
    fillSeps(art);
    if (typeof onNewMsg === 'function') onNewMsg(art);
  };

  var poll = function () {
    if (busy || document.hidden) return;
    busy = true;
    var follow = !talk.hidden && nearBottom();
    fetch(url + '?after=' + encodeURIComponent(lastId()), { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) {
        if (!r || !r.ok || !talk.isConnected) return;
        if (r.reset) {
          olderDone = false;
          // 화면의 마지막 글이 없어진 경우: 글·날짜 줄을 모두 지우고 새로 그림
          Array.prototype.forEach.call(talk.querySelectorAll('[data-talk-day], [data-talk-id]'), function (el) { el.remove(); });
        }
        var animate = follow && !r.reset;
        var oldHeight = document.documentElement.scrollHeight;
        r.msgs.forEach(function (m) { addMsg(m, animate); });
        if (empty) empty.hidden = r.count > 0;
        if (!r.msgs.length || r.reset) return;
        if (follow) pushUp(oldHeight);
        else if (!talk.hidden && newBtn) newBtn.hidden = false;
        syncDown();
      })
      .catch(function () { /* 네트워크 오류는 다음 차례에 다시 */ })
      .then(function () { busy = false; });
  };

  var timer = setInterval(poll, POLL_MS);
  window.page.cleanup(function () { clearInterval(timer); });
  // 다른 앱·탭에 있다가 돌아오면 바로 한 번
  window.page.on(document, 'visibilitychange', function () { if (!document.hidden) poll(); });
  if (newBtn) {
    window.page.on(newBtn, 'click', function () { newBtn.hidden = true; smoothBottom(); });
    window.page.on(window, 'scroll', function () { if (!newBtn.hidden && nearBottom()) newBtn.hidden = true; }, { passive: true });
  }

  // ── 오른쪽 아래 '맨 아래로' 버튼: 위로 올려 보고 있을 때만 (새 메세지 버튼이 떠 있으면 그쪽이 대신) ──
  var downBtn = talk.querySelector('[data-talk-down]');
  var syncDown = function () {
    if (!downBtn) return;
    var want = !talk.hidden && !nearBottom() && (!newBtn || newBtn.hidden);
    if (downBtn.hidden === want) downBtn.hidden = !want;
  };
  if (downBtn) {
    window.page.on(downBtn, 'click', function () { downBtn.hidden = true; if (newBtn) newBtn.hidden = true; smoothBottom(); });
    window.page.on(window, 'scroll', syncDown, { passive: true });
    window.page.on(window, 'resize', syncDown);
  }

  // ── 처음 들어오면 맨 아래 글이 보이게: 글꼴·구분선 등으로 높이가 늦게 바뀌어도 잠깐 동안 맨 아래 유지 ──
  //   직접 스크롤·터치하면 바로 멈춤
  if (stickStart) {
    var stick = true;
    var ro = window.ResizeObserver ? new ResizeObserver(function () { if (stick) toBottom(); }) : null;
    var stopStick = function () { if (!stick) return; stick = false; if (ro) ro.disconnect(); };
    if (ro) ro.observe(talk);
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) { window.page.on(window, ev, stopStick, { passive: true }); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (stick && talk.isConnected) toBottom(); });
    var stickTimer = setTimeout(stopStick, 2500);
    window.page.cleanup(function () { clearTimeout(stickTimer); stopStick(); });
    toBottom();
  }
  // 예전 글을 위에 이어 붙임 (보고 있던 자리는 그대로 유지)
  var prependMsgs = function (msgs) {
    // 검색으로 불러온 것과 맨 위 더 불러오기가 겹쳐도 같은 글이 두 번 붙지 않게
    var f = talk.querySelector('[data-talk-id]');
    var firstId = f ? Number(f.getAttribute('data-talk-id')) : Infinity;
    msgs = msgs.filter(function (m) { return Number(m.id) < firstId; });
    if (!msgs.length) return;
    var anchor = talk.querySelector('[data-talk-day]') || tpl;
    var frag = document.createDocumentFragment();
    var day = '';
    var made = [];
    msgs.forEach(function (m) {
      if (m.day !== day) { day = m.day; frag.appendChild(dayLine(m)); }
      var art = buildMsg(m);
      made.push(art);
      frag.appendChild(art);
    });
    var h = document.documentElement.scrollHeight, y = window.scrollY;
    talk.insertBefore(frag, anchor);
    // 이어 붙인 마지막 날과 원래 첫 날이 같으면 날짜 줄은 하나만
    if (anchor !== tpl && anchor.getAttribute('data-talk-day') === day) anchor.remove();
    made.forEach(function (a) { fillSeps(a); });
    if (typeof onNewMsg === 'function') made.forEach(function (a) { onNewMsg(a); });
    window.scrollTo(0, y + document.documentElement.scrollHeight - h);
  };

  // ── 맨 위까지 읽으면 예전 글을 100개씩 더 불러와 위에 붙임 (계속 올라가면 반복, 끝까지) ──
  var OLDER_SIZE = 100;
  var olderEl = talk.querySelector('[data-talk-older]');
  var olderBusy = false;
  var olderDone = false;
  var loadOlder = function () {
    if (olderBusy || olderDone || talk.hidden) return;
    var first = talk.querySelector('[data-talk-id]');
    if (!first) return;
    if (window.scrollY > 300) return; // 맨 위 근처에서만
    olderBusy = true;
    var again = false;
    if (olderEl) olderEl.hidden = false;
    fetch(url + '/older?from=1&before=' + first.getAttribute('data-talk-id') + '&limit=' + OLDER_SIZE, { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) {
        if (!r || !r.ok || !talk.isConnected) return;
        if (olderEl) olderEl.hidden = true;
        prependMsgs(r.msgs);
        if (!r.more) olderDone = true; // 가장 처음 글까지 다 불러옴
        again = !olderDone;
      })
      .catch(function () { /* 다시 위로 올리면 또 시도 */ })
      .then(function () {
        olderBusy = false;
        if (olderEl) olderEl.hidden = true;
        // 붙인 뒤에도 아직 맨 위면(글이 짧아서) 한 번 더
        if (again && talk.isConnected) setTimeout(loadOlder, 0);
      });
  };
  window.page.on(window, 'scroll', loadOlder, { passive: true });

  // ── 초이스 글 검색 (카톡 대화 검색처럼, 상단 돋보기) ──
  //   키워드 + 기간으로 GET /live/:id/talk/search → 최근 글부터 500개씩 검사해 찾은 글 id (오래된 것 → 최근 순)
  //   대화는 그대로 두고 가장 최근 찾은 글로 스크롤, 키워드는 노란색. ▲ 예전 / ▼ 최근 찾은 글로 이동
  //   ▲ 로 지금까지 찾은 가장 예전 글을 지나면 그다음 예전 500개를 이어서 검사
  //   찾은 글이 화면의 첫 글보다 예전이면 GET /talk/older 로 그 사이 글을 위에 이어 붙임
  var form = document.querySelector('[data-talk-search]');
  var toggle = document.querySelector('[data-talk-search-toggle]');
  if (!form || !toggle) return;
  var qInput = document.querySelector('[name="q"]');
  var fromInput = form.querySelector('[name="from"]');
  var toInput = form.querySelector('[name="to"]');
  var spinner = document.querySelector('[data-talk-spinner]');
  var hitCount = document.querySelector('[data-talk-hit-count]');
  var prevBtn = document.querySelector('[data-talk-hit="prev"]');
  var nextBtn = document.querySelector('[data-talk-hit="next"]');
  var hits = null; // { ids: [...], set: {id:true}, re, next: 이어서 검사할 before (끝이면 null), idx, query }
  var seq = 0;
  var loading = false;

  // 한국 날짜 'YYYY-MM-DD' (오늘에서 back 일 전)
  var kstDay = function (back) {
    return new Date(Date.now() + 9 * 3600000 - (back || 0) * 86400000).toISOString().slice(0, 10);
  };
  fromInput.max = toInput.max = kstDay(0);
  // 고를 수 있는 기간: 히스토리에 남은 가장 예전 날짜(min, 서버가 넣어 줌) ~ 오늘. 그 밖을 직접 쳐도 안으로 맞춤
  var clampDay = function (inp) {
    var v = inp.value;
    if (!v) return '';
    if (inp.min && v < inp.min) v = inp.min;
    if (inp.max && v > inp.max) v = inp.max;
    inp.value = v;
    return v;
  };
  var getJSON = function (path) {
    return fetch(url + path, { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return null; }); });
  };
  var setLoading = function (on) {
    loading = on;
    spinner.hidden = !on;
    syncNav();
  };
  var syncNav = function () {
    var n = hits ? hits.ids.length : 0;
    // 입력칸은 X 옆까지 꽉 차 있다가, 검색(엔터)을 시작하면 ▲▼ 가 나옴. 글을 고치면 다시 숨김
    prevBtn.hidden = nextBtn.hidden = !(hits || loading);
    prevBtn.disabled = loading || !n || (hits.idx <= 0 && !hits.next);
    nextBtn.disabled = loading || !n || hits.idx >= n - 1;
    // 아직 검사 안 한 예전 글이 남아 있으면 '+'
    hitCount.textContent = !hits ? '' : n ? (hits.idx + 1) + '/' + n + (hits.next ? '+' : '') : '0';
  };

  // 말풍선 키워드 표시: 글자는 그대로, 키워드만 <mark>
  var wordRe = function (words) {
    return words.length ? new RegExp('(' + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi') : null;
  };
  var markMsg = function (art) {
    if (!hits || !hits.re || !hits.set[art.getAttribute('data-talk-id')]) return;
    var b = art.querySelector('.chat-text') || art.querySelector('.chat-bubble');
    var text = b.textContent;
    b.textContent = '';
    text.split(hits.re).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { var mk = document.createElement('mark'); mk.textContent = part; b.appendChild(mk); }
      else b.appendChild(document.createTextNode(part));
    });
  };
  var clearMarks = function () {
    Array.prototype.forEach.call(talk.querySelectorAll('.chat-msg.is-hit'), function (a) { a.classList.remove('is-hit'); });
    Array.prototype.forEach.call(talk.querySelectorAll('.chat-bubble mark'), function (mk) {
      var b = mk.parentNode;
      if (b) b.textContent = b.textContent;
    });
  };
  onNewMsg = function (art) { markMsg(art); };

  var msgEl = function (id) { return talk.querySelector('[data-talk-id="' + id + '"]'); };
  var firstMsg = function () { return talk.querySelector('[data-talk-id]'); };

  // 찾은 글이 화면에 없으면 그 글까지 예전 글을 이어서 불러옴 (500개씩)
  var ensureLoaded = function (id, mySeq) {
    if (msgEl(id)) return Promise.resolve(true);
    var first = firstMsg();
    var before = first && Number(first.getAttribute('data-talk-id'));
    if (!before || id >= before) return Promise.resolve(false);
    return getJSON('/older?from=' + id + '&before=' + before).then(function (r) {
      if (mySeq !== seq) return false;
      if (!r || !r.ok || !r.msgs.length) return false;
      prependMsgs(r.msgs);
      return ensureLoaded(id, mySeq);
    });
  };

  var goHit = function (i) {
    if (!hits || i < 0 || i >= hits.ids.length) return;
    var mySeq = seq;
    hits.idx = i;
    setLoading(true);
    ensureLoaded(hits.ids[i], mySeq).then(function (ok) {
      if (mySeq !== seq) return;
      setLoading(false);
      var el = ok && msgEl(hits.ids[i]);
      if (!el) return;
      Array.prototype.forEach.call(talk.querySelectorAll('.chat-msg.is-hit'), function (a) { a.classList.remove('is-hit'); });
      el.classList.add('is-hit');
      // 위에 붙어 있는 제목·검색창·탭 바로 아래에 오도록
      var top = document.querySelector('.chat-top');
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var y = el.getBoundingClientRect().top + window.scrollY - (top ? top.getBoundingClientRect().bottom : 0) - 12;
      window.scrollTo({ top: Math.max(0, y), behavior: reduce ? 'auto' : 'smooth' });
    }).catch(function () { if (mySeq === seq) setLoading(false); });
  };

  var resetSearch = function () {
    seq++;
    hits = null;
    clearMarks();
    setLoading(false);
  };

  // 예전 쪽으로 500개 검사 → 찾은 id 를 앞에 붙임. 하나도 없으면 찾을 때까지(또는 끝까지) 계속
  //   → Promise<더한 개수>
  var scan = function (mySeq) {
    var p = new URLSearchParams(hits.query);
    if (hits.next) p.set('before', hits.next);
    return getJSON('/search?' + p.toString()).then(function (r) {
      if (mySeq !== seq) return 0;
      if (!r || !r.ok) { hits.next = null; return 0; }
      r.ids.forEach(function (id) { hits.set[id] = true; });
      hits.ids = r.ids.concat(hits.ids);
      hits.next = r.next;
      r.ids.forEach(function (id) { var el = msgEl(id); if (el) markMsg(el); });
      if (!r.ids.length && r.next) return scan(mySeq);
      return r.ids.length;
    });
  };

  var search = function () {
    var q = qInput.value.trim();
    var from = clampDay(fromInput), to = clampDay(toInput);
    if (!q && !from && !to) { resetSearch(); qInput.focus(); return; }
    if (talk.hidden) show('talk', true); // 가게정보 탭에서 찾으면 초이스톡으로
    if (newBtn) newBtn.hidden = true;
    resetSearch();
    var mySeq = seq;
    var query = {};
    if (q) query.q = q;
    if (from) query.from = from;
    if (to) query.to = to;
    var words = q.split(/\s+/).filter(Boolean).slice(0, 5);
    hits = { ids: [], set: {}, re: wordRe(words), next: null, idx: -1, query: query };
    setLoading(true);
    scan(mySeq).then(function () {
      if (mySeq !== seq) return;
      setLoading(false);
      hits.idx = hits.ids.length - 1;
      syncNav();
      if (hits.ids.length) goHit(hits.idx); // 가장 최근 찾은 글부터
    }).catch(function () { if (mySeq === seq) setLoading(false); });
  };

  // ▲: 찾은 것 중 더 예전 글. 맨 앞이면 다음 예전 500개를 검사해서 이어 감
  var goPrev = function () {
    if (!hits || loading) return;
    if (hits.idx > 0) { goHit(hits.idx - 1); return; }
    if (!hits.next) return;
    var mySeq = seq;
    setLoading(true);
    scan(mySeq).then(function (added) {
      if (mySeq !== seq) return;
      setLoading(false);
      if (added) goHit(added - 1); // 새로 찾은 것 중 가장 최근 글
      else syncNav();
    }).catch(function () { if (mySeq === seq) setLoading(false); });
  };

  // 검색을 열면 제목 줄(뒤로·가게 이름·돋보기)이 검색 입력칸으로 바뀌고, X 로 원래대로
  var searchBar = document.querySelector('[data-talk-search-bar]');
  var barMain = Array.prototype.slice.call(document.querySelectorAll('[data-bar-main]'));
  var setOpen = function (open) {
    form.hidden = !open;
    if (searchBar) searchBar.hidden = !open;
    barMain.forEach(function (el) { el.hidden = open; });
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) { qInput.value = fromInput.value = toInput.value = ''; toggle.focus(); }
    if (open) qInput.focus();
    else resetSearch();
  };

  window.page.on(toggle, 'click', function () { setOpen(form.hidden); });
  window.page.on(form, 'submit', function (e) { e.preventDefault(); qInput.blur(); search(); });
  window.page.on(qInput, 'keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  window.page.on(qInput, 'input', function () { if (hits) resetSearch(); });
  var closeBtn = document.querySelector('[data-talk-search-close]');
  if (closeBtn) window.page.on(closeBtn, 'click', function () { setOpen(false); });
  window.page.on(prevBtn, 'click', goPrev);
  window.page.on(nextBtn, 'click', function () { if (hits) goHit(hits.idx + 1); });
  // 찾는 중에 날짜를 바꾸면 그 기간으로 다시 찾기
  [fromInput, toInput].forEach(function (inp) {
    window.page.on(inp, 'change', function () { if (hits) search(); });
  });
})();
