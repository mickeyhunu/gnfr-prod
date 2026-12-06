// 가계부: 날짜별 수입·지출 항목 금액 + 진행한 방 기록 (본인만 봄)
//   날짜는 한국 시간 기준 'YYYY-MM-DD' 글자로 다룸 (DB 는 DATE)
const db = require('../db');

const DEFAULT_LABELS = { in: ['티씨', '팁'], out: ['샵', '콜'] };
// 회원 성별(users.gender)에 따른 기본 항목. 직접 저장한 항목이 있으면 그걸 쓴다.
const DEFAULT_LABELS_BY_GENDER = {
  M: { in: ['와리', '찡', '팁'], out: ['콜'] },
  F: { in: ['티씨', '팁'], out: ['콜', '샵'] },
};

function defaultLabelsFor(gender) {
  return DEFAULT_LABELS_BY_GENDER[gender] || DEFAULT_LABELS;
}
const SHOW_KEYS = ['in', 'out', 'net']; // 달력 칸에 보일 수 있는 항목: 수입·지출·순수익 (예전에 저장된 'cnt' 는 무시)
const DEFAULT_SHOW = ['in', 'out', 'net'];
const LABEL_MAX = 20;
const LABELS_MAX = 12; // 기본 항목 개수 한도 (한쪽당)
const ITEMS_MAX = 30; // 하루 한쪽 항목 개수 한도
const AMOUNT_MAX = 999999999;
const MEMO_MAX = 2000; // 하루 메모 글자 수 한도
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

// ── 날짜 ───────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function todayKst(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  return ymd(k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate());
}

// 'YYYY-MM-DD' → { y, m, d } (없는 날짜면 null)
function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

// 'YYYY-MM' → { y, m } (없으면 null)
function parseMonth(s) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 ? { y, m: mo } : null;
}

const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekdayOf = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
// 날짜에 n일 더하기
function addDays(day, n) {
  const p = parseDay(day);
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function addMonths(y, m, n) {
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1 };
}
const monthKey = (y, m) => `${y}-${pad(m)}`;
// '12월 31일 (목)'
function dayTitle(day) {
  const p = parseDay(day);
  return `${p.m}월 ${p.d}일 (${WEEK[weekdayOf(p.y, p.m, p.d)]})`;
}

// ── 금액 ───────────────────────────────────────────────
// '1,234,000' / '12000원' → 숫자 (0 ~ AMOUNT_MAX), 아니면 0
function toAmount(v) {
  const n = Number(String(v == null ? '' : v).replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 0), AMOUNT_MAX) : 0;
}
const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
// 달력 칸용 짧은 금액: 12,000 → 1.2만 / 1,250,000 → 125만 / 9,000 → 9천 / 300 → 300
function shortWon(n) {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 10000) {
    const man = a / 10000;
    return sign + (man >= 100 ? Math.round(man) : Math.round(man * 10) / 10) + '만';
  }
  if (a >= 1000) return sign + Math.round(a / 100) / 10 + '천';
  return sign + a;
}

// 항목 이름 정리: 앞뒤 공백 빼고 20자까지
const cleanLabel = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);
function cleanLabels(list, max) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach((v) => {
    const l = cleanLabel(v);
    if (l && !out.includes(l) && out.length < max) out.push(l);
  });
  return out;
}

// ── 설정 ───────────────────────────────────────────────
function parseLabels(json, fallback) {
  if (json == null) return fallback.slice();
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? cleanLabels(v, LABELS_MAX) : fallback.slice();
  } catch (e) {
    return fallback.slice();
  }
}

async function getSettings(userId, gender) {
  const defaults = defaultLabelsFor(gender);
  const row = await db.one('SELECT income_labels, expense_labels, cal_show FROM ledger_settings WHERE user_id = ?', [userId]);
  const show = row && row.cal_show != null ? row.cal_show.split(',').filter((k) => SHOW_KEYS.includes(k)) : DEFAULT_SHOW.slice();
  return {
    labels: {
      in: parseLabels(row && row.income_labels, defaults.in),
      out: parseLabels(row && row.expense_labels, defaults.out),
    },
    show,
  };
}

async function saveLabels(userId, kind, labels) {
  const col = kind === 'in' ? 'income_labels' : 'expense_labels';
  const json = JSON.stringify(cleanLabels(labels, LABELS_MAX));
  await db.query(`INSERT INTO ledger_settings (user_id, ${col}) VALUES (?, ?) ON DUPLICATE KEY UPDATE ${col} = VALUES(${col})`, [userId, json]);
}

async function saveShow(userId, show) {
  const v = SHOW_KEYS.filter((k) => (Array.isArray(show) ? show : []).includes(k)).join(',');
  await db.query('INSERT INTO ledger_settings (user_id, cal_show) VALUES (?, ?) ON DUPLICATE KEY UPDATE cal_show = VALUES(cal_show)', [userId, v]);
}

// ── 합계 ───────────────────────────────────────────────
const emptyTotal = () => ({ cnt: 0, in: 0, out: 0, net: 0 });
function addTo(t, x) {
  t.cnt += x.cnt;
  t.in += x.in;
  t.out += x.out;
  t.net = t.in - t.out;
  return t;
}

// from ~ to (둘 다 포함) 날짜별 합계 → Map('YYYY-MM-DD' → { cnt, in, out, net })
async function dailyTotals(userId, from, to) {
  const [money, rooms] = await Promise.all([
    db.query(
      `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d, kind, SUM(amount) AS total
       FROM ledger_entries WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY day, kind`,
      [userId, from, to]
    ),
    db.query(
      `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d, COUNT(*) AS n
       FROM ledger_rooms WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY day`,
      [userId, from, to]
    ),
  ]);
  const map = new Map();
  const at = (d) => map.get(d) || map.set(d, emptyTotal()).get(d);
  money.forEach((r) => (at(r.d)[r.kind] = Number(r.total)));
  rooms.forEach((r) => (at(r.d).cnt = Number(r.n)));
  map.forEach((t) => (t.net = t.in - t.out));
  return map;
}

function sumOf(map) {
  const t = emptyTotal();
  map.forEach((x) => addTo(t, x));
  return t;
}

// 마이페이지 가계부 미리보기: 이번 달(한국 시간) 합계
async function monthPreview(userId) {
  const t = parseDay(todayKst());
  const totals = await dailyTotals(userId, ymd(t.y, t.m, 1), ymd(t.y, t.m, daysIn(t.y, t.m)));
  return { m: t.m, total: sumOf(totals) };
}

// ── 하루 ───────────────────────────────────────────────
// 그날 보일 항목: 기본 항목(설정 순서) + 그날만 쓴 항목(저장 순서). 금액은 저장된 값
async function getDay(userId, day, settings) {
  const [entries, rooms, memoRow] = await Promise.all([
    db.query('SELECT kind, label, amount FROM ledger_entries WHERE user_id = ? AND day = ? ORDER BY sort, label', [userId, day]),
    db.query('SELECT id, room_no, account, memo FROM ledger_rooms WHERE user_id = ? AND day = ? ORDER BY id', [userId, day]),
    db.one('SELECT body FROM ledger_memos WHERE user_id = ? AND day = ?', [userId, day]),
  ]);
  const items = {};
  ['in', 'out'].forEach((kind) => {
    const saved = entries.filter((e) => e.kind === kind);
    const amountOf = new Map(saved.map((e) => [e.label, Number(e.amount)]));
    const base = settings.labels[kind].map((label) => ({ label, amount: amountOf.get(label) || 0, extra: false }));
    const extra = saved.filter((e) => !settings.labels[kind].includes(e.label)).map((e) => ({ label: e.label, amount: Number(e.amount), extra: true }));
    items[kind] = base.concat(extra);
  });
  const total = emptyTotal();
  total.in = items.in.reduce((s, x) => s + x.amount, 0);
  total.out = items.out.reduce((s, x) => s + x.amount, 0);
  total.net = total.in - total.out;
  total.cnt = rooms.length;
  return { items, rooms, total, memo: memoRow ? memoRow.body : '' };
}

// 그날 수입·지출 통째로 저장: items = { in: [{label, amount}], out: [...] }. 0원 항목은 지움
async function saveDay(userId, day, items) {
  const rows = [];
  ['in', 'out'].forEach((kind) => {
    const seen = new Set();
    (Array.isArray(items && items[kind]) ? items[kind] : []).slice(0, ITEMS_MAX).forEach((it, i) => {
      const label = cleanLabel(it && it.label);
      const amount = toAmount(it && it.amount);
      if (!label || seen.has(label)) return;
      seen.add(label);
      if (amount > 0) rows.push([userId, day, kind, label, amount, i]);
    });
  });
  await db.tx(async (conn) => {
    await conn.query('DELETE FROM ledger_entries WHERE user_id = ? AND day = ?', [userId, day]);
    if (rows.length) await conn.query('INSERT INTO ledger_entries (user_id, day, kind, label, amount, sort) VALUES ?', [rows]);
  });
}

// ── 메모 ───────────────────────────────────────────────
// 그날 메모 저장 (줄바꿈 유지, 앞뒤 공백 정리, MEMO_MAX 자까지). 비우면 지움
async function saveMemo(userId, day, body) {
  const text = String(body == null ? '' : body).replace(/\r\n?/g, '\n').trim().slice(0, MEMO_MAX);
  if (!text) {
    await db.query('DELETE FROM ledger_memos WHERE user_id = ? AND day = ?', [userId, day]);
    return;
  }
  await db.query('INSERT INTO ledger_memos (user_id, day, body) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE body = VALUES(body)', [userId, day, text]);
}

const likeOf = (q) => '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';

// 메모 검색 (모든 날짜, 최근 날짜부터)
async function searchMemos(userId, q, limit = 100) {
  return db.query(
    `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d, body FROM ledger_memos
     WHERE user_id = ? AND body LIKE ? ORDER BY day DESC LIMIT ?`,
    [userId, likeOf(q), limit]
  );
}

// ── 진행한 방 ───────────────────────────────────────────
const clip = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

async function addRoom(userId, day, { roomNo, account, memo }) {
  const r = clip(roomNo, 20);
  if (!r) return false;
  await db.query('INSERT INTO ledger_rooms (user_id, day, room_no, account, memo) VALUES (?, ?, ?, ?, ?)', [
    userId,
    day,
    r,
    clip(account, 30) || null,
    clip(memo, 200) || null,
  ]);
  return true;
}

async function deleteRoom(userId, id) {
  await db.query('DELETE FROM ledger_rooms WHERE id = ? AND user_id = ?', [id, userId]);
}

// 방번호·구좌·메모 검색 (모든 날짜, 최근 날짜부터)
async function searchRooms(userId, q, limit = 100) {
  const like = likeOf(q);
  return db.query(
    `SELECT id, DATE_FORMAT(day, '%Y-%m-%d') AS d, room_no, account, memo FROM ledger_rooms
     WHERE user_id = ? AND (room_no LIKE ? OR account LIKE ? OR memo LIKE ?)
     ORDER BY day DESC, id DESC LIMIT ?`,
    [userId, like, like, like, limit]
  );
}

module.exports = {
  DEFAULT_LABELS,
  DEFAULT_LABELS_BY_GENDER,
  defaultLabelsFor,
  SHOW_KEYS,
  LABEL_MAX,
  LABELS_MAX,
  ITEMS_MAX,
  MEMO_MAX,
  WEEK,
  pad,
  ymd,
  todayKst,
  parseDay,
  parseMonth,
  daysIn,
  weekdayOf,
  addDays,
  addMonths,
  monthKey,
  dayTitle,
  won,
  shortWon,
  emptyTotal,
  addTo,
  getSettings,
  saveLabels,
  saveShow,
  dailyTotals,
  sumOf,
  monthPreview,
  getDay,
  saveDay,
  saveMemo,
  searchMemos,
  addRoom,
  deleteRoom,
  searchRooms,
};
