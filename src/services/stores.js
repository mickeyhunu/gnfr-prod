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

async function countStores() {
  if (!isReady()) return 0;
  const [rows] = await getPool().query(`SELECT COUNT(*) AS n FROM INFO_STORE s WHERE ${WHERE}`, [REGION]);
  return Number(rows[0].n);
}

module.exports = { INFO_NONE, mapQueries, openNow, isReady, listStores, getStore, countStores };
