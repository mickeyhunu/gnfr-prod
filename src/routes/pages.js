// 하단 바 메뉴: 홈 / 실시간강남 / 광고(routes/ads.js) / 마이페이지  (숲(커뮤니티)은 routes/posts.js 의 /forest)
const express = require('express');
const db = require('../db');
const bannersSvc = require('../services/banners');
const notify = require('../services/notify');
const config = require('../config');
const { requireLogin } = require('../middleware/auth');
const { resolveReferral, ensureReferralCode } = require('../services/referral');
const { boardFilter } = require('../services/boards');
const { withReadFlags } = require('../services/reads');
const rateLimit = require('express-rate-limit');
const { normalizePhone, hashPhone } = require('../services/phone');
const { hashPassword, verifyPassword, checkPasswordRule } = require('../services/password');
const { checkCode } = require('../services/verify');
const { getAuthorInfo, rankOf } = require('../services/ranks');
const { supportCounts } = require('./support');
const storesDb = require('../services/stores');
const ledger = require('../services/ledger');
const adsSvc = require('../services/ads');
const search = require('../services/search');
const filters = require('../services/filters');

const router = express.Router();

const HOT_DAYS = 7; // 홈 '요즘 인기': 최근 7일 글 중 추천 - 반대 가 높은 순
const CARD_COLUMNS = 'id, board, title, LEFT(body, 120) AS preview, up_count, down_count, comment_count, view_count, status, created_at';

// ── 홈: 각 메뉴의 내용을 모아 보여 줌 ─────────────────────────
//   가계부(이번 달 수익, 로그인 전이면 안내) · 숲(인기 글·방금 올라온 글) · 광고(새로 올라온 광고)
const HOME_LATEST = 3;
const HOME_ADS = 3;
router.get('/', async (req, res, next) => {
  try {
    const uid = req.user && req.user.id;
    const f = boardFilter(req.user); // 볼 수 없는 성별 게시판 글은 뺌
    const [hot, latest, adList, ledgerPreview, banners] = await Promise.all([
      db.query(
        `SELECT ${CARD_COLUMNS} FROM posts
         WHERE status = 'visible' AND ${f.sql} AND created_at > UTC_TIMESTAMP() - INTERVAL ? DAY
         ORDER BY CAST(up_count AS SIGNED) - CAST(down_count AS SIGNED) DESC, id DESC LIMIT 3`,
        [...f.params, HOT_DAYS]
      ),
      db.query(`SELECT ${CARD_COLUMNS} FROM posts WHERE status = 'visible' AND ${f.sql} ORDER BY id DESC LIMIT ?`, [...f.params, HOME_LATEST]),
      db.query(
        `SELECT ads.id, kind, category, business_name, title, store_name, store_hours, address, dong, contact_name, cover_image, view_count,
                EXISTS (SELECT 1 FROM ad_files f WHERE f.ad_id = ads.id AND f.kind = 'license') AS has_license,
                employment_type, job_role, pay_type, pay_amount, work_hours
         FROM ads WHERE status = 'approved' ORDER BY approved_at DESC, id DESC LIMIT ?`,
        [HOME_ADS]
      ),
      uid ? ledger.monthPreview(uid).catch(() => null) : null, // 로그인 전이면 아래에서 빈 미리보기
      bannersSvc.forPlace('home'),
    ]);
    await withReadFlags(uid, hot, latest);
    // 가계부 미리보기: 로그인 전(또는 못 읽음)이면 이번 달 0원 → 화면에는 '-'
    const homeLedger = ledgerPreview || { m: new Date(Date.now() + 9 * 3600e3).getUTCMonth() + 1, total: { in: 0, out: 0, net: 0 } };
    const payTypes = config.ads.payTypes;
    // 홈 검색바는 자동 검색 없이 검색 버튼(엔터)으로만 검색 (manual)
    res.render('home', {
      banners,
      searchBar: { ...search.bar('/search', '', '가게, 글, 광고 검색'), manual: true },
      title: '홈',
      nav: 'home',
      hot: hot.filter((p) => p.up_count - (p.down_count || 0) > 0), // 추천 - 반대 가 0 이하인 글은 '요즘 인기' 에서 뺌
      latest,
      hotDays: HOT_DAYS,
      ledgerPreview: homeLedger,
      won: ledger.won,
      ads: adList,
      coverUrl: adsSvc.coverUrl,
      dongOf: adsSvc.dongOf,
      catName: (k) => (adsSvc.CATEGORY.get(k) || {}).name || '기타',
      empTypes: config.ads.employmentTypes,
      payText: (a) => (a.pay_type ? `${payTypes[a.pay_type]} ${Number(a.pay_amount).toLocaleString('ko-KR')}원` : ''),
    });
  } catch (err) {
    next(err);
  }
});

// ── 실시간강남: 가게 목록 / 가게 정보 (챗봇 DB chatBot_DB.INFO_STORE, services/stores.js) ──
const NONE = storesDb.INFO_NONE; // 값이 없는 칸에 보일 글 '정보 없음'
const closedText = (s) => (s.closedDays.length ? s.closedDays.join('·') : NONE);
// 업종 색(칩·카드·지도 핀): 업종 순서대로 cat-c0 ~ cat-c7 (style.css), 업종이 '정보 없음' 이면 회색 cat-none
const CAT_COLORS = 8;
const catColorOf = (categories) => {
  const named = categories.filter((c) => c !== NONE);
  return (c) => (c === NONE ? 'none' : String(named.indexOf(c) % CAT_COLORS));
};

// 업종 순서: 먼저 등록된 업종부터 (id 가 작은 가게의 업종이 앞), 단 호빠 → 정빠 → 클럽 은 맨 뒤
//   색도 이 순서로 정해서 목록·가게 정보·검색에서 같은 업종은 같은 색
const LAST_CATEGORIES = ['호빠', '정빠', '클럽'];
const categoriesOf = (stores) => {
  const cats = [...new Set(stores.map((s) => s.category))];
  const tail = (c) => LAST_CATEGORIES.indexOf(c);
  return cats.filter((c) => tail(c) < 0).concat(LAST_CATEGORIES.filter((c) => cats.includes(c)));
};

// 실시간강남 필터 (칩 바의 '필터' 버튼으로 여는 판)
//   open=1: 지금 영업 중인 가게만 / dong=역삼동: 그 동네만 / sort: 기본 open(영업 중 먼저 → 영업시간 정보 없음 → 영업 끝, 같은 묶음 안은 업종별) · base(업종별) · name(가나다)
const LIVE_SORTS = { open: '영업 중 먼저', base: '업종별', name: '가나다순' };

router.get('/live', async (req, res, next) => {
  try {
    const all = await storesDb.listStores().catch((e) => {
      console.error('[챗봇 DB] 가게 목록을 못 읽었어요:', e.code || e.message);
      return [];
    });
    // 업종 칩: categoriesOf 순서 (호빠·정빠·클럽 은 맨 뒤)
    const categories = categoriesOf(all);
    const cat = categories.includes(req.query.cat) ? req.query.cat : null;
    // 동네 목록: 가게가 많은 동부터 (필터 판에 보임)
    const dongCounts = all.reduce((m, s) => (s.dong ? ((m[s.dong] = (m[s.dong] || 0) + 1), m) : m), {});
    const dongs = Object.keys(dongCounts).sort((a, b) => dongCounts[b] - dongCounts[a] || a.localeCompare(b, 'ko'));
    const filter = {
      open: req.query.open === '1',
      dong: dongs.includes(req.query.dong) ? req.query.dong : null,
      sort: LIVE_SORTS[req.query.sort] ? req.query.sort : 'open',
    };
    // 위쪽 검색바: 이름·업종·동·주소 등에 검색어가 들어간 가게만
    const searchQ = search.queryOf(req.query.q);
    const searchF = search.fieldOf('live', req.query.f);
    const words = search.wordsOf(searchQ);
    // 검색 + 필터 결과 (업종 칩 숫자도 이 결과 기준)
    const found = all.filter((s) => (!searchQ || search.storeMatches(s, words, searchF))
      && (!filter.open || s.isOpen === true)
      && (!filter.dong || s.dong === filter.dong));
    const catCounts = found.reduce((m, s) => ((m[s.category] = (m[s.category] || 0) + 1), m), {}); // 업종 칩 옆 가게 수
    const rank = new Map(categories.map((c, i) => [c, i]));
    const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
    const byNo = (a, b) => a.id - b.id; // storeNo 순
    const byCat = (a, b) => rank.get(a.category) - rank.get(b.category) || byNo(a, b);
    const openRank = (s) => (s.isOpen === true ? 0 : s.isOpen === false ? 2 : 1); // 영업 중 → 정보 없음 → 영업 끝
    const openFirst = (a, b) => openRank(a) - openRank(b);
    const sorter = { base: byCat, name: byName, open: (a, b) => openFirst(a, b) || byCat(a, b) }[filter.sort];
    // 즐겨찾기한 가게는 어떤 정렬이든 맨 위
    const favs = await favoriteIds(req.user && req.user.id);
    const favFirst = (a, b) => favs.has(b.id) - favs.has(a.id);
    const stores = found.filter((s) => !cat || s.category === cat).sort((a, b) => favFirst(a, b) || sorter(a, b));
    const view = req.query.view === 'map' ? 'map' : 'card';
    // 색은 전체 업종 기준으로 정해서, 칩으로 걸러도 같은 업종은 같은 색
    const colorOf = catColorOf(categories);
    // 지도에 넘길 최소 정보 (JSON 으로 data 속성에 넣음)
    const mapData = stores.map((s) => ({
      id: s.id, name: s.name, region: s.region, dong: s.dong, category: s.category, emoji: s.emoji,
      address: s.line || NONE, stats: s.stats, queries: s.mapQueries, hours: s.hours || NONE, color: colorOf(s.category), open: s.isOpen, fav: favs.has(s.id),
    }));
    // 필터 판 (partials/filter-panel.ejs)
    const fp = filters.panel({
      action: '/live',
      keep: { cat, view: view === 'map' ? 'map' : null },
      toggles: [{ name: 'open', label: '영업 중인 가게만 보기', on: filter.open, dot: true }],
      groups: [
        { name: 'dong', legend: '동네', value: filter.dong || '', def: '', options: [['', '전체'], ...dongs.map((d) => [d, d, dongCounts[d]])] },
        { name: 'sort', legend: '정렬', value: filter.sort, def: 'open', options: Object.entries(LIVE_SORTS) },
      ],
      q: searchQ,
      f: searchF,
    });
    const filterKeep = fp.values;
    const searchBar = {
      ...search.bar('/live', searchQ, '가게 이름, 업종, 동, 주소로 검색', { cat, view: view === 'map' ? 'map' : null, ...filterKeep }, 'live', searchF),
      open: req.query.search === '1',
    };
    // 지금 상태에서 일부만 바꾼 /live 주소 (칩·보기 전환·필터 초기화 링크)
    const liveHref = (change = {}) => {
      const st = { cat, view: view === 'map' ? 'map' : null, ...filterKeep, q: searchQ || null, f: searchQ && searchF !== 'all' ? searchF : null, ...change };
      const qs = Object.entries(st).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      return '/live' + (qs ? '?' + qs : '');
    };
    res.render('live', {
      banners: await bannersSvc.forPlace('live', null, cat), // 업종을 고르면 그 업종 배너만, '전체' 면 모두
      title: '실시간강남', nav: 'live', stores, categories, cat, total: found.length, view, mapData, colorOf, catCounts, kakaoKey: config.kakaoJsKey, NONE, closedText,
      searchQ, searchF, searchBar, fp, filterCount: fp.count, liveHref, favs,
    });
  } catch (err) {
    next(err);
  }
});

// 즐겨찾기한 가게 번호 모음
async function favoriteIds(userId) {
  if (!userId) return new Set(); // 로그인 안 한 방문자
  const rows = await db.query('SELECT store_id FROM store_favorites WHERE user_id = ?', [userId]);
  return new Set(rows.map((r) => r.store_id));
}

// ── 가게 즐겨찾기 토글 (fetch, JSON) ──────────────────────
router.post('/live/favorite', requireLogin, async (req, res, next) => {
  try {
    const id = Number(req.body.id);
    const store = await storesDb.getStore(id).catch(() => null);
    if (!store) return res.status(400).json({ ok: false, message: '없는 가게예요.' });
    const r = await db.query('DELETE FROM store_favorites WHERE user_id = ? AND store_id = ?', [req.user.id, id]);
    if (r.affectedRows) return res.json({ ok: true, fav: false });
    await db.query('INSERT IGNORE INTO store_favorites (user_id, store_id) VALUES (?, ?)', [req.user.id, id]);
    res.json({ ok: true, fav: true });
  } catch (err) {
    next(err);
  }
});

// 초이스톡 날짜 줄: '2026-12-06' → '2026년 12월 6일(일)'
function talkDayLabel(day) {
  const [y, mo, d] = day.split('-').map(Number);
  return `${y}년 ${mo}월 ${d}일(${'일월화수목금토'[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]})`;
}
// 마지막(지금) 글 아래 숫자 줄: 맞출방 / 맞출인원 / 날개방(0이 아닐 때만)
function choiceLineOf(c) {
  if (!c) return '';
  return ['맞출방 ' + c.matchRoom, '맞출인원 ' + c.matchPerson].concat(c.wingRoom !== 0 ? ['날개방 ' + c.wingRoom] : []).join(' / ');
}

// 빈방 줄: '빈방 : 6 / 웨이팅 : 2 (5분전)' (999 = 여유, 웨이팅 0이면 빈방만). ago 는 그 글 시각 기준
function agoText(min) {
  if (min == null) return '';
  if (min < 1) return ' (방금)';
  if (min < 60) return ` (${min}분전)`;
  if (min < 1440) return ` (${Math.floor(min / 60)}시간전)`;
  return ` (${Math.floor(min / 1440)}일전)`;
}
function roomLineOf(r) {
  if (!r) return '';
  return '빈방 : ' + (r.empty === 999 ? '여유' : r.empty) + (r.wait ? ' / 웨이팅 : ' + r.wait : '') + agoText(r.ago);
}
// 글 아래 숫자 줄들: [맞출방 줄, 빈방 줄] (없는 줄은 빠짐)
//   말풍선에서 줄마다 위에 ➖ 구분선이 붙음 (구분선 길이는 public/js/store.js 가 말풍선 폭에 맞춤)
function statsOf(choice, room) {
  return [choiceLineOf(choice), roomLineOf(room)].filter(Boolean);
}
// 글마다 그 글의 숫자 줄(m.stats). 마지막 글에 숫자가 없으면 INFO_CHOICE 의 지금 숫자로
function withStats(talk, store) {
  return talk.map((m, i) => ({ ...m, stats: statsOf(m.choice || (i === talk.length - 1 ? store.choice : null), m.room) }));
}

// ── 도우미 이용 조건 (실시간은 누구나, 운영자는 바로) ──
//   잎사귀 계급 이상: 제한 없음
//   잎사귀 미만: 매일 게시글 1개 또는 댓글 5개 (하루는 한국 시간 오후 3시에 바뀜: LIVE_DAY_HOUR)
//   가입하고 처음 1일(24시간)은 조건 없이 열림 (LIVE_FREE_MS)
//   채우면 세션에 기억해서 주기적으로 부르는 글 확인 때마다 세지 않음 (계급은 계속, 하루 조건은 그날만)
const LIVE_NEED = { posts: 1, comments: 5, rank: '잎사귀' };
const LIVE_FREE_MS = 24 * 3600e3;
const liveRankLevel = () => Math.max(1, config.ranks.tiers.findIndex((t) => t.name === LIVE_NEED.rank) + 1);
const LIVE_DAY_HOUR = 15; // 한국 시간 오후 3시
function liveDayStart(now = Date.now()) {
  const k = new Date(now + 9 * 3600e3 - LIVE_DAY_HOUR * 3600e3); // 한국 시간에서 15시간 뺀 날짜 = 오늘(오후 3시 기준)
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) + LIVE_DAY_HOUR * 3600e3 - 9 * 3600e3);
}
async function liveAccess(req) {
  const u = req.user;
  // 로그인 안 한 방문자: 처음 한 번만 써 볼 수 있음 (도우미 탭을 열면 튜토리얼과 함께 /live/helper-trial 로 '써 봄' 기록)
  if (!u) return req.session.helperTried ? { ok: false, guest: true, posts: 0, comments: 0 } : { ok: true, trial: true, posts: 0, comments: 0 };
  if (u.role === 'admin' || req.session.liveRank) return { ok: true, posts: 0, comments: 0 };
  // 가입 후 1일은 그냥 사용 (세션에 기억하지 않음: 1일이 지나면 바로 조건 적용)
  if (u.created_at && Date.now() - new Date(u.created_at).getTime() < LIVE_FREE_MS) return { ok: true, posts: 0, comments: 0 };
  const since = liveDayStart();
  const day = since.toISOString();
  if (req.session.liveOk === day) return { ok: true, posts: 0, comments: 0 };
  // 잎사귀 이상이면 매일 쓸 필요 없음
  const info = (await getAuthorInfo([u.id]).catch(() => new Map())).get(u.id);
  if (info && info.rank && info.rank.level >= liveRankLevel()) {
    req.session.liveRank = true;
    return { ok: true, posts: 0, comments: 0 };
  }
  const r = await db.one(
    `SELECT (SELECT COUNT(*) FROM posts WHERE user_id = ? AND status <> 'deleted' AND created_at >= ?) AS posts,
            (SELECT COUNT(*) FROM comments WHERE user_id = ? AND status <> 'deleted' AND created_at >= ?) AS comments`,
    [u.id, since, u.id, since]
  );
  const posts = Number(r && r.posts) || 0;
  const comments = Number(r && r.comments) || 0;
  const ok = posts >= LIVE_NEED.posts || comments >= LIVE_NEED.comments;
  if (ok) req.session.liveOk = day;
  return { ok, posts, comments };
}

// ── 로그인 안 한 방문자가 도우미를 한 번 써 봄 (public/js/store-helper.js 가 도우미 탭이 처음 보일 때 부름) ──
//   이 브라우저 세션에 기록 → 다음에 가게 화면을 열 때부터 도우미는 '로그인 후 사용' 안내
router.post('/live/helper-trial', (req, res) => {
  if (!req.user) req.session.helperTried = true;
  res.json({ ok: true });
});

// ── 초이스톡 새 글 확인 (public/js/store.js 가 주기적으로 부름, JSON) ──
//   ?after=<화면의 마지막 글 id> → 그 뒤 글만. 마지막 글이 목록에 없으면(지워짐 등) reset 으로 전부
router.get('/live/:id/talk', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const store = await storesDb.getStore(id).catch(() => null);
    if (!store) return res.status(404).json({ ok: false });
    // 실시간 글은 지금은 하이퍼블릭 가게만 (가게 상세와 같게)
    const live = store.category === '하이퍼블릭';
    const talk = live ? withStats(await storesDb.choiceTalk(id).catch(() => []), store) : [];
    const after = Number(req.query.after) || 0;
    const idx = after ? talk.findIndex((m) => m.id === after) : -1;
    const reset = idx < 0;
    const msgs = (reset ? talk : talk.slice(idx + 1)).map((m) => ({ id: m.id, msg: m.msg, stats: m.stats, day: m.day, time: m.time, label: talkDayLabel(m.day) }));
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, reset, msgs, count: talk.length });
  } catch (err) {
    next(err);
  }
});

// ── 초이스톡 검색 (상단 돋보기, JSON): ?q=키워드&from=YYYY-MM-DD&to=YYYY-MM-DD&before=id ──
//   글 500개씩 검사 → { ids: 그중 맞는 글, next: 다음 500개를 볼 때 넘길 before (끝이면 null) }
router.get('/live/:id/talk/search', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const q = String(req.query.q || '').slice(0, 50);
    let from = String(req.query.from || '');
    let to = String(req.query.to || '');
    if (from && to && from > to) [from, to] = [to, from];
    if (!q.trim() && !from && !to) return res.status(400).json({ ok: false, message: '검색어나 기간을 넣어 주세요.' });
    const before = Number(req.query.before) || 0; // 이어서 검사할 때: 지난번에 본 가장 예전 글 id
    const r = await storesDb.searchTalk(id, { q, from, to, before }).catch(() => null);
    if (!r) return res.status(500).json({ ok: false, message: '잠시 후 다시 시도해 주세요.' });
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, ids: r.ids, next: r.next });
  } catch (err) {
    next(err);
  }
});

// ── 초이스톡 이전 글 (JSON): ?from=찾는 글 id(맨 위까지 읽어 더 불러올 땐 1)&before=화면의 첫 글 id[&limit=개수] ──
router.get('/live/:id/talk/older', async (req, res, next) => {
  try {
    const r = await storesDb.talkRange(Number(req.params.id), Number(req.query.from), Number(req.query.before), Number(req.query.limit) || undefined).catch(() => null);
    if (!r) return res.status(500).json({ ok: false });
    const msgs = r.msgs.map((m) => ({ id: m.id, msg: m.msg, stats: statsOf(m.choice, m.room), day: m.day, time: m.time, label: talkDayLabel(m.day) }));
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, msgs, more: r.more });
  } catch (err) {
    next(err);
  }
});

router.get('/live/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const store = await storesDb.getStore(id).catch(() => null);
    if (!store) return res.redirect('/live');
    // 업종 색은 목록과 같게 (전체 업종 순서 기준)
    const all = await storesDb.listStores().catch(() => []);
    const color = catColorOf(categoriesOf(all))(store.category);
    // 채팅방 모양 화면의 날짜·시각 (한국 시간)
    const kst = new Date(Date.now() + 9 * 3600 * 1000);
    const h = kst.getUTCHours();
    const nowTime = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(kst.getUTCMinutes()).padStart(2, '0')}`;
    const today = `${kst.getUTCFullYear()}. ${kst.getUTCMonth() + 1}. ${kst.getUTCDate()}. ${'일월화수목금토'[kst.getUTCDay()]}`;
    // 초이스톡: 가게가 올린 초이스 글을 날짜별로 묶음 → [{ label: '2026년 12월 6일(일)', msgs }]
    // 실시간(초이스 글)·도우미 탭은 지금은 하이퍼블릭 가게만. 나머지는 가게정보만
    const live = store.category === '하이퍼블릭';
    // 도우미는 조건(잎사귀 이상 또는 오늘 게시글 1개·댓글 5개) 전이면 흐린 화면 + 안내 (locked). 실시간은 누구나
    const access = live ? await liveAccess(req) : { ok: true };
    const locked = live && !access.ok;
    const talk = live ? withStats(await storesDb.choiceTalk(id).catch(() => []), store) : [];
    const talkDays = [];
    for (const m of talk) {
      let g = talkDays[talkDays.length - 1];
      if (!g || g.day !== m.day) {
        g = { day: m.day, label: talkDayLabel(m.day), msgs: [] };
        talkDays.push(g);
      }
      g.msgs.push(m);
    }
    // 탭: ?tab=info|talk, 없으면 초이스 글이 있을 때 초이스톡
    const tab = !live ? 'info' : ['info', 'talk', 'help'].includes(req.query.tab) ? req.query.tab : talk.length ? 'talk' : 'info';
    // 검색 기간은 히스토리에 남아 있는 가장 예전 날짜부터 (오래된 글은 DB 에서 지워짐)
    const talkMin = live ? await storesDb.talkOldestDay(id).catch(() => '') : '';
    const banners = await bannersSvc.forPlace('store', id);
    res.render('store', {
      banners,
      live,
      locked,
      helperGuest: !!access.guest, // 로그인 안 한 방문자가 체험을 이미 씀 → 잠금 안내를 '로그인 후 사용' 으로
      helperTrial: !!access.trial, // 로그인 안 한 방문자의 1회 체험 중
      liveNeed: { ...LIVE_NEED, posts: access.posts || 0, comments: access.comments || 0, needPosts: LIVE_NEED.posts, needComments: LIVE_NEED.comments, needRank: LIVE_NEED.rank },
      talkDays,
      talkMin,
      tab,
      title: store.name,
      // 위쪽 로고 줄·아래 메뉴 바 없이 채팅방 화면만
      bodyClass: 'chat-dark',
      hideSite: true,
      store,
      color,
      nowTime,
      today,
      NONE,
      closedText,
      kakaoKey: config.kakaoJsKey,
    });
  } catch (err) {
    next(err);
  }
});

// 광고는 routes/ads.js

// ── 마이페이지: 내 정보 + 활동내역 바로가기 ─────────────────────────
const ACTIVITY_TABS = [
  { key: 'posts', label: '내가 쓴 글' },
  { key: 'comments', label: '내가 쓴 댓글' },
  { key: 'liked', label: '추천한 글' },
  { key: 'saved', label: '저장한 글' },
];
const ACTIVITY_PAGE = 20;

// 01012345678 → 010-****-5678
function maskPhone(phone) {
  const d = String(phone || '');
  if (!/^\d{10,11}$/.test(d)) return null;
  return `${d.slice(0, 3)}-****-${d.slice(-4)}`;
}

function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

// 활동내역 개수 (추천한 글·저장한 글은 지금 볼 수 있는 글만)
async function activityCounts(user) {
  const uid = user.id;
  const f = boardFilter(user, 'p.board');
  const row = await db.one(
    `SELECT
       (SELECT COUNT(*) FROM posts    WHERE user_id = ? AND status <> 'deleted') AS posts,
       (SELECT COUNT(*) FROM comments WHERE user_id = ? AND status <> 'deleted') AS comments,
       (SELECT COUNT(*) FROM votes v JOIN posts p ON p.id = v.target_id
         WHERE v.user_id = ? AND v.target_type = 'post' AND v.value > 0 AND p.status = 'visible' AND ${f.sql}) AS liked,
       (SELECT COUNT(*) FROM bookmarks b JOIN posts p ON p.id = b.post_id
         WHERE b.user_id = ? AND p.status = 'visible' AND ${f.sql}) AS saved,
       (SELECT COALESCE(SUM(up_count), 0) FROM posts    WHERE user_id = ? AND status <> 'deleted')
     + (SELECT COALESCE(SUM(up_count), 0) FROM comments WHERE user_id = ? AND status <> 'deleted') AS ups`,
    [uid, uid, uid, ...f.params, uid, ...f.params, uid, uid]
  );
  const out = {};
  Object.keys(row).forEach((k) => { out[k] = Number(row[k]); });
  return out;
}

router.get('/me', requireLogin, async (req, res, next) => {
  try {
    const [counts, account, authors, myCode, adRow, support, ledgerPreview] = await Promise.all([
      activityCounts(req.user),
      db.one('SELECT phone, gender, identity_verified_at, created_at FROM users WHERE id = ?', [req.user.id]),
      getAuthorInfo([req.user.id]),
      ensureReferralCode(req.user.id), // 예전 회원은 여기서 처음 발급
      db.one(
        `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'approved'), 0) AS live, COALESCE(SUM(status = 'pending'), 0) AS pending
         FROM ads WHERE user_id = ? AND status NOT IN ('ended','draft')`,
        [req.user.id]
      ),
      supportCounts(req.user.id),
      ledger.monthPreview(req.user.id), // 가계부 미리보기 (이번 달 수입·지출·순수익)
    ]);
    // 내 등급 + 다음 등급까지 남은 점수 + 등급 기준표
    const me = authors.get(req.user.id) || { rank: rankOf(0, req.user.role), score: 0 };
    const tiers = config.ranks.tiers;
    const lv = typeof me.rank.level === 'number' ? me.rank.level : null; // 운영자는 'admin'
    const nextTier = lv && lv < tiers.length ? tiers[lv] : null;
    const grade = {
      rank: me.rank,
      score: me.score,
      next: nextTier ? { name: nextTier.name, level: lv + 1, left: nextTier.min - me.score } : null,
      // 진행 막대: 지금 등급 시작 점수 ~ 다음 등급 점수 사이 어디쯤인지
      from: lv ? tiers[lv - 1].min : 0,
      to: nextTier ? nextTier.min : null,
      tiers: tiers.map((t, i) => ({ level: i + 1, name: t.name, icon: rankOf(t.min, 'user').icon, min: t.min, max: i + 1 < tiers.length ? tiers[i + 1].min - 1 : null })),
      points: config.ranks.points,
      adminName: config.ranks.adminName,
    };
    res.render('me', {
      title: '마이페이지',
      nav: 'me',
      counts,
      grade,
      tabs: ACTIVITY_TABS,
      support,
      ledgerPreview,
      won: ledger.won,
      adCounts: { total: Number(adRow.total), live: Number(adRow.live), pending: Number(adRow.pending) },
      info: {
        phone: maskPhone(account.phone),
        gender: account.gender === 'M' ? '남성' : account.gender === 'F' ? '여성' : null,
        verified: !!account.identity_verified_at,
        joined: formatDate(account.created_at),
      },
      notice: req.session.meNotice || null,
      myCode,
      inviteUrl: `${require('../services/seo').siteOrigin(req)}/r/${myCode}`,
      viaMaster: !!req.user.referrer_code && req.user.referrer_code === config.referral.masterCode,
      referralError: req.session.referralError || null,
    });
    delete req.session.referralError;
    delete req.session.meNotice;
  } catch (err) {
    next(err);
  }
});

// ── 활동내역: 내가 쓴 글 / 내가 쓴 댓글 / 추천한 글 / 저장한 글 ─────────────
router.get('/me/activity', requireLogin, async (req, res, next) => {
  try {
    const uid = req.user.id;
    const tab = ACTIVITY_TABS.some((t) => t.key === req.query.tab) ? req.query.tab : 'posts';
    const page = Math.max(1, Math.min(500, parseInt(req.query.page, 10) || 1));
    const limit = ACTIVITY_PAGE + 1;
    const offset = (page - 1) * ACTIVITY_PAGE;
    const f = boardFilter(req.user, 'p.board');
    const P = 'p.id, p.board, p.title, LEFT(p.body, 120) AS preview, p.up_count, p.down_count, p.comment_count, p.view_count, p.status, p.created_at';
    let rows;
    if (tab === 'posts') {
      rows = await db.query(`SELECT ${P} FROM posts p WHERE p.user_id = ? AND p.status <> 'deleted' ORDER BY p.id DESC LIMIT ? OFFSET ?`, [uid, limit, offset]);
    } else if (tab === 'comments') {
      rows = await db.query(
        `SELECT c.id, c.post_id, LEFT(c.body, 200) AS body, c.up_count, c.down_count, c.status, c.created_at,
                p.title AS post_title, p.status AS post_status
         FROM comments c JOIN posts p ON p.id = c.post_id
         WHERE c.user_id = ? AND c.status <> 'deleted'
         ORDER BY c.id DESC LIMIT ? OFFSET ?`,
        [uid, limit, offset]
      );
    } else if (tab === 'liked') {
      rows = await db.query(
        `SELECT ${P} FROM votes v JOIN posts p ON p.id = v.target_id
         WHERE v.user_id = ? AND v.target_type = 'post' AND v.value > 0 AND p.status = 'visible' AND ${f.sql}
         ORDER BY v.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        [uid, ...f.params, limit, offset]
      );
    } else {
      rows = await db.query(
        `SELECT ${P} FROM bookmarks b JOIN posts p ON p.id = b.post_id
         WHERE b.user_id = ? AND p.status = 'visible' AND ${f.sql}
         ORDER BY b.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        [uid, ...f.params, limit, offset]
      );
    }
    const hasNext = rows.length > ACTIVITY_PAGE;
    rows = rows.slice(0, ACTIVITY_PAGE);
    if (tab !== 'comments') await withReadFlags(uid, rows);
    res.render('me-activity', {
      title: '활동내역',
      nav: 'me',
      tab,
      tabs: ACTIVITY_TABS,
      counts: await activityCounts(req.user),
      rows,
      page,
      hasNext,
    });
  } catch (err) {
    next(err);
  }
});

// ── 정보 수정: 비밀번호 바꾸기 / 휴대폰 번호 바꾸기 ─────────────────────
const editLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });

async function renderEdit(req, res, status, extra = {}) {
  const account = await db.one('SELECT phone FROM users WHERE id = ?', [req.user.id]);
  res.status(status).render('me-edit', {
    title: '정보 수정',
    nav: 'me',
    phone: maskPhone(account.phone),
    pwError: null,
    phoneError: null,
    newPhone: '',
    ...extra,
  });
}

router.get('/me/edit', requireLogin, async (req, res, next) => {
  try {
    await renderEdit(req, res, 200);
  } catch (err) {
    next(err);
  }
});

router.post('/me/password', requireLogin, editLimiter, async (req, res, next) => {
  try {
    const fail = (msg) => renderEdit(req, res, 400, { pwError: msg });
    const user = await db.one('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const current = String(req.body.current || '');
    const password = String(req.body.password || '');
    // 비밀번호 없이 만든 예전 계정은 지금 비밀번호 없이 새로 정함
    if (user.password_hash && !(await verifyPassword(current, user.password_hash))) return fail('지금 비밀번호가 맞지 않아요.');
    const ruleError = checkPasswordRule(password);
    if (ruleError) return fail(ruleError);
    if (password !== String(req.body.password2 || '')) return fail('새 비밀번호 확인이 일치하지 않아요.');
    if (user.password_hash && current === password) return fail('지금과 다른 비밀번호로 정해주세요.');
    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(password), req.user.id]);
    // 다른 기기에 남아 있는 로그인은 끊음 (지금 기기만 유지)
    await db.query('DELETE FROM sessions WHERE session_id <> ? AND data REGEXP ?', [req.sessionID, `"userId":${Number(req.user.id)}[,}]`]);
    req.session.meNotice = '비밀번호를 바꿨어요. 다른 기기에서는 로그아웃됐어요.';
    res.redirect('/me');
  } catch (err) {
    next(err);
  }
});

router.post('/me/phone', requireLogin, editLimiter, async (req, res, next) => {
  const newPhone = String(req.body.phone || '').slice(0, 20);
  const fail = (msg) => renderEdit(req, res, 400, { phoneError: msg, newPhone });
  // KCP 본인확인을 쓰면 번호 변경은 /kcp/start?purpose=phone 으로만
  if (require('../services/kcp').isReady()) return fail('새 번호로 휴대폰 본인확인을 해주세요.').catch(next);
  try {
    const phone = normalizePhone(newPhone);
    if (!phone) return fail('휴대폰 번호를 정확히 입력해주세요.');
    const user = await db.one('SELECT phone, password_hash FROM users WHERE id = ?', [req.user.id]);
    if (user.phone === phone) return fail('지금 쓰는 번호와 같아요.');
    if (user.password_hash && !(await verifyPassword(String(req.body.current || ''), user.password_hash))) return fail('지금 비밀번호가 맞지 않아요.');
    const phoneHash = hashPhone(phone);
    if (await db.one('SELECT id FROM users WHERE phone_hash = ? AND id <> ?', [phoneHash, req.user.id])) return fail('이미 다른 계정에 등록된 번호예요.');
    if (!config.skipPhoneAuth) {
      const codeError = await checkCode(phoneHash, String(req.body.code || '').trim());
      if (codeError) return fail(codeError);
    }
    await db.query('UPDATE users SET phone_hash = ?, phone = ? WHERE id = ?', [phoneHash, phone, req.user.id]);
    req.session.meNotice = '휴대폰 번호를 바꿨어요. 다음 로그인부터 새 번호로 들어오세요.';
    res.redirect('/me');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return fail('이미 다른 계정에 등록된 번호예요.').catch(next);
    next(err);
  }
});

// ── 추천인 코드 나중에 등록 (가입할 때 안 넣은 회원) ──────────────
router.post('/me/referral', requireLogin, async (req, res, next) => {
  try {
    if (req.user.referrer_code) return res.redirect('/me');
    const referral = await resolveReferral(req.body.referral);
    if (!referral || referral.referrerId === req.user.id) {
      req.session.referralError = '없는 추천인 코드예요. 다시 확인해주세요.';
      return res.redirect('/me#referral');
    }
    await db.query('UPDATE users SET referrer_code = ?, referrer_id = ? WHERE id = ? AND referrer_code IS NULL', [
      referral.code, referral.referrerId, req.user.id,
    ]);
    res.redirect('/me#referral');
  } catch (err) {
    next(err);
  }
});

// ── 검색: 위쪽 검색 버튼이 지금 있는 메뉴를 in 으로 넘김 (partials/head.ejs) ─────────────
//   all(홈): 가게 + 글 + 광고 / live(실시간강남): 가게 이름 / forest(숲): 글 제목·내용 / ads(광고): 광고 제목·내용
const SEARCH_SCOPES = {
  all: { label: '전체', back: '/', placeholder: '가게, 글, 광고 검색' },
  live: { label: '실시간강남', back: '/live', placeholder: '가게 이름, 업종, 동, 주소로 검색' },
  forest: { label: '숲', back: '/forest', placeholder: '글 제목, 내용, 게시판으로 검색' },
  ads: { label: '광고', back: '/ads', placeholder: '광고 제목, 내용, 업체명, 지역으로 검색' },
};
const SEARCH_MAX = 50; // 한 종류당 최대
const SEARCH_PREVIEW = 5; // 전체 검색에서 종류마다 먼저 보여 줄 수

// 가게·글·광고 찾기: 찾는 칸과 낱말 나누기는 services/search.js (각 화면의 검색바와 같은 규칙)
async function searchStores(words, limit) {
  const all = await storesDb.listStores().catch((e) => {
    console.error('[챗봇 DB] 검색 중 가게 목록을 못 읽었어요:', e.code || e.message);
    return [];
  });
  const hits = all.filter((s) => search.storeMatches(s, words));
  return { items: hits.slice(0, limit), total: hits.length, colorOf: catColorOf(categoriesOf(all)) };
}

// 글: 볼 수 없는 성별 게시판 제외
async function searchPosts(user, words, limit) {
  const f = boardFilter(user);
  const w = search.postWhere(words);
  return db.query(
    `SELECT ${CARD_COLUMNS} FROM posts
     WHERE status = 'visible' AND ${f.sql} AND ${w.sql}
     ORDER BY id DESC LIMIT ?`,
    [...f.params, ...w.params, limit]
  );
}

// 광고: 게시 중인 광고만
async function searchAds(words, limit) {
  const w = search.adWhere(words);
  return db.query(
    `SELECT ads.id, kind, category, business_name, title, store_name, store_hours, address, dong, contact_name, cover_image, view_count,
            EXISTS (SELECT 1 FROM ad_files f WHERE f.ad_id = ads.id AND f.kind = 'license') AS has_license,
            employment_type, job_role, pay_type, pay_amount, work_hours
     FROM ads
     WHERE status = 'approved' AND ${w.sql}
     ORDER BY approved_at DESC, id DESC LIMIT ?`,
    [...w.params, limit]
  );
}


router.get('/search', async (req, res, next) => {
  try {
    const q = search.queryOf(req.query.q);
    const scope = SEARCH_SCOPES[req.query.in] ? req.query.in : 'all';
    const want = (k) => scope === 'all' || scope === k;
    // 전체 검색은 종류마다 몇 개만 (하나 더 읽어서 '더 보기'를 띄울지 판단)
    const limit = scope === 'all' ? SEARCH_PREVIEW + 1 : SEARCH_MAX + 1;
    let stores = { items: [], total: 0, colorOf: () => 'none' };
    let posts = [];
    let adList = [];
    if (q) {
      const words = search.wordsOf(q);
      [stores, posts, adList] = await Promise.all([
        want('live') ? searchStores(words, limit) : stores,
        want('forest') ? searchPosts(req.user, words, limit) : posts,
        want('ads') ? searchAds(words, limit) : adList,
      ]);
      await withReadFlags(req.user && req.user.id, posts);
    }
    const shown = scope === 'all' ? SEARCH_PREVIEW : SEARCH_MAX;
    const result = (items, total) => ({ items: items.slice(0, shown), more: (total ?? items.length) > shown });
    const payTypes = config.ads.payTypes;
    res.render('search', {
      title: q ? `"${q}" 검색` : '검색',
      q,
      favs: await favoriteIds(req.user && req.user.id),
      searchIn: scope, // ejs 에서 scope 는 예약어라 이름을 바꿔 넘김
      // 검색 화면에서는 검색바가 늘 열려 있음
      searchBar: { ...search.bar('/search', q, SEARCH_SCOPES[scope].placeholder, { in: scope === 'all' ? null : scope }), open: true },
      // 아래 메뉴 바: 검색을 시작한 메뉴에 불 (전체 검색은 홈)
      nav: scope === 'all' ? 'home' : scope,
      scopes: SEARCH_SCOPES,
      stores: result(stores.items, stores.total),
      storeTotal: stores.total,
      posts: result(posts),
      ads: result(adList),
      // 카드 partial 에 필요한 것
      colorOf: stores.colorOf,
      NONE,
      coverUrl: adsSvc.coverUrl,
      dongOf: adsSvc.dongOf,
      catName: (k) => (adsSvc.CATEGORY.get(k) || {}).name || '기타',
      empTypes: config.ads.employmentTypes,
      payText: (a) => (a.pay_type ? `${payTypes[a.pay_type]} ${Number(a.pay_amount).toLocaleString('ko-KR')}원` : ''),
    });
  } catch (err) {
    next(err);
  }
});

// ── 알림: 댓글 · 답글 · 문의 답변 · 광고 (services/notify) ──────────
// 알림은 눌러서 열거나 '모두 읽음'을 눌러야 읽음 처리
router.get('/notifications', requireLogin, async (req, res, next) => {
  try {
    const type = notify.TYPES[req.query.type] ? req.query.type : '';
    const { items, unread } = await notify.list(req.user.id, type);
    const unreadAll = Object.values(unread).reduce((a, b) => a + b, 0);
    res.render('notifications', { title: '알림', items, type, types: notify.TYPES, unread, unreadAll, done: req.query.done === '1' });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', requireLogin, async (req, res, next) => {
  try {
    const type = notify.TYPES[req.body.type] ? req.body.type : '';
    await notify.markAllRead(req.user.id, type);
    res.redirect('/notifications?' + (type ? `type=${type}&` : '') + 'done=1');
  } catch (err) {
    next(err);
  }
});

// 알림 하나 열기: 읽음 처리 후 해당 화면으로
router.get('/notifications/:id', requireLogin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const to = Number.isInteger(id) && id > 0 ? await notify.open(req.user.id, id) : null;
    res.redirect(to || '/notifications');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
