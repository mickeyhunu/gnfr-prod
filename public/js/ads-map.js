// 광고 지도 보기: 실시간강남 지도처럼 게시 중 광고의 주소에 핀(대표 이미지 동그라미 + 업체명)
//   핀을 누르면 아래에 광고 카드, 카드를 누르면 광고 상세로
(function () {
  'use strict';
  var box = document.getElementById('ads-map');
  if (!box) return;
  var status = document.querySelector('[data-map-status]');
  var card = document.querySelector('[data-map-card]');
  var list = [];
  try { list = JSON.parse(box.getAttribute('data-ads') || '[]'); } catch (e) { list = []; }

  var say = function (text) {
    if (!status) return;
    status.textContent = text || '';
    status.hidden = !text;
  };
  if (!window.kakao || !window.kakao.maps) {
    say('지도를 불러오지 못했어요. 잠시 후 다시 열어주세요.');
    return;
  }

  // 주소로 찾은 위치는 이 브라우저에 잠깐 기억 (다음에 바로 그림)
  var CACHE_KEY = 'adGeo:v1';
  var cache = {};
  try { cache = JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }
  var saveCache = function () {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* 저장 못 해도 지도는 그대로 */ }
  };

  kakao.maps.load(function () {
    var map = new kakao.maps.Map(box, { center: new kakao.maps.LatLng(37.4979, 127.0276), level: 6 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    var geocoder = new kakao.maps.services.Geocoder();
    var places = new kakao.maps.services.Places();
    var bounds = new kakao.maps.LatLngBounds();
    var placed = 0;
    var missing = [];
    var pending = list.length;
    var activePin = null;
    // 같은 건물에 광고가 여러 개면 핀이 겹치지 않게 조금씩 비켜 놓음
    var seen = {};

    var fill = function (a) {
      var set = function (f, v) {
        var el = card.querySelector('[data-f="' + f + '"]');
        if (el) el.textContent = v;
      };
      card.querySelector('[data-f="cover"]').src = a.cover;
      set('head', a.head ? '[' + a.head + ']' : '');
      set('title', a.title);
      set('category', (a.job ? '구인 · ' : '') + a.category);
      set('sub', [a.contact ? '👤 ' + a.contact : '', a.hours ? '🕒 ' + a.hours : ''].filter(Boolean).join('  '));
      card.href = '/ads/' + a.id;
      card.hidden = false;
    };

    var addPin = function (a, lat, lng) {
      var k = lat.toFixed(5) + ',' + lng.toFixed(5);
      var n = seen[k] = (seen[k] || 0) + 1;
      if (n > 1) { lat += 0.00012 * (n - 1); lng += 0.00012 * (n - 1); }
      var pos = new kakao.maps.LatLng(lat, lng);
      var pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'map-pin ad-pin' + (a.job ? ' is-job' : '');
      pin.setAttribute('aria-label', a.name + ' 광고 보기');
      var face = document.createElement('span');
      face.className = 'map-pin-emoji';
      var img = document.createElement('img');
      img.src = a.cover;
      img.alt = '';
      face.appendChild(img);
      var label = document.createElement('span');
      label.className = 'map-pin-name';
      label.textContent = a.name;
      pin.appendChild(face);
      pin.appendChild(label);
      pin.addEventListener('click', function (e) {
        e.stopPropagation();
        if (activePin) activePin.classList.remove('on');
        pin.classList.add('on');
        activePin = pin;
        fill(a);
        map.panTo(pos);
      });
      new kakao.maps.CustomOverlay({ map: map, position: pos, content: pin, yAnchor: 1, clickable: true });
      bounds.extend(pos);
      placed += 1;
    };

    var done = function () {
      pending -= 1;
      if (pending > 0) return;
      saveCache();
      if (placed) map.setBounds(bounds, 40, 40, 40, 40);
      if (!placed) say('광고 위치를 찾지 못했어요.');
      else if (missing.length) say('위치를 찾지 못한 광고: ' + missing.join(', '));
      else say('');
    };

    // 1) 이 브라우저에 기억한 위치 2) 주소로 찾기 3) 안 되면 주소 글자로 장소 검색
    var locate = function (a) {
      var key = a.query;
      if (cache[key]) { addPin(a, cache[key][0], cache[key][1]); return done(); }
      geocoder.addressSearch(a.query, function (res, st) {
        if (st === kakao.maps.services.Status.OK && res[0]) {
          cache[key] = [Number(res[0].y), Number(res[0].x)];
          addPin(a, cache[key][0], cache[key][1]);
          return done();
        }
        places.keywordSearch(a.query, function (r2, st2) {
          if (st2 === kakao.maps.services.Status.OK && r2[0]) {
            cache[key] = [Number(r2[0].y), Number(r2[0].x)];
            addPin(a, cache[key][0], cache[key][1]);
          } else {
            missing.push(a.name);
          }
          done();
        });
      });
    };

    if (!list.length) { say(''); return; }
    list.forEach(locate);

    // 빈 곳을 누르면 카드 닫기
    kakao.maps.event.addListener(map, 'click', function () {
      card.hidden = true;
      if (activePin) activePin.classList.remove('on');
      activePin = null;
    });
  });
})();
