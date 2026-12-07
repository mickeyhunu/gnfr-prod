// 가계부 (마이페이지 → 가계부). 본인 기록만 보고 씀 (services/ledger.js)
//   /ledger              캘린더 (m=YYYY-MM 달, q=진행한 방 검색)
//   /ledger/day/:day     그날 수입기록부 / 메모 (tab=memo). 여성 회원은 메모 탭에 진행한 방 기록도 같이
//   /ledger/stats        일일·주별·월별 합계 (p=day|week|month)
const express = require('express');
const rateLimit = require('express-rate-limit');
const { requireLogin } = require('../middleware/auth');
const L = require('../services/ledger');

const router = express.Router();
router.use('/ledger', requireLogin);

const writeLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
const SEARCH_MAX = 30;
// 진행한 방 기록은 여성 회원만 (메모 탭 안에 같이 보임. 나중에 나올 기능과 이어 쓸 기록)
const roomsOn = (user) => user && user.gender === 'F';

const STATS_TABS = [
  ['day', '일일'],
  ['week', '주별'],
  ['month', '월별'],
];

// 아이콘 (lucide)
const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  left: svg(20, '<path d="m15 18-6-6 6-6"/>'),
  right: svg(20, '<path d="m9 18 6-6-6-6"/>'),
  search: svg(16, '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>'),
  sliders: svg(17, '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>'),
  plus: svg(15, '<path d="M5 12h14"/><path d="M12 5v14"/>'),
  settings: svg(15, '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>'),
  x: svg(15, '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

// 공통 화면 값
const base = (extra) => ({ title: '가계부', nav: 'me', icon: ICON, won: L.won, shortWon: L.shortWon, ...extra });

// 달 고르기: ?m=YYYY-MM, 없으면 오늘이 있는 달
function monthOf(req) {
  const t = L.parseDay(L.todayKst());
  return L.parseMonth(req.query.m) || { y: t.y, m: t.m };
}

// 검색 결과에 보일 메모 한 줄: 찾은 글자 앞뒤로 조금 (한 줄로 펴서)
function snippetOf(body, q) {
  const text = String(body).replace(/s+/g, ' ').trim();
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  const from = Math.max(0, at - 20);
  return (from > 0 ? '…' : '') + text.slice(from, from + 80) + (from + 80 < text.length ? '…' : '');
}

// ── 캘린더 ─────────────────────────────────────────────
router.get('/ledger', async (req, res, next) => {
  try {
    const { y, m } = monthOf(req);
    const today = L.todayKst();
    const q = String(req.query.q || '').trim().slice(0, SEARCH_MAX);
    const settings = await L.getSettings(req.user.id, req.user.gender);

    // 달력: 그 달 1일이 있는 주의 일요일 ~ 마지막 날이 있는 주의 토요일
    const first = L.ymd(y, m, 1);
    const last = L.ymd(y, m, L.daysIn(y, m));
    const start = L.addDays(first, -L.weekdayOf(y, m, 1));
    const end = L.addDays(last, 6 - L.weekdayOf(y, m, L.daysIn(y, m)));
    const withRooms = roomsOn(req.user);
    const [totals, memoHits, roomHits] = await Promise.all([
      L.dailyTotals(req.user.id, first, last),
      q ? L.searchMemos(req.user.id, q) : null,
      q && withRooms ? L.searchRooms(req.user.id, q) : null,
    ]);

    const weeks = [];
    for (let day = start; day <= end; day = L.addDays(day, 1)) {
      const p = L.parseDay(day);
      const wd = L.weekdayOf(p.y, p.m, p.d);
      if (wd === 0) weeks.push([]);
      const inMonth = p.m === m;
      weeks[weeks.length - 1].push({ day, d: p.d, wd, inMonth, today: day === today, total: inMonth ? totals.get(day) || null : null });
    }

    const prev = L.addMonths(y, m, -1);
    const next = L.addMonths(y, m, 1);
    res.render('ledger', base({
      y,
      m,
      weeks,
      week: L.WEEK,
      sum: L.sumOf(totals),
      show: settings.show,
      showKeys: L.SHOW_KEYS,
      prevHref: `/ledger?m=${L.monthKey(prev.y, prev.m)}`,
      nextHref: `/ledger?m=${L.monthKey(next.y, next.m)}`,
      monthParam: L.monthKey(y, m),
      q,
      withRooms,
      memoHits: memoHits && memoHits.map((h) => ({ ...h, title: L.dayTitle(h.d), snippet: snippetOf(h.body, q) })),
      roomHits: roomHits && roomHits.map((h) => ({ ...h, title: L.dayTitle(h.d) })),
      searchMax: SEARCH_MAX,
    }));
  } catch (err) {
    next(err);
  }
});

// 달력 칸에 보일 항목 저장 (JSON { show: ['in','out','net'] })
router.post('/ledger/settings/show', writeLimiter, async (req, res, next) => {
  try {
    await L.saveShow(req.user.id, req.body && req.body.show);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 수입·지출 기본 항목 저장 (JSON { kind: 'in'|'out', labels: [...] })
router.post('/ledger/settings/labels', writeLimiter, async (req, res, next) => {
  try {
    const kind = req.body && req.body.kind;
    if (kind !== 'in' && kind !== 'out') return res.status(400).json({ ok: false, message: '잘못된 요청이에요.' });
    await L.saveLabels(req.user.id, kind, req.body.labels);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ── 하루 ───────────────────────────────────────────────
// 어디서 왔는지: 일일·주별 표에서 날짜를 누르면 ?from=day|week&m=YYYY-MM 이 붙음 → 뒤로(‹) 누르면 그 표로
//   (값은 정해진 것만 받아서 주소로 만듦). 탭 바꾸기·방 추가/지우기 후에도 이어 붙임
function fromOf(src) {
  const from = src && (src.from === 'day' || src.from === 'week') ? src.from : null;
  const m = from && L.parseMonth(src.m) ? src.m : null;
  return from && m ? { from, m, qs: `from=${from}&m=${m}` } : null;
}

function dayParam(req, res) {
  const day = req.params.day;
  if (L.parseDay(day)) return day;
  res.status(404).render('error', { title: '페이지 없음', message: '없는 날짜예요.' });
  return null;
}

router.get('/ledger/day/:day', async (req, res, next) => {
  try {
    const day = dayParam(req, res);
    if (!day) return;
    const settings = await L.getSettings(req.user.id, req.user.gender);
    const data = await L.getDay(req.user.id, day, settings);
    const p = L.parseDay(day);
    const back = fromOf(req.query);
    res.render('ledger-day', base({
      day,
      dayTitle: L.dayTitle(day),
      tab: req.query.tab === 'memo' || req.query.tab === 'rooms' ? 'memo' : 'money', // rooms: 예전 주소
      backHref: back ? `/ledger/stats?p=${back.from}&m=${back.m}` : `/ledger?m=${L.monthKey(p.y, p.m)}`,
      backLabel: back ? `${back.from === 'day' ? '일일' : '주별'}로 돌아가기` : '캘린더로 돌아가기',
      back,
      items: data.items,
      memo: data.memo,
      memoMax: L.MEMO_MAX,
      withRooms: roomsOn(req.user),
      rooms: data.rooms,
      total: data.total,
      labels: settings.labels,
      labelMax: L.LABEL_MAX,
      labelsMax: L.LABELS_MAX,
      itemsMax: L.ITEMS_MAX,
      roomError: req.session.ledgerRoomError || null,
      roomAdded: req.query.added === '1', // 방을 막 추가했으면 방번호 칸에 바로 커서 (이어서 적기)
    }));
    delete req.session.ledgerRoomError;
  } catch (err) {
    next(err);
  }
});

// 그날 수입·지출 저장 (JSON { items: { in: [{label, amount}], out: [...] } })
router.post('/ledger/day/:day', writeLimiter, async (req, res, next) => {
  try {
    const day = req.params.day;
    if (!L.parseDay(day)) return res.status(400).json({ ok: false, message: '없는 날짜예요.' });
    await L.saveDay(req.user.id, day, req.body && req.body.items);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 그날 메모 저장 (JSON { body })
router.post('/ledger/day/:day/memo', writeLimiter, async (req, res, next) => {
  try {
    const day = req.params.day;
    if (!L.parseDay(day)) return res.status(400).json({ ok: false, message: '없는 날짜예요.' });
    await L.saveMemo(req.user.id, day, req.body && req.body.body);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 진행한 방 추가 (폼, 여성 회원만)
router.post('/ledger/day/:day/rooms', writeLimiter, async (req, res, next) => {
  try {
    const day = dayParam(req, res);
    if (!day) return;
    if (!roomsOn(req.user)) return res.redirect(`/ledger/day/${day}?tab=memo`);
    const ok = await L.addRoom(req.user.id, day, { roomNo: req.body.room_no, account: req.body.account, memo: req.body.memo });
    if (!ok) req.session.ledgerRoomError = '방번호를 적어주세요.';
    const back = fromOf(req.body);
    res.redirect(`/ledger/day/${day}?tab=memo${ok ? '&added=1' : ''}${back ? '&' + back.qs : ''}`);
  } catch (err) {
    next(err);
  }
});

// 진행한 방 지우기 (폼)
router.post('/ledger/rooms/:id/delete', writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (Number.isInteger(id) && id > 0) await L.deleteRoom(req.user.id, id);
    const day = L.parseDay(req.body.day) ? req.body.day : null;
    const back = fromOf(req.body);
    res.redirect(day ? `/ledger/day/${day}?tab=memo${back ? '&' + back.qs : ''}` : '/ledger');
  } catch (err) {
    next(err);
  }
});

// ── 일일·주별·월별 ─────────────────────────────────────
router.get('/ledger/stats', async (req, res, next) => {
  try {
    const p = STATS_TABS.some(([k]) => k === req.query.p) ? req.query.p : 'day';
    const t = L.parseDay(L.todayKst());
    let rows = [];
    let sum;
    let label;
    let prevHref;
    let nextHref;
    let pick; // 가운데 제목 누르면 뜨는 달·해 고르기 (public/js/ledger.js)

    if (p === 'month') {
      // 한 해의 1 ~ 12월
      const y = /^\d{4}$/.test(req.query.y || '') && Number(req.query.y) >= 2000 && Number(req.query.y) <= 2100 ? Number(req.query.y) : t.y;
      const totals = await L.dailyTotals(req.user.id, L.ymd(y, 1, 1), L.ymd(y, 12, 31));
      for (let m = 1; m <= 12; m++) {
        const tot = L.emptyTotal();
        totals.forEach((x, d) => Number(d.slice(5, 7)) === m && L.addTo(tot, x));
        rows.push({ label: `${m}월`, href: `/ledger?m=${L.monthKey(y, m)}`, total: tot, now: y === t.y && m === t.m });
      }
      sum = L.sumOf(totals);
      label = `${y}년`;
      prevHref = `/ledger/stats?p=month&y=${y - 1}`;
      nextHref = `/ledger/stats?p=month&y=${y + 1}`;
      pick = { kind: 'year', y, m: t.m, href: '/ledger/stats?p=month&y=' };
    } else {
      const { y, m } = monthOf(req);
      const first = L.ymd(y, m, 1);
      const last = L.ymd(y, m, L.daysIn(y, m));
      const totals = await L.dailyTotals(req.user.id, first, last);
      const today = L.todayKst();
      if (p === 'day') {
        // 금액을 적은 날만, 최근 날부터
        rows = [...totals.entries()]
          .filter(([, tot]) => tot.in || tot.out)
          .sort((a, b) => (a[0] < b[0] ? 1 : -1))
          .map(([d, tot]) => ({ label: L.dayTitle(d), href: `/ledger/day/${d}?from=day&m=${L.monthKey(y, m)}`, total: tot, now: d === today }));
      } else {
        // 그 달 안의 주 (일 ~ 토). 첫 주·마지막 주는 그 달 날짜만
        let n = 1;
        for (let s = first; s <= last; n++) {
          const sp = L.parseDay(s);
          let e = L.addDays(s, 6 - L.weekdayOf(sp.y, sp.m, sp.d));
          if (e > last) e = last;
          const tot = L.emptyTotal();
          totals.forEach((x, d) => d >= s && d <= e && L.addTo(tot, x));
          const ep = L.parseDay(e);
          rows.push({ label: `${n}주차`, sub: `${sp.m}/${sp.d} ~ ${ep.m}/${ep.d}`, href: `/ledger/day/${s}?from=week&m=${L.monthKey(y, m)}`, total: tot, now: today >= s && today <= e });
          s = L.addDays(e, 1);
        }
      }
      sum = L.sumOf(totals);
      label = `${y}년 ${m}월`;
      const prev = L.addMonths(y, m, -1);
      const next = L.addMonths(y, m, 1);
      prevHref = `/ledger/stats?p=${p}&m=${L.monthKey(prev.y, prev.m)}`;
      nextHref = `/ledger/stats?p=${p}&m=${L.monthKey(next.y, next.m)}`;
      pick = { kind: 'month', y, m, href: `/ledger/stats?p=${p}&m=` };
    }

    res.render('ledger-stats', base({ p, tabs: STATS_TABS, rows, sum, label, prevHref, nextHref, pick }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
