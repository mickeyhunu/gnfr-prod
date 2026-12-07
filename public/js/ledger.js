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

  // ── 캘린더·통계: 가운데 '2026년 12월' 을 누르면 달(월별 통계는 해) 고르기 ──
  //   위 ‹ › 로 해(해 고르기는 12해씩)를 넘기고, 칸을 누르면 그 달로 (사이트 공통 화면 바꾸기)
  //   방향키로 칸 사이 이동, Esc·바깥 누르기로 닫힘
  var pickBtn = wrap && wrap.querySelector('[data-month-pick]');
  if (pickBtn) {
    var MIN_Y = 2000, MAX_Y = 2100;
    var pickKind = pickBtn.getAttribute('data-month-pick'); // month | year
    var selY = Number(pickBtn.getAttribute('data-y'));
    var selM = Number(pickBtn.getAttribute('data-m'));
    var pickHref = pickBtn.getAttribute('data-href');
    var nowD = new Date();
    var nowY = nowD.getFullYear(), nowM = nowD.getMonth() + 1;
    var viewY = selY; // 달 고르기: 보고 있는 해 / 해 고르기: 보이는 12해의 첫 해
    var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var pop = document.createElement('div');
    pop.className = 'lgc-pick';
    pop.id = 'lgc-pick';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', pickKind === 'year' ? '해 고르기' : '달 고르기');
    pop.hidden = true;
    pop.innerHTML =
      '<div class="lgc-pick-head">' +
        '<button type="button" class="lgc-nav-btn" data-pick-step="-1"></button>' +
        '<span class="lgc-pick-title" aria-live="polite"></span>' +
        '<button type="button" class="lgc-nav-btn" data-pick-step="1"></button>' +
      '</div><div class="lgc-pick-grid"></div>';
    var navIcons = pickBtn.parentNode.querySelectorAll('a.lgc-nav-btn');
    var stepBtns = pop.querySelectorAll('[data-pick-step]');
    stepBtns[0].innerHTML = navIcons[0] ? navIcons[0].innerHTML : '‹';
    stepBtns[1].innerHTML = navIcons[1] ? navIcons[1].innerHTML : '›';
    pickBtn.parentNode.appendChild(pop);
    pickBtn.setAttribute('aria-controls', 'lgc-pick');
    var grid = pop.querySelector('.lgc-pick-grid');
    var ptitle = pop.querySelector('.lgc-pick-title');

    var render = function () {
      var html = '';
      if (pickKind === 'year') {
        viewY = Math.max(MIN_Y, Math.min(viewY, MAX_Y - 11));
        ptitle.textContent = viewY + ' ~ ' + (viewY + 11) + '년';
        stepBtns[0].setAttribute('aria-label', '이전 12해');
        stepBtns[1].setAttribute('aria-label', '다음 12해');
        stepBtns[0].disabled = viewY <= MIN_Y;
        stepBtns[1].disabled = viewY + 11 >= MAX_Y;
        for (var y = viewY; y < viewY + 12; y++) {
          html += '<button type="button" class="lgc-pick-cell' + (y === selY ? ' on' : '') + (y === nowY ? ' now' : '') + '" data-pick="' + y + '"' + (y === selY ? ' aria-current="true"' : '') + '>' + y + '</button>';
        }
      } else {
        ptitle.textContent = viewY + '년';
        stepBtns[0].setAttribute('aria-label', '이전 해');
        stepBtns[1].setAttribute('aria-label', '다음 해');
        stepBtns[0].disabled = viewY <= MIN_Y;
        stepBtns[1].disabled = viewY >= MAX_Y;
        for (var m = 1; m <= 12; m++) {
          var sel = viewY === selY && m === selM;
          html += '<button type="button" class="lgc-pick-cell' + (sel ? ' on' : '') + (viewY === nowY && m === nowM ? ' now' : '') + '" data-pick="' + viewY + '-' + pad2(m) + '" aria-label="' + viewY + '년 ' + m + '월"' + (sel ? ' aria-current="true"' : '') + '>' + m + '월</button>';
        }
      }
      grid.innerHTML = html;
    };
    var setPick = function (open) {
      pop.hidden = !open;
      pickBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        viewY = pickKind === 'year' ? selY - 5 : selY;
        render();
        var f = grid.querySelector('.on') || grid.querySelector('.now') || grid.firstElementChild;
        if (f) f.focus();
      }
    };
    pickBtn.addEventListener('click', function () {
      setPick(pop.hidden);
    });
    pop.addEventListener('click', function (e) {
      var step = e.target.closest('[data-pick-step]');
      if (step) {
        viewY += Number(step.getAttribute('data-pick-step')) * (pickKind === 'year' ? 12 : 1);
        render();
        return;
      }
      var cell = e.target.closest('[data-pick]');
      if (!cell) return;
      var v = cell.getAttribute('data-pick');
      setPick(false);
      if (cell.classList.contains('on')) { pickBtn.focus(); return; }
      window.softNav(pickHref + v, { keepScroll: true });
    });
    // 방향키: 칸 사이 이동 (한 줄 3칸)
    grid.addEventListener('keydown', function (e) {
      var cells = Array.prototype.slice.call(grid.children);
      var i = cells.indexOf(document.activeElement);
      if (i < 0) return;
      var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
      if (!d) return;
      e.preventDefault();
      var j = Math.max(0, Math.min(cells.length - 1, i + d));
      cells[j].focus();
    });
    page.on(document, 'click', function (e) {
      if (!pop.hidden && !pop.contains(e.target) && !pickBtn.contains(e.target)) setPick(false);
    });
    page.on(document, 'keydown', function (e) {
      if (e.key === 'Escape' && !pop.hidden) { setPick(false); pickBtn.focus(); }
    });
    // 팝업 밖으로 초점이 나가면 닫힘 (Tab 으로 빠져나갈 때)
    pop.addEventListener('focusout', function (e) {
      if (e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== pickBtn) setPick(false);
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
    var setTab = function (key) {
      var tab = root.querySelector('[data-day-tab="' + key + '"]');
      if (tab) tab.click();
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

    // 카드를 좌우로 밀어 탭 바꾸기: 왼쪽으로 밀면 메모, 오른쪽으로 밀면 수입기록부 (밀고 있는 동안 카드가 따라옴)
    //   입력칸·글상자에서 시작한 건 안 봄 (커서 옮기기·글 고르기). 세로로 먼저 움직이면 스크롤(·시트 끌어 닫기)에 맡김
    var swipeCard = root.querySelector('.lg-card');
    if (swipeCard && tabs.length === 2) {
      var order = ['money', 'memo'];
      var sw = null;
      var swReset = function (animate) {
        swipeCard.style.transition = animate ? 'transform .2s ease-out, opacity .2s ease-out' : '';
        swipeCard.style.transform = '';
        swipeCard.style.opacity = '';
      };
      swipeCard.addEventListener('touchstart', function (e) {
        sw = null;
        if (e.touches.length !== 1 || e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        sw = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, t0: Date.now(), dx: 0, horiz: null };
      }, { passive: true });
      swipeCard.addEventListener('touchmove', function (e) {
        if (!sw) return;
        if (e.touches.length !== 1) { sw = null; swReset(true); return; }
        var dx = e.touches[0].clientX - sw.x0;
        var dy = e.touches[0].clientY - sw.y0;
        if (sw.horiz === null) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          sw.horiz = Math.abs(dx) > Math.abs(dy);
          if (!sw.horiz) { sw = null; return; }
          swipeCard.style.transition = 'none';
        }
        if (e.cancelable) e.preventDefault();
        var i = order.indexOf(curTab());
        var edge = (dx > 0 && i === 0) || (dx < 0 && i === order.length - 1); // 더 갈 탭이 없으면 조금만 따라옴
        sw.dx = dx;
        swipeCard.style.transform = 'translateX(' + (edge ? dx * 0.2 : dx * 0.6) + 'px)';
      }, { passive: false });
      var swEnd = function () {
        var s = sw;
        sw = null;
        if (!s || !s.horiz) return;
        var i = order.indexOf(curTab());
        var to = i + (s.dx < 0 ? 1 : -1);
        var fast = Date.now() - s.t0 < 300 && Math.abs(s.dx) > 30;
        if (to < 0 || to >= order.length || !(Math.abs(s.dx) > swipeCard.offsetWidth * 0.2 || fast)) { swReset(true); return; }
        var dir = s.dx < 0 ? 1 : -1;
        setTab(order[to]);
        // 새 탭이 미는 쪽 반대편에서 들어옴
        swipeCard.style.transition = 'none';
        swipeCard.style.transform = 'translateX(' + dir * 24 + '%)';
        swipeCard.style.opacity = '0';
        void swipeCard.offsetWidth;
        swReset(true);
      };
      swipeCard.addEventListener('touchend', swEnd);
      swipeCard.addEventListener('touchcancel', function () { sw = null; swReset(true); });
    }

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

    // 아래로 끌어 닫기: 손잡이·날짜 줄은 언제나, 그 밖(본문)은 본문 스크롤이 맨 위일 때만 (손가락)
    //   마우스는 손잡이·날짜 줄에서만 (본문에서 끌면 글자 고르기와 겹치므로)
    //   카드가 손가락을 따라 내려오고, 25% 넘게 내리거나 빠르게 휙 내리면 닫힘. 아니면 제자리로
    //   입력칸·글상자에서 시작한 건 끌기로 안 봄 (글 고르기·커서 옮기기)
    var FIELD = 'input, textarea, select, [contenteditable="true"]';
    var drag = null; // { y0, x0, dy, mode: 'grip'|'body', state: 0 고르는 중 | 1 끄는 중 | -1 아님, pts: 최근 위치 }
    var scrolledInside = function (el) { // 본문 안의 다른 스크롤 상자가 내려가 있으면 그 스크롤이 먼저
      for (; el && el !== body; el = el.parentElement) if (el.scrollTop > 0) return true;
      return body.scrollTop > 0;
    };
    var beginDrag = function (target, x, y) {
      if (!isOpen || target.closest(FIELD)) return null;
      var grip = !!target.closest('.lg-sheet-grip, .lg-day-head');
      if (!grip && scrolledInside(target)) return null;
      return { x0: x, y0: y, dy: 0, mode: grip ? 'grip' : 'body', state: 0, pts: [{ y: y, t: Date.now() }] };
    };
    // 움직임 하나 처리. 끄는 중이면 true (그때는 기본 동작=스크롤을 막아야 함)
    var moveDrag = function (x, y) {
      var dx = x - drag.x0;
      var dy = y - drag.y0;
      if (drag.state === 0) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return drag.mode === 'grip' || dy > 0; // 아직 모름: 위가 맨 위면 아래로 당기는 건 미리 막아 둠
        if (dy > 0 && dy > Math.abs(dx)) {
          drag.state = 1;
          drag.y0 = y; // 여기서부터 따라오게 (갑자기 튀지 않게)
          card.style.transition = 'none';
          dy = 0;
        } else {
          drag.state = -1;
          return false;
        }
      }
      if (drag.state !== 1) return false;
      drag.dy = Math.max(0, dy);
      card.style.transform = 'translateY(' + drag.dy + 'px)';
      var now = Date.now();
      drag.pts.push({ y: y, t: now });
      while (drag.pts.length > 2 && now - drag.pts[0].t > 100) drag.pts.shift();
      return true;
    };
    var endDrag = function () {
      var d = drag;
      drag = null;
      if (!d || d.state !== 1) return;
      var a = d.pts[0], b = d.pts[d.pts.length - 1];
      var v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0; // px/ms, 아래로 +
      if (d.dy > card.offsetHeight * 0.25 || (v > 0.5 && d.dy > 30)) {
        card.style.transition = 'transform .18s ease-in';
        requestClose();
        if (isOpen && !closingByUs) springBack(); // 저장 안 한 내용이 있어 남기로 함
        return;
      }
      springBack();
    };
    var springBack = function () {
      card.style.transition = 'transform .2s ease-out';
      card.style.transform = '';
    };

    dlg.addEventListener('touchstart', function (e) {
      drag = e.touches.length === 1 ? beginDrag(e.target, e.touches[0].clientX, e.touches[0].clientY) : null;
    }, { passive: true });
    dlg.addEventListener('touchmove', function (e) {
      if (!drag) return;
      if (e.touches.length !== 1) { endDrag(); return; }
      if (moveDrag(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
    }, { passive: false });
    dlg.addEventListener('touchend', endDrag);
    dlg.addEventListener('touchcancel', function () { if (drag && drag.state === 1) springBack(); drag = null; });

    // 마우스
    dlg.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (!e.target.closest('.lg-sheet-grip, .lg-day-head') || e.target.closest('button, a')) return;
      drag = beginDrag(e.target, e.clientX, e.clientY);
      if (!drag) return;
      e.preventDefault(); // 글자 고르기 안 되게
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointermove', function (e) {
      if (drag && e.pointerType === 'mouse') moveDrag(e.clientX, e.clientY);
    });
    card.addEventListener('pointerup', function (e) { if (e.pointerType === 'mouse') endDrag(); });
    card.addEventListener('pointercancel', function (e) { if (e.pointerType === 'mouse') { if (drag && drag.state === 1) springBack(); drag = null; } });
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
