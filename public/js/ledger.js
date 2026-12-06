// 가계부 (views/ledger.ejs, views/ledger-stats.ejs, views/ledger-day.ejs)
//   탭·달 이동·검색은 사이트 공통 화면 바꾸기(public/js/app.js softNav)가 처리. 이 스크립트는 화면이 바뀔 때마다 다시 실행되므로
//   document·window 이벤트는 page.on 으로 붙임 (다음 화면으로 넘어가면 자동으로 떨어짐)
//   캘린더·통계: 좌우로 밀어 달 넘기기, 달력 칸에 보일 항목(수입·지출·순수익) 고르기
//   하루: 수입기록부 / 메모 탭(여성 회원은 진행한 방 기록도), 금액 입력하면 합계 바로 고침, 항목 추가·빼기, 기본 항목 설정, 저장하기
(function () {
  'use strict';

  var page = window.page;

  function postJSON(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.csrfToken() },
      credentials: 'same-origin',
      body: JSON.stringify(data),
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false }; }).then(function (body) {
        body.status = res.status;
        return body;
      });
    });
  }

  var won = function (n) { return n.toLocaleString('ko-KR') + '원'; };
  var toNum = function (v) {
    var n = Number(String(v || '').replace(/[^\d]/g, ''));
    return isFinite(n) ? Math.min(n, 999999999) : 0;
  };

  // ── 캘린더: 보일 항목 고르기 ─────────────────────────
  var wrap = document.querySelector('.lg-wrap');
  var showBtn = wrap && wrap.querySelector('[data-show-toggle]');
  var showPop = wrap && wrap.querySelector('[data-show-pop]');
  var cal = wrap && wrap.querySelector('[data-cal]');
  if (showBtn && showPop && cal) {
    var setOpen = function (open) {
      showPop.hidden = !open;
      showBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    showBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(showPop.hidden);
    });
    page.on(document, 'click', function (e) {
      if (!showPop.hidden && !showPop.contains(e.target)) setOpen(false);
    });
    page.on(document, 'keydown', function (e) {
      if (e.key === 'Escape' && !showPop.hidden) { setOpen(false); showBtn.focus(); }
    });
    var opts = showPop.querySelectorAll('[data-show-opt]');
    Array.prototype.forEach.call(opts, function (box) {
      box.addEventListener('change', function () {
        var show = [];
        Array.prototype.forEach.call(opts, function (b) {
          cal.classList.toggle('hide-' + b.value, !b.checked);
          if (b.checked) show.push(b.value);
        });
        showBtn.classList.toggle('on', show.length < opts.length);
        postJSON('/ledger/settings/show', { show: show });
      });
    });
  }

  // ── 캘린더·통계: 좌우로 밀어 이전/다음 달(월별은 해)로 ──
  //   손가락: 왼쪽으로 밀면 다음 달, 오른쪽으로 밀면 이전 달 (밀고 있는 동안 화면이 따라옴)
  //   트랙패드·가로 휠: 가로로 충분히 굴리면 넘어감. 넘어온 새 달은 반대쪽에서 들어옴
  var nav = wrap && wrap.querySelector('.lgc-monthnav');
  var navLinks = nav ? nav.querySelectorAll('a.lgc-nav-btn') : [];
  var area = wrap && (wrap.querySelector('.lgc-board') || wrap.querySelector('[data-cal]') || wrap.querySelector('.lgs-table') || wrap.querySelector('.lgc-summary'));
  if (navLinks.length === 2 && area) {
    var prevHref = navLinks[0].href;
    var nextHref = navLinks[1].href;
    var going = false;

    // 밀어서 넘어온 경우: 반대쪽에서 들어오게
    if (window.__lgEnter) {
      var dir0 = window.__lgEnter;
      window.__lgEnter = 0;
      area.style.transition = 'none';
      area.style.transform = 'translateX(' + dir0 * 30 + '%)';
      area.style.opacity = '0';
      void area.offsetWidth; // 위 위치를 먼저 그리게
      area.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
      area.style.transform = '';
      area.style.opacity = '';
    }

    var go = function (href, dir) {
      if (going) return;
      going = true;
      area.style.transition = 'transform .15s ease-in, opacity .15s ease-in';
      area.style.transform = 'translateX(' + dir * -30 + '%)';
      area.style.opacity = '0';
      window.__lgEnter = dir;
      window.softNav(href, { keepScroll: true });
    };
    var reset = function () {
      area.style.transition = 'transform .2s ease-out';
      area.style.transform = '';
    };

    var sx = 0, sy = 0, st = 0, tracking = false, horizontal = null;
    area.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || going) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      st = Date.now();
      tracking = true;
      horizontal = null;
      area.style.transition = 'none';
    }, { passive: true });
    area.addEventListener('touchmove', function (e) {
      if (!tracking) return;
      var dx = e.touches[0].clientX - sx;
      var dy = e.touches[0].clientY - sy;
      if (horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) horizontal = Math.abs(dx) > Math.abs(dy);
      if (!horizontal) return;
      e.preventDefault(); // 가로로 밀 때는 세로 스크롤·뒤로가기 제스처 막음
      area.style.transform = 'translateX(' + dx * 0.6 + 'px)';
    }, { passive: false });
    area.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      if (!horizontal) { reset(); return; }
      var dx = (e.changedTouches[0] ? e.changedTouches[0].clientX : sx) - sx;
      var fast = Date.now() - st < 300 && Math.abs(dx) > 30;
      if (Math.abs(dx) > area.offsetWidth * 0.22 || fast) go(dx < 0 ? nextHref : prevHref, dx < 0 ? 1 : -1);
      else reset();
    });
    area.addEventListener('touchcancel', function () { tracking = false; reset(); });

    var wheelX = 0, wheelTimer = null;
    area.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      wheelX += e.deltaX;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { wheelX = 0; }, 250);
      if (Math.abs(wheelX) > 120) go(wheelX > 0 ? nextHref : prevHref, wheelX > 0 ? 1 : -1);
    }, { passive: false });

    // 뒤로 가기로 돌아왔을 때(페이지 캐시) 밀려 나간 채로 남지 않게
    page.on(window, 'pageshow', function (e) {
      if (!e.persisted) return;
      going = false;
      area.style.transition = 'none';
      area.style.transform = '';
      area.style.opacity = '';
    });
  }

  // ── 하루 ─────────────────────────────────────────────
  //   하루 화면(/ledger/day/...)을 바로 열면 그 화면에서, 캘린더·일일·주별에서 날짜를 누르면 아래에서 올라오는 카드(시트) 안에서 동작
  //   ctx.sheet 이면: 탭을 바꿔도 주소는 그대로, 저장한 뒤에는 시트 안만 새로 받아 옴 (ctx.reload)
  function initDay(root, ctx) {
    var day = root.getAttribute('data-ledger-day');
    var itemsMax = Number(root.getAttribute('data-items-max')) || 30;
    var labelsMax = Number(root.getAttribute('data-labels-max')) || 12;
    var dirty = false; // 수입기록부 금액·항목을 고침
    var memoDirty = false; // 메모를 고침
    var saveMsgs = root.querySelectorAll('[data-save-msg]'); // 수입기록부·메모 탭에 하나씩
    var say = function (msg, bad) {
      Array.prototype.forEach.call(saveMsgs, function (el) {
        el.textContent = msg || '';
        el.classList.toggle('bad', !!bad);
      });
    };
    // 저장한 뒤 화면 다시 받기 (0원 항목 정리 + 저장된 순서로 보이기)
    var refresh = function (msg) {
      if (ctx.sheet) { ctx.changed(); ctx.reload({ msg: msg }); return; }
      if (msg) { try { sessionStorage.setItem('ledgerSaved', day); } catch (e) { /* 저장소를 못 쓰면 메시지만 빠짐 */ } }
      window.softNav(location.href, { replace: true, keepScroll: true });
    };

    // 탭
    var tabs = root.querySelectorAll('[data-day-tab]');
    var curTab = function () {
      var on = root.querySelector('[data-day-tab].on');
      return on ? on.getAttribute('data-day-tab') : 'money';
    };
    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener('click', function () {
        var key = tab.getAttribute('data-day-tab');
        Array.prototype.forEach.call(tabs, function (t) {
          var on = t === tab;
          t.classList.toggle('on', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(root.querySelectorAll('[data-day-panel]'), function (p) {
          p.hidden = p.getAttribute('data-day-panel') !== key;
        });
        if (!ctx.sheet && window.history.replaceState) {
          // 다른 값(from·m: 뒤로 갈 곳)은 그대로 두고 tab 만 바꿈
          var qs = new URLSearchParams(location.search);
          qs.delete('added');
          if (key === 'memo') qs.set('tab', 'memo'); else qs.delete('tab');
          var q = qs.toString();
          window.history.replaceState({ soft: 1, scroll: window.scrollY }, '', location.pathname + (q ? '?' + q : ''));
        }
      });
    });

    // 합계 다시 계산
    var sumOf = function (kind) {
      var col = root.querySelector('[data-col="' + kind + '"]');
      var s = 0;
      Array.prototype.forEach.call(col.querySelectorAll('[data-item] [data-amt]'), function (inp) { s += toNum(inp.value); });
      return s;
    };
    var setText = function (sel, text) {
      var el = root.querySelector(sel);
      if (el) el.textContent = text;
    };
    function recalc() {
      var i = sumOf('in');
      var o = sumOf('out');
      var net = i - o;
      setText('[data-sum-in]', i ? won(i) : '-');
      setText('[data-sum-out]', o ? won(o) : '-');
      setText('[data-sum-net]', net ? won(net) : '-');
      var netEl = root.querySelector('[data-sum-net]');
      if (netEl) netEl.classList.toggle('minus', net < 0);
    }

    var memoBox = root.querySelector('[data-memo]');
    var memoCount = root.querySelector('[data-memo-count]');

    // 금액 칸: 쉼표 넣어 보이기
    root.addEventListener('input', function (e) {
      var t = e.target;
      if (t.matches('[data-amt]')) {
        var n = toNum(t.value);
        t.value = n ? n.toLocaleString('ko-KR') : '';
        dirty = true;
        say('');
        recalc();
      } else if (t.matches('[data-lbl]')) {
        dirty = true;
        say('');
      } else if (t.matches('[data-memo]')) {
        memoDirty = true;
        say('');
        if (memoCount) memoCount.textContent = t.value.length;
      }
    });

    // 항목 추가 / 빼기
    var itemTpl = root.querySelector('[data-item-tpl]');
    root.addEventListener('click', function (e) {
      var add = e.target.closest('[data-item-add]');
      if (add) {
        var items = add.closest('[data-items]');
        if (items.querySelectorAll('[data-item]').length >= itemsMax) { say('항목은 ' + itemsMax + '개까지 넣을 수 있어요.', true); return; }
        var node = itemTpl.content.firstElementChild.cloneNode(true);
        items.insertBefore(node, add.closest('.lg-add-row'));
        node.querySelector('[data-lbl]').focus();
        dirty = true;
        return;
      }
      var del = e.target.closest('[data-item-del]');
      if (del && del.closest('[data-item]')) {
        del.closest('[data-item]').remove();
        dirty = true;
        say('');
        recalc();
      }
    });

    // 저장하기
    function collect() {
      var out = { in: [], out: [] };
      var problem = null;
      ['in', 'out'].forEach(function (kind) {
        var seen = {};
        Array.prototype.forEach.call(root.querySelectorAll('[data-col="' + kind + '"] [data-item]'), function (item) {
          var lblInp = item.querySelector('[data-lbl]');
          var label = (lblInp ? lblInp.value : item.getAttribute('data-label') || '').replace(/\s+/g, ' ').trim();
          var amount = toNum(item.querySelector('[data-amt]').value);
          if (!label) {
            if (amount && !problem) problem = { msg: '새 항목 이름을 적어주세요.', el: lblInp };
            return;
          }
          if (seen[label]) {
            if (!problem) problem = { msg: '"' + label + '" 항목이 두 번 있어요.', el: lblInp };
            return;
          }
          seen[label] = true;
          out[kind].push({ label: label, amount: amount });
        });
      });
      return { items: out, problem: problem };
    }

    // 저장: 수입기록부·메모 중 고친 것을 같이 저장 (다른 탭에 적다 만 것도 잃지 않게)
    //   force: 수입기록부 저장 버튼은 고친 게 없어도 저장 (0원 항목 정리)
    var saveBtns = root.querySelectorAll('[data-day-save]');
    var busy = function (on) { Array.prototype.forEach.call(saveBtns, function (b) { b.disabled = on; }); };
    function save(force) {
      var jobs = [];
      if (dirty || force) {
        var c = collect();
        if (c.problem) {
          say(c.problem.msg, true);
          if (c.problem.el) c.problem.el.focus();
          return Promise.resolve(false);
        }
        jobs.push(postJSON('/ledger/day/' + day, { items: c.items }));
      }
      if (memoDirty && memoBox) jobs.push(postJSON('/ledger/day/' + day + '/memo', { body: memoBox.value }));
      if (!jobs.length) return Promise.resolve(true);
      busy(true);
      say('저장하는 중…');
      return Promise.all(jobs)
        .then(function (rs) {
          rs.forEach(function (r) { if (!r.ok) throw new Error(r.message || '저장하지 못했어요. 잠시 후 다시 시도해주세요.'); });
          dirty = false;
          memoDirty = false;
          return true;
        })
        .catch(function (err) {
          busy(false);
          say(err.message || '저장하지 못했어요. 잠시 후 다시 시도해주세요.', true);
          return false;
        });
    }
    Array.prototype.forEach.call(saveBtns, function (btn) {
      btn.addEventListener('click', function () {
        var force = !!btn.closest('[data-day-panel="money"]');
        save(force).then(function (ok) { if (ok) refresh('저장했어요.'); });
      });
    });

    // ── 기본 항목 설정 ─────────────────────────────────
    var cfgTpl = root.querySelector('[data-cfg-tpl]');
    Array.prototype.forEach.call(root.querySelectorAll('[data-col]'), function (col) {
      var kind = col.getAttribute('data-col');
      var openBtn = col.querySelector('[data-cfg-open]');
      var panel = col.querySelector('[data-cfg]');
      var list = panel.querySelector('[data-cfg-list]');
      var original = list.innerHTML;
      var open = function (on) {
        panel.hidden = !on;
        openBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (!on) list.innerHTML = original;
      };
      openBtn.addEventListener('click', function () {
        open(panel.hidden);
        if (!panel.hidden) {
          var first = list.querySelector('input');
          if (first) first.focus();
        }
      });
      panel.querySelector('[data-cfg-cancel]').addEventListener('click', function () { open(false); openBtn.focus(); });
      panel.querySelector('[data-cfg-add]').addEventListener('click', function () {
        if (list.children.length >= labelsMax) { alert('기본 항목은 ' + labelsMax + '개까지 정할 수 있어요.'); return; }
        var row = cfgTpl.content.firstElementChild.cloneNode(true);
        list.appendChild(row);
        row.querySelector('input').focus();
      });
      list.addEventListener('click', function (e) {
        var del = e.target.closest('[data-cfg-del]');
        if (del) del.closest('li').remove();
      });
      panel.querySelector('[data-cfg-save]').addEventListener('click', function () {
        var labels = [];
        Array.prototype.forEach.call(list.querySelectorAll('input'), function (inp) {
          var v = inp.value.replace(/\s+/g, ' ').trim();
          if (v && labels.indexOf(v) < 0) labels.push(v);
        });
        // 적고 저장 안 한 금액이 있으면 먼저 저장 (새로 불러오면 사라지므로)
        var before = dirty || memoDirty ? save() : Promise.resolve(true);
        before.then(function (ok) {
          if (!ok) return;
          return postJSON('/ledger/settings/labels', { kind: kind, labels: labels }).then(function (r) {
            if (!r.ok) { alert(r.message || '저장하지 못했어요. 잠시 후 다시 시도해주세요.'); return; }
            refresh();
          });
        });
      });
    });

    return { day: day, isDirty: function () { return dirty || memoDirty; }, say: say, tab: curTab };
  }

  var LEAVE_Q = '저장하지 않은 내용이 있어요. 이 화면을 나갈까요?';

  // 하루 화면을 바로 열었을 때
  var dayMain = document.querySelector('main[data-ledger-day]');
  if (dayMain) {
    var dayView = initDay(dayMain, {});
    try {
      if (sessionStorage.getItem('ledgerSaved') === dayView.day) {
        sessionStorage.removeItem('ledgerSaved');
        dayView.say('저장했어요.');
      }
    } catch (e) { /* 무시 */ }
    page.on(window, 'beforeunload', function (e) {
      if (!dayView.isDirty()) return;
      e.preventDefault();
      e.returnValue = '';
    });
    // 사이트 안 다른 화면으로 바꿀 때도 (페이지 이동이 아니라 beforeunload 가 안 옴)
    page.on(document, 'page:before-leave', function (e) {
      if (dayView.isDirty() && !window.confirm(LEAVE_Q)) e.preventDefault();
    });
    return;
  }

  // ── 캘린더·일일·주별: 날짜를 누르면 아래에서 올라오는 카드(화면 높이 70%)로 그날 보기 ──
  //   주소는 그날 주소로 바꿔 둠 (새로고침·공유하면 하루 화면). 뒤로 가기·바깥 누르기·Esc·닫기·아래로 끌기 → 닫힘
  //   저장·방 추가/지우기를 했으면 닫을 때 뒤 화면(합계)을 새로 받아 옴
  if (!wrap) return;
  var DAY_PATH = /^\/ledger\/day\/\d{4}-\d{2}-\d{2}$/;
  var X_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  var dlg = null, card = null, body = null;
  var cur = null, curDay = null, isOpen = false, changed = false, closingByUs = false, seq = 0, closeTimer = null;

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'lg-sheet';
    dlg.innerHTML = '<div class="lg-sheet-card"><div class="lg-sheet-grip" aria-hidden="true"><span></span></div><div class="lg-sheet-body"></div></div>';
    document.body.appendChild(dlg);
    card = dlg.querySelector('.lg-sheet-card');
    body = dlg.querySelector('.lg-sheet-body');
    page.cleanup(function () {
      if (dlg.open) dlg.close();
      dlg.remove();
      document.documentElement.classList.remove('lg-sheet-open');
    });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); requestClose(); }); // Esc
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-sheet-close]')) requestClose(); // 어두운 바깥 / 닫기 버튼
    });
    dlg.addEventListener('submit', onSubmit);

    // 위쪽(손잡이·날짜 줄)을 아래로 끌면 닫힘
    var sy = 0, dy = 0, st = 0, dragging = false;
    dlg.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || !e.target.closest('.lg-sheet-grip, .lg-day-head') || e.target.closest('button')) return;
      dragging = true;
      sy = e.touches[0].clientY;
      dy = 0;
      st = Date.now();
      card.style.transition = 'none';
    }, { passive: true });
    dlg.addEventListener('touchmove', function (e) {
      if (!dragging) return;
      dy = Math.max(0, e.touches[0].clientY - sy);
      e.preventDefault();
      card.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: false });
    var endDrag = function () {
      if (!dragging) return;
      dragging = false;
      card.style.transition = 'transform .2s ease-out';
      card.style.transform = '';
      if (dy > card.offsetHeight * 0.25 || (Date.now() - st < 300 && dy > 40)) requestClose();
    };
    dlg.addEventListener('touchend', endDrag);
    dlg.addEventListener('touchcancel', endDrag);
  }

  // 받아 온 하루 화면을 시트 안에 넣기
  function load(url, init, after) {
    var my = ++seq;
    init = init || {};
    init.credentials = 'same-origin';
    init.headers = init.headers || {};
    init.headers.Accept = 'text/html';
    return fetch(url, init)
      .then(function (res) { return res.text(); })
      .then(function (html) {
        if (my !== seq || !isOpen) return;
        var main = new DOMParser().parseFromString(html, 'text/html').querySelector('main[data-ledger-day]');
        if (!main) throw new Error('page');
        var box = document.createElement('div');
        Array.prototype.forEach.call(main.attributes, function (a) { box.setAttribute(a.name, a.value); });
        box.classList.add('lg-sheet-wrap');
        box.innerHTML = main.innerHTML;
        // 뒤로(‹) 대신 오른쪽에 닫기(×)
        var head = box.querySelector('.lg-day-head');
        if (head) {
          var back = head.querySelector('a.lgc-nav-btn');
          var spot = head.querySelector('span.lgc-nav-btn:last-child');
          if (spot) {
            var x = document.createElement('button');
            x.type = 'button';
            x.className = 'lgc-nav-btn';
            x.setAttribute('data-sheet-close', '');
            x.setAttribute('aria-label', '닫기');
            x.innerHTML = X_ICON;
            spot.replaceWith(x);
          }
          if (back) {
            var blank = document.createElement('span');
            blank.className = 'lgc-nav-btn';
            blank.setAttribute('aria-hidden', 'true');
            back.replaceWith(blank);
          }
        }
        var title = box.querySelector('.lg-day-title');
        dlg.setAttribute('aria-label', title ? title.textContent : '그날 기록');
        body.innerHTML = '';
        body.appendChild(box);
        cur = initDay(box, { sheet: true, reload: reload, changed: function () { changed = true; } });
        var af = box.querySelector('[autofocus]');
        if (af) af.focus();
        if (after) after(cur);
      })
      .catch(function () {
        if (my !== seq || !isOpen) return;
        cur = null;
        body.innerHTML = '<p class="lg-sheet-msg">불러오지 못했어요. 잠시 후 다시 시도해주세요.</p>';
      });
  }

  // 시트 안 다시 받기 (보던 탭·스크롤 그대로)
  function reload(opts) {
    opts = opts || {};
    var keep = body.scrollTop;
    load('/ledger/day/' + curDay + (cur && cur.tab() === 'memo' ? '?tab=memo' : ''), null, function (view) {
      body.scrollTop = keep;
      if (opts.msg) view.say(opts.msg);
    });
  }

  // 진행한 방 추가·지우기 폼: 보내고 받은 화면을 시트 안에 (뒤 화면은 그대로)
  function onSubmit(e) {
    var form = e.target;
    e.preventDefault();
    e.stopPropagation(); // 사이트 공통 폼 처리(화면 통째로 바꾸기)·확인 창으로 안 넘김
    if (!cur) return;
    var q = form.getAttribute('data-confirm');
    if (q && !window.confirm(q)) return;
    if (cur.isDirty() && !window.confirm('저장하지 않은 내용이 있어요. 저장하지 않고 계속할까요?')) return;
    var params = new URLSearchParams();
    new FormData(form).forEach(function (v, k) { if (typeof v === 'string') params.append(k, v); });
    var btn = form.querySelector('[type="submit"]');
    if (btn) btn.disabled = true;
    changed = true;
    var keep = body.scrollTop;
    load(form.action, { method: 'POST', body: params.toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, function () {
      body.scrollTop = keep;
    });
  }

  function open(url, push) {
    if (!dlg) build();
    var u = new URL(url, location.href);
    curDay = u.pathname.split('/').pop();
    clearTimeout(closeTimer);
    isOpen = true;
    cur = null;
    card.style.transition = '';
    card.style.transform = '';
    body.innerHTML = '<p class="lg-sheet-msg">불러오는 중…</p>';
    if (!dlg.open) dlg.showModal();
    document.documentElement.classList.add('lg-sheet-open');
    if (push) window.history.pushState({ soft: 1, scroll: window.scrollY, lgSheet: 1 }, '', u.pathname + u.search);
    load(u.pathname + u.search);
  }

  function requestClose(fromBack) {
    if (!isOpen) return;
    if (cur && cur.isDirty() && !window.confirm(LEAVE_Q)) {
      // 뒤로 가기로 이미 주소가 바뀌었으면 그날 주소로 되돌려 둠
      if (fromBack) window.history.pushState({ soft: 1, scroll: window.scrollY, lgSheet: 1 }, '', '/ledger/day/' + curDay);
      return;
    }
    if (!fromBack && window.history.state && window.history.state.lgSheet) {
      closingByUs = true;
      window.history.back(); // 연 때 넣은 주소를 빼고, popstate 에서 닫음
      return;
    }
    finishClose();
  }

  function finishClose() {
    isOpen = false;
    seq++;
    cur = null;
    document.documentElement.classList.remove('lg-sheet-open');
    card.style.transition = 'transform .18s ease-in';
    card.style.transform = 'translateY(100%)';
    closeTimer = setTimeout(function () {
      if (isOpen) return;
      dlg.close();
      body.innerHTML = '';
      card.style.transition = '';
      card.style.transform = '';
    }, 180);
    if (changed) {
      changed = false;
      window.softNav(location.href, { replace: true, keepScroll: true });
    }
  }

  wrap.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest('a[href]');
    if (!a || !DAY_PATH.test(new URL(a.href, location.href).pathname)) return;
    e.preventDefault();
    open(a.href, true);
  });

  // 뒤로·앞으로: 사이트 공통 처리(public/js/app.js)가 화면을 바꾸기 전에 받아서 카드만 닫거나 다시 엶
  page.on(document, 'page:popstate', function (e) {
    if (isOpen) {
      e.preventDefault();
      if (closingByUs) { closingByUs = false; finishClose(); } else requestClose(true);
      return;
    }
    closingByUs = false;
    var st = e.detail && e.detail.state;
    if (st && st.lgSheet && DAY_PATH.test(location.pathname)) {
      e.preventDefault();
      open(location.href, false);
    }
  });
  page.on(window, 'beforeunload', function (e) {
    if (!isOpen || !cur || !cur.isDirty()) return;
    e.preventDefault();
    e.returnValue = '';
  });
})();
