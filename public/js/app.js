(function () {
  'use strict';

  // ── 화면 단위 정리 (페이지 이동 없이 화면을 바꿔 끼우므로) ─────────────
  //   page.on(target, type, fn, opts): 이 화면이 떠 있는 동안만 쓰는 document·window 이벤트. 다음 화면으로 바뀔 때 자동으로 뗌
  //   page.cleanup(fn): 화면이 바뀔 때 할 정리 (타이머·관찰자 끄기 등)
  //   화면 스크립트(지도·에디터·가계부 등)도 이걸 써서, 다시 실행돼도 이벤트가 겹치지 않게 함
  var pageCleanups = [];
  var page = {
    on: function (target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      pageCleanups.push(function () { target.removeEventListener(type, fn, opts); });
    },
    cleanup: function (fn) { pageCleanups.push(fn); },
  };
  window.page = page;
  function runCleanups() {
    var list = pageCleanups;
    pageCleanups = [];
    list.forEach(function (fn) { try { fn(); } catch (e) { /* 정리 실패는 무시 */ } });
  }

  // CSRF 토큰: 로그인·로그아웃하면 바뀌므로 쓸 때마다 읽음 (화면을 바꿀 때 meta 도 새 값으로 바꿈)
  function csrfToken() {
    var m = document.querySelector('meta[name="csrf-token"]');
    return m ? m.content : '';
  }
  window.csrfToken = csrfToken;

  function postJSON(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() },
      credentials: 'same-origin',
      body: JSON.stringify(data),
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false }; }).then(function (body) {
        body.status = res.status;
        return body;
      });
    });
  }

  // 추천 / 반대
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-vote]');
    if (!btn || btn.disabled) return;
    var type = btn.getAttribute('data-vote');
    var id = btn.getAttribute('data-id');
    var value = Number(btn.getAttribute('data-value'));
    btn.disabled = true;
    postJSON('/vote', { type: type, id: id, value: value }).then(function (r) {
      btn.disabled = false;
      var msgEl = document.querySelector('[data-vote-msg]');
      if (!r.ok) {
        if (msgEl && type === 'post') msgEl.textContent = r.message || '잠시 후 다시 시도해주세요.';
        return;
      }
      if (msgEl) msgEl.textContent = '';
      var group = document.querySelectorAll('[data-vote="' + type + '"][data-id="' + id + '"]');
      group.forEach(function (b) {
        var v = Number(b.getAttribute('data-value'));
        var on = r.mine === v;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var up = b.querySelector('[data-count="up"]');
        var down = b.querySelector('[data-count="down"]');
        if (up) up.textContent = r.up;
        if (down) down.textContent = r.down;
      });
    }).catch(function () { btn.disabled = false; });
  });

  // 저장(북마크)
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-bookmark]');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    postJSON('/bookmark', { id: btn.getAttribute('data-bookmark') }).then(function (r) {
      btn.disabled = false;
      var msgEl = document.querySelector('[data-vote-msg]');
      if (!r.ok) { if (msgEl) msgEl.textContent = r.message || '잠시 후 다시 시도해주세요.'; return; }
      if (msgEl) msgEl.textContent = r.saved ? '저장했어요. 마이페이지에서 다시 볼 수 있어요.' : '';
      btn.classList.toggle('on', r.saved);
      btn.setAttribute('aria-pressed', r.saved ? 'true' : 'false');
      btn.querySelector('[data-bookmark-label]').textContent = r.saved ? '저장됨' : '저장';
    }).catch(function () { btn.disabled = false; });
  });

  // 실시간강남 가게 즐겨찾기 (partials/store-card.ejs): 별을 누르면 저장하고 카드를 위로 옮김
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-fav]');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    btn.disabled = true;
    postJSON('/live/favorite', { id: btn.getAttribute('data-fav') }).then(function (r) {
      btn.disabled = false;
      if (r.status === 401) { window.alert(r.message || '로그인 후 이용할 수 있어요.'); softNav('/start'); return; } // 로그인 안 한 방문자
      if (!r.ok) return;
      btn.classList.toggle('on', r.fav);
      btn.setAttribute('aria-pressed', r.fav ? 'true' : 'false');
      btn.title = r.fav ? '즐겨찾기 해제' : '즐겨찾기';
      var item = btn.closest('[data-fav-item]');
      // 지도 핀도 같이 바꾸도록 알림 (public/js/live-map.js)
      document.dispatchEvent(new CustomEvent('store-fav', { detail: { id: btn.getAttribute('data-fav'), fav: r.fav } }));
      if (!item) return;
      item.toggleAttribute('data-fav-on', r.fav);
      // 목록 안이면: 즐겨찾기 묶음 끝(켬) 또는 묶음 바로 뒤(끔)로 옮김
      var li = item.closest('li');
      var list = li && li.parentNode;
      if (!list || !list.classList.contains('store-list')) return;
      var rows = Array.prototype.filter.call(list.children, function (el) { return el !== li; });
      var firstPlain = null;
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i].querySelector('[data-fav-on]')) { firstPlain = rows[i]; break; }
      }
      list.insertBefore(li, firstPlain);
    }).catch(function () { btn.disabled = false; });
  });

  // @익명N 을 누르면 그 댓글로 이동하고 잠깐 강조
  document.addEventListener('click', function (e) {
    var link = e.target.closest('[data-jump]');
    if (!link) return;
    var target = document.getElementById(link.getAttribute('data-jump'));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  });

  // 삭제·제한 같은 작업은 한 번 더 확인
  document.addEventListener('submit', function (e) {
    var form = e.target;
    var question = form.getAttribute('data-confirm');
    if (question && !window.confirm(question)) e.preventDefault();
  });

  // 글 더보기 메뉴: 공유하기
  document.addEventListener('click', function (e) {
    var share = e.target.closest('[data-share]');
    if (share) {
      var url = location.origin + location.pathname;
      var title = share.getAttribute('data-share-title') || document.title;
      var menu = share.closest('details');
      var done = function (text) {
        var label = share.lastChild;
        var old = label.textContent;
        label.textContent = ' ' + text;
        setTimeout(function () { label.textContent = old; if (menu) menu.removeAttribute('open'); }, 1400);
      };
      if (navigator.share) {
        navigator.share({ title: title, url: url }).then(function () { if (menu) menu.removeAttribute('open'); }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(function () { done('링크를 복사했어요'); }, function () { window.prompt('링크를 복사하세요', url); });
      } else {
        window.prompt('링크를 복사하세요', url);
      }
      return;
    }
  });

  // 복사 버튼: data-copy 값을 클립보드로
  var copyText = function (text) {
    // clipboard API 가 없거나(http) 거절되면 예전 방식(execCommand)으로 한 번 더
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return copyLegacy(text); });
    }
    return copyLegacy(text);
  };
  var copyLegacy = function (text) {
    return new Promise(function (resolve, reject) {
      var t = document.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.className = 'sr-only';
      document.body.appendChild(t);
      t.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.body.removeChild(t);
      if (ok) resolve(); else reject();
    });
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]');
    if (!b) return;
    var copyStatus = document.querySelector('[data-copy-status]');
    var text = b.getAttribute('data-copy');
    var old = b.getAttribute('data-label') || b.textContent;
    b.setAttribute('data-label', old);
    copyText(text).then(function () {
      b.textContent = '복사됨';
      if (copyStatus) copyStatus.textContent = b.getAttribute('data-copy-done') || '복사했어요';
      setTimeout(function () { b.textContent = old; if (copyStatus) copyStatus.textContent = ''; }, 1600);
    }, function () {
      window.prompt('아래 내용을 길게 눌러 복사하세요', text);
    });
  });

  // 열린 메뉴 바깥을 누르면 닫기
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });

  // KCP 휴대폰 본인확인: 지금 화면은 그대로 두고 팝업으로 염. 팝업이 막히면 링크대로 이 창에서 진행
  //   본인확인이 끝나면 팝업(kcp-close.js)이 이 창을 결과 화면으로 옮기고 스스로 닫힘
  var goFromKcp = function (to) {
    if (typeof to === 'string' && to.charAt(0) === '/' && to.charAt(1) !== '/') location.href = to;
  };
  // 비회원 로그인(views/guest.ejs): 필수 동의를 다 체크해야 본인확인을 엶 (아래 팝업 처리보다 먼저)
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-guest-kcp]');
    if (!a) return;
    var box = a.closest('.auth-form');
    var boxes = box ? box.querySelectorAll('input[type=checkbox][required]') : [];
    var missing = Array.prototype.some.call(boxes, function (c) { return !c.checked; });
    var err = box && box.querySelector('[data-guest-error]');
    if (!missing) {
      if (err) err.hidden = true;
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (err) { err.textContent = '필수 항목에 모두 동의해주세요.'; err.hidden = false; }
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-kcp-popup]');
    if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var w = 440;
    var h = 720;
    var left = Math.max(0, (window.screenX || 0) + ((window.outerWidth || w) - w) / 2);
    var top = Math.max(0, (window.screenY || 0) + ((window.outerHeight || h) - h) / 2);
    var url = a.getAttribute('href') + (a.getAttribute('href').indexOf('?') < 0 ? '?' : '&') + 'popup=1';
    var pop = window.open(url, 'kcp_cert', 'width=' + w + ',height=' + h + ',left=' + Math.round(left) + ',top=' + Math.round(top) + ',scrollbars=yes,resizable=yes');
    if (!pop) return; // 팝업 차단 → 그냥 이동
    e.preventDefault();
    pop.focus();
  });

  // ── 화면마다 다시 붙이는 기능 (처음 열 때 + 화면을 바꿔 끼운 뒤) ─────────────
  function initPage() {
    // 상단 바 고정: 바 높이만큼 본문을 내려서 내용이 가려지지 않게
    var app = document.querySelector('.app');
    var topBar = app && app.querySelector('header.site');
    if (topBar) {
      var syncTop = function () { app.style.setProperty('--top-h', topBar.offsetHeight + 'px'); };
      syncTop();
      app.classList.add('fixed-top');
      if (window.ResizeObserver) {
        var topObs = new ResizeObserver(syncTop);
        topObs.observe(topBar);
        page.cleanup(function () { topObs.disconnect(); });
      }
      else page.on(window, 'resize', syncTop);
    }

    // 배너 광고: 여러 개면 5초마다 다음 것으로 (손으로 넘기거나 올려 둔 동안은 멈춤), 점 표시 맞춤
    //   노출 순서는 화면이 바뀌어도 이어짐: 마지막으로 보인 배너의 다음 것부터 시작 (탭 안에서 sessionStorage 'bnTurn:<배너 묶음>')
    //   한 화면에 같은 묶음이 여러 칸이면 (실시간강남 10곳마다) 칸마다 한 장씩 밀어서 시작
    //   keep: 이어 붙인 목록처럼 같은 화면에 칸이 더 생긴 것 → 칸 번호를 이어서 셈
    var turnOf = {};
    var initBanners = function (root, keep) {
    if (!keep) turnOf = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-banner]'), function (box) {
      if (box.dataset.bnReady) return; // 이어 붙인 목록에서 다시 불러도 한 번만
      box.dataset.bnReady = '1';
      var track = box.querySelector('[data-banner-track]');
      var n = track ? track.children.length : 0;
      if (n < 2) return;
      var dots = box.querySelectorAll('.banner-dots i');
      var key = 'bnTurn:' + (box.getAttribute('data-banner') || '');
      if (!turnOf[key]) { // 묶음의 시작 장은 첫 칸이 기억을 덮기 전에 한 번만 읽음
        var saved = 0;
        try { saved = parseInt(sessionStorage.getItem(key), 10) || 0; } catch (e) { /* 기억 못 하면 처음부터 */ }
        turnOf[key] = { n: 0, base: saved };
      }
      var nth = ++turnOf[key].n; // 이 화면에서 같은 묶음의 몇 번째 칸
      var lead = nth === 1; // 첫 칸이 본 순서를 기억
      var base = turnOf[key].base;
      var remember = function (i) { if (lead) { try { sessionStorage.setItem(key, String((i + 1) % n)); } catch (e) { /* 무시 */ } } };
      var cur = (base + nth - 1) % n;
      if (cur) track.scrollLeft = cur * track.clientWidth;
      Array.prototype.forEach.call(dots, function (d, k) { d.classList.toggle('on', k === cur); });
      remember(cur);
      var hold = false;
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var mark = function () {
        var i = Math.round(track.scrollLeft / (track.clientWidth || 1));
        if (i === cur) return;
        cur = Math.max(0, Math.min(n - 1, i));
        Array.prototype.forEach.call(dots, function (d, k) { d.classList.toggle('on', k === cur); });
        remember(cur);
      };
      page.on(track, 'scroll', mark, { passive: true });
      var go = function (i) { track.scrollTo({ left: ((i + n) % n) * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); };
      // 좌우 버튼 (PC에서 배너에 마우스를 올리면 보임). 끝에서 누르면 반대쪽 끝으로
      Array.prototype.forEach.call(box.querySelectorAll('[data-banner-go]'), function (b) {
        page.on(b, 'click', function (e) { e.preventDefault(); go(cur + Number(b.getAttribute('data-banner-go'))); });
      });
      // PC: 마우스로 끌어서 넘기기 (휴대폰은 원래 손으로 밀어 넘김). 끌었으면 손을 뗄 때 링크가 열리지 않게
      var drag = null;
      var dragged = false;
      page.on(track, 'pointerdown', function (e) {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        drag = { x: e.clientX, left: track.scrollLeft };
        dragged = false;
      });
      page.on(window, 'pointermove', function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x;
        if (!dragged && Math.abs(dx) < 6) return;
        if (!dragged) { dragged = true; track.classList.add('is-drag'); }
        track.scrollLeft = drag.left - dx;
      });
      page.on(window, 'pointerup', function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x;
        var from = Math.round(drag.left / (track.clientWidth || 1));
        drag = null;
        if (!dragged) return;
        // 배너 폭의 15% 넘게 끌면 옆 장으로, 덜 끌면 제자리로
        var to = Math.abs(dx) > track.clientWidth * 0.15 ? from + (dx < 0 ? 1 : -1) : from;
        var target = Math.max(0, Math.min(n - 1, to)) * track.clientWidth;
        track.scrollTo({ left: target, behavior: reduce ? 'auto' : 'smooth' });
        // 칸 맞춤(scroll-snap)은 다 넘어간 뒤에 다시 켬 (먼저 켜면 가까운 칸으로 튀어 버림)
        var settle = setInterval(function () {
          if (Math.abs(track.scrollLeft - target) > 1 && !drag) return;
          clearInterval(settle);
          if (!drag) track.classList.remove('is-drag');
        }, 50);
        setTimeout(function () { clearInterval(settle); if (!drag) track.classList.remove('is-drag'); }, 1000);
      });
      page.on(track, 'click', function (e) {
        if (!dragged) return;
        dragged = false;
        e.preventDefault();
        e.stopPropagation();
      }, true);
      page.on(track, 'dragstart', function (e) { e.preventDefault(); }); // 이미지·링크 끌어 옮기기 막음
      ['pointerenter', 'touchstart', 'focusin'].forEach(function (t) { page.on(box, t, function () { hold = true; }, { passive: true }); });
      ['pointerleave', 'touchend', 'focusout'].forEach(function (t) { page.on(box, t, function () { hold = false; }, { passive: true }); });
      var auto = setInterval(function () {
        if (hold || document.hidden || !box.isConnected) return;
        var next = (cur + 1) % n;
        track.scrollTo({ left: next * track.clientWidth, behavior: reduce || !next ? 'auto' : 'smooth' });
      }, 5000);
      page.cleanup(function () { clearInterval(auto); });
    });
    };
    initBanners(document);
    // 배너 화면별 미리보기 (partials/banner-preview.ejs): 탭으로 화면 바꾸기
    var bnShow = function (box, key) {
      Array.prototype.forEach.call(box.querySelectorAll('[data-bnp-tab]'), function (t) {
        var on = t.getAttribute('data-bnp-tab') === key;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(box.querySelectorAll('[data-bnp-screen]'), function (sc) {
        sc.hidden = sc.getAttribute('data-bnp-screen') !== key;
      });
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-bn-preview]'), function (box) {
      page.on(box, 'click', function (e) {
        var t = e.target.closest('[data-bnp-tab]');
        if (t) bnShow(box, t.getAttribute('data-bnp-tab'));
      });
    });
    // 신청 폼: 고른 이미지를 올리기 전에 바로 미리보기에, 나올 곳·가게를 고르면 그 화면으로
    var bnFile = document.querySelector('[data-bn-file]');
    var bnBox = bnFile && bnFile.form && bnFile.form.querySelector('[data-bn-preview]');
    if (bnBox) {
      // blob: 주소는 CSP(img-src) 에 막혀서 data: 로 읽음
      var bnCover = bnFile.form.querySelector('[data-bn-cover]');
      var bnSlotImg = bnCover && bnCover.querySelector('[data-bn-slot-img]');
      var bnRemove = bnCover && bnCover.querySelector('[data-bn-remove]');
      var bnPick = bnCover && bnCover.querySelector('[data-bn-pick]');
      var bnSet = function (src) {
        Array.prototype.forEach.call(bnBox.querySelectorAll('[data-bnp-img]'), function (img) {
          img.src = src || 'data:,';
          img.parentNode.classList.toggle('is-empty', !src);
        });
        // 이미지 칸 (광고 신청 대표 이미지 칸과 같은 모양)
        if (bnCover) {
          bnCover.classList.toggle('is-default', !src);
          if (bnSlotImg) { if (src) bnSlotImg.src = src; else bnSlotImg.removeAttribute('src'); bnSlotImg.hidden = !src; }
          if (bnRemove) bnRemove.hidden = !src;
          if (bnPick) bnPick.setAttribute('aria-label', src ? '배너 이미지 바꾸기' : '배너 이미지 고르기');
        }
      };
      if (bnRemove) {
        page.on(bnRemove, 'click', function () {
          bnFile.value = '';
          bnFile.dispatchEvent(new Event('change', { bubbles: true }));
          bnFile.focus();
        });
      }
      // 칸(label)을 키보드로도: 숨긴 파일 칸에 초점이 오면 칸에 테두리 (CSS), Enter·Space 는 파일 칸이 받음
      var bnRead = 0;
      var bnPaint = function () {
        var file = bnFile.files && bnFile.files[0];
        var my = ++bnRead;
        if (!file || !/^image\//.test(file.type)) { bnSet(''); return; }
        var fr = new FileReader();
        fr.onload = function () { if (my === bnRead) bnSet(fr.result); };
        fr.readAsDataURL(file);
      };
      page.on(bnFile, 'change', bnPaint);
      bnPaint(); // 뒤로가기로 돌아와 파일이 남아 있을 때
      Array.prototype.forEach.call(bnFile.form.querySelectorAll('[data-banner-place-radio]'), function (r) {
        page.on(r, 'change', function () { if (r.checked) bnShow(bnBox, r.value); });
      });
      // 업종을 고르면 미리보기 실시간강남 칩에 그 업종
      var bnCatName = bnBox.querySelector('[data-bnp-cat]');
      Array.prototype.forEach.call(bnFile.form.querySelectorAll('[data-banner-cat-radio]'), function (r) {
        page.on(r, 'change', function () {
          if (!r.checked) return;
          if (bnCatName) bnCatName.textContent = r.value;
          bnShow(bnBox, 'live');
        });
      });
      var bnStoreSel = bnFile.form.querySelector('select[name="store_id"]');
      var bnStoreName = bnBox.querySelector('[data-bnp-store]');
      if (bnStoreSel && bnStoreName) {
        page.on(bnStoreSel, 'change', function () {
          var o = bnStoreSel.options[bnStoreSel.selectedIndex];
          bnStoreName.textContent = bnStoreSel.value ? (o.getAttribute('data-name') || o.textContent) : '가게 이름';
          if (bnStoreSel.value) bnShow(bnBox, 'store');
        });
      }
    }

    // 배너 폼(관리자 select · 회원 신청 radio): 자리가 '업체별' 이면 가게 고르기, '실시간강남' 이면 업종 고르기
    var bStore = document.querySelector('[data-banner-store]');
    var bCat = document.querySelector('[data-banner-cat]');
    var bPlaces = document.querySelectorAll('[data-banner-place], [data-banner-place-radio]');
    if ((bStore || bCat) && bPlaces.length) {
      Array.prototype.forEach.call(bPlaces, function (el) {
        page.on(el, 'change', function () {
          if (el.type === 'radio' && !el.checked) return;
          if (bStore) bStore.hidden = el.value !== 'store';
          if (bCat) bCat.hidden = el.value !== 'live';
        });
      });
    }

    // 글 목록 20건씩 이어 붙이기 (list.ejs [data-feed-more]): 목록 끝이 가까워지면 다음 쪽을 받아 카드만 붙임
    //   주소는 그대로 둠 (새로고침하면 첫 20건부터). 실패하면 버튼을 눌러 다시 시도
    var feedMore = document.querySelector('[data-feed-more]');
    var feedBox = feedMore && document.querySelector('main .feed');
    if (feedMore && feedBox) {
      var moreBusy = false;
      var moreObs = null;
      var loadMore = function () {
        var link = feedMore.querySelector('[data-feed-more-link]');
        if (moreBusy || !link) return;
        moreBusy = true;
        feedMore.classList.add('is-loading');
        link.textContent = '불러오는 중…';
        fetch(link.href, { credentials: 'same-origin' })
          .then(function (res) { if (!res.ok) throw new Error(res.status); return res.text(); })
          .then(function (html) {
            if (!feedMore.isConnected) return; // 그 사이 다른 화면으로 감
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var cards = doc.querySelector('main .feed');
            if (cards) while (cards.firstChild) feedBox.appendChild(cards.firstChild);
            initBanners(feedBox, true); // 붙인 쪽에 들어 있던 배너 칸도 넘기기·순서 이어 가기
            var next = doc.querySelector('[data-feed-more-link]');
            if (next) {
              link.href = next.getAttribute('href');
              link.textContent = '더 보기';
            } else {
              if (moreObs) moreObs.disconnect();
              feedMore.remove();
            }
          })
          .catch(function () { link.textContent = '다시 불러오기'; })
          .then(function () {
            moreBusy = false;
            feedMore.classList.remove('is-loading');
            // 붙이고도 화면이 안 차면 (관찰자는 다시 안 알려 줌) 한 번 더
            var l = feedMore.querySelector('[data-feed-more-link]');
            if (feedMore.isConnected && l && l.textContent === '더 보기' && feedMore.getBoundingClientRect().top < window.innerHeight + 400) loadMore();
          });
      };
      page.on(feedMore, 'click', function (e) {
        if (!e.target.closest('[data-feed-more-link]')) return;
        e.preventDefault();
        e.stopPropagation(); // softNav 가 주소째 바꾸지 않게
        loadMore();
      });
      if ('IntersectionObserver' in window) {
        moreObs = new IntersectionObserver(function (es) {
          if (es.some(function (x) { return x.isIntersecting; })) loadMore();
        }, { rootMargin: '0px 0px 400px 0px' });
        moreObs.observe(feedMore);
        page.cleanup(function () { moreObs.disconnect(); });
      }
    }

    // 가게 고르기(select[data-store-pick]): 기본 select 는 펼친 목록 높이를 못 정해서
    //   업종별로 묶인 목록 창(최대 높이·스크롤)으로 바꿔 보여줌. 값은 숨긴 select 에 그대로 넣고 change 를 보냄
    Array.prototype.forEach.call(document.querySelectorAll('select[data-store-pick]'), function (sel) {
      if (sel.dataset.pickReady) return;
      sel.dataset.pickReady = '1';
      var box = document.createElement('div');
      box.className = 'pick';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-btn';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      if (sel.getAttribute('aria-invalid') === 'true') btn.setAttribute('aria-invalid', 'true');
      var pop = document.createElement('div');
      pop.className = 'pick-pop';
      pop.setAttribute('role', 'listbox');
      pop.hidden = true;
      var holder = sel.options[0] && !sel.options[0].value ? sel.options[0].textContent : '고르기';
      Array.prototype.forEach.call(sel.children, function (node) {
        var opts = node.tagName === 'OPTGROUP' ? node.children : [node];
        if (node.tagName === 'OPTGROUP') {
          var h = document.createElement('div');
          h.className = 'pick-group';
          h.textContent = node.label;
          pop.appendChild(h);
        }
        Array.prototype.forEach.call(opts, function (o) {
          if (!o.value) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'pick-opt';
          b.setAttribute('role', 'option');
          b.dataset.value = o.value;
          b.textContent = o.getAttribute('data-name') || o.textContent;
          pop.appendChild(b);
        });
      });
      var paint = function () {
        var o = sel.options[sel.selectedIndex];
        btn.textContent = o && o.value ? o.textContent : holder;
        btn.classList.toggle('is-empty', !(o && o.value));
        Array.prototype.forEach.call(pop.querySelectorAll('.pick-opt'), function (b) {
          var on = b.dataset.value === sel.value;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      };
      var close = function (focusBtn) {
        if (pop.hidden) return;
        pop.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        if (focusBtn) btn.focus();
      };
      var open = function () {
        pop.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        var cur = pop.querySelector('.pick-opt.is-on') || pop.querySelector('.pick-opt');
        if (cur) { cur.scrollIntoView({ block: 'center' }); cur.focus({ preventScroll: true }); }
      };
      sel.hidden = true;
      sel.parentNode.insertBefore(box, sel.nextSibling);
      box.appendChild(btn);
      box.appendChild(pop);
      paint();
      page.on(btn, 'click', function (e) { e.preventDefault(); if (pop.hidden) open(); else close(); });
      page.on(pop, 'click', function (e) {
        var b = e.target.closest('.pick-opt');
        if (!b) return;
        e.preventDefault();
        sel.value = b.dataset.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        btn.removeAttribute('aria-invalid');
        paint();
        close(true);
      });
      page.on(pop, 'keydown', function (e) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        var all = Array.prototype.slice.call(pop.querySelectorAll('.pick-opt'));
        var i = all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
        if (all[i]) all[i].focus();
      });
      page.on(document, 'keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) close(true); });
      page.on(document, 'pointerdown', function (e) { if (!box.contains(e.target)) close(); });
    });

    // 위쪽 검색 버튼: 이 화면의 검색바 열고 닫기 (열면 바로 입력)
    var searchToggle = document.querySelector('[data-search-toggle]');
    var searchForm = document.getElementById('site-search');
    if (searchToggle && searchForm) {
      searchToggle.addEventListener('click', function () {
        var open = searchForm.hidden;
        searchForm.hidden = !open;
        searchToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          var input = searchForm.querySelector('input[name="q"]');
          if (input) { input.focus(); input.select(); }
        }
      });
      searchForm.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !searchForm.querySelector('input[name="q"]').value) {
          searchForm.hidden = true;
          searchToggle.setAttribute('aria-expanded', 'false');
          searchToggle.focus();
        }
      });
    }

    // 검색바 자동 검색: 검색 버튼을 누르지 않아도 입력을 멈추면(0.3초) 바로 결과로 바꿈
    //   목록 화면: 같은 주소를 받아 와서 본문(main)·칩·보기 전환만 바꿔 끼움 (입력하던 칸은 그대로)
    //   지도 화면·통합 검색 화면: 지도·결과를 새로 그려야 해서 페이지를 다시 열고, 입력 칸에 다시 커서
    var liveForm = document.querySelector('[data-live-search]');
    if (liveForm) {
      var liveInput = liveForm.querySelector('input[name="q"]');
      var liveField = liveForm.querySelector('[data-search-field]');
      var liveTimer = null;
      var liveSeq = 0;
      // 지도 보기는 결과가 0곳이라 지금 지도가 없어도 화면 전체를 바꿔야 함 (main 만 바꾸면 지도 스크립트가 안 돎)
      var reloadOnly = !!document.querySelector('#store-map, #ads-map') ||
        !!liveForm.querySelector('input[name="view"][value="map"]') ||
        liveForm.getAttribute('action') === '/search';
      var FOCUS_KEY = 'searchFocus';
      var FILTER_KEY = 'filterOpen';

      var liveUrl = function () {
        var p = new URLSearchParams();
        Array.prototype.forEach.call(liveForm.elements, function (el) {
          if (el.name && el.value !== '' && !(el.name === 'f' && el.value === 'all')) p.append(el.name, el.value.trim ? el.value.trim() : el.value);
        });
        if (!p.get('q')) p.delete('f'); // 검색어가 없으면 조건도 뺌
        var qs = p.toString();
        return liveForm.getAttribute('action') + (qs ? '?' + qs : '');
      };

      // 받아 온 페이지에서 바뀐 부분만 옮겨 담기
      var swapFrom = function (doc) {
        var curMain = document.querySelector('main');
        var newMain = doc.querySelector('main');
        if (curMain && newMain) { curMain.replaceWith(newMain); initBanners(newMain); }
        // 칩: 칩 바(끌기 기능이 붙어 있음)는 두고 안의 칩만 바꿈 (숫자·링크에 검색어 반영)
        var curChips = document.querySelectorAll('nav.chips');
        var newChips = doc.querySelectorAll('nav.chips');
        Array.prototype.forEach.call(curChips, function (nav, i) { if (newChips[i]) nav.innerHTML = newChips[i].innerHTML; });
        var curPick = document.querySelector('.view-pick');
        var newPick = doc.querySelector('.view-pick');
        if (curPick && newPick) curPick.replaceWith(newPick);
        // 지우기(✕) 버튼: 검색어가 있을 때만
        var curClear = liveForm.querySelector('.site-search-clear');
        var newClear = doc.querySelector('#site-search .site-search-clear');
        if (curClear) curClear.remove();
        if (newClear) liveInput.insertAdjacentElement('afterend', newClear);
        // 검색바가 같이 보내는 값(업종·보기·필터)도 새 화면 것으로
        Array.prototype.forEach.call(liveForm.querySelectorAll('input[type="hidden"]'), function (el) { el.remove(); });
        Array.prototype.forEach.call(doc.querySelectorAll('#site-search input[type="hidden"]'), function (el) { liveForm.insertBefore(el, liveForm.firstChild); });
        // 필터 버튼은 칩과 같이 바뀌었으니 열림 표시만 다시
        var panel = document.getElementById('live-filter');
        var fbtn = document.querySelector('[data-filter-toggle]');
        if (panel && fbtn) fbtn.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
        if (doc.title) document.title = doc.title;
        window.dispatchEvent(new Event('resize')); // 칩 바 양 끝 흐림 다시 계산
      };

      // url 로 화면 바꾸기: 목록은 바꿔 끼우고, 지도는 다시 열기
      //   again: 다시 열 때 이어서 할 일 ('search' = 검색 칸에 커서, 'filter' = 필터 판 열어 두기)
      var reopen = function (url, again) {
        try { sessionStorage.setItem(again === 'filter' ? FILTER_KEY : FOCUS_KEY, '1'); } catch (e) { /* 기억 못 해도 화면은 바뀜 */ }
        softNav(url, { replace: true, keepScroll: true });
      };
      var goTo = function (url, again) {
        clearTimeout(liveTimer);
        if (url === location.pathname + location.search) return;
        if (reloadOnly) return reopen(url, again);
        var my = ++liveSeq;
        fetch(url, { credentials: 'same-origin' })
          .then(function (res) { if (!res.ok) throw new Error(res.status); return res.text(); })
          .then(function (html) {
            if (my !== liveSeq) return; // 더 늦게 입력한 검색이 이미 나갔음
            var doc = new DOMParser().parseFromString(html, 'text/html');
            // 받아 온 화면에 지도가 있으면 main 만 바꾸지 말고 화면 전체를 바꿈 (지도 스크립트를 다시 돌려야 함)
            if (doc.querySelector('main #store-map, main #ads-map')) return reopen(url, again);
            swapFrom(doc);
            history.replaceState({ soft: 1, scroll: window.scrollY }, '', url);
          })
          .catch(function () { softNav(url, { replace: true }); });
      };
      var runLive = function () { goTo(liveUrl(), 'search'); };

      liveInput.addEventListener('input', function () {
        clearTimeout(liveTimer);
        liveTimer = setTimeout(runLive, reloadOnly ? 600 : 300);
      });
      if (liveField) liveField.addEventListener('change', function () { if (liveInput.value.trim()) runLive(); });
      liveForm.addEventListener('submit', function (e) { e.preventDefault(); runLive(); });
      // ✕: 페이지를 다시 열지 않고 칸을 비우고 원래 목록으로
      liveForm.addEventListener('click', function (e) {
        var clear = e.target.closest('.site-search-clear');
        if (!clear) return;
        e.preventDefault();
        liveInput.value = '';
        liveInput.focus();
        runLive();
      });
      // 목록 필터 판 (views/partials/filter-panel.ejs, 실시간강남·숲·광고): 칩 바의 '필터'로 열고, 바꾸면 바로 적용
      var filterForm = document.querySelector('[data-live-filter]');
      if (filterForm) {
        var setFilterOpen = function (open) {
          filterForm.hidden = !open;
          var btn = document.querySelector('[data-filter-toggle]');
          if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        // 필터 버튼은 검색할 때 칩과 같이 새로 그려지므로 문서에서 받음
        page.on(document, 'click', function (e) {
          if (e.target.closest('[data-filter-toggle]')) setFilterOpen(filterForm.hidden);
          else if (e.target.closest('[data-filter-close]')) setFilterOpen(false);
        });
        var filterUrl = function () {
          // 검색어·조건은 지금 검색바에 적힌 값으로
          filterForm.querySelector('[data-filter-q]').value = liveInput.value.trim();
          filterForm.querySelector('[data-filter-f]').value = liveField ? liveField.value : 'all';
          var p = new URLSearchParams();
          Array.prototype.forEach.call(filterForm.elements, function (el) {
            if (!el.name || el.value === '' || ((el.type === 'checkbox' || el.type === 'radio') && !el.checked)) return;
            if ((el.name === 'f' && el.value === 'all') || el.hasAttribute('data-default')) return; // 기본값은 주소에서 뺌
            p.append(el.name, el.value);
          });
          if (!p.get('q')) p.delete('f');
          var qs = p.toString();
          return filterForm.getAttribute('action') + (qs ? '?' + qs : '');
        };
        filterForm.addEventListener('change', function () { goTo(filterUrl(), 'filter'); });
        filterForm.addEventListener('submit', function (e) { e.preventDefault(); goTo(filterUrl(), 'filter'); });
        // 초기화: 판 안의 값을 처음으로 돌리고 적용
        filterForm.addEventListener('click', function (e) {
          if (!e.target.closest('[data-filter-reset]')) return;
          e.preventDefault();
          Array.prototype.forEach.call(filterForm.elements, function (el) {
            if (el.type === 'checkbox') el.checked = false;
            if (el.type === 'radio') el.checked = el.hasAttribute('data-default');
          });
          goTo(filterUrl(), 'filter');
        });
        var reopenFilter = false;
        try { reopenFilter = sessionStorage.getItem(FILTER_KEY) === '1'; sessionStorage.removeItem(FILTER_KEY); } catch (e) { reopenFilter = false; }
        if (reopenFilter) setFilterOpen(true);
      }

      // 페이지를 다시 연 경우: 입력하던 칸에 커서를 끝에 두고 이어서 입력
      var refocus = false;
      try { refocus = sessionStorage.getItem(FOCUS_KEY) === '1'; sessionStorage.removeItem(FOCUS_KEY); } catch (e) { refocus = false; }
      if (refocus) {
        // 검색어를 다 지워서 다시 연 경우에도 검색바는 열어 둠
        liveForm.hidden = false;
        if (searchToggle) searchToggle.setAttribute('aria-expanded', 'true');
        liveInput.focus();
        var end = liveInput.value.length;
        try { liveInput.setSelectionRange(end, end); } catch (e) { /* search 칸에서 못 하는 브라우저도 있음 */ }
      }
    }

    // 인증번호 받기
    var sendBtn = document.getElementById('send-code');
    if (sendBtn) {
      var msg = document.getElementById('send-msg');
      var timer = null;
      page.cleanup(function () { clearInterval(timer); });
      sendBtn.addEventListener('click', function () {
        var phone = document.getElementById('phone').value;
        sendBtn.disabled = true;
        msg.textContent = '보내는 중...';
        postJSON('/auth/send-code', { phone: phone }).then(function (r) {
          msg.textContent = r.message || (r.ok ? '인증번호를 보냈어요.' : '잠시 후 다시 시도해주세요.');
          if (!r.ok) { sendBtn.disabled = false; return; }
          document.getElementById('code').focus();
          var left = 60;
          sendBtn.textContent = '재전송 ' + left + '초';
          timer = setInterval(function () {
            left -= 1;
            if (left <= 0) {
              clearInterval(timer);
              sendBtn.disabled = false;
              sendBtn.textContent = '다시 받기';
            } else {
              sendBtn.textContent = '재전송 ' + left + '초';
            }
          }, 1000);
        }).catch(function () {
          msg.textContent = '연결이 불안정해요. 다시 시도해주세요.';
          sendBtn.disabled = false;
        });
      });
    }

    // 답글: 댓글의 '답글'을 누르면 아래 입력창이 그 댓글에 답하는 모드로 바뀜
    var replyForm = document.querySelector('[data-reply-form]');
    if (replyForm) {
      var replyInput = replyForm.querySelector('input[name="body"]');
      var replyParent = replyForm.querySelector('[data-reply-parent]');
      var replyTo = replyForm.querySelector('[data-reply-to]');
      var replyName = replyForm.querySelector('[data-reply-to-name]');
      var basePlaceholder = replyInput.placeholder;
      var marked = null;
      var setReply = function (id, name) {
        if (marked) marked.classList.remove('replying');
        marked = id ? document.getElementById('c' + id) : null;
        if (marked) marked.classList.add('replying');
        replyParent.value = id || '';
        replyTo.hidden = !id;
        replyName.textContent = name || '';
        replyInput.placeholder = id ? name + '에게 답글 달기' : basePlaceholder;
      };
      page.on(document, 'click', function (e) {
        var btn = e.target.closest('[data-reply]');
        if (btn) {
          setReply(btn.getAttribute('data-reply'), btn.getAttribute('data-reply-name'));
          replyInput.focus();
          return;
        }
        if (e.target.closest('[data-reply-cancel]')) { setReply(null); replyInput.focus(); }
      });
    }

    // 신고 카드: 글 메뉴의 '신고하기', 댓글의 '신고'를 누르면 열림
    var sheet = document.getElementById('report-sheet');
    if (sheet && sheet.showModal) {
      var sheetForm = sheet.querySelector('form');
      var submitBtn = sheet.querySelector('[data-report-submit]');
      page.on(document, 'click', function (e) {
        var open = e.target.closest('[data-report-open]');
        if (!open) return;
        var type = open.getAttribute('data-type');
        sheetForm.reset();
        syncSheet();
        sheet.querySelector('[data-report-type]').value = type;
        sheet.querySelector('[data-report-id]').value = open.getAttribute('data-id');
        sheet.querySelector('[data-report-title]').textContent = type === 'comment' ? '이 댓글을 신고할까요?' : type === 'ad' ? '이 광고를 신고할까요?' : '이 글을 신고할까요?';
        var menu = open.closest('details');
        if (menu) menu.removeAttribute('open');
        sheet.showModal();
      });
      var detail = sheet.querySelector('[data-detail]');
      var detailCount = sheet.querySelector('[data-detail-count]');
      var detailOpt = sheet.querySelector('[data-detail-label] .opt');
      // '기타'를 고르면 내용이 필수 (5자 이상)
      var syncSheet = function () {
        var picked = sheetForm.querySelector('input[name="reason"]:checked');
        var needText = picked && picked.value === 'etc';
        var len = detail.value.trim().length;
        detailCount.textContent = detail.value.length;
        detailOpt.textContent = needText ? '(필수, 5자 이상)' : '(선택)';
        detailOpt.classList.toggle('req', !!needText);
        detail.required = !!needText;
        submitBtn.disabled = !picked || (needText && len < 5);
      };
      sheetForm.addEventListener('change', syncSheet);
      detail.addEventListener('input', syncSheet);
      sheet.querySelector('[data-report-close]').addEventListener('click', function () { sheet.close(); });
      // 카드 바깥(어두운 부분)을 누르면 닫기
      sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
    }

    // 사업자등록번호: 입력하는 대로 000-00-00000 형태로
    document.querySelectorAll('[data-bizno]').forEach(function (input) {
      var format = function () {
        var d = input.value.replace(/[^0-9]/g, '').slice(0, 10);
        var out = d.length > 5 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5)
          : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d;
        if (out !== input.value) input.value = out;
      };
      input.addEventListener('input', format);
      format();
    });

    // 광고 등록 1단계: [조회] 버튼으로 국세청 상태를 미리 확인 (서류를 다시 고르는 일이 없게)
    var checkBtn = document.querySelector('[data-bizno-check]');
    if (checkBtn) {
      var bizInput = document.querySelector('[data-bizno]');
      var bizResult = document.querySelector('[data-bizno-result]');
      var setResult = function (msg, ok) {
        bizResult.textContent = msg || '';
        bizResult.className = 'bizno-result' + (msg ? (ok ? ' ok' : ' bad') : '');
      };
      bizInput.addEventListener('input', function () { setResult(''); });
      checkBtn.addEventListener('click', function () {
        var digits = bizInput.value.replace(/[^0-9]/g, '');
        if (digits.length !== 10) { setResult('사업자등록번호 10자리를 적어주세요.', false); bizInput.focus(); return; }
        checkBtn.disabled = true;
        setResult('국세청에 확인하는 중이에요…', true);
        fetch('/ads/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() },
          body: JSON.stringify({ b_no: digits }),
          credentials: 'same-origin',
        })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j.ok) setResult('✓ 국세청 ' + (j.name || '계속사업자') + ' 확인' + (j.taxType ? ' · ' + j.taxType : ''), true);
            else setResult(j.msg || j.message || '확인하지 못했어요.', false);
          })
          .catch(function () { setResult('확인하지 못했어요. 잠시 후 다시 해주세요.', false); })
          .then(function () { checkBtn.disabled = false; });
      });
    }

    // 광고 등록: 허가증이 필요한 업종을 고르면 영업허가증 칸을 필수로
    var adForm = document.querySelector('[data-ad-form]');
    if (adForm) {
      var licBox = adForm.querySelector('[data-license-box]');
      var licName = adForm.querySelector('[data-license-name]');
      var licInput = licBox.querySelector('input[type="file"]');
      var licReq = licBox.querySelector('[data-license-req]');
      var licOpt = licBox.querySelector('[data-license-opt]');
      var syncLicense = function () {
        var picked = adForm.querySelector('input[name="category"]:checked');
        var need = picked ? picked.getAttribute('data-license') : '';
        licInput.required = !!need;
        licReq.hidden = !need;
        licOpt.hidden = !!need;
        licName.textContent = need ? need + '을(를) 올려주세요.' : '허가·신고가 필요한 업종이면 올려주세요.';
      };
      adForm.addEventListener('change', function (e) {
        if (e.target.name === 'category') syncLicense();
        // 기타 서류 개수 제한
        var max = Number(e.target.getAttribute('data-max-files') || 0);
        if (max && e.target.files && e.target.files.length > max) {
          alert('기타 서류는 ' + max + '개까지 올릴 수 있어요.');
          e.target.value = '';
        }
        if (e.target.type === 'file') showDoc(e.target);
      });
      // 서류 칸: 고른 파일을 미리 보여줌 (사진은 썸네일, PDF 는 파일 이름)
      var showDoc = function (input) {
        var tile = input.closest('[data-doc-tile]');
        if (!tile) return;
        var box = tile.querySelector('[data-doc-preview]');
        var files = input.files || [];
        box.textContent = '';
        tile.classList.toggle('has-file', files.length > 0);
        box.hidden = !files.length;
        if (!files.length) return;
        var f = files[0];
        if (/^image\//.test(f.type)) {
          var img = document.createElement('img');
          img.alt = '';
          box.appendChild(img);
          var reader = new FileReader();
          reader.onload = function () { img.src = reader.result; };
          reader.readAsDataURL(f);
        } else {
          var kind = document.createElement('span');
          kind.className = 'doc-kind';
          kind.textContent = 'PDF';
          var name = document.createElement('span');
          name.textContent = f.name;
          box.appendChild(kind);
          box.appendChild(name);
        }
        if (files.length > 1) {
          var n = document.createElement('span');
          n.className = 'doc-count';
          n.textContent = files.length + '개';
          box.appendChild(n);
        }
      };
      syncLicense();
    }

    // 팝업이 opener 로 못 옮길 때(브라우저가 연결을 끊은 경우) 같은 사이트 채널로 받음
    if (window.BroadcastChannel && document.querySelector('a[data-kcp-popup]')) {
      var kcpChannel = new BroadcastChannel('kcp-cert');
      kcpChannel.onmessage = function (e) { goFromKcp(e.data && e.data.go); };
      page.cleanup(function () { kcpChannel.close(); });
    }

    // 가로로 넘치는 칩 바(.chips): 컴퓨터에서도 마우스로 끌거나 휠로 좌우 이동
    //   터치는 브라우저 기본 스크롤 그대로. 끌다가 놓을 때는 칩이 눌리지 않게 클릭을 막음
    Array.prototype.forEach.call(document.querySelectorAll('.chips:not(.wrap)'), function (bar) {
      var startX = 0, startLeft = 0, dragging = false, moved = false;
      var canScroll = function () { return bar.scrollWidth > bar.clientWidth + 1; };
      // 끌 수 있는지 + 양 끝에 더 있는지 (더 있는 쪽 끝을 흐리게 → 잘린 칩이 자연스럽게 사라져 보임)
      var mark = function () {
        var can = canScroll();
        bar.classList.toggle('draggable', can);
        bar.classList.toggle('more-left', can && bar.scrollLeft > 2);
        bar.classList.toggle('more-right', can && bar.scrollLeft < bar.scrollWidth - bar.clientWidth - 2);
      };
      bar.addEventListener('scroll', mark, { passive: true });
      // 고른 칩(페이지 이동 후)이 가려져 있으면 가운데쯤 보이게 바로 옮겨 둠 (세로 페이지 스크롤은 건드리지 않음)
      var active = bar.querySelector('[aria-current="page"], .chip.on');
      if (active && canScroll()) {
        var b = bar.getBoundingClientRect(), c = active.getBoundingClientRect();
        if (c.left < b.left || c.right > b.right) {
          bar.scrollLeft += (c.left - b.left) - (bar.clientWidth - c.width) / 2;
        }
      }
      mark();
      page.on(window, 'resize', mark);
      bar.addEventListener('pointerdown', function (e) {
        if (e.pointerType !== 'mouse' || e.button !== 0 || !canScroll()) return;
        dragging = true; moved = false; startX = e.clientX; startLeft = bar.scrollLeft;
      });
      page.on(window, 'pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - startX;
        if (!moved && Math.abs(dx) < 5) return; // 살짝 흔들린 건 클릭으로
        if (!moved) { moved = true; bar.classList.add('dragging'); }
        bar.scrollLeft = startLeft - dx;
        e.preventDefault();
      });
      page.on(window, 'pointerup', function () {
        if (!dragging) return;
        dragging = false;
        bar.classList.remove('dragging');
      });
      bar.addEventListener('click', function (e) {
        if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
      }, true);
      bar.addEventListener('dragstart', function (e) { e.preventDefault(); }); // 링크 끌기(브라우저 기본) 막기
      // 세로 휠 → 가로 이동 (끝에 닿으면 페이지 스크롤로 넘김)
      bar.addEventListener('wheel', function (e) {
        if (!canScroll() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        var max = bar.scrollWidth - bar.clientWidth;
        if ((e.deltaY < 0 && bar.scrollLeft <= 0) || (e.deltaY > 0 && bar.scrollLeft >= max - 1)) return;
        bar.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });
    });
  }

  // ── 페이지 이동 없이 화면 바꾸기 (사이트 전체) ─────────────────────────
  //   사이트 안 링크·폼(GET·POST)을 누르면 그 주소를 받아 와서 .app 만 바꿔 끼움. 주소창은 같이 바꿔서
  //   새로고침·뒤로가기·링크 공유는 그대로. 화면 스크립트(지도·에디터·가계부)는 바꾼 뒤 다시 실행
  //   그냥 페이지 이동으로 두는 것: 다른 사이트, 새 창(target), 다운로드, 파일 올리는 폼(multipart),
  //     data-no-swap 이 붙은 링크·폼, KCP 본인확인, HTML 이 아닌 응답(이미지·서류 파일)
  //   화면을 떠나기 전 확인이 필요하면(적다 만 내용) document 의 'page:before-leave' 를 받아 preventDefault
  var navSeq = 0;
  var progressTimer = null;
  var FULL_NAV_PATH = /^\/(kcp)(\/|$)/;

  function progress(on) {
    clearTimeout(progressTimer);
    var bar = document.getElementById('nav-progress');
    if (!on) {
      if (bar) bar.classList.remove('on');
      return;
    }
    progressTimer = setTimeout(function () {
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'nav-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);
      }
      bar.classList.add('on');
    }, 120);
  }

  function saveScroll() {
    var st = window.history.state || {};
    st.soft = 1;
    st.scroll = window.scrollY;
    try { window.history.replaceState(st, '', location.href); } catch (e) { /* 무시 */ }
  }

  // 받아 온 화면의 스크립트를 순서대로 실행 (카카오 지도 SDK 는 한 번만 불러옴)
  function runScripts(list, done) {
    var i = 0;
    var seen = {};
    (function next() {
      if (i >= list.length) return done();
      var old = list[i++];
      var src = old.getAttribute('src');
      if (src) {
        if (seen[src]) return next();
        seen[src] = true;
        if (/dapi\.kakao\.com\/v2\/maps\/sdk\.js/.test(src) && window.kakao && window.kakao.maps) return next();
      }
      var s = document.createElement('script');
      Array.prototype.forEach.call(old.attributes, function (a) { if (a.name !== 'defer' && a.name !== 'async') s.setAttribute(a.name, a.value); });
      if (src) {
        s.async = false;
        s.onload = s.onerror = next;
        document.body.appendChild(s);
      } else {
        s.textContent = old.textContent;
        document.body.appendChild(s);
        next();
      }
    })();
  }

  // 로그인이 필요한 곳을 눌러 /start 로 보내졌을 때 이유 알림 (views/start.ejs·login.ejs 의 data-login-need)
  //   alert 를 띄우고 표시는 지움. 주소의 ?need= 도 빼서 새로고침·뒤로가기 때 다시 뜨지 않게
  function takeLoginNeed(root) {
    var el = root.querySelector('[data-login-need]');
    if (!el) return false;
    var msg = el.getAttribute('data-login-need');
    el.remove();
    if (msg) window.alert(msg);
    return true;
  }
  function withoutNeed(url) {
    var u = new URL(url, location.href);
    if (!u.searchParams.has('need')) return url;
    u.searchParams.delete('need');
    return u.pathname + u.search + u.hash;
  }

  // 받아 온 HTML 로 화면 바꾸기
  function swapIn(html, url, opts) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var nextApp = doc.querySelector('.app');
    var curApp = document.querySelector('.app');
    if (!nextApp || !curApp) return false;
    // 로그인 필요 안내: 화면을 바꾸기 전에 alert (지금 화면 위에 뜨고, 확인을 누르면 /start 로 바뀜)
    if (takeLoginNeed(nextApp)) url = withoutNeed(url);

    // 스크립트는 따로 실행 (DOMParser 로 만든 script 는 그냥 넣으면 안 돎)
    var scripts = Array.prototype.slice.call(nextApp.querySelectorAll('script'));
    scripts.forEach(function (s) { s.remove(); });

    var oldPath = location.pathname;
    runCleanups();
    if (opts.push) window.history.pushState({ soft: 1, scroll: 0 }, '', url);
    else if (opts.replace) window.history.replaceState({ soft: 1, scroll: window.scrollY }, '', url);

    curApp.replaceWith(document.importNode(nextApp, true));
    document.title = doc.title;
    var newCsrf = doc.querySelector('meta[name="csrf-token"]');
    var curCsrf = document.querySelector('meta[name="csrf-token"]');
    if (newCsrf && curCsrf) curCsrf.content = newCsrf.content;
    var newRobots = doc.querySelector('meta[name="robots"]');
    var curRobots = document.querySelector('meta[name="robots"]');
    if (newRobots && curRobots) curRobots.content = newRobots.content;

    // 스크롤: 뒤로가기는 그때 위치로, 다른 화면은 맨 위, 같은 화면(업종·필터만 바뀜)은 그대로
    var u = new URL(url, location.href);
    if (typeof opts.scroll === 'number') window.scrollTo(0, opts.scroll);
    else if (u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1)))) document.getElementById(decodeURIComponent(u.hash.slice(1))).scrollIntoView();
    else if (!opts.keepScroll && (u.pathname !== oldPath || opts.top)) window.scrollTo(0, 0);

    initPage();
    runScripts(scripts, function () {
      // autofocus 는 페이지를 처음 열 때만 동작하므로 직접
      var af = document.querySelector('.app [autofocus]');
      if (af && !document.activeElement.closest('.app')) af.focus();
      else if (opts.focusHref) {
        var same = document.querySelector('.app a[href="' + opts.focusHref.replace(/"/g, '\\"') + '"]');
        if (same) same.focus({ preventScroll: true });
      }
      document.dispatchEvent(new CustomEvent('page:load', { detail: { url: url } }));
    });
    return true;
  }

  // url 로 화면 바꾸기. opts: { method, body, replace, push(기본 true), keepScroll, scroll, focusHref }
  function softNav(url, opts) {
    opts = opts || {};
    var method = (opts.method || 'GET').toUpperCase();
    if (method === 'GET') {
      var leave = new CustomEvent('page:before-leave', { cancelable: true, detail: { url: url } });
      document.dispatchEvent(leave);
      if (leave.defaultPrevented) return;
    }
    if (opts.push === undefined) opts.push = !opts.replace && opts.scroll === undefined;
    if (opts.push || opts.replace) saveScroll();
    var seq = ++navSeq;
    progress(true);
    var init = { method: method, credentials: 'same-origin', headers: { Accept: 'text/html' } };
    if (method !== 'GET') {
      init.body = opts.body;
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    fetch(url, init)
      .then(function (res) {
        var type = res.headers.get('Content-Type') || '';
        if (!/text\/html/.test(type)) return { fallback: res.url || url };
        return res.text().then(function (html) { return { html: html, url: res.url || url, redirected: res.redirected }; });
      })
      .then(function (r) {
        if (seq !== navSeq) return; // 그 사이 다른 곳을 또 누름
        progress(false);
        if (r.fallback) { location.href = r.fallback; return; }
        // 폼을 보내고 다른 주소로 옮겨졌으면 그 주소를 새 항목으로 (보낸 폼으로 뒤로 가면 다시 보내지지 않게)
        var o = { push: opts.push, replace: opts.replace, keepScroll: opts.keepScroll, scroll: opts.scroll, focusHref: opts.focusHref };
        if (method !== 'GET' && !o.push) o.replace = true;
        // 해시가 붙은 링크면 해시를 살림 (fetch 응답 주소에는 해시가 없음)
        var finalUrl = r.url;
        var hash = url.indexOf('#') >= 0 ? url.slice(url.indexOf('#')) : '';
        if (hash && finalUrl.indexOf('#') < 0 && !r.redirected) finalUrl += hash;
        if (!swapIn(r.html, finalUrl, o)) location.href = finalUrl;
      })
      .catch(function () {
        if (seq !== navSeq) return;
        progress(false);
        if (method === 'GET') location.href = url; // 못 받아오면 그냥 이동
        else alert('연결이 불안정해요. 다시 시도해주세요.');
      });
  }
  window.softNav = softNav;

  function sameSite(u) {
    return u.origin === location.origin && (u.protocol === 'http:' || u.protocol === 'https:') && !FULL_NAV_PATH.test(u.pathname);
  }

  // 뒤로가기 버튼(partials/back-bar.ejs 의 [data-back]): 늘 이전 화면으로 (브라우저 뒤로가기와 같음)
  //   이전 화면이 없을 때만(새 탭으로 연 화면 등) 버튼에 적힌 주소로. 뒤로 가지 않으면 잠깐 뒤 그 주소로 감
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var b = e.target.closest && e.target.closest('a[data-back]');
    if (!b || window.history.length < 2) return; // 이전 화면이 없음 → 링크대로 (아래 링크 처리가 화면만 바꿔 끼움)
    e.preventDefault();
    var fallback = b.href;
    var left = false;
    var gone = function () { left = true; };
    window.addEventListener('popstate', gone, { once: true });
    window.addEventListener('pagehide', gone, { once: true });
    window.history.back();
    // 앞으로 가기 기록만 있고 뒤가 없는 첫 화면이면 history.back() 이 아무 일도 안 함
    setTimeout(function () {
      window.removeEventListener('popstate', gone);
      window.removeEventListener('pagehide', gone);
      if (!left) softNav(fallback, { push: true });
    }, 400);
  });

  // 링크 (window 에서 받음: 다른 스크립트가 먼저 처리하고 막았으면 건너뜀)
  window.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.hasAttribute('download') || a.closest('[data-no-swap]')) return;
    var target = a.getAttribute('target');
    if (target && target !== '_self') return;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    var u = new URL(a.href, location.href);
    if (!sameSite(u)) return;
    // 같은 화면 안의 #이동은 브라우저에 맡김
    if (u.hash && u.pathname === location.pathname && u.search === location.search) return;
    if (/\.(png|jpe?g|gif|webp|svg|pdf|zip|txt|xml|json)$/i.test(u.pathname)) return;
    e.preventDefault();
    softNav(u.href, { focusHref: href });
  });

  // 폼 (GET: 주소로, POST: 내용을 보내고 받은 화면으로)
  window.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return;
    var form = e.target;
    if (!form || form.closest('[data-no-swap]')) return;
    var target = form.getAttribute('target');
    if (target && target !== '_self') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method === 'dialog') return;
    var enctype = (form.getAttribute('enctype') || '').toLowerCase();
    if (enctype === 'multipart/form-data' || form.querySelector('input[type="file"]')) return;
    var submitter = e.submitter;
    var action = (submitter && submitter.getAttribute('formaction')) || form.getAttribute('action') || location.href;
    var u = new URL(action, location.href);
    if (!sameSite(u)) return;
    var data;
    try { data = new FormData(form, submitter || undefined); } catch (err) {
      data = new FormData(form);
      if (submitter && submitter.name) data.append(submitter.name, submitter.value);
    }
    var params = new URLSearchParams();
    data.forEach(function (v, k) { if (typeof v === 'string') params.append(k, v); });
    e.preventDefault();
    if (method === 'get') {
      u.search = params.toString();
      softNav(u.href);
    } else {
      if (submitter) submitter.disabled = true; // 두 번 보내기 막기 (화면이 바뀌면 새 버튼이 됨)
      softNav(u.href, { method: 'POST', body: params.toString(), push: true });
      setTimeout(function () { if (submitter && submitter.isConnected) submitter.disabled = false; }, 4000);
    }
  });

  // 뒤로·앞으로
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  window.addEventListener('popstate', function (e) {
    if (!e.state || !e.state.soft) return; // 같은 화면 안 #이동
    // 화면 스크립트가 직접 처리하면(가계부 하루 카드 닫기·다시 열기) 화면을 안 바꿈: document 의 page:popstate 를 preventDefault
    var own = new CustomEvent('page:popstate', { cancelable: true, detail: { state: e.state } });
    document.dispatchEvent(own);
    if (own.defaultPrevented) return;
    softNav(location.href, { push: false, scroll: e.state.scroll || 0 });
  });
  // 떠날 때 스크롤 위치 기억 (새로고침·다른 사이트 갔다 오기)
  window.addEventListener('pagehide', saveScroll);

  initPage();
  // 처음부터 /start?need=… 로 열린 화면(새 탭 등)도 안내 alert
  if (takeLoginNeed(document)) {
    try { window.history.replaceState(window.history.state, '', withoutNeed(location.href)); } catch (e) { /* 무시 */ }
  }
  // 처음 연 화면도 뒤로가기로 돌아올 수 있게 표시. 새로고침이면 그때 스크롤 위치로
  var st0 = window.history.state;
  if (st0 && st0.soft && typeof st0.scroll === 'number') window.scrollTo(0, st0.scroll);
  saveScroll();
})();
