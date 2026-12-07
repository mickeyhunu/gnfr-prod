// 실시간강남 가게 목록: 챗봇 DB(chatBot_DB.INFO_STORE)에서 읽기만 함. 지역(location)이 '강남' 인 가게만
//   storeName(이름) storeOldName(이전 이름, 쉼표) industryCode(업종) roomCount(방 수)
//   storeAddress(지번) storeNewAddress(도로명) storeEmoji is24h openTime closeTime closedDays(휴무 요일)
//   화면에서 값이 없는 칸은 '정보 없음'
// 하이퍼블릭 가게는 주소 줄 대신 INFO_CHOICE(storeNo 로 이음)의 matchRoom(맞출방) matchPerson(맞출인원) wingRoom(날개방) 을 보여 줌
// 쩜오·텐카페·텐프로·일프로 가게는 주소 줄 대신 ENTRY_TODAY 의 storeNo 별 줄 수(한 줄 = 한 사람)를 '엔트리 n명' 으로 보여 줌 (0명이면 주소)
const mysql = require('mysql2/promise');
const config = require('../config');
const { dongOf } = require('./ads');

let pool = null;

function isReady() {
  return Boolean(config.chatbotDb.host && config.chatbotDb.user);
}

function getPool() {
  if (!pool) {
    const c = config.chatbotDb;
    pool = mysql.createPool({
      host: c.host,
      port: c.port,
      user: c.user,
      password: c.password,
      database: c.database,
      waitForConnections: true,
      connectionLimit: 5,
      charset: 'utf8mb4',
      connectTimeout: 10000,
      ...(/\.rds\.amazonaws\.com$/i.test(c.host) ? { ssl: 'Amazon RDS' } : {}),
    });
  }
  return pool;
}

// 실시간강남은 강남 가게만
const REGION = '강남';
const WHERE = "TRIM(s.location) = ? AND TRIM(COALESCE(s.storeName, '')) <> ''";
const FROM = `INFO_STORE s
  LEFT JOIN (SELECT storeNo AS choiceNo, matchRoom, matchPerson, wingRoom FROM INFO_CHOICE) c ON c.choiceNo = s.storeNo
  LEFT JOIN (SELECT storeNo AS entryNo, COUNT(*) AS entryCount FROM ENTRY_TODAY GROUP BY storeNo) e ON e.entryNo = s.storeNo`;
const MATCH_CATEGORY = '하이퍼블릭';
const ENTRY_CATEGORIES = new Set(['쩜오', '텐카페', '텐프로', '일프로']);
const INFO_NONE = '정보 없음';

const text = (v) => String(v == null ? '' : v).trim() || null;
const hm = (t) => (t ? String(t).slice(0, 5) : null); // TIME '20:00:00' → '20:00'

// 영업시간 글: '24시간' / '20:00 ~ 다음날 05:00' / '11:00 ~ 22:00' / 없으면 null
function hoursOf(row) {
  if (Number(row.is24h) === 1) return '24시간';
  const open = hm(row.openTime);
  const close = hm(row.closeTime);
  if (!open && !close) return null;
  if (!open || !close) return open ? `${open} 오픈` : `${close} 마감`;
  return close <= open ? `${open} ~ 다음날 ${close}` : `${open} ~ ${close}`;
}

// 지금 영업 중인지 (한국 시간 기준) → true / false / null(영업시간 정보 없음)
//   마감이 오픈보다 이르면 다음날 마감 (20:00 ~ 05:00 → 금 02:00 은 목요일 영업)
//   휴무 요일은 그 영업이 시작된 날 기준 (토 휴무면 토 20:00 ~ 일 05:00 이 쉼)
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const toMin = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
function openNow(row, closedDays, now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const day = kst.getUTCDay();
  const cur = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const closedOn = (d) => closedDays.includes(WEEK[(d + 7) % 7]);
  if (Number(row.is24h) === 1) return !closedOn(day);
  const open = toMin(row.openTime);
  const close = toMin(row.closeTime);
  if (open === null || close === null) return null;
  if (open === close) return !closedOn(day); // 같으면 하루 종일
  if (open < close) return cur >= open && cur < close && !closedOn(day);
  // 다음날 마감: 오늘 오픈 이후이거나, 어제 시작한 영업이 아직 안 끝남
  if (cur >= open) return !closedOn(day);
  if (cur < close) return !closedOn(day - 1);
  return false;
}

// 동 → 구. 지역(location)이 '강남' 이어도 잠원동·반포동처럼 서초구인 가게가 있어서,
// 지번 주소의 동으로 구를 정해 지도 검색어에 붙임 (신사동처럼 다른 구에도 있는 동 이름이 있어 구를 꼭 붙임)
const GU_DONGS = {
  강남구: ['역삼', '논현', '신사', '압구정', '청담', '삼성', '대치', '도곡', '개포', '일원', '수서', '세곡', '자곡', '율현', '포이'],
  서초구: ['서초', '잠원', '반포', '방배', '양재', '우면', '원지', '내곡', '염곡', '신원', '하동'],
  송파구: ['잠실', '신천', '송파', '석촌', '삼전', '가락', '문정', '장지', '방이', '오금', '거여', '마천', '풍납'],
};
const DONG_GU = new Map(Object.entries(GU_DONGS).flatMap(([gu, ds]) => ds.map((d) => [d, gu])));
function guOf(dong) {
  const m = String(dong || '').match(/^([가-힣]+?)\d*(?:동|가)$/); // '역삼1동' → '역삼'
  return m ? DONG_GU.get(m[1]) || null : null;
}

// 지도 검색어들: 지번 '서울 서초구 잠원동 18-1' → 도로명 '서울 서초구 강남대로 615' 순서로 시도
function mapQueries(address, newAddress, dong) {
  const gu = guOf(dong);
  const make = (a) => {
    if (!a) return null;
    if (/^서울/.test(a)) return a;
    if (/[가-힣]+구\s/.test(a)) return '서울 ' + a; // 주소에 이미 구가 있음
    return gu ? `서울 ${gu} ${a}` : '서울 ' + a;
  };
  return [make(address), make(newAddress)].filter(Boolean);
}

// 카드 한 줄: 하이퍼블릭이면 '맞출방 n방 · 맞출인원 n명 · 날개방 n개'(날개방은 0이 아닐 때만), 아니면 도로명/지번 주소
const num = (v) => {
  const n = Number(String(v == null ? '' : v).trim());
  return Number.isFinite(n) ? n : 0;
};
//   statsOf: [['맞출방', '4방'], ['맞출인원', '8명']] / [['엔트리', '12명']] 처럼 [이름, 값] 묶음 (화면에서 값만 굵게)
//   주소를 보여 줄 업종, 엔트리 0명, 하이퍼블릭인데 INFO_CHOICE 에 줄이 없으면 null
function statsOf(row, category) {
  if (ENTRY_CATEGORIES.has(category)) {
    const n = num(row.entryCount);
    return n > 0 ? [['엔트리', `${n}명`]] : null; // 0명(ENTRY_TODAY 에 줄 없음)이면 주소를 보여 줌
  }
  if (category !== MATCH_CATEGORY || row.choiceNo == null) return null;
  const parts = [['맞출방', `${num(row.matchRoom)}방`], ['맞출인원', `${num(row.matchPerson)}명`]];
  const wing = num(row.wingRoom);
  if (wing !== 0) parts.push(['날개방', `${wing}개`]);
  return parts;
}
function lineOf(stats, category, address, newAddress) {
  if (stats) return stats.map(([k, v]) => `${k} ${v}`).join(' · ');
  if (category === MATCH_CATEGORY) return null; // 하이퍼블릭인데 INFO_CHOICE 에 줄이 없으면 '정보 없음'
  return newAddress || address;
}

function toStore(row) {
  const address = text(row.storeAddress); // 지번 (예: 역삼동 604-11)
  const newAddress = text(row.storeNewAddress); // 도로명 (예: 테헤란로 111)
  const region = text(row.location) || REGION;
  const dong = dongOf(null, address) || dongOf(null, newAddress);
  const closed = text(row.closedDays); // SET 값은 '토,일' 처럼 옴
  const closedDays = closed ? closed.split(',').map((x) => x.trim()).filter(Boolean) : [];
  const rooms = row.roomCount == null ? null : Number(row.roomCount);
  const category = text(row.industryCode) || INFO_NONE;
  const stats = statsOf(row, category);
  return {
    id: Number(row.storeNo),
    name: text(row.storeName),
    oldNames: (text(row.storeOldName) || '').split(',').map((x) => x.trim()).filter(Boolean),
    category,
    region,
    dong,
    address,
    newAddress,
    stats, // 주소 대신 보일 [이름, 값] 묶음 (하이퍼블릭 맞출방·맞출인원·날개방, 쩜오·텐카페·텐프로·일프로 엔트리) 또는 null
    line: lineOf(stats, category, address, newAddress), // 카드의 주소 줄 글
    // INFO_CHOICE 의 지금 숫자 (초이스톡 마지막 글 아래에 붙임). 줄이 없으면 null
    choice: row.choiceNo == null ? null : { matchRoom: num(row.matchRoom), matchPerson: num(row.matchPerson), wingRoom: num(row.wingRoom) },
    roomCount: Number.isFinite(rooms) ? rooms : null,
    emoji: text(row.storeEmoji),
    is24h: Number(row.is24h) === 1,
    hours: hoursOf(row),
    closedDays,
    isOpen: openNow(row, closedDays), // true 영업 중 / false 영업 끝 / null 정보 없음
    mapQueries: mapQueries(address, newAddress, dong),
  };
}

async function listStores() {
  if (!isReady()) return [];
  const [rows] = await getPool().query(`SELECT s.*, c.*, e.* FROM ${FROM} WHERE ${WHERE} ORDER BY s.storeNo ASC`, [REGION]);
  return rows.map(toStore);
}

async function getStore(id) {
  if (!isReady() || !Number.isInteger(id) || id <= 0) return null;
  const [rows] = await getPool().query(`SELECT s.*, c.*, e.* FROM ${FROM} WHERE s.storeNo = ? AND ${WHERE} LIMIT 1`, [id, REGION]);
  return rows[0] ? toStore(rows[0]) : null;
}

// 초이스톡: 가게가 채팅방에 올린 초이스 글 기록 (LIVE_CHOICE_HISTORY, 오래된 것 → 최근 순)
//   기록이 없으면 INFO_CHOICE 의 마지막 글 하나. 시각은 DB 에 한국 시간 그대로 들어 있어 글자로 받음
//   → [{ id, msg, day: '2026-12-06', time: '오후 8:55' }]
const TALK_LIMIT = 150;
// 글마다 그 글을 올린 때의 빈방·웨이팅: LIVE_ROOM_HISTORY(30초마다 찍힘)에서 그 글 시각 직전 기록
//   글들의 시간 범위만 한 번에 읽어(+ 범위 바로 앞 기록 하나) 코드에서 짝지음 (글마다 DB 를 찾으면 느림)
//   room.ago: 가게가 빈방 현황을 올린 지 몇 분 지났는지 (그 글 시각 기준)
const AT = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d %H:%i:%s')`;
const wallMs = (s) => Date.parse(String(s).replace(' ', 'T') + 'Z'); // DB 의 한국 시각 글자 → 비교용 숫자
async function attachRooms(id, rows) {
  const ats = rows.map((r) => r.at).filter(Boolean).sort();
  if (!ats.length) return rows;
  const cols = `${AT('updatedAt')} AS at, roomInfo, waitInfo, ${AT('sourceUpdatedAt')} AS src`;
  const [snaps] = await getPool().query(
    `(SELECT ${cols} FROM LIVE_ROOM_HISTORY WHERE storeNo = ? AND updatedAt < ? ORDER BY updatedAt DESC LIMIT 1)
     UNION ALL
     (SELECT ${cols} FROM LIVE_ROOM_HISTORY WHERE storeNo = ? AND updatedAt >= ? AND updatedAt <= ? ORDER BY updatedAt)`,
    [id, ats[0], id, ats[0], ats[ats.length - 1]],
  );
  snaps.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
  const order = rows.map((r, i) => i).filter((i) => rows[i].at).sort((x, y) => (rows[x].at < rows[y].at ? -1 : rows[x].at > rows[y].at ? 1 : 0));
  let j = -1;
  for (const i of order) {
    while (j + 1 < snaps.length && snaps[j + 1].at <= rows[i].at) j++;
    const sn = snaps[j];
    if (!sn) continue;
    rows[i].roomInfo = sn.roomInfo;
    rows[i].waitInfo = sn.waitInfo;
    rows[i].roomAgo = sn.src ? Math.floor((wallMs(rows[i].at) - wallMs(sn.src)) / 60000) : null;
  }
  return rows;
}
const ampm = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(m).padStart(2, '0')}`;
};
async function choiceTalk(id, limit = TALK_LIMIT) {
  if (!isReady() || !Number.isInteger(id) || id <= 0) return [];
  const cols = "choiceMsg AS msg, matchRoom, matchPerson, wingRoom, DATE_FORMAT(createdAt, '%Y-%m-%d') AS day, DATE_FORMAT(createdAt, '%H:%i') AS hm";
  let [rows] = await getPool().query(
    `SELECT id, ${cols}, ${AT('createdAt')} AS at FROM LIVE_CHOICE_HISTORY WHERE storeNo = ? AND createdAt IS NOT NULL ORDER BY createdAt DESC, id DESC LIMIT ?`,
    [id, limit],
  );
  if (!rows.length) [rows] = await getPool().query(`SELECT storeNo AS id, ${cols} FROM INFO_CHOICE WHERE storeNo = ? AND createdAt IS NOT NULL`, [id]);
  else await attachRooms(id, rows).catch((e) => console.error('[챗봇 DB] 빈방 기록을 못 읽었어요:', e.code || e.message));
  return rows.reverse().map(toTalk).filter((r) => r.msg);
}
function toTalk(r) {
  return {
    id: Number(r.id),
    msg: String(r.msg || '').replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, ''),
    // 그 글을 올렸을 때의 맞출방·맞출인원·날개방 (예전 기록은 비어 있음 → null)
    choice: r.matchRoom == null ? null : { matchRoom: num(r.matchRoom), matchPerson: num(r.matchPerson), wingRoom: num(r.wingRoom) },
    // 그 글을 올렸을 때의 빈방(999 = 여유)·웨이팅, 빈방 현황이 올라온 지 몇 분 (기록이 없으면 null)
    room: r.roomInfo == null ? null : { empty: num(r.roomInfo), wait: num(r.waitInfo), ago: r.roomAgo == null ? null : Math.max(0, Number(r.roomAgo)) },
    day: r.day,
    time: ampm(r.hm),
  };
}

// 초이스톡 검색 (카톡 대화 검색처럼): 글 내용 키워드(q) + 기간(from~to, 'YYYY-MM-DD', 한국 날짜)
//   한 번에 글 SCAN_SIZE(500)개씩만 검사: before(그 id 미만, 없으면 가장 최근)부터 예전 쪽으로 500개를 보고 그중 맞는 글 id
//   글 자체는 화면에 있거나 talkRange 로 더 불러옴   (같은 가게 안에서 id 는 시간 순으로 커짐)
//   → { ids: [id, ...] (오래된 것 → 최근 순), next: 다음에 이어 검사할 before (끝까지 봤으면 null) }
const SCAN_SIZE = 500;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
async function searchTalk(id, { q = '', from = '', to = '', before = 0 } = {}) {
  if (!isReady() || !Number.isInteger(id) || id <= 0) return { ids: [], next: null };
  const where = ['storeNo = ?', 'createdAt IS NOT NULL'];
  const args = [id];
  if (DAY_RE.test(from)) { where.push('createdAt >= ?'); args.push(from + ' 00:00:00'); }
  if (DAY_RE.test(to)) { where.push('createdAt < DATE_ADD(?, INTERVAL 1 DAY)'); args.push(to); }
  if (Number.isInteger(before) && before > 0) { where.push('id < ?'); args.push(before); }
  // 띄어 쓴 낱말은 모두 들어 있는 글
  const words = String(q).trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const hit = words.length ? words.map(() => "choiceMsg LIKE ? ESCAPE '\\\\'").join(' AND ') : '1';
  const hitArgs = words.map((w) => '%' + w.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
  const [rows] = await getPool().query(
    `SELECT id, (${hit}) AS hit FROM LIVE_CHOICE_HISTORY WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`,
    [...hitArgs, ...args, SCAN_SIZE + 1],
  );
  const scanned = rows.slice(0, SCAN_SIZE);
  return {
    ids: scanned.filter((r) => Number(r.hit)).map((r) => Number(r.id)).reverse(),
    next: rows.length > SCAN_SIZE ? Number(scanned[scanned.length - 1].id) : null,
  };
}

// 초이스톡 이전 글 이어서 불러오기: fromId 이상 ~ beforeId 미만, beforeId 바로 앞부터 최대 limit(기본·최대 RANGE_LIMIT) 개
//   → { msgs: choiceTalk 와 같은 모양, more: fromId 까지 아직 남았으면 true (다시 부르면 이어짐) }
const RANGE_LIMIT = 500;
async function talkRange(id, fromId, beforeId, limit = RANGE_LIMIT) {
  limit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, RANGE_LIMIT) : RANGE_LIMIT;
  if (!isReady() || ![id, fromId, beforeId].every((n) => Number.isInteger(n) && n > 0)) return { msgs: [], more: false };
  let [rows] = await getPool().query(
    `SELECT id, choiceMsg AS msg, matchRoom, matchPerson, wingRoom, DATE_FORMAT(createdAt, '%Y-%m-%d') AS day, DATE_FORMAT(createdAt, '%H:%i') AS hm, ${AT('createdAt')} AS at
     FROM LIVE_CHOICE_HISTORY WHERE storeNo = ? AND createdAt IS NOT NULL AND id >= ? AND id < ? ORDER BY id DESC LIMIT ?`,
    [id, fromId, beforeId, limit + 1],
  );
  const more = rows.length > limit;
  rows = rows.slice(0, limit);
  await attachRooms(id, rows).catch((e) => console.error('[챗봇 DB] 빈방 기록을 못 읽었어요:', e.code || e.message));
  return { msgs: rows.reverse().map(toTalk).filter((r) => r.msg), more };
}

// 초이스톡 히스토리에 남아 있는 가장 예전 날짜 ('YYYY-MM-DD', 없으면 '')
//   오래된 히스토리는 DB 에서 주기적으로 지워지므로 검색 기간은 이 날짜부터 고를 수 있게 함
async function talkOldestDay(id) {
  if (!isReady() || !Number.isInteger(id) || id <= 0) return '';
  const [rows] = await getPool().query(
    `SELECT DATE_FORMAT(createdAt, '%Y-%m-%d') AS day FROM LIVE_CHOICE_HISTORY WHERE storeNo = ? AND createdAt IS NOT NULL ORDER BY id ASC LIMIT 1`,
    [id],
  );
  return rows.length ? rows[0].day : '';
}

async function countStores() {
  if (!isReady()) return 0;
  const [rows] = await getPool().query(`SELECT COUNT(*) AS n FROM INFO_STORE s WHERE ${WHERE}`, [REGION]);
  return Number(rows[0].n);
}

module.exports = { INFO_NONE, mapQueries, openNow, isReady, listStores, getStore, choiceTalk, searchTalk, talkRange, talkOldestDay, countStores };
