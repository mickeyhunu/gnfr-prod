// 실시간강남 가게 상세 - 도우미 탭 (views/store.ejs #panel-help)
//   실시간 탭의 가장 최근 초이스 글에서 돌아야 할 방을 순서대로 뽑아 보여 줌
//   - 맞출방 목록 + 'ㄴ.ㄱ' 아래 날개초이스까지. 'ㅈ.ㅁ' 부터는 뺌
//   - "116 하대표 ㅃ1 썬더 ㄷㅊ" → 116T 하대표 1명 [담당초이스]   (군자a 처럼 끝이 a 면 [아베크])
//     p·pp·ppp → PPP 워터마크, ㄷㄱ → 대기중 워터마크, 체크하면 PASS 워터마크
//   - START: 현황판 팝업(오른쪽 아래 버튼으로 열고 닫음)에 따로 올라감 (방 목록이 바뀌어도 계속).
//     종료하면 현황판 아래에 오늘 끝난 방으로 쌓이고, 거기서 방번호·구좌명·개수를 고치거나 지움
//   체크·시간·내역은 이 기기(localStorage)에만 저장
(function () {
  'use strict';
  var panel = document.querySelector('[data-store-panel="help"]');
  var talk = document.querySelector('[data-store-panel="talk"]');
  if (!panel || !talk) return;
  var listEl = panel.querySelector('[data-help-list]');
  var emptyEl = panel.querySelector('[data-help-empty]');
  var srcEl = panel.querySelector('[data-help-src]');
  var resetBtn = panel.querySelector('[data-help-reset]');

  // 로그인 안 한 방문자의 1회 체험 (views/store.ejs data-guest-trial): 도우미 탭이 처음 보이면 서버에 '써 봄' 기록
  //   지금 화면은 계속 쓸 수 있고, 다음에 가게 화면을 열 때부터 '로그인 후 사용' 안내
  if (panel.hasAttribute('data-guest-trial')) {
    var trialMo = new MutationObserver(function () { markTrial(); });
    var markTrial = function () {
      if (panel.hidden) return;
      trialMo.disconnect();
      fetch('/live/helper-trial', { method: 'POST', headers: { 'X-CSRF-Token': window.csrfToken() }, credentials: 'same-origin' }).catch(function () {});
    };
    trialMo.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    window.page.cleanup(function () { trialMo.disconnect(); });
    markTrial();
  }

  // ── 저장 (가게별) ──
  var KEY = 'gnfr.helper.' + location.pathname.replace(/\/$/, '').split('/').pop();
  var KEEP_MS = 18 * 3600 * 1000; // 오래된 기록은 버림
  var load = function () {
    var o = {};
    try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { o = {}; }
    var now = Date.now();
    Object.keys(o).forEach(function (k) { if (!o[k] || !(now - (o[k].t || 0) < KEEP_MS)) delete o[k]; });
    return o;
  };
  var state = load();
  var save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 못 해도 화면은 그대로 */ }
  };
  var get = function (k) { return state[k] || (state[k] = { t: Date.now() }); };
  var touch = function (k) { state[k].t = Date.now(); save(); };

  // ── 글 → 방 목록 ──
  // 방 줄: "116 하대표 ㅃ1 …", "V3 주영 …", "112장기 1ㅃ …", 날개는 "1.09 김.강우", "11.2 하.준"
  var ROOM_RE = /^([A-Za-z]\d{1,3}|\d[\d.]*\d)\s*([^\d\s.].*)$/;
  // 구좌명이 숫자인 방: "122 1004 ㅃ1 탄이", "126 1001ㅃ1 탄이" (방번호 뒤 띄우고 숫자 구좌명)
  //   "127 1003 현욱" (인원 없이 담당자)도 구좌명 1003
  var ROOM_NUM_RE = /^([A-Za-z]\d{1,3}|\d{3})\s+(\d{2,})(?!\d)(?:\s*([ㄱ-ㅎ\d].*)|\s+(\S.*))$/;
  var roomNum = function (line) {
    var n = ROOM_NUM_RE.exec(line);
    return n ? [n[0], n[1], n[2] + ' ' + (n[3] || n[4])] : null;
  };
  var HANGUL_KEEP = /[^ㄱ-ㅎ가-힣A-Za-z0-9]/g;
  // 구분선 이름: 꾸밈(이모지·➖·✅)을 빼고 "출.근.자" → "출근자", "순 . 번" → "순번" ("S.C", "1.2층" 은 그대로)
  var labelOf = function (line) {
    return line.replace(/[^ㄱ-ㅎ가-힣A-Za-z0-9.\s]/g, ' ').replace(/\s*\.\s*/g, '.')
      .replace(/([가-힣ㄱ-ㅎ])\.(?=[가-힣ㄱ-ㅎ])/g, '$1').replace(/\s+/g, ' ').replace(/^\.+|\.+$/g, '').trim();
  };
  // 띄어쓰기 없이 붙여 쓴 줄 나누기: "하하2ㅅ예호ㄷㄱ" → "하하 2ㅅ 예호 ㄷㄱ", "김강우ㅇㅎㅃ1썬더" → "김강우 ㅇㅎㅃ1 썬더"
  var spaced = function (rest) {
    return rest
      .replace(/(ㄷㄱ|ㄷㅊ)/g, ' $1 ') // 대기·담당 표시
      .replace(/([가-힣]a?)(p+)(?=\s|$)/gi, '$1 $2') // 군자pp, 군자app → 군자 pp
      .replace(/^([^\s\d]+?)(?=[ㄱ-ㅎ]*\d)/, '$1 ') // 첫 낱말(구좌명) | 인원: "하하2ㅅ", "k4ㅅ" ("조단 a5" 는 그대로)
      .replace(/(\d[ㄱ-ㅎ]*)(?=[가-힣])/, '$1 ') // 인원 | 담당자
      .trim();
  };
  // 인원 칸 표기 → 방 종류: ㅇㅎㅃ2 = 일행방 (ㅃ 보다 먼저) · ㅃ1 / 3ㅃ = 빵꾸방 · 4 / 3ㅅ = 신규방
  var tokKind = function (n) {
    if (/ㅇㅎㅃ/.test(n)) return 'group';
    if (/ㅃ/.test(n)) return 'ppk';
    return 'new';
  };
  var parse = function (text) {
    var mode = 'room'; // room: 맞출방 · wing: 날개초이스 · skip: 지명(안 돎)
    var rows = [];
    var labels = []; // 다음 방 앞에 그릴 구분선 이름 (S.C, 2층, 출근자 …)
    var bareSep = false; // 방 사이 "ㅡㅡ" 같은 이름 없는 구분선
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/\u00a0/g, ' ').trim();
      if (!line) return;
      var m = line.indexOf(' ㅡ ') < 0 && (ROOM_RE.exec(line) || roomNum(line));
      var digits = m ? m[1].replace(/\D/g, '') : '';
      if (m && !((digits.length >= 3 && digits.length <= 4) || /^[A-Za-z]/.test(m[1]))) m = null; // "12월 …" · "1271002 …" 같은 줄은 방이 아님
      if (!m) {
        var head = line.replace(HANGUL_KEEP, '');
        if (head === 'ㄴㄱ' || head === '날개') { mode = 'wing'; labels = []; bareSep = false; }
        else if (head === 'ㅈㅁ' || head === '지명') { mode = 'skip'; labels = []; bareSep = false; }
        else if (!head) bareSep = true; // ➖➖➖ / ㅡㅡ
        else if (head.length <= 6) labels.push(labelOf(line)); // 짧은 제목 줄
        else { labels = []; bareSep = false; } // 날짜·주소 같은 긴 줄
        return;
      }
      if (mode === 'skip') return;
      var toks = spaced(m[2]).split(/\s+/);
      var row = { room: mode === 'wing' ? digits : m[1].replace(/\./g, ''), name: toks[0].replace(/\./g, ''), count: null, wing: mode === 'wing', dc: false, abec: false, ppp: false, wait: false, pre: false, sep: null };
      toks.slice(1).forEach(function (t) {
        var n = t.replace(/\.+$/, '');
        // s · ss · sss = 선불방: 따로 쓴 "ss", 담당자에 붙은 "청성s" · "도균sss" · "태명as"
        if (/^s{1,3}$/i.test(n)) { row.pre = true; return; }
        if (/[가-힣ㄱ-ㅎ]a?s{1,3}$/i.test(n)) { row.pre = true; n = n.replace(/s+$/i, ''); }
        if (row.count == null && n.indexOf('.') < 0 && /^[ㄱ-ㅎa-z]*\d+[ㄱ-ㅎ명]*$/i.test(n)) {
          row.count = parseInt(n.replace(/\D/g, ''), 10);
          if (/a/i.test(n)) row.abec = true; // a5 = 아베크 5명
          row.tok = tokKind(n);
        }
        else if (n === 'ㅅㅅ') row.full = true; // 방이 다 참 → 순번에서 빠지는 중
        else if (n === 'ㄷㅊ') row.dc = true;
        else if (n === 'ㄷㄱ') row.wait = true;
        else if (/^p+(\d.*)?$/i.test(n)) row.ppp = true; // "pp", "pp10:34"
        else if (/^a$/i.test(n)) row.abec = true; // "청성 a"
        else if (/^[가-힣]+a$/i.test(n)) row.abec = true;
      });
      if (!row.wing) {
        if (labels.length) row.sep = labels.slice();
        else if (bareSep && rows.length && !rows[rows.length - 1].wing) row.sep = [''];
      }
      labels = [];
      bareSep = false;
      row.key = (row.wing ? 'w' : 'r') + row.room + '|' + row.name;
      rows.push(row);
    });
    return rows;
  };

  // 초이스 글인지: 방이 없어도 ㄴ.ㄱ / 날개 / ㅈ.ㅁ / 지명 제목 줄이 있으면 초이스 글 (방이 다 빠진 글)
  var isBoard = function (text) {
    return String(text || '').split(/\r?\n/).some(function (l) {
      var h = l.replace(HANGUL_KEEP, '');
      return h === 'ㄴㄱ' || h === '날개' || h === 'ㅈㅁ' || h === '지명';
    });
  };
  // 실시간 탭에서 가장 최근 초이스 글 (방이 다 빠졌으면 빈 목록 — 예전 글로 돌아가지 않음)
  //   글마다 뽑은 방 목록은 글 id 로 기억 (글 내용은 안 바뀜)
  var parsed = {};
  var boardOf = function (art) {
    var id = art.getAttribute('data-talk-id');
    if (!parsed[id]) {
      var tx = art.querySelector('.chat-text');
      var text = tx ? tx.textContent : '';
      var rows = parse(text);
      parsed[id] = { rows: rows, board: rows.length > 0 || isBoard(text) };
    }
    return parsed[id];
  };
  // ── 방 종류 (신규 · 빵꾸 · 일행) ──
  //   처음 순번에 올라왔을 때의 표기로 정하고, 그 방이 순번에서 빠질 때(ㅅㅅ 또는 목록에서 없어짐)까지 유지
  //   → 신규방에 한 명 들어가 "ㅃ3" 이 돼도 계속 신규, 다 차서 빠졌다가 다시 올라오면 그때부터 빵꾸
  //   초이스 글 기록(DB)이 화면에 150개까지 있으므로 오래된 글부터 다시 따라가며 정함 (어느 기기에서 봐도 같음)
  //   화면 첫 글보다 먼저 올라와 계속 있던 방은 이 기기에 저장해 둔 종류를 이어 씀 (seen = 마지막으로 본 글 id)
  var KIND_KEY = KEY + '.kind';
  var roomKey = function (r) { return (r.wing ? 'w' : 'r') + r.room; };
  var kindsOf = function (boards) {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KIND_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    var memo = {};
    boards.forEach(function (b, bi) {
      var here = {};
      b.rows.forEach(function (r) {
        var k = roomKey(r);
        if (r.full) return; // 다 참 → 빠진 것으로 침
        here[k] = true;
        if (!memo[k] && bi === 0 && saved[k] && saved[k].seen >= b.id) memo[k] = saved[k].kind;
        if (!memo[k] && r.tok) memo[k] = r.tok;
      });
      Object.keys(memo).forEach(function (k) { if (!here[k]) delete memo[k]; });
    });
    var last = boards.length ? boards[boards.length - 1] : null;
    if (last) {
      var keep = {};
      Object.keys(memo).forEach(function (k) { keep[k] = { kind: memo[k], seen: last.id }; });
      try { localStorage.setItem(KIND_KEY, JSON.stringify(keep)); } catch (e) { /* 무시 */ }
      // 표시: ㅇㅎㅃ 표기는 언제나 일행방, 그 밖에는 기억한 종류
      last.rows.forEach(function (r) {
        r.kind = r.tok === 'group' ? 'group' : (memo[roomKey(r)] || null);
      });
    }
  };
  var latest = function () {
    var arts = talk.querySelectorAll('[data-talk-id]');
    var boards = [];
    var lastArt = null;
    for (var i = 0; i < arts.length; i++) {
      var b = boardOf(arts[i]);
      if (!b.board) continue;
      boards.push({ id: Number(arts[i].getAttribute('data-talk-id')), rows: b.rows });
      lastArt = arts[i];
    }
    if (!lastArt) return null;
    kindsOf(boards);
    var day = '';
    for (var el = lastArt.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute('data-talk-day')) { day = el.textContent.trim(); break; }
    }
    var tm = lastArt.querySelector('.chat-time');
    return { id: lastArt.getAttribute('data-talk-id'), rows: boards[boards.length - 1].rows.map(function (r) { var c = {}; for (var k in r) c[k] = r[k]; return c; }), when: (day ? day + ' ' : '') + (tm ? tm.textContent.trim() : '') };
  };

  // ── 티 계산 ──
  //   기본 0:11 반티 0.5 · 0:31 완티 1 · 이후 매시간 h:06 h+0.2(차비) · h:11 h+0.5 · h:31 h+1
  //   반티·완티·차비 시각(분)은 가게마다 티씨 설정에서 바꿈 (비우면 기본값)
  var TIME_DEF = { tHalf: 11, tFull: 31, tCha: 6 };
  var timesOf = function (sid) {
    var c = tcOf(sid);
    return { half: c.tHalf || TIME_DEF.tHalf, full: c.tFull || TIME_DEF.tFull, cha: c.tCha || TIME_DEF.tCha };
  };
  var ticketsAt = function (min, sid) {
    var k = timesOf(sid);
    var h = Math.floor(min / 60), m = min % 60;
    if (h === 0) return m >= k.full ? 1 : m >= k.half ? 0.5 : 0;
    return m >= k.full ? h + 1 : m >= k.half ? h + 0.5 : m >= k.cha ? h + 0.2 : h;
  };
  var fmtN = function (n) { return (Math.round(n * 10) / 10) + '개'; };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  // 시각은 12시간제로 짧게: 17:51 → 5:51, 18:22 → 6:22
  var hm = function (ms) { var d = new Date(ms); return (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()); };

  // ── 그리기 ──
  var mk = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  var curId = null;
  var cur = [];

  // 시간표 (START 부터 지난 시간): 첫 시간은 시작·반티·완티·1개,
  //   그 뒤로는 N개(N:00) · 차비(N:06) · 반티(N:11) · 완티(N:31) · N+1개 (지금 몇 시간째인지에 따라)
  var stepsOf = function (h, sid) {
    var k = timesOf(sid);
    if (h === 0) return [['시작', 0], ['반티', k.half], ['완티', k.full], ['1개', 60]];
    return [[h + '개', h * 60], ['차비', h * 60 + k.cha], ['반티', h * 60 + k.half], ['완티', h * 60 + k.full], [(h + 1) + '개', (h + 1) * 60]];
  };

  // ── 시간 재기 박스: 방 목록과 따로 (글이 바뀌어 방이 빠져도 계속 잼) ──
  //   이 기기에 저장, 가게 상관없이 진행 중인 것 모두 위쪽 박스에 보여 줌
  var TM_KEY = 'gnfr.helper.timers';
  var BOARD_KEY = 'gnfr.helper.board';
  var boardOn = function () { try { return localStorage.getItem(BOARD_KEY) !== '0'; } catch (e) { return true; } };
  var storeId = location.pathname.replace(/\/$/, '').split('/').pop();
  var loadTimers = function () {
    var a = [];
    try { a = JSON.parse(localStorage.getItem(TM_KEY) || '[]') || []; } catch (e) { a = []; }
    var cut = Date.now() - 24 * 3600000; // 하루 넘게 켜 둔 건 버림
    return Array.isArray(a) ? a.filter(function (t) { return t && t.start > cut; }) : [];
  };
  var timers = loadTimers();
  // 현황판은 가게마다 따로: 이 가게에서 재는 방만
  var mine = function () { return timers.filter(function (t) { return t.storeId === storeId; }); };
  var saveTimers = function () {
    try { localStorage.setItem(TM_KEY, JSON.stringify(timers)); } catch (e) { /* 무시 */ }
  };
  var timerOf = function (key) {
    for (var i = 0; i < timers.length; i++) if (timers[i].storeId === storeId && timers[i].key === key) return timers[i];
    return null;
  };

  // ── 티씨(금액) 계산: 가게마다 설정 (만원 단위: 1개 일반·이벤트, 반티, 차비, 출근비) ──
  //   개수 2.5 = 1개×2 + 반티, 2.2 = 1개×2 + 차비, 0.5 = 반티
  //   이벤트 출근은 가게마다 하루 통으로 ON/OFF: ON 이면 그날 모든 방을 이벤트 티씨로. 출근비는 하루 한 번 빠짐 (가게마다 설정, 비우면 없음)
  var TC_KEY = 'gnfr.helper.tc';
  var DAY_KEY = 'gnfr.helper.dayev';
  var loadTc = function () { try { return JSON.parse(localStorage.getItem(TC_KEY) || '{}') || {}; } catch (e) { return {}; } };
  // 가게별 기본 티씨 (만원). 이 기기에서 그 가게를 처음 열 때(또는 기본값이 바뀌었을 때) 한 번 채워 넣고, 그 뒤엔 설정에서 고친 값을 씀
  // 차비는 보통 모든 가게 2만원 → 목록에 없는 가게도 차비 2만원으로 시작
  //   하이퍼블릭 가게 출근비도 보통 1만원
  //   버전이 오르면 빈 칸만 채움 (전에 채운 뒤 고친 값은 그대로)
  var TC_PRESET_V = 3;
  var TC_PRESET = (function () {
    var a = { tc: 9, ev: 10, fee: 1, half: 5, cha: 2, jm: 1 };
    var b = { tc: 10, fee: 1, half: 6, cha: 2, jm: 1 };
    return { '달토': a, '엘리트': a, '유앤미': a, '도파민': a, '시그넷': a, '제우스': b, '쎄미': b };
  })();
  var TC_PRESET_ANY = { fee: 1, cha: 2 };
  var tcOf = function (sid) {
    sid = sid || storeId;
    var all = loadTc();
    var pre = sid === storeId && (TC_PRESET[storeName] || TC_PRESET_ANY);
    var old = all[sid];
    if (pre && (!old || old.pv !== TC_PRESET_V)) {
      var c = {};
      if (old && (old.pv || pre === TC_PRESET_ANY)) {
        // 예전 기본값을 채운 적 있거나 목록에 없는 가게: 고친 값은 두고 빈 칸만
        Object.keys(old).forEach(function (k) { c[k] = old[k]; });
        Object.keys(pre).forEach(function (k) { if (c[k] == null) c[k] = pre[k]; });
      } else {
        if (old) Object.keys(old).forEach(function (k) { if (/^t[A-Z]/.test(k)) c[k] = old[k]; }); // 반티·완티 시간은 그대로
        Object.keys(pre).forEach(function (k) { c[k] = pre[k]; });
      }
      c.pv = TC_PRESET_V;
      all[sid] = c;
      try { localStorage.setItem(TC_KEY, JSON.stringify(all)); } catch (e) { /* 무시 */ }
    }
    return all[sid] || {};
  };
  var feeOf = function (c) { return c.fee || 0; }; // 비워 두면 출근비 없음
  // 이벤트 출근도 가게마다: { 가게id: { day, on } }
  var loadDay = function () { try { var d = JSON.parse(localStorage.getItem(DAY_KEY) || '{}') || {}; return d.day ? {} : d; } catch (e) { return {}; } };
  var dayEv = function (sid) {
    var d = loadDay()[sid || storeId];
    return !!d && d.day === workDay(Date.now()) && !!d.on;
  };
  // 지명이면 1시간(완티 1개)마다 지명비를 더함 (지명비 없는 가게는 0)
  var moneyOf = function (n, sid, jm) {
    var c = tcOf(sid);
    var one = dayEv(sid) && c.ev ? c.ev : c.tc;
    if (!one) return null;
    var full = Math.floor(n + 1e-9);
    var frac = Math.round((n - full) * 10) / 10;
    return Math.round((full * one + (frac === 0.5 ? c.half || 0 : frac === 0.2 ? c.cha || 0 : 0) + (jm ? full * (c.jm || 0) : 0)) * 10) / 10;
  };
  var won = function (n) { return n == null ? '' : n + '만원'; };
  var tcEdit = false;

  var nowTxt = function () { var d = new Date(); return '현재 ' + (d.getHours() < 12 ? '오전 ' : '오후 ') + hm(d.getTime()) + ':' + pad(d.getSeconds()); };
  var timerHtml = function (box, t) {
    box.textContent = '';
    var min = Math.floor((Date.now() - t.start) / 60000);
    var steps = stepsOf(Math.floor(min / 60), t.storeId);
    var nextAt = -1;
    for (var i = 0; i < steps.length; i++) if (steps[i][1] > min) { nextAt = i; break; }
    var ol = mk('ol', 'hp-steps');
    steps.forEach(function (s, i) {
      var li = mk('li', i < nextAt || nextAt < 0 ? 'is-done' : i === nextAt ? 'is-next' : '');
      li.appendChild(mk('span', 'hp-step-l', s[0]));
      li.appendChild(mk('b', 'hp-step-t', hm(t.start + s[1] * 60000)));
      ol.appendChild(li);
    });
    // 위: 지금 개수 + 시작한 지 얼마나 지났는지 (크게), 아래: 시간표
    var l2 = mk('p', 'hp-t2');
    l2.appendChild(mk('b', 'hp-n', fmtN(ticketsAt(min, t.storeId))));
    var mny = moneyOf(ticketsAt(min, t.storeId), t.storeId, t.jm);
    if (mny != null) l2.appendChild(mk('b', 'hp-won', won(mny)));
    l2.appendChild(mk('span', 'hp-el', (min >= 60 ? Math.floor(min / 60) + '시간 ' : '') + (min % 60) + '분 ' + Math.floor((Date.now() - t.start) / 1000) % 60 + '초 지남'));
    box.appendChild(l2);
    box.appendChild(ol);
  };

  var timersEl = panel.querySelector('[data-help-timers]');
  var histEdit = false; // 끝난 방 목록 수정 모드
  var paintTimers = function () {
    timersEl.textContent = '';
    var done = todayLog().sort(function (a, b) { return a.start - b.start; });
    // 오른쪽 아래 '현황판' 버튼으로 켜고 끔 (이 기기에 기억)
    timersEl.hidden = !boardOn();
    if (timersEl.hidden) return;
    // 제목 줄: 현황판 ··· [티씨 설정] [×], 그 아래 가운데 현재 시각 (1초마다 갱신)
    var c = tcOf();
    var title = mk('div', 'hp-tm-title');
    title.appendChild(mk('span', 'hp-tm-name', '현황판'));
    var tb = mk('button', 'hp-hist-edit hp-tc-btn' + (tcEdit ? ' is-on' : ''), tcEdit ? '완료' : '티씨 설정');
    tb.type = 'button';
    tb.setAttribute('data-tc-toggle', '');
    tb.setAttribute('aria-expanded', tcEdit ? 'true' : 'false');
    title.appendChild(tb);
    var cx = mk('button', 'hp-tm-close', '×');
    cx.type = 'button';
    cx.setAttribute('aria-label', '현황판 닫기');
    title.appendChild(cx);
    timersEl.appendChild(title);
    timersEl.appendChild(mk('p', 'hp-now', nowTxt()));
    // 오늘 이벤트 출근 ON/OFF (하루 통으로)
    var ev = dayEv();
    var dayRow = mk('div', 'hp-day');
    dayRow.appendChild(mk('span', null, '오늘 이벤트 출근'));
    var sw = mk('button', 'hp-sw' + (ev ? ' is-on' : ''), ev ? 'ON' : 'OFF');
    sw.type = 'button';
    sw.setAttribute('data-day-ev', '');
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', ev ? 'true' : 'false');
    sw.setAttribute('aria-label', '오늘 이벤트 출근');
    dayRow.appendChild(sw);
    timersEl.appendChild(dayRow);
    // 이 가게 티씨: 제목 줄 '티씨 설정' 을 누르면 금액·시간 입력칸
    if (tcEdit) {
      var form = mk('div', 'hp-tc-form');
      form.appendChild(mk('p', 'hp-tc-store', (storeName || '이 가게') + ' 티씨 (만원 단위)'));
      var tm0 = timesOf();
      [['tc', '1개 (일반)'], ['ev', '1개 (이벤트)'], ['half', '반티'], ['cha', '차비'], ['jm', '지명비 (1시간당)'], ['fee', '출근비 (하루 한 번)'],
        ['-', '시간 (매 시간 몇 분에)'], ['tHalf', '반티'], ['tFull', '완티'], ['tCha', '차비 (2시간째부터)']].forEach(function (f) {
        if (f[0] === '-') { form.appendChild(mk('p', 'hp-tc-store', f[1])); return; }
        var isTime = f[0].charAt(0) === 't' && f[0] !== 'tc';
        var lab = mk('label', 'hp-tc-f' + (isTime ? ' is-time' : ''));
        lab.appendChild(mk('span', null, f[1]));
        var wrap = mk('span', 'hp-tc-in');
        var inp = mk('input');
        inp.setAttribute('data-tc', f[0]);
        inp.setAttribute('inputmode', 'numeric');
        inp.setAttribute('autocomplete', 'off');
        if (isTime) inp.value = tm0[{ tHalf: 'half', tFull: 'full', tCha: 'cha' }[f[0]]]; // 시간은 지금 쓰는 값(기본값 포함)
        else if (c[f[0]]) inp.value = c[f[0]];
        wrap.appendChild(inp);
        wrap.appendChild(mk('span', null, isTime ? '분' : '만원'));
        lab.appendChild(wrap);
        form.appendChild(lab);
      });
      timersEl.appendChild(form);
    }
    // 현재방: 재는 방이 없어도 제목과 빈 칸을 늘 두어 현황판 모양이 흔들리지 않게
    var curHead = mk('div', 'hp-hist-head');
    curHead.appendChild(mk('span', null, '현재방'));
    timersEl.appendChild(curHead);
    if (!mine().length) timersEl.appendChild(mk('div', 'hp-tm hp-tm-none', '재는 방이 없어요. 방 카드의 START 를 누르면 여기서 시간을 재요.'));
    mine().sort(function (a, b) { return a.start - b.start; }).forEach(function (t) {
      var card = mk('div', 'hp-tm');
      card.setAttribute('data-tm-id', t.id);
      var top = mk('div', 'hp-top');
      var main = mk('p', 'hp-main');
      main.appendChild(mk('b', 'hp-room', t.room + 'T'));
      main.appendChild(mk('span', 'hp-bar', 'ㅣ'));
      main.appendChild(mk('span', 'hp-name', t.name)); // 현황판은 방번호·구좌명만 (명수 없음)
      if (t.wing) main.appendChild(mk('span', 'hp-tag', '날개초이스'));
      if (t.storeId !== storeId && t.store) main.appendChild(mk('span', 'hp-tm-store', t.store));
      top.appendChild(main);
      var jb = mk('button', 'hp-jm' + (t.jm ? ' is-on' : ''), '지명');
      jb.type = 'button';
      jb.setAttribute('aria-pressed', t.jm ? 'true' : 'false');
      jb.setAttribute('aria-label', t.room + 'T 지명');
      top.appendChild(jb);
      var x = mk('button', 'hp-tm-x', '취소');
      x.type = 'button';
      x.setAttribute('aria-label', t.room + 'T 시간 재기 취소 (기록 안 함)');
      top.appendChild(x);
      var end = mk('button', 'hp-start is-run', '종료');
      end.type = 'button';
      end.setAttribute('aria-label', t.room + 'T 종료하고 기록');
      top.appendChild(end);
      card.appendChild(top);
      var box = mk('div', 'hp-timer');
      timerHtml(box, t);
      card.appendChild(box);
      timersEl.appendChild(card);
    });
    // 오늘 START → 종료한 방 누적: 1. 방번호 구좌명 개수 (누르면 내역 고치기)
    // 오늘 START → 종료한 방 누적: 1. 방번호T 구좌명 개수
    //   '수정' 을 누르면 [방번호]T [구좌명] [개수] × 로 바뀌어 고치거나 지움, '완료' 로 돌아감
    if (!done.length) histEdit = false;
    if (done.length) {
      var head = mk('div', 'hp-hist-head');
      head.appendChild(mk('span', null, '끝난 방'));
      var eb = mk('button', 'hp-hist-edit' + (histEdit ? ' is-on' : ''), histEdit ? '완료' : '수정');
      eb.type = 'button';
      eb.setAttribute('aria-pressed', histEdit ? 'true' : 'false');
      head.appendChild(eb);
      timersEl.appendChild(head);
      var ol = mk('ol', 'hp-hist' + (histEdit ? ' is-edit' : ''));
      done.forEach(function (r) {
        var li = mk('li', 'hp-hist-row');
        li.setAttribute('data-log-id', r.id);
        if (!histEdit) {
          li.appendChild(mk('b', 'hp-hist-rt', r.room + 'T'));
          li.appendChild(mk('span', 'hp-hist-nm', r.name));
          if (r.jm) li.appendChild(mk('span', 'hp-jm-tag', '지명'));
          li.appendChild(mk('b', 'hp-hist-v' + (r.n ? '' : ' is-ting'), nTxt(r.n)));
          var m = moneyOf(r.n, r.storeId, r.jm);
          if (m != null) li.appendChild(mk('span', 'hp-hist-won', won(m)));
          ol.appendChild(li);
          return;
        }
        var room = mk('input', 'hp-hist-room');
        room.value = r.room;
        room.setAttribute('aria-label', '방번호');
        room.setAttribute('inputmode', 'numeric');
        room.setAttribute('autocomplete', 'off');
        li.appendChild(room);
        li.appendChild(mk('span', 'hp-hist-t', 'T'));
        var name = mk('input', 'hp-hist-name');
        name.value = r.name;
        name.setAttribute('aria-label', '구좌명');
        name.setAttribute('autocomplete', 'off');
        li.appendChild(name);
        // 개수: 0~20개라 기본 select 대신 높이 제한 있는 목록(nPop)
        var sel = mk('button', 'hp-hist-n' + (r.n ? '' : ' is-ting'), nTxt(r.n));
        sel.type = 'button';
        sel.setAttribute('aria-label', '개수 ' + nTxt(r.n));
        sel.setAttribute('aria-haspopup', 'listbox');
        li.appendChild(sel);
        var hj = mk('button', 'hp-jm' + (r.jm ? ' is-on' : ''), '지명');
        hj.type = 'button';
        hj.setAttribute('aria-pressed', r.jm ? 'true' : 'false');
        hj.setAttribute('aria-label', r.room + 'T ' + r.name + ' 지명');
        li.appendChild(hj);
        var del = mk('button', 'hp-hist-del', '×');
        del.type = 'button';
        del.setAttribute('aria-label', r.room + 'T ' + r.name + ' 기록 삭제');
        li.appendChild(del);
        ol.appendChild(li);
      });
      timersEl.appendChild(ol);
      // 티씨(지명비 뺀 것) + 지명비 − 출근비 = 받을 돈
      var tot = 0, jmTot = 0, known = 0;
      var r1 = function (n) { return Math.round(n * 10) / 10; };
      done.forEach(function (r) {
        var m = moneyOf(r.n, r.storeId, r.jm);
        if (m == null) return;
        var j = r.jm ? Math.floor(r.n + 1e-9) * (tcOf(r.storeId).jm || 0) : 0;
        tot += m - j; jmTot += j; known++;
      });
      // 지명 개수는 정수만: 지명방 1.5개 → 지명 1개, 2.2개 → 2개 (지명비도 이 개수만큼)
      var jmFull = done.reduce(function (sm, r) { return sm + (r.jm ? Math.floor((Number(r.n) || 0) + 1e-9) : 0); }, 0);
      timersEl.appendChild(mk('p', 'hp-hist-sum', '오늘 총 ' + totTxt(done) + (jmFull ? ' · 지명 ' + jmFull + '개' : '') + ' · ' + done.length + '방'));
      if (known) {
        // 출근비는 이 가게에서 하루 한 번. 오늘 개수가 0(전부 팅)이면 빠지지 않음
        var dayN = done.reduce(function (sm, r) { return sm + (Number(r.n) || 0); }, 0);
        var fee = dayN > 0 ? feeOf(tcOf()) : 0;
        var parts = '티씨 ' + r1(tot) + '만' + (jmTot ? ' + 지명비 ' + r1(jmTot) + '만' : '') + (fee ? ' − 출근비 ' + fee + '만' : '');
        var many = jmTot || fee;
        timersEl.appendChild(mk('p', 'hp-hist-won-sum', parts + (many ? ' = ' + won(r1(tot + jmTot - fee)) : '원') + (known < done.length ? ' (티씨 없는 방 빼고)' : '')));
      }
    }
  };
  // 끝난 방 고치기: 방번호·구좌명은 입력을 마치면(엔터·바깥 누름), 개수는 고르자마자 저장
  // ── 끝난 방 개수 고르기: 버튼 아래 목록 (높이 제한, 스크롤) ──
  //   현황판·끝난 방 목록이 스크롤 상자라 잘리지 않게 body에 fixed로 띄움
  var nPop = null;
  var closeNPop = function () {
    if (!nPop) return;
    nPop.el.remove();
    nPop.btn.setAttribute('aria-expanded', 'false');
    nPop = null;
  };
  var openNPop = function (btn) {
    closeNPop();
    var row = btn.closest('.hp-hist-row');
    var id = row && row.getAttribute('data-log-id');
    var cur = loadLog().filter(function (r) { return r.id === id; })[0];
    if (!cur) return;
    var ul = mk('ul', 'hp-n-pop');
    ul.setAttribute('role', 'listbox');
    ul.setAttribute('aria-label', '개수');
    var on = null;
    countOptions(cur.n).forEach(function (n) {
      var li = mk('li', 'hp-n-opt' + (n ? '' : ' is-ting'), nTxt(n));
      li.setAttribute('role', 'option');
      li.setAttribute('data-n', String(n));
      var hit = Math.abs(n - cur.n) < 0.01;
      li.setAttribute('aria-selected', hit ? 'true' : 'false');
      if (hit) { li.classList.add('is-on'); on = li; }
      ul.appendChild(li);
    });
    document.body.appendChild(ul);
    var b = btn.getBoundingClientRect();
    var h = ul.offsetHeight;
    var below = window.innerHeight - b.bottom - 8;
    ul.style.top = (below >= h || below >= b.top ? b.bottom + 4 : Math.max(8, b.top - h - 4)) + 'px';
    ul.style.left = Math.max(8, Math.min(b.right - ul.offsetWidth, window.innerWidth - ul.offsetWidth - 8)) + 'px';
    if (on) ul.scrollTop = on.offsetTop - (ul.clientHeight - on.offsetHeight) / 2;
    btn.setAttribute('aria-expanded', 'true');
    nPop = { el: ul, btn: btn, id: id };
    ul.addEventListener('click', function (e) {
      var o = e.target.closest('.hp-n-opt');
      if (!o) return;
      var v = Number(o.getAttribute('data-n'));
      var a = loadLog();
      a.forEach(function (r) { if (r.id === nPop.id) r.n = v; });
      saveLog(a);
      closeNPop();
      paintTotal();
    });
  };
  window.page.on(document, 'pointerdown', function (e) {
    if (nPop && !nPop.el.contains(e.target) && !nPop.btn.contains(e.target)) closeNPop();
  });
  window.page.on(document, 'keydown', function (e) { if (e.key === 'Escape') closeNPop(); });
  window.page.on(window, 'resize', closeNPop);
  window.page.on(timersEl, 'scroll', closeNPop, true);
  window.page.cleanup(closeNPop);

  window.page.on(timersEl, 'change', function (e) {
    var tk = e.target.getAttribute('data-tc');
    if (tk) {
      var all = loadTc();
      var c = all[storeId] || {};
      var raw = String(e.target.value).replace(/[^\d.]/g, '');
      var v0 = raw === '' ? NaN : Math.round(parseFloat(raw) * 10) / 10;
      if (TIME_DEF[tk]) {
        // 시간(분): 비우면 기본값, 차비 < 반티 < 완티 < 60 이어야 함
        var old = c[tk];
        var mn = Math.round(v0);
        if (mn > 0 && mn !== TIME_DEF[tk]) c[tk] = mn; else delete c[tk];
        var k = { half: c.tHalf || TIME_DEF.tHalf, full: c.tFull || TIME_DEF.tFull, cha: c.tCha || TIME_DEF.tCha };
        if (!(k.cha < k.half && k.half < k.full && k.full < 60)) {
          if (old == null) delete c[tk]; else c[tk] = old;
          window.alert('시간은 차비 < 반티 < 완티 < 60분 순서여야 해요.');
        }
        e.target.value = c[tk] || TIME_DEF[tk];
      } else if (v0 > 0) c[tk] = v0; else delete c[tk];
      all[storeId] = c;
      try { localStorage.setItem(TC_KEY, JSON.stringify(all)); } catch (e2) { /* 무시 */ }
      // 금액 다시 (입력칸은 그대로): 현황판의 시간 카드·끝난 방
      timers.forEach(function (t) { var b = timersEl.querySelector('[data-tm-id="' + t.id + '"] .hp-timer'); if (b) timerHtml(b, t); });
      return;
    }
    var row = e.target.closest('.hp-hist-row');
    if (!row) return;
    var id = row.getAttribute('data-log-id');
    var v = e.target.value.trim();
    var a = loadLog();
    a.forEach(function (r) {
      if (r.id !== id) return;
      if (e.target.classList.contains('hp-hist-n')) r.n = Number(v);
      else if (e.target.classList.contains('hp-hist-room') && v) r.room = v.replace(/T$/i, '');
      else if (e.target.classList.contains('hp-hist-name') && v) r.name = v;
    });
    saveLog(a);
    paintTotal();
  });
  window.page.on(timersEl, 'keydown', function (e) {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && (e.target.closest('.hp-hist-row') || e.target.hasAttribute('data-tc'))) e.target.blur();
  });
  window.page.on(timersEl, 'click', function (e) {
    if (e.target.closest('[data-tc-toggle]')) { tcEdit = !tcEdit; paintTimers(); return; }
    if (e.target.closest('.hp-hist-edit')) { histEdit = !histEdit; paintTimers(); return; }
    if (e.target.closest('[data-day-ev]')) {
      var dm = loadDay();
      dm[storeId] = { day: workDay(Date.now()), on: !dayEv() };
      try { localStorage.setItem(DAY_KEY, JSON.stringify(dm)); } catch (e3) { /* 무시 */ }
      paintTimers();
      return;
    }
    var nb = e.target.closest('button.hp-hist-n');
    if (nb) { if (nPop && nPop.btn === nb) closeNPop(); else openNPop(nb); return; }
    var jmb = e.target.closest('.hp-jm');
    if (jmb) {
      var hr = jmb.closest('.hp-hist-row');
      if (hr) {
        var lid = hr.getAttribute('data-log-id');
        var la = loadLog();
        la.forEach(function (r) { if (r.id === lid) r.jm = !r.jm; });
        saveLog(la);
        paintTotal();
        return;
      }
      var tc0 = jmb.closest('.hp-tm');
      var tid = tc0 && tc0.getAttribute('data-tm-id');
      timers.forEach(function (x) { if (x.id === tid) x.jm = !x.jm; });
      saveTimers();
      paintTimers();
      return;
    }
    var hdel = e.target.closest('.hp-hist-del');
    if (hdel) {
      if (!window.confirm('이 기록을 지울까요?')) return;
      var hid = hdel.closest('.hp-hist-row').getAttribute('data-log-id');
      saveLog(loadLog().filter(function (r) { return r.id !== hid; }));
      paintTotal();
      return;
    }
    if (e.target.closest('.hp-tm-close')) { totalBtn.click(); return; }
    var card = e.target.closest('.hp-tm');
    if (!card) return;
    var id = card.getAttribute('data-tm-id');
    var t = timers.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    if (e.target.closest('.hp-tm-x')) {
      if (!window.confirm(t.room + 'T 시간 재기를 취소할까요? (내역에 기록하지 않아요)')) return;
    } else if (e.target.closest('.hp-start')) {
      addLog(t, { start: t.start, end: Date.now() });
      paintTotal();
    } else return;
    timers = timers.filter(function (x) { return x.id !== id; });
    saveTimers();
    paintTimers();
    Array.prototype.forEach.call(listEl.querySelectorAll('.hp-item'), paintRow);
  });

  // 대기가 풀린 방 '대기품', 목록에서 빠진 방 '순삭' 마크는 FADE_MS 동안 보이다 서서히 사라짐
  var FADE_MS = 4000;
  var fadeMark = function (cls, text, at) {
    var el = mk('span', 'hp-wm ' + cls, text);
    el.style.animationDelay = -(Date.now() - at) + 'ms'; // 다시 그려도 이어서 사라지게
    return el;
  };
  var paintRow = function (li) {
    if (!li.hasAttribute('data-i')) return; // 순삭 카드
    var row = cur[li.getAttribute('data-i')];
    var st = state[row.key] || {};
    li.classList.toggle('is-pass', !!st.pass);
    li.setAttribute('aria-pressed', st.pass ? 'true' : 'false');
    var marks = li.querySelector('.hp-marks');
    marks.textContent = '';
    if (st.pass) marks.appendChild(mk('span', 'hp-wm is-pass', 'PASS'));
    if (row.ppp) marks.appendChild(mk('span', 'hp-wm is-ppp', 'PPP'));
    if (row.wait) marks.appendChild(mk('span', 'hp-wm is-wait', '대기중'));
    else if (row.freed && Date.now() - row.freed < FADE_MS) marks.appendChild(fadeMark('is-freed', '대기품', row.freed));
    var on = !!timerOf(row.key);
    var btn = li.querySelector('.hp-start');
    btn.textContent = on ? '재는 중' : 'START';
    btn.className = 'hp-start' + (on ? ' is-on' : '');
    btn.setAttribute('aria-label', on ? row.room + 'T 시간 재는 중, 위 박스로 이동' : row.room + 'T 시간 재기 시작');
  };

  // 인원수 앞 방 종류 표시
  var KIND_TXT = { new: '신규', ppk: '빵꾸', group: '일행' };
  var kindEl = function (kind) { return mk('span', 'hp-kind is-' + kind, KIND_TXT[kind]); };

  var render = function () {
    var got = latest();
    var rows = got ? got.rows : [];
    var sig = (got ? got.id : '') + ':' + rows.map(function (r) { return r.key + (r.wait ? '~' : ''); }).join(',');
    if (sig === curId) return;
    // 바로 전 목록에 없던 방은 잠깐 반짝여서 새로 생긴 걸 알림 (처음 그릴 때는 안 함)
    var before = {};
    cur.forEach(function (r) { before[r.key] = r; });
    var first = curId === null;
    var now = Date.now();
    var nowKeys = {};
    rows.forEach(function (r) {
      nowKeys[r.key] = true;
      var b = before[r.key];
      if (!first && b && !r.wait && (b.wait || (b.freed && now - b.freed < FADE_MS))) r.freed = b.wait ? now : b.freed; // 대기 풀림
    });
    // 빠진 방: 바로 앞에 있던 (남은) 방 뒤에 '순삭' 카드로 잠깐 남김
    if (!first) {
      var lastKept = '';
      cur.forEach(function (r) {
        if (nowKeys[r.key]) { lastKept = r.key; return; }
        if (!gone.some(function (g) { return g.row.key === r.key; })) gone.push({ row: r, at: now, after: lastKept });
      });
    }
    gone = gone.filter(function (g) { return now - g.at < FADE_MS && !nowKeys[g.row.key]; });
    curId = sig;
    cur = rows;
    emptyEl.hidden = rows.length > 0;
    emptyEl.textContent = got ? '지금 돌 방이 없어요.' : '돌 방이 적힌 초이스 글이 아직 없어요.';
    srcEl.textContent = got ? '최신 · ' + got.when + ' · ' + (rows.length ? rows.length + '방' : '돌 방 없음') : '';
    resetBtn.hidden = !rows.length;
    listEl.textContent = '';
    var ghostsAfter = function (key) {
      gone.forEach(function (g) { if (g.after === key || (key === '' && g.after && !nowKeys[g.after])) listEl.appendChild(ghostLi(g)); });
    };
    ghostsAfter('');
    rows.forEach(function (row, i) {
      // 일반초이스와 날개초이스 사이 구분선
      //   글 안의 구분(S.C · 2층 · 출근자 …, 이름 없는 ㅡㅡ)도 같은 모양으로
      var firstWing = row.wing && (i === 0 || !rows[i - 1].wing);
      (firstWing ? ['날개초이스'] : row.sep || []).forEach(function (name) {
        var sep = mk('li', 'hp-sep' + (firstWing ? ' is-wing' : ''));
        sep.setAttribute('role', 'separator');
        if (name) sep.appendChild(mk('span', null, name));
        listEl.appendChild(sep);
      });
      var li = mk('li', 'hp-item' + (row.wing ? ' is-wing' : '') + (!first && !before[row.key] ? ' is-new' : ''));
      li.setAttribute('data-i', i);
      // 카드 자체가 버튼: 누르면 PASS 켜고 끔 (START 버튼은 따로)
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.setAttribute('aria-label', row.room + 'T ' + row.name + (row.kind ? ' ' + KIND_TXT[row.kind] + '방' : '') + (row.count != null ? ' ' + row.count + '명' : '') + ' PASS 표시');
      var top = mk('div', 'hp-top');
      var main = mk('p', 'hp-main');
      // 방번호 ㅣ 구좌명 ㅣ 인원수
      var bar = function () { main.appendChild(mk('span', 'hp-bar', 'ㅣ')).setAttribute('aria-hidden', 'true'); };
      main.appendChild(mk('b', 'hp-room', row.room + 'T'));
      bar();
      main.appendChild(mk('span', 'hp-name', row.name));
      if (row.count != null) {
        bar();
        if (row.kind) main.appendChild(kindEl(row.kind));
        var cnt = mk('span', 'hp-cnt');
        cnt.appendChild(mk('b', null, String(row.count)));
        cnt.appendChild(mk('small', null, '명'));
        main.appendChild(cnt);
      }
      if (row.abec || row.dc) main.appendChild(mk('span', 'hp-box' + (row.abec ? ' is-abec' : ' is-dc'), row.abec ? '아베크' : '담당초이스'));
      if (row.pre) main.appendChild(mk('span', 'hp-box is-pre', '선불방'));
      if (row.wing) main.appendChild(mk('span', 'hp-tag', '날개초이스'));
      top.appendChild(main);
      top.appendChild(mk('button', 'hp-start'));
      top.lastChild.type = 'button';
      li.appendChild(top);
      li.appendChild(mk('div', 'hp-marks'));
      li.querySelector('.hp-marks').setAttribute('aria-hidden', 'true');
      listEl.appendChild(li);
      paintRow(li);
      ghostsAfter(row.key);
    });
    clearTimeout(goneTimer);
    if (gone.length) goneTimer = setTimeout(function () { curId = ''; render(); }, FADE_MS + 100); // 다 사라지면 정리
  };
  // 순삭 카드: 방번호 ㅣ 구좌명 ㅣ 인원 + '순삭' 마크, 카드째 서서히 사라짐 (누를 수 없음)
  var gone = [];
  var goneTimer = 0;
  window.page.cleanup(function () { clearTimeout(goneTimer); });
  var ghostLi = function (g) {
    var r = g.row;
    var li = mk('li', 'hp-item hp-gone' + (r.wing ? ' is-wing' : ''));
    li.style.animationDelay = -(Date.now() - g.at) + 'ms';
    li.setAttribute('aria-label', r.room + 'T ' + r.name + ' 순삭');
    var top = mk('div', 'hp-top');
    var main = mk('p', 'hp-main');
    main.appendChild(mk('b', 'hp-room', r.room + 'T'));
    main.appendChild(mk('span', 'hp-bar', 'ㅣ'));
    main.appendChild(mk('span', 'hp-name', r.name));
    if (r.count != null) {
      main.appendChild(mk('span', 'hp-bar', 'ㅣ'));
      if (r.kind) main.appendChild(kindEl(r.kind));
      var cnt = mk('span', 'hp-cnt');
      cnt.appendChild(mk('b', null, String(r.count)));
      cnt.appendChild(mk('small', null, '명'));
      main.appendChild(cnt);
    }
    top.appendChild(main);
    li.appendChild(top);
    var marks = mk('div', 'hp-marks');
    marks.setAttribute('aria-hidden', 'true');
    marks.appendChild(mk('span', 'hp-wm is-gone', '순삭'));
    li.appendChild(marks);
    return li;
  };

    // ── 오늘 일한 내역: 종료하면 그때 개수를 기록 (0개는 '팅'). 오른쪽 아래 '총 N개' 로 보고 고침 ──
  //   하루는 오전 6시에 바뀜 (밤새 일한 건 전날로). 가게 상관없이 이 기기에 7일치 보관
  var LOG_KEY = 'gnfr.helper.log';
  var storeName = (function () {
    var t = document.querySelector('.chat-title');
    return t ? t.textContent.replace(/\[[^\]]*\]/, '').trim() : '';
  })();
  var workDay = function (ms) {
    var d = new Date(ms - 6 * 3600000);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  var loadLog = function () {
    var a = [];
    try { a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]') || []; } catch (e) { a = []; }
    var cut = Date.now() - 7 * 24 * 3600000;
    return Array.isArray(a) ? a.filter(function (r) { return r && r.end > cut; }) : [];
  };
  var saveLog = function (a) {
    try { localStorage.setItem(LOG_KEY, JSON.stringify(a)); } catch (e) { /* 무시 */ }
  };
  var todayLog = function () {
    var d = workDay(Date.now());
    return loadLog().filter(function (r) { return r.day === d && r.storeId === storeId; }); // 이 가게 것만
  };
  var nTxt = function (n) { return n ? fmtN(n) : '팅'; };
  // 총 개수는 반티·차비를 1개와 섞지 않고 따로 셈 (금액이 달라서):
  //   점 앞 = 1개(완티) 합, 점 뒤 = 반티 수×5 + 차비 수×2 를 그대로 붙임
  //   예) 0.5 + 4 + 4 → 8.5개 · 1 + 0.5 + 0.5 → 1.10개 · 1 + 1.5 + 2.5 + 0.5 → 4.15개 · 1 + 1.5 + 2.2 + 0.5 → 4.12개
  var totTxt = function (a) {
    var full = 0, half = 0, cha = 0;
    a.forEach(function (r) {
      var n = Number(r.n) || 0;
      var f = Math.floor(n + 1e-9);
      var frac = Math.round((n - f) * 10);
      full += f;
      if (frac === 5) half++;
      else if (frac === 2) cha++;
    });
    var rest = half * 5 + cha * 2;
    return full + (rest ? '.' + rest : '') + '개';
  };
  var addLog = function (row, st) {
    var a = loadLog();
    a.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), day: workDay(st.end), store: row.store || storeName, storeId: row.storeId || storeId, room: row.room, name: row.name, wing: row.wing, jm: !!row.jm, n: ticketsAt(Math.floor((st.end - st.start) / 60000), row.storeId || storeId), start: st.start, end: st.end });
    saveLog(a);
  };
  // 고를 수 있는 개수: 팅 · 0.5 · 1 · 그 뒤로 매시간 +0.2 · +0.5 · +1
  var countOptions = function (maxN) {
    var opts = [0, 0.5, 1];
    for (var h = 1; h < Math.max(20, Math.ceil(maxN || 0) + 1); h++) opts.push(h + 0.2, h + 0.5, h + 1);
    return opts.map(function (n) { return Math.round(n * 10) / 10; });
  };

  var totalBtn = panel.querySelector('[data-help-total]');
  var paintTotal = function () {
    var a = todayLog();
    var on = boardOn();
    totalBtn.textContent = '현황판';
    totalBtn.classList.toggle('is-off', !on);
    totalBtn.classList.toggle('is-live', !on && mine().length > 0); // 꺼 둔 사이 재는 방이 있으면 점 표시
    totalBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    totalBtn.setAttribute('aria-label', '현황판 ' + (on ? '끄기' : '켜기') + ' (오늘 총 ' + totTxt(a) + ')');
    paintTimers();
    return a;
  };
  window.page.on(totalBtn, 'click', function () {
    try { localStorage.setItem(BOARD_KEY, boardOn() ? '0' : '1'); } catch (e) { /* 무시 */ }
    paintTotal();
  });

  // ── 조작 ──
  var togglePass = function (li) {
    if (!li.hasAttribute('data-i')) return; // 순삭 카드
    var k = cur[li.getAttribute('data-i')].key;
    var st = get(k);
    st.pass = !st.pass;
    touch(k);
    paintRow(li);
  };
  window.page.on(listEl, 'keydown', function (e) {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.classList.contains('hp-item')) return;
    e.preventDefault();
    togglePass(e.target);
  });
  window.page.on(listEl, 'click', function (e) {
    var btn = e.target.closest('.hp-start');
    if (!btn) {
      var card = e.target.closest('.hp-item');
      if (card) togglePass(card);
      return;
    }
    var li = btn.closest('.hp-item');
    var row = cur[li.getAttribute('data-i')];
    var on = timerOf(row.key);
    if (!on && mine().length) {
      // START 는 가게마다 한 방만: 재던 방을 종료(기록)하고 새로 시작할지 물어봄
      var old = mine()[0];
      if (!window.confirm(old.room + 'T ' + old.name + ' 시간을 종료하고 기록한 뒤, ' + row.room + 'T 를 새로 시작할까요?')) return;
      mine().forEach(function (t) { addLog(t, { start: t.start, end: Date.now() }); });
      timers = timers.filter(function (t) { return t.storeId !== storeId; });
      saveTimers();
      paintTotal();
      Array.prototype.forEach.call(listEl.querySelectorAll('.hp-item'), paintRow);
    }
    if (!on) {
      on = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), storeId: storeId, store: storeName, key: row.key, room: row.room, name: row.name, count: row.count, wing: row.wing, start: Date.now() };
      timers.push(on);
      saveTimers();
      paintTimers();
      paintRow(li);
    }
    // 현황판 팝업이 닫혀 있으면 열고, 맨 위(재는 중인 시간 카드)로
    if (!boardOn()) { try { localStorage.setItem(BOARD_KEY, '1'); } catch (e2) { /* 무시 */ } paintTotal(); }
    timersEl.scrollTop = 0;
  });
  window.page.on(resetBtn, 'click', function () {
    if (!window.confirm('이 가게의 PASS 체크를 모두 지울까요?')) return;
    state = {};
    save();
    Array.prototype.forEach.call(listEl.querySelectorAll('.hp-item'), paintRow);
  });

  // 재는 중인 시간은 1초마다 다시 계산 (도우미 탭을 보고 있을 때만)
  var tick = setInterval(function () {
    if (panel.hidden || document.hidden) return;
    var now = timersEl.querySelector('.hp-now');
    if (now) now.textContent = nowTxt();
    timers.forEach(function (t) {
      var card = timersEl.querySelector('[data-tm-id="' + t.id + '"] .hp-timer');
      if (card) timerHtml(card, t);
    });
  }, 1000);
  window.page.cleanup(function () { clearInterval(tick); });

  // 실시간 탭에 새 글이 붙으면 다시 뽑음
  var moTimer = 0;
  var mo = new MutationObserver(function () { clearTimeout(moTimer); moTimer = setTimeout(render, 200); });
  mo.observe(talk, { childList: true });
  window.page.cleanup(function () { mo.disconnect(); clearTimeout(moTimer); });
  // 다른 탭(창)에서 바꾼 체크도 맞춤
  window.page.on(window, 'storage', function (e) {
    if (e.key === LOG_KEY || e.key === BOARD_KEY || e.key === TC_KEY || e.key === DAY_KEY) { paintTotal(); return; }
    if (e.key === TM_KEY) { timers = loadTimers(); paintTimers(); Array.prototype.forEach.call(listEl.querySelectorAll('.hp-item'), paintRow); return; }
    if (e.key !== KEY) return;
    state = load();
    Array.prototype.forEach.call(listEl.querySelectorAll('.hp-item'), paintRow);
  });

  render();
  paintTotal(); // 현황판도 같이 그림
})();
