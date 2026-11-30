// 목록 필터 판 (실시간강남·숲·광고 공통): 칩 바의 '필터' 버튼으로 여는 판에 넣을 값
//   views/partials/filter-button.ejs, views/partials/filter-panel.ejs, public/js/app.js 가 같이 씀
//   toggles: 켜고 끄는 스위치 [{ name, label, on, dot }]  (켜면 name=1)
//   groups:  하나 고르는 칸 [{ name, legend, value, def, options: [[값, 이름, 개수?]] }]  (def 가 기본값)
//   keep:    판이 같이 보낼 지금 상태 (업종 칩·보기 방식·게시판 등) { 이름: 값 }
//   q, f:    지금 검색어·검색 조건 (판을 바꿀 때 검색바에 적힌 값으로 다시 채움)

const enc = (pairs) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
const filled = (obj) => Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== '');

function panel({ action, keep = {}, toggles = [], groups = [], q = '', f = 'all' }) {
  const count = toggles.filter((t) => t.on).length + groups.filter((g) => g.value !== g.def).length;
  // 링크·검색바가 들고 다닐 필터 값 (기본값은 빼서 주소를 짧게)
  const values = {};
  for (const t of toggles) values[t.name] = t.on ? '1' : null;
  for (const g of groups) values[g.name] = g.value !== g.def ? g.value : null;
  const resetQs = enc(filled({ ...keep, q: q || null, f: q && f !== 'all' ? f : null }));
  return {
    action,
    keep: filled(keep),
    toggles,
    groups,
    q,
    f,
    count,
    values,
    qs: enc(filled(values)), // 칩·쪽 넘김 링크에 붙일 필터 부분
    resetHref: action + (resetQs ? '?' + resetQs : ''),
  };
}

// 쿼리 값 하나 고르기: 목록에 있으면 그 값, 아니면 기본값
const pick = (v, list, def) => (list.includes(v) ? v : def);

module.exports = { panel, pick };
