// 배너 광고: 회원이 /banners/new 에서 신청 → 운영자가 /admin/banners 에서 승인·고치기
//   자리: 홈·숲·실시간강남 목록·업체별(가게 화면)
//   진행 중(켜짐 + 시작 지남 + 끝 전)인 배너만 보이고, 하나도 없으면 그 자리는 화면에 안 나옴
//   이미지는 광고 이미지와 같은 곳(S3 ad-images/, 없으면 uploads/ad-images → /ad-img/)에 webp 로
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const storage = require('./storage');
const image = require('./image');

const PLACES = { home: '홈', forest: '숲', live: '실시간강남 (업종별)', store: '업체별 (가게 화면)' };
const NAME = /^[0-9a-f]{32}\.webp$/;
const IMAGE_DIR = path.join(__dirname, '..', '..', 'uploads', 'ad-images');

function imageUrl(name) {
  if (!NAME.test(name || '')) return '';
  return storage.isReady() ? storage.imageUrl(name) : `/ad-img/${name}`;
}

// 올린 파일 → webp 로 저장하고 파일 이름. 사진이 아니면 null
async function saveImage(buf) {
  const webp = buf && (await image.toWebp(buf));
  if (!webp) return null;
  const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
  if (storage.isReady()) {
    await storage.putImage(name, webp, 'image/webp');
  } else {
    await fs.promises.mkdir(IMAGE_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(IMAGE_DIR, name), webp, { flag: 'wx' });
  }
  return name;
}

async function removeImage(name) {
  if (!NAME.test(name || '')) return;
  if (storage.isReady()) {
    try {
      await storage.removeImage(name);
    } catch (e) {
      console.error('[배너 이미지] S3 삭제 실패:', name, e.message);
    }
  }
  await fs.promises.unlink(path.join(IMAGE_DIR, name)).catch(() => {});
}

// 링크: 사이트 안 주소(/...) 또는 http(s) 주소만
function cleanLink(v) {
  const s = String(v || '').trim().slice(0, 300);
  if (!s) return '';
  // '//…' 나 역슬래시가 든 주소는 브라우저가 외부 주소로 읽을 수 있어서 안 받음
  if (s.startsWith('/')) return /^\/(?!\/)/.test(s) && !s.includes('\\') ? s : null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch (_) {
    return null;
  }
}

// 화면에 보일 진행 중 배너. 페이지마다 DB 를 읽지 않게 잠깐(30초) 기억
//   (예약한 배너는 시작 시각에서 최대 30초 늦게 뜰 수 있음. 관리자 화면에서 바꾸면 바로 비움)
const CACHE_MS = 30 * 1000;
const cache = new Map();
function clearCache() {
  cache.clear();
}

// 실시간강남(live): category 를 주면 그 업종 배너만, 안 주면('전체') 모든 업종 배너
async function forPlace(place, storeId = null, category = null) {
  if (!PLACES[place]) return [];
  const key = `${place}:${storeId || ''}:${category || ''}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.list;
  let list = [];
  try {
    const now = new Date();
    const rows = await db.query(
      `SELECT id, title, image, link_url FROM banners
       WHERE place = ? AND ${place === 'live' ? (category ? 'category = ?' : '1') : 'store_id <=> ?'}
         AND status = 'approved' AND is_active = 1 AND starts_at <= ? AND ends_at > ?
       ORDER BY starts_at DESC, id DESC LIMIT 10`,
      [place, ...(place === 'live' ? (category ? [category] : []) : [place === 'store' ? storeId : null]), now, now]
    );
    list = rows.map((r) => ({
      id: r.id,
      title: r.title,
      img: imageUrl(r.image),
      href: r.link_url || '',
      external: /^https?:/i.test(r.link_url || ''),
    }));
  } catch (e) {
    // 배너 때문에 화면이 안 열리면 안 됨
    console.error('[배너] 못 읽었어요:', e.code || e.message);
  }
  cache.set(key, { list, until: Date.now() + CACHE_MS });
  return list;
}

// 한국 시간 'YYYY-MM-DDTHH:MM' (datetime-local 입력칸) ↔ Date
function fromKstInput(v) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v || ''))) return null;
  const d = new Date(`${v}:00+09:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
function toKstInput(d) {
  if (!d) return '';
  return new Date(new Date(d).getTime() + 9 * 3600e3).toISOString().slice(0, 16);
}
function kstText(d) {
  return toKstInput(d).replace('T', ' ');
}

// 지금 상태: pending 심사 중 / rejected 반려 / taken 내림 / off 꺼짐 / soon 예약 / live 진행 중 / ended 기간 끝남
function stateOf(b, now = Date.now()) {
  if (b.status === 'pending') return 'pending';
  if (b.status === 'rejected') return 'rejected';
  if (b.status === 'ended') return 'taken';
  if (!b.is_active) return 'off';
  if (new Date(b.starts_at).getTime() > now) return 'soon';
  if (new Date(b.ends_at).getTime() <= now) return 'ended';
  return 'live';
}

// 회원 신청: 기간(일, 30일 하나)·한 사람이 심사 중·게시 중으로 둘 수 있는 수·시작일은 오늘부터 며칠 뒤까지
const MEMBER = { days: 30, limit: 2, startMaxDays: 30 };
const STATE_LABEL = { pending: '심사 중', rejected: '반려', taken: '내림', off: '꺼짐', soon: '시작 전', live: '게시 중', ended: '기간 끝남' };

// 한국 날짜 'YYYY-MM-DD'
function kstDay(d = new Date()) {
  return new Date(new Date(d).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

// 업체별 배너의 가게 고르기: 업종별로 묶어서 (업종 순서는 실시간강남 칩과 같게: 먼저 나온 업종부터, 호빠·정빠·클럽 은 맨 뒤), 업종 안에서는 이름 순
const LAST_CATEGORIES = ['호빠', '정빠', '클럽'];
function storeGroups(all) {
  const cats = [...new Set(all.map((s) => s.category))];
  const order = cats.filter((c) => !LAST_CATEGORIES.includes(c)).concat(LAST_CATEGORIES.filter((c) => cats.includes(c)));
  return order.map((category) => ({
    category,
    stores: all.filter((s) => s.category === category).map((s) => ({ id: s.id, name: s.name, category })).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
  }));
}

// 실시간강남 배너의 업종 고르기: 가게 목록에 있는 업종 (순서는 storeGroups 와 같음, '정보 없음' 은 뺌)
const NO_CATEGORY = '정보 없음';
function categoriesOf(all) {
  return storeGroups(all).map((g) => g.category).filter((c) => c && c !== NO_CATEGORY);
}

module.exports = { MEMBER, storeGroups, categoriesOf, STATE_LABEL, kstDay, PLACES, imageUrl, saveImage, removeImage, cleanLink, forPlace, clearCache, fromKstInput, toKstInput, kstText, stateOf };
