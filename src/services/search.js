// 검색 공통: 각 화면(실시간강남·숲·광고)의 위쪽 검색바와 /search 가 같이 씀
//   검색어는 띄어쓰기로 나눠서 모든 낱말이 들어간 것만 (예: '역삼동 토끼'). 낱말은 5개까지
//   검색 조건(?f=): 화면마다 어느 칸에서 찾을지 고름 (FIELDS). 없거나 모르는 값이면 첫 번째(전체)
const config = require('../config');

const MAX_LEN = 50;

// 화면별 검색 조건: 값 → 보이는 이름 (첫 번째가 기본)
const FIELDS = {
  live: { all: '전체', name: '가게명', area: '지역·주소', category: '업종' },
  forest: { all: '제목+내용', title: '제목', body: '내용' },
  ads: { all: '전체', title: '제목', body: '내용', biz: '업체명', area: '지역' },
};

// ?q= 값 → 정리한 검색어 ('' 이면 검색 아님)
const queryOf = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, MAX_LEN);
// ?f= 값 → 그 화면의 검색 조건 (모르면 'all')
const fieldOf = (screen, v) => (FIELDS[screen] && FIELDS[screen][v] ? v : 'all');
const wordsOf = (q) => q.split(' ').filter(Boolean).slice(0, 5);
const likeOf = (w) => '%' + w.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const norm = (v) => String(v == null ? '' : v).toLowerCase().replace(/\s+/g, '');

// 가게(챗봇 DB, services/stores)
//   all: 이름·이전 이름·업종·지역·동·지번/도로명 주소·영업시간·휴무 요일
//   name: 이름·이전 이름 / area: 지역·동·지번/도로명 주소 / category: 업종
function storeMatches(s, words, field = 'all') {
  const parts = {
    name: [s.name, ...s.oldNames],
    area: [s.region, s.dong, s.address, s.newAddress],
    category: [s.category],
  };
  const list = parts[field] || [
    ...parts.name, ...parts.area, ...parts.category, s.hours,
    s.closedDays.length ? s.closedDays.join('') + '휴무' : '', s.is24h ? '24시간' : '',
  ];
  const text = norm(list.join(' '));
  return words.every((w) => text.includes(norm(w)));
}

// 글 → { sql, params } (posts 테이블)
//   all: 제목·본문·게시판 이름 / title: 제목 / body: 본문
const POST_COLS = { all: "CONCAT_WS(' ', title, body, board)", title: 'title', body: 'body' };
function postWhere(words, field = 'all') {
  const col = POST_COLS[field] || POST_COLS.all;
  return {
    sql: words.map(() => `${col} LIKE ?`).join(' AND ') || '1=1',
    params: words.map(likeOf),
  };
}

// 광고 → { sql, params } (ads 테이블)
//   all: 화면에 보이는 글자 전부 (제목·내용·업체명·상호·대표자·사업장 주소·주소·동·담당자·연락처·메신저 ID·
//        영업시간·직무·근무시간) + 업종 이름·고용형태 이름·'구인'
//   title: 제목 / body: 내용(body 는 본문의 글자만 담은 칸) / biz: 업체명·상호 / area: 주소·동·사업장 주소
const AD_COLS = {
  all: `CONCAT_WS(' ', ads.title, ads.body, ads.store_name, ads.business_name, ads.owner_name, ads.biz_address,
  ads.address, ads.dong, ads.contact_name, ads.phone, ads.kakao_id, ads.line_id, ads.wechat_id, ads.telegram_id,
  ads.store_hours, ads.job_role, ads.work_hours)`,
  title: 'ads.title',
  body: 'ads.body',
  biz: "CONCAT_WS(' ', ads.store_name, ads.business_name)",
  area: "CONCAT_WS(' ', ads.address, ads.dong, ads.biz_address)",
};
function adWhere(words, field = 'all') {
  const col = AD_COLS[field] || AD_COLS.all;
  const parts = [];
  const params = [];
  for (const w of words) {
    const or = [`${col} LIKE ?`];
    params.push(likeOf(w));
    if (field === 'all') {
      const cats = config.ads.categories.filter((c) => c.name.includes(w)).map((c) => c.key);
      if (cats.length) { or.push('ads.category IN (?)'); params.push(cats); }
      const emps = Object.entries(config.ads.employmentTypes).filter(([, name]) => String(name).includes(w)).map(([k]) => k);
      if (emps.length) { or.push('ads.employment_type IN (?)'); params.push(emps); }
      if ('구인구직'.includes(w)) or.push("ads.kind = 'job'");
    }
    parts.push(`(${or.join(' OR ')})`);
  }
  return { sql: parts.join(' AND ') || '1=1', params };
}

// 위쪽 검색바(partials/head.ejs)에 넘길 값
//   action: 검색을 보낼 주소, keep: 같이 보낼 값(업종 칩·보기 방식 등), placeholder: 안내 문구
//   screen: 검색 조건을 고를 화면(live·forest·ads, 없으면 조건 칸 없음), field: 고른 조건
//   qs: 칩·쪽 넘김 링크에 붙일 'q=..&f=..' (검색 중일 때만)
function bar(action, q, placeholder, keep = {}, screen = null, field = 'all') {
  const kept = Object.entries(keep).filter(([, v]) => v !== null && v !== undefined && v !== '');
  const enc = (pairs) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const fields = screen ? Object.entries(FIELDS[screen]) : [];
  const fieldKept = screen && field !== 'all' ? [['f', field]] : [];
  return {
    action,
    q,
    placeholder,
    keep: kept,
    fields,
    field,
    clearHref: action + (kept.length ? '?' + enc(kept) : ''),
    qs: q ? enc([['q', q], ...fieldKept]) : '',
  };
}

module.exports = { MAX_LEN, FIELDS, queryOf, fieldOf, wordsOf, likeOf, storeMatches, postWhere, adWhere, bar };
