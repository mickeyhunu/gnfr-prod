// 광고 등록·수정: 대표 이미지 칸을 누르면 사진 고르기 → 임시로 올려 미리보기 (저장할 때 S3 로), ✕ 로 빼기
(function () {
  var box = document.querySelector('[data-ad-cover]');
  if (!box) return;
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  var img = box.querySelector('[data-cover-img]');
  var input = box.querySelector('[data-cover-input]');
  var pick = box.querySelector('[data-cover-pick]');
  var remove = box.querySelector('[data-cover-remove]');
  var status = box.querySelector('[data-cover-status]');
  var busy = false;
  // 광고 수정 화면이면 ?edit=<id> (바꾼 사진은 수정 제출할 때 반영)
  var q = box.getAttribute('data-edit') ? '?edit=' + encodeURIComponent(box.getAttribute('data-edit')) : '';

  var say = function (msg, isError) {
    status.textContent = msg || '';
    status.classList.toggle('is-error', !!isError);
  };
  // 사진이 있으면 칸에 사진 + ✕, 없으면 점선 칸에 + 만
  var setCover = function (url, isSet) {
    if (isSet) img.src = url; else img.removeAttribute('src');
    img.hidden = !isSet;
    box.classList.toggle('is-default', !isSet);
    remove.hidden = !isSet;
    pick.setAttribute('aria-label', isSet ? '대표 이미지 바꾸기' : '대표 이미지 고르기');
  };
  var send = function (path, body, doneMsg, isSet) {
    if (busy) return;
    busy = true;
    pick.disabled = remove.disabled = true;
    fetch(path, { method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: body, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (j) {
        if (!j.ok) { say(j.message || '사진을 올리지 못했어요.', true); return; }
        setCover(j.url, isSet);
        say(doneMsg);
      })
      .catch(function () { say('사진을 올리지 못했어요. 잠시 후 다시 해주세요.', true); })
      .then(function () { busy = false; pick.disabled = remove.disabled = false; });
  };

  pick.addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function () {
    var file = input.files[0];
    input.value = '';
    if (!file) return;
    var fd = new FormData();
    fd.append('image', file);
    say('사진을 올리는 중이에요…');
    send('/ads/cover' + q, fd, '대표 이미지를 넣었어요.', true);
  });
  remove.addEventListener('click', function () {
    send('/ads/cover/remove' + q, null, '대표 이미지를 뺐어요. 기본 이미지가 들어가요.', false);
  });
})();
