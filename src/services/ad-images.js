// 광고 이미지(대표 이미지·본문 사진): 고르는 동안은 서버 임시 폴더에만, 저장을 누른 순간에 S3 로
//   1) 올리기: webp 로 바꿔 uploads/tmp-images/<이름>.webp 에 두고, 올린 사람 세션에 이름을 적어 둠
//      미리보기 주소는 /ads/tmp-img/<이름> (그 세션만 볼 수 있음)
//   2) 광고 저장(등록·수정 제출): 실제로 쓰인 임시 이미지만 S3(없으면 uploads/ad-images)로 옮기고
//      본문의 주소를 /ad-img/<이름> 으로 바꿈. 쓰이지 않은 임시 이미지는 바로 지움
//   3) 수정으로 빠지거나 바뀐 예전 이미지는 S3 에서 지움 (다른 광고가 쓰고 있지 않을 때만)
//   4) 저장하지 않고 떠난 임시 이미지는 하루 뒤 정리 작업이 지움
//   → 쓰지 않는 이미지가 버킷에 쌓이지 않게
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const storage = require('./storage');
const image = require('./image');

const TMP_DIR = path.join(__dirname, '..', '..', 'uploads', 'tmp-images');
const IMAGE_DIR = path.join(__dirname, '..', '..', 'uploads', 'ad-images');
const NAME = /^[0-9a-f]{32}\.webp$/;
const TMP_PREFIX = '/ads/tmp-img/';
const SESSION_MAX = 60; // 한 세션이 들고 있을 수 있는 임시 이미지 수
const TMP_TTL_MS = 24 * 3600 * 1000;

const tmpPath = (name) => path.join(TMP_DIR, name);
const tmpUrl = (name) => TMP_PREFIX + name;

function sniffImage(buf) {
  if (!buf || buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // jpg
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true; // png
  return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
}

// 세션이 올린 임시 이미지 목록
function sessionList(req) {
  if (!Array.isArray(req.session.tmpImages)) req.session.tmpImages = [];
  return req.session.tmpImages;
}
function ownsTmp(req, name) {
  return NAME.test(name || '') && sessionList(req).includes(name);
}

// 1) 임시로 올리기 → { name, url } 또는 null (사진이 아님)
async function stage(req, buf) {
  if (!sniffImage(buf)) return null;
  const webp = await image.toWebp(buf);
  if (!webp) return null;
  const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
  await fs.promises.mkdir(TMP_DIR, { recursive: true });
  await fs.promises.writeFile(tmpPath(name), webp, { flag: 'wx' });
  const list = sessionList(req);
  list.push(name);
  // 너무 많이 쌓이면 오래된 것부터 버림 (파일은 정리 작업이 지움)
  if (list.length > SESSION_MAX) list.splice(0, list.length - SESSION_MAX);
  return { name, url: tmpUrl(name) };
}

// 임시 → 실제 저장소 (S3, 없으면 uploads/ad-images)
async function publish(name) {
  const buf = await fs.promises.readFile(tmpPath(name)).catch(() => null);
  if (!buf) return false;
  if (storage.isReady()) {
    await storage.putImage(name, buf, 'image/webp');
  } else {
    await fs.promises.mkdir(IMAGE_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(IMAGE_DIR, name), buf);
  }
  await fs.promises.unlink(tmpPath(name)).catch(() => {});
  return true;
}

// 실제 저장소에서 지우기 (S3 + 서버 디스크에 남은 예전 파일)
async function unpublish(name) {
  if (!NAME.test(name || '')) return;
  if (storage.isReady()) {
    try {
      await storage.removeImage(name);
    } catch (e) {
      console.error('[광고 이미지] S3 삭제 실패:', name, e.message);
    }
  }
  await fs.promises.unlink(path.join(IMAGE_DIR, name)).catch(() => {});
}

// 저장된 본문·대표 이미지가 쓰는 이미지 이름들 (/ad-img/<이름>.webp)
function storedNames(html, cover) {
  const set = new Set();
  for (const m of String(html || '').matchAll(/\/ad-img\/([0-9a-f]{32}\.webp)/g)) set.add(m[1]);
  if (NAME.test(cover || '')) set.add(cover);
  return set;
}

// 다른 광고가 같은 이미지를 쓰고 있는지 (주소를 복사해 붙여 넣은 경우 등)
async function usedElsewhere(name, adId) {
  const row = await db.one(
    `SELECT 1 AS x FROM ads WHERE id <> ? AND (cover_image = ? OR body_html LIKE ?) LIMIT 1`,
    [adId || 0, name, `%/ad-img/${name}%`]
  );
  return Boolean(row);
}

// 2)·3) 광고 저장 확정
//   html: richtext.clean 을 거친 본문 (임시 이미지는 /ads/tmp-img/<이름>)
//   cover: 고른 대표 이미지 이름 (임시 이름이거나 이미 저장된 이름, 없으면 null)
//   old: 저장 전 광고의 { html, cover } (새 등록이면 비움)
//   → { html, cover } : 저장할 값
async function commit(req, { adId, html, cover, old = {} }) {
  const used = new Set();
  // 본문: 내 임시 이미지는 옮기고 주소를 바꿈, 남의 임시 이미지 주소는 지움
  let out = String(html || '');
  const tmpRe = /<img\b[^>]*?\bsrc="\/ads\/tmp-img\/([0-9a-f]{32}\.webp)"[^>]*>/g;
  const found = [...out.matchAll(tmpRe)];
  for (const m of found) {
    const name = m[1];
    if (ownsTmp(req, name) && (used.has(name) || (await publish(name)))) used.add(name);
  }
  out = out.replace(tmpRe, (tag, name) => (used.has(name) ? tag.replace(tmpUrl(name), '/ad-img/' + name) : ''));

  // 대표 이미지
  let finalCover = null;
  if (cover && ownsTmp(req, cover)) {
    if (used.has(cover) || (await publish(cover))) {
      used.add(cover);
      finalCover = cover;
    }
  } else if (cover && NAME.test(cover) && cover === old.cover) {
    finalCover = cover; // 바꾸지 않은 기존 대표 이미지
  }

  // 빠지거나 바뀐 예전 이미지 지우기
  const before = storedNames(old.html, old.cover);
  const after = storedNames(out, finalCover);
  for (const name of before) {
    if (!after.has(name) && !(await usedElsewhere(name, adId))) await unpublish(name);
  }

  // 이 세션의 남은 임시 이미지는 이번 저장에 안 쓰였으니 지움
  for (const name of sessionList(req)) {
    if (!used.has(name)) await fs.promises.unlink(tmpPath(name)).catch(() => {});
  }
  req.session.tmpImages = [];
  return { html: out, cover: finalCover };
}

// 4) 하루 넘은 임시 이미지 지우기
async function cleanupTmp() {
  const names = await fs.promises.readdir(TMP_DIR).catch(() => []);
  let removed = 0;
  for (const n of names) {
    if (!NAME.test(n)) continue;
    const st = await fs.promises.stat(tmpPath(n)).catch(() => null);
    if (st && Date.now() - st.mtimeMs > TMP_TTL_MS) {
      await fs.promises.unlink(tmpPath(n)).catch(() => {});
      removed++;
    }
  }
  return removed;
}

module.exports = { TMP_PREFIX, stage, commit, ownsTmp, tmpPath, tmpUrl, cleanupTmp, storedNames };
