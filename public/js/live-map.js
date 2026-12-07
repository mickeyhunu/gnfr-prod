// 실시간강남 지도 보기: 카카오맵에 가게 위치를 이모지 핀으로 표시하고, 누르면 아래에 가게 카드를 띄움
(function () {
  var box = document.getElementById('store-map');
  if (!box) return;
  var status = document.querySelector('[data-map-status]');
  var card = document.querySelector('[data-map-card]');
  var cardLink = card.querySelector('[data-map-link]');
  var cardFav = card.querySelector('[data-fav]');
  var pins = {}; // 가게 번호 → 핀 (즐겨찾기 표시 바꿀 때)
  var BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.6L5 21V4.5A1.5 1.5 0 0 1 6.5 3z"/></svg>';
  var stores = [];
  try { stores = JSON.parse(box.getAttribute('data-stores') || '[]'); } catch (e) { stores = []; }

  var say = function (text) {
    if (!status) return;
    status.textContent = text || '';
    status.hidden = !text;
  };

  if (!window.kakao || !window.kakao.maps) {
    say('지도를 불러오지 못했어요. 잠시 후 다시 열어주세요.');
    return;
  }

  // 주소로 찾은 위치는 이 브라우저에 잠깐 기억해서 다음에 바로 그림
  var CACHE_KEY = 'storeGeo:v1';
  var cache = {};
  try { cache = JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }
  var saveCache = function () {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* 저장 못 해도 지도는 그대로 */ }
  };

  kakao.maps.load(function () {
    var map = new kakao.maps.Map(box, { center: new kakao.maps.LatLng(37.4979, 127.0276), level: 6 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    // 화면 높이가 바뀌어 지도 상자 크기가 달라지면(주소창 접힘·회전 등) 지도를 다시 맞춤 (가운데는 그대로)
    if (window.ResizeObserver) {
      var lastH = box.clientHeight, lastW = box.clientWidth;
      var ro = new ResizeObserver(function () {
        if (box.clientHeight === lastH && box.clientWidth === lastW) return;
        lastH = box.clientHeight; lastW = box.clientWidth;
        var c = map.getCenter();
        map.relayout();
        map.setCenter(c);
      });
      ro.observe(box);
      if (window.page && window.page.cleanup) window.page.cleanup(function () { ro.disconnect(); });
    }
    var geocoder = new kakao.maps.services.Geocoder();
    var places = new kakao.maps.services.Places();
    var bounds = new kakao.maps.LatLngBounds();
    var placed = 0;
    var missing = [];
    var pending = stores.length;
    var activePin = null;
    var activeOverlay = null;
    var Z_BASE = 1;
    var Z_FAV = 10;
    var Z_ACTIVE = 50;
    var Z_HOVER = 100;

    var fill = function (s) {
      var set = function (f, v) {
        var el = card.querySelector('[data-f="' + f + '"]');
        if (el) el.textContent = v;
      };
      set('emoji', s.emoji || '🏙️');
      set('place', s.dong || s.region);
      set('cattag', s.category);
      set('name', s.name);
      var od = card.querySelector('[data-f="open"]');
      if (od) {
        od.classList.toggle('on', s.open === true);
        var ol = s.open ? '영업 중' : s.open === false ? '영업 시간 아님' : '영업시간 정보 없음';
        od.setAttribute('aria-label', ol);
        od.title = ol;
      }
      set('place2', s.dong || s.region); // 모두 강남권이라 동으로 구분
      cardLink.className = cardLink.className.replace(/\s*cat-c\S+/g, '') + ' cat-c' + s.color;
      set('address', s.address);
      // 하이퍼블릭 '맞출방 4방 · 맞출인원 8명', 쩜오 등 '엔트리 12명' 에서 값만 굵게
      var ad = card.querySelector('[data-f="address"]');
      if (ad && s.stats) {
        ad.textContent = '';
        s.stats.forEach(function (m, i) {
          ad.appendChild(document.createTextNode((i ? ' · ' : '') + m[0] + ' '));
          var b = document.createElement('strong');
          b.textContent = m[1];
          ad.appendChild(b);
        });
      }
      set('hours', '🕒 ' + (s.hours || '정보 없음'));
      cardLink.href = '/live/' + s.id;
      // 책갈피 버튼 (누름 처리는 public/js/app.js)
      cardFav.setAttribute('data-fav', s.id);
      cardFav.classList.toggle('on', !!s.fav);
      cardFav.setAttribute('aria-pressed', s.fav ? 'true' : 'false');
      cardFav.setAttribute('aria-label', s.name + ' 즐겨찾기');
      cardFav.title = s.fav ? '즐겨찾기 해제' : '즐겨찾기';
      card.toggleAttribute('data-fav-on', !!s.fav);
      card.hidden = false;
    };

    var addPin = function (s, lat, lng) {
      var pos = new kakao.maps.LatLng(lat, lng);
      var pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'map-pin cat-c' + s.color;
      pin.setAttribute('aria-label', s.category + ' ' + s.name + (s.open ? ' (영업 중)' : '') + ' 가게 정보 보기');
      var emo = document.createElement('span');
      emo.className = 'map-pin-emoji';
      emo.textContent = s.emoji || '🏙️';
      var label = document.createElement('span');
      label.className = 'map-pin-name';
      // 가게 이름 앞에 업종 (업종 색 글씨)
      var cat = document.createElement('span');
      cat.className = 'map-pin-cat';
      cat.textContent = s.category;
      label.appendChild(cat);
      label.appendChild(document.createTextNode(' ' + s.name));
      // 영업 중이면 초록불, 아니면 꺼진 불
      var light = document.createElement('span');
      light.className = 'open-dot pin-dot' + (s.open ? ' on' : '');
      emo.appendChild(light);
      // 즐겨찾기한 가게: 동그라미 왼쪽 위에 책갈피
      var mark = document.createElement('span');
      mark.className = 'pin-fav';
      mark.innerHTML = BOOKMARK;
      emo.appendChild(mark);
      pin.classList.toggle('is-fav', !!s.fav);
      pins[s.id] = pin;
      pin.appendChild(emo);
      pin.appendChild(label);
      var baseZ = function () { return s.fav ? Z_FAV : Z_BASE; };
      var overlay = new kakao.maps.CustomOverlay({ map: map, position: pos, content: pin, yAnchor: 1, clickable: true, zIndex: baseZ() });
      pin.overlay = overlay;
      // 핀을 감싼 카카오 상자의 빈 곳은 마우스를 통과시킴 → 동그라미·이름표 위에서만 반응 (style.css .map-pin)
      if (pin.parentNode) pin.parentNode.style.pointerEvents = 'none';
      // 겹친 핀: 마우스를 올리거나(키보드로 고르면) 맨 앞으로, 떼면 제자리 (누른 핀은 그 다음 앞)
      var restore = function () { overlay.setZIndex(activePin === pin ? Z_ACTIVE : baseZ()); };
      var raise = function () { overlay.setZIndex(Z_HOVER); };
      pin.addEventListener('mouseenter', raise);
      pin.addEventListener('focus', raise);
      pin.addEventListener('mouseleave', restore);
      pin.addEventListener('blur', restore);
      pin.addEventListener('click', function (e) {
        e.stopPropagation();
        if (activePin) {
          activePin.classList.remove('on');
          if (activeOverlay && activeOverlay !== overlay) activeOverlay.setZIndex(activePin && activePin.classList.contains('is-fav') ? Z_FAV : Z_BASE);
        }
        pin.classList.add('on');
        activePin = pin;
        activeOverlay = overlay;
        overlay.setZIndex(Z_HOVER);
        fill(s);
        map.panTo(pos);
      });
      bounds.extend(pos);
      placed += 1;
    };

    var done = function () {
      pending -= 1;
      if (pending > 0) return;
      saveCache();
      if (placed) map.setBounds(bounds, 40, 40, 40, 40);
      if (!placed) say('가게 위치를 찾지 못했어요.');
      else if (missing.length) say('위치를 찾지 못한 가게: ' + missing.join(', '));
      else say('');
    };

    // 1) DB 에 좌표가 있으면 그대로 2) 지번 주소 → 도로명 주소 순서로 찾기 3) 안 되면 '지역 + 가게 이름'으로 장소 검색
    var locate = function (s) {
      if (s.lat && s.lng) { addPin(s, s.lat, s.lng); return done(); }
      var queries = (s.queries || []).slice();
      var key = s.id + '|' + queries.join('/') + '|' + s.name;
      if (cache[key]) { addPin(s, cache[key][0], cache[key][1]); return done(); }
      var byName = function () {
        places.keywordSearch(s.region + ' ' + s.name, function (r2, st2) {
          if (st2 === kakao.maps.services.Status.OK && r2[0]) {
            cache[key] = [Number(r2[0].y), Number(r2[0].x)];
            addPin(s, cache[key][0], cache[key][1]);
          } else {
            missing.push(s.name);
          }
          done();
        });
      };
      var next = function () {
        var q = queries.shift();
        if (!q) return byName();
        geocoder.addressSearch(q, function (res, st) {
          if (st === kakao.maps.services.Status.OK && res[0]) {
            cache[key] = [Number(res[0].y), Number(res[0].x)];
            addPin(s, cache[key][0], cache[key][1]);
            return done();
          }
          next();
        });
      };
      next();
    };

    // 카드에서 책갈피를 누르면 (app.js 가 알려 줌) 핀 표시도 바꿈
    window.page.on(document, 'store-fav', function (e) {
      var id = Number(e.detail.id);
      stores.forEach(function (s) { if (s.id === id) s.fav = e.detail.fav; });
      if (pins[id]) {
        pins[id].classList.toggle('is-fav', e.detail.fav);
        // 즐겨찾기한 핀은 겹칠 때 앞쪽으로
        if (pins[id].overlay && pins[id] !== activePin) pins[id].overlay.setZIndex(e.detail.fav ? Z_FAV : Z_BASE);
      }
    });

    if (!stores.length) { say(''); return; }
    stores.forEach(locate);

    // 빈 곳을 누르면 카드 닫기
    kakao.maps.event.addListener(map, 'click', function () {
      card.hidden = true;
      if (activePin) activePin.classList.remove('on');
      if (activeOverlay) activeOverlay.setZIndex(activePin && activePin.classList.contains('is-fav') ? Z_FAV : Z_BASE);
      activePin = null;
      activeOverlay = null;
    });
  });
})();
