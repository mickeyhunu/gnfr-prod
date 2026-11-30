// 실시간강남 가게 상세(채팅방 화면) '위치' 말풍선: 카카오맵에 가게 핀 하나
//   지번 주소 → 도로명 주소 순서로 좌표를 찾고, 못 찾으면 '강남 가게이름'으로 장소 검색
(function () {
  'use strict';
  var box = document.querySelector('[data-store-map]');
  if (!box) return;
  var status = box.querySelector('[data-store-map-status]');
  var name = box.getAttribute('data-name') || '';
  var queries = [];
  try { queries = JSON.parse(box.getAttribute('data-queries') || '[]'); } catch (e) { queries = []; }
  var fail = function (text) {
    box.classList.add('is-empty');
    if (status) status.textContent = text || '지도에서 위치를 찾지 못했어요.';
  };
  if (!window.kakao || !kakao.maps) return fail('지도를 불러오지 못했어요. 잠시 후 다시 열어주세요.');

  kakao.maps.load(function () {
    var show = function (lat, lng) {
      if (status) status.remove();
      var pos = new kakao.maps.LatLng(lat, lng);
      var map = new kakao.maps.Map(box, { center: pos, level: 3 });
      map.setZoomable(false); // 화면을 넘기다 지도가 확대되지 않게
      new kakao.maps.Marker({ map: map, position: pos });
      window.addEventListener('resize', function () { map.relayout(); map.setCenter(pos); });
    };
    var geocoder = new kakao.maps.services.Geocoder();
    var byName = function () {
      if (!name) return fail();
      new kakao.maps.services.Places().keywordSearch('강남 ' + name, function (r, st) {
        if (st === kakao.maps.services.Status.OK && r[0]) return show(Number(r[0].y), Number(r[0].x));
        fail();
      });
    };
    var next = function () {
      var q = queries.shift();
      if (!q) return byName();
      geocoder.addressSearch(q, function (res, st) {
        if (st === kakao.maps.services.Status.OK && res[0]) return show(Number(res[0].y), Number(res[0].x));
        next();
      });
    };
    next();
  });
})();
