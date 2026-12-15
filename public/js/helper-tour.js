// 도우미 탭 튜토리얼 (views/store.ejs #panel-help, 잠기지 않은 도우미 화면에서만)
//   [사용법] 버튼(data-help-tour)을 누르면 언제든 튜토리얼을 띄움
//   로그인 안 한 방문자(data-guest-trial): 튜토리얼만 볼 수 있음. 도우미 탭이 처음 보이면 튜토리얼 자동 시작,
//     튜토리얼 밖에서는 화면을 흐리게 하고 '로그인 후 사용' 안내(data-guest-box)로 잠금 (사용법 보기로 다시 볼 수 있음)
//   PASS·START 단계는 대상 카드에서 누르는 모습을 흉내 냄 (화면만 바꿨다 되돌림, 저장하지 않음)
(function () {
  'use strict';
  var panel = document.querySelector('[data-store-panel="help"]:not([data-locked])');
  if (!panel) return;
  var trial = panel.hasAttribute('data-guest-trial');

  // 단계: 대상이 화면에 없으면(방이 없어 목록이 비었을 때 등) 그 단계는 건너뜀. 대상 없는 단계는 가운데에 띄움
  //   demo: 대상 카드에서 보여 줄 예시 동작 (pass · start)
  var STEPS = [
    { sel: '.hp-list .hp-item .hp-main', title: '돌 방 목록', text: '실시간 탭의 가장 최근 초이스 글에서 돌아야 할 방만 골라 순서대로 보여줘요. 방번호ㅣ구좌명ㅣ인원 순이에요.' },
    { sel: '.hp-list .hp-item', demo: 'pass', title: 'PASS 체크', text: '본 방은 카드를 누르면 이렇게 PASS로 바뀌어요. 한 번 더 누르면 지워져요.' },
    { sel: '.hp-list .hp-item .hp-start', demo: 'start', title: 'START', text: '방에 들어가면 START를 눌러요. 버튼이 \'재는 중\'으로 바뀌고 현황판에서 시간을 재요.' },
    { sel: '[data-help-total]', title: '현황판 열고 닫기', text: '오른쪽 아래 현황판 버튼으로 현황판을 열고 닫아요. 닫아 둔 사이 재는 방이 있으면 점으로 알려 줘요.' },
    // board: 현황판을 열어 두고 그 안을 가리킴 (튜토리얼이 끝나면 원래대로)
    { sel: '[data-tc-toggle]', board: true, title: '티씨 설정', text: '가게마다 1개(일반·이벤트)·반티·차비·지명비·출근비 금액과 반티·완티·차비가 붙는 시각(분)을 정해요. 금액을 넣어야 번 돈이 계산되고, 시각을 비우면 기본값(반티 11분·완티 31분·차비 6분)을 써요.' },
    { sel: '[data-day-ev]', board: true, title: '오늘 이벤트 출근', text: '이벤트 출근인 날은 ON으로 켜요. 그날 모든 방을 이벤트 티씨로 계산해요.' },
    { sel: '[data-help-timers] .hp-tm', board: true, title: '현재방', text: 'START를 누른 방이 여기서 시간을 재요. 반티·완티·다음 개수까지 남은 시간이 보여요. 지명방이면 지명, 나오면 종료(기록), 잘못 눌렀으면 취소(기록 안 함)를 눌러요.' },
    { sel: '[data-help-timers] .hp-hist-sum', board: true, title: '끝난 방 · 오늘 합계', text: '종료한 방은 끝난 방에 쌓이고, 오늘 총 개수·방 수와 티씨 금액(지명비 더하고 출근비 뺀 값)을 보여 줘요. 수정을 누르면 방번호·구좌명·개수를 고치거나 지울 수 있어요.' },
    { sel: '[data-help-reset]', title: 'PASS 초기화', text: '체크한 PASS를 한 번에 지워요.' },
    trial
      ? { title: '로그인하고 써 보세요', text: '도우미는 로그인 후 사용할 수 있어요. 사용법은 언제든 다시 볼 수 있어요.', last: true, ok: '확인' }
      : { sel: '[data-help-tour]', title: '다시 보기', text: '사용법은 이 버튼으로 언제든 다시 볼 수 있어요.', last: true, ok: '확인' },
  ];
  var DEMO_MS = 1300; // 예시 동작: 이 간격으로 눌렀다 뗐다

  var shown = function (el) { return el && !el.hidden && el.getClientRects().length > 0; };
  var mk = function (tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  };

  var tour = null; // { root, ring, card, tap, i, target, demo }

  // ── 현황판 단계: 꺼져 있으면 잠깐 켰다가 튜토리얼이 끝나면 다시 끔 ──
  var totalBtn = panel.querySelector('[data-help-total]');
  var timersEl = panel.querySelector('[data-help-timers]');
  var boardOpened = false;
  var boardUp = function () {
    if (timersEl && timersEl.hidden && totalBtn) { totalBtn.click(); boardOpened = true; }
  };
  var boardMode = function (on) { document.body.classList.toggle('hp-tour-board', !!on); };
  var boardRestore = function () {
    boardMode(false);
    if (boardOpened && timersEl && !timersEl.hidden && totalBtn) totalBtn.click();
    boardOpened = false;
  };
  // 단계가 이번 화면에 있는지 (현황판 단계는 화면에 그려져 있으면 있음)
  var has = function (s) {
    if (!s.sel) return true;
    var el = panel.querySelector(s.sel);
    return s.board ? !!el : shown(el);
  };
  var done = false;

  // 로그인 안 한 방문자: 튜토리얼 밖에서는 잠금 (흐린 화면 + 안내, 안쪽은 누를 수도 포커스할 수도 없게)
  var guestLock = function (on) {
    if (!trial) return;
    panel.classList.toggle('hp-guest-lock', on);
    Array.prototype.forEach.call(panel.children, function (el) {
      if (el.hasAttribute('data-guest-box')) el.hidden = !on;
      else el.inert = on;
    });
  };

  // ── 예시 동작 ──
  //   pass : 카드에 PASS 표시를 켰다 껐다 (store-helper.js paintRow 와 같은 모양)
  //   start: START 버튼을 '재는 중'으로 바꿨다 되돌림 + 카드 안에 지난 시간
  var stopDemo = function () {
    if (!tour || !tour.demo) return;
    var d = tour.demo;
    clearInterval(d.timer);
    clearInterval(d.clock);
    d.restore();
    tour.demo = null;
    tour.tap.hidden = true;
  };
  var tapAt = function (el) {
    var tap = tour.tap;
    var r = el.getBoundingClientRect();
    tap.style.left = Math.round(r.left + r.width / 2) + 'px';
    tap.style.top = Math.round(r.top + r.height / 2) + 'px';
    tap.hidden = false;
    tap.classList.remove('is-on');
    void tap.offsetWidth; // 애니메이션 다시 시작
    tap.classList.add('is-on');
  };
  var startDemo = function (kind, target, card) {
    var d = { timer: 0, clock: 0, on: false };
    if (kind === 'pass') {
      var li = target;
      var marks = li.querySelector('.hp-marks');
      var wasPass = li.classList.contains('is-pass');
      var oldMarks = Array.prototype.slice.call(marks.childNodes);
      d.flip = function () {
        d.on = !d.on;
        var pass = d.on !== wasPass;
        li.classList.toggle('is-pass', pass);
        marks.textContent = '';
        if (pass) marks.appendChild(mk('span', 'hp-wm is-pass', 'PASS'));
        oldMarks.forEach(function (n) { if (!(n.classList && n.classList.contains('is-pass'))) marks.appendChild(n.cloneNode(true)); });
        tapAt(li);
      };
      d.restore = function () {
        li.classList.toggle('is-pass', wasPass);
        marks.textContent = '';
        oldMarks.forEach(function (n) { marks.appendChild(n); });
      };
    } else {
      var btn = target;
      var oldText = btn.textContent;
      var oldCls = btn.className;
      var line = mk('p', 'hp-tour-demo');
      card.insertBefore(line, card.querySelector('.hp-tour-acts'));
      var t0 = 0;
      var paintClock = function () {
        if (!d.on) { line.textContent = '⏱ START를 누르면 시간을 재기 시작해요'; return; }
        var s = Math.floor((Date.now() - t0) / 1000);
        line.textContent = '⏱ 현황판: ' + Math.floor(s / 60) + '분 ' + String(s % 60).padStart(2, '0') + '초 지남';
      };
      d.flip = function () {
        d.on = !d.on;
        if (d.on) t0 = Date.now() - 1000;
        btn.textContent = d.on ? '재는 중' : 'START';
        btn.className = 'hp-start' + (d.on ? ' is-on' : '');
        tapAt(btn);
        paintClock();
      };
      d.clock = setInterval(paintClock, 250);
      d.restore = function () {
        btn.textContent = oldText;
        btn.className = oldCls;
        line.remove();
      };
      // 켜져 있는 시간을 길게: 켜고 3번 쉬었다 끔
      var n = 0;
      d.tick = function () { n += 1; if (!d.on || n % 3 === 0) d.flip(); };
    }
    tour.demo = d;
    setTimeout(function () {
      if (tour && tour.demo === d) {
        d.flip();
        d.timer = setInterval(d.tick || d.flip, DEMO_MS);
      }
    }, 500);
  };

  var place = function () {
    if (!tour) return;
    var card = tour.card;
    var ring = tour.ring;
    var t = tour.target;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var w = Math.min(340, vw - 24);
    card.style.width = w + 'px';
    if (!t) {
      ring.hidden = true;
      tour.root.classList.add('is-dim');
      card.style.left = Math.round((vw - w) / 2) + 'px';
      card.style.top = Math.max(12, Math.round((vh - card.offsetHeight) / 2)) + 'px';
      return;
    }
    tour.root.classList.remove('is-dim');
    var r = t.getBoundingClientRect();
    var pad = 6;
    ring.hidden = false;
    ring.style.left = (r.left - pad) + 'px';
    ring.style.top = (r.top - pad) + 'px';
    ring.style.width = (r.width + pad * 2) + 'px';
    ring.style.height = (r.height + pad * 2) + 'px';
    var h = card.offsetHeight;
    var below = vh - r.bottom - pad - 12;
    var top = below >= h ? r.bottom + pad + 10 : Math.max(12, r.top - pad - 10 - h);
    card.style.top = Math.round(top) + 'px';
    card.style.left = Math.round(Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - w - 12))) + 'px';
  };

  var show = function (i) {
    stopDemo();
    var step = null;
    var target = null;
    for (; i < STEPS.length; i += 1) {
      step = STEPS[i];
      boardMode(step.board);
      target = step.sel ? panel.querySelector(step.sel) : null;
      if (!step.sel || shown(target)) break;
    }
    tour.i = i;
    tour.target = target;
    var card = tour.card;
    card.textContent = '';
    var real = STEPS.filter(has);
    var n = real.indexOf(step) + 1;
    card.appendChild(mk('p', 'hp-tour-cnt', n + ' / ' + real.length));
    card.appendChild(mk('p', 'hp-tour-title', step.title)).id = 'hp-tour-title';
    card.appendChild(mk('p', 'hp-tour-text', step.text));
    var acts = mk('div', 'hp-tour-acts');
    if (!step.last) {
      var skip = mk('button', 'hp-tour-btn is-sub', '건너뛰기');
      skip.type = 'button';
      skip.setAttribute('data-tour', 'skip');
      acts.appendChild(skip);
    }
    var next = mk('button', 'hp-tour-btn', step.last ? step.ok || '확인' : '다음');
    next.type = 'button';
    next.setAttribute('data-tour', step.last ? 'end' : 'next');
    acts.appendChild(next);
    card.appendChild(acts);
    if (target) target.scrollIntoView({ block: step.board ? 'nearest' : 'center' });
    if (step.demo && target) startDemo(step.demo, target, card);
    place();
    // 모바일은 스크롤·주소창 높이 변화가 한 박자 늦게 끝나기도 해서, 자리 잡은 뒤 한 번 더 맞춤
    clearTimeout(tour.replace);
    tour.replace = setTimeout(place, 300);
    next.focus({ preventScroll: true });
  };

  var end = function () {
    if (!tour) return;
    stopDemo();
    clearTimeout(tour.replace);
    tour.root.remove();
    tour = null;
    boardRestore();
    document.body.classList.remove('hp-touring');
    guestLock(true);
  };

  var start = function () {
    if (tour) return;
    guestLock(false);
    var root = mk('div', 'hp-tour');
    var ring = mk('div', 'hp-tour-ring');
    var tap = mk('div', 'hp-tour-tap');
    tap.hidden = true;
    var card = mk('div', 'hp-tour-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'hp-tour-title');
    root.appendChild(ring);
    root.appendChild(tap);
    root.appendChild(card);
    document.body.appendChild(root);
    document.body.classList.add('hp-touring');
    tour = { root: root, ring: ring, card: card, tap: tap, i: 0, target: null, demo: null };
    boardUp(); // 현황판 단계 수를 처음부터 맞게 세도록 미리 그려 둠 (튜토리얼 중엔 현황판 단계에서만 보임)
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tour]');
      if (!b) return;
      if (b.getAttribute('data-tour') === 'next') show(tour.i + 1);
      else end(); // 건너뛰기 · 써 보기
    });
    show(0);
  };

  // [사용법] 버튼: 언제든 튜토리얼
  Array.prototype.forEach.call(panel.querySelectorAll('[data-help-tour]'), function (b) {
    window.page.on(b, 'click', function () { start(); });
  });

  // 로그인 안 한 방문자: 탭이 처음 보일 때 튜토리얼 자동 시작 (목록은 store-helper.js 가 그린 뒤라 한 프레임 기다림)
  var mo = new MutationObserver(function () { begin(); });
  var begin = function () {
    if (!trial || done || panel.hidden) return;
    done = true;
    mo.disconnect();
    requestAnimationFrame(function () { requestAnimationFrame(start); });
  };
  if (trial) mo.observe(panel, { attributes: true, attributeFilter: ['hidden'] });

  window.page.on(window, 'resize', place);
  window.page.on(window, 'scroll', place, true);
  window.page.on(document, 'keydown', function (e) { if (tour && e.key === 'Escape') end(); });
  window.page.cleanup(function () {
    mo.disconnect();
    end();
  });
  guestLock(true);
  begin();
})();
