// 배너 광고 신청 (회원): 신청 → 운영자 승인(/admin/banners) → 고른 기간 동안 그 자리 위쪽에 보임
//   신청한 뒤에는 고칠 수 없음 (승인 뒤 내용 바꿔치기 방지) → 취소하고 다시 신청
//   이미지 첨부 폼(multipart)이라 csrf 는 파일을 받은 뒤 확인 (middleware/csrf.js 의 MULTIPART_PATHS)
const express = require('express');
const multer = require('multer');
const db = require('../db');
const csrf = require('../middleware/csrf');
const { requireLogin, requireMember, requireBiz, requireActive: activeOnly } = require('../middleware/auth');

// 배너 신청은 회원만 (비회원 막음)
const requireActive = [requireMember, activeOnly];
const banners = require('../services/banners');
const storesDb = require('../services/stores');

const router = express.Router();

const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const txt = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

const UPLOAD_MAX = 5 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_MAX, files: 1, fields: 10, fieldSize: 2000 },
}).single('image');

const NOTICES = {
  applied: '배너 광고를 신청했어요. 운영자가 확인한 뒤 올라가요.',
  ended: '배너를 내렸어요.',
  canceled: '신청을 취소했어요.',
  deleted: '배너를 지웠어요.',
};

// 심사 중 + 승인(기간이 아직 안 끝난 것)
async function activeCount(userId) {
  const row = await db.one(
    `SELECT COUNT(*) AS n FROM banners WHERE user_id = ? AND (status = 'pending' OR (status = 'approved' AND ends_at > ?))`,
    [userId, new Date()]
  );
  return Number(row.n);
}

async function storeList() {
  const all = await storesDb.listStores().catch(() => []);
  return banners.storeGroups(all).flatMap((g) => g.stores); // 업종 순 → 이름 순
}
// 실시간강남 배너의 업종
async function categoryList() {
  return banners.categoriesOf(await storesDb.listStores().catch(() => []));
}

// ── 내 배너 ───────────────────────────────────────────
router.get('/banners/mine', requireLogin, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT id, place, store_id, category, title, image, link_url, starts_at, ends_at, is_active, status, status_note, created_at
       FROM banners WHERE user_id = ? ORDER BY id DESC LIMIT 50`,
      [req.user.id]
    );
    const stores = rows.some((r) => r.store_id) ? await storeList() : [];
    const storeName = new Map(stores.map((s) => [s.id, s.name]));
    const now = Date.now();
    const list = rows.map((b) => ({
      ...b,
      state: banners.stateOf(b, now),
      img: banners.imageUrl(b.image),
      storeName: b.store_id ? storeName.get(b.store_id) || '' : '',
    }));
    res.render('banner-mine', {
      title: '내 배너 광고',
      nav: 'ads', // 내 광고처럼 아래 탭 바 (광고 탭)
      list,
      active: await activeCount(req.user.id),
      limit: banners.MEMBER.limit,
      places: banners.PLACES,
      stateLabel: banners.STATE_LABEL,
      kst: banners.kstText,
      notice: NOTICES[req.query.notice] || null,
    });
  } catch (err) {
    next(err);
  }
});

// ── 신청 ─────────────────────────────────────────────
async function renderForm(req, res, status, form, error, errorField = null) {
  res.status(status).render('banner-new', {
    title: '배너 광고 신청',
    nav: 'ads', // 광고 등록처럼 아래 탭 바 (광고 탭)
    form,
    error,
    errorField,
    stores: await storeList(),
    categories: await categoryList(),
    places: banners.PLACES,
    days: banners.MEMBER.days,
    today: banners.kstDay(),
    lastDay: banners.kstDay(new Date(Date.now() + banners.MEMBER.startMaxDays * 86400e3)),
    full: (await activeCount(req.user.id)) >= banners.MEMBER.limit,
    limit: banners.MEMBER.limit,
  });
}

router.get('/banners/new', requireLogin, requireActive, requireBiz, async (req, res, next) => {
  try {
    const place = banners.PLACES[req.query.place] ? req.query.place : 'home';
    const storeId = toId(req.query.store) || '';
    const category = txt(req.query.cat, 30);
    await renderForm(req, res, 200, { place: storeId ? 'store' : place, store_id: storeId, category, title: '', link_url: '', start: banners.kstDay() }, null);
  } catch (err) {
    next(err);
  }
});

router.post('/banners/new', requireLogin, requireActive, requireBiz, (req, res, next) => {
  upload(req, res, async (upErr) => {
    try {
      if (!csrf.verify(req)) {
        return res.status(403).render('error', { title: '요청 만료', message: '페이지를 새로고침한 뒤 다시 시도해주세요.' });
      }
      const b = req.body || {};
      const f = {
        place: banners.PLACES[b.place] ? b.place : '',
        store_id: toId(b.store_id) || '',
        category: txt(b.category, 30),
        title: txt(b.title, 60),
        link_url: String(b.link_url || '').trim().slice(0, 300),
        start: String(b.start || ''),
      };
      const fail = (msg, field = null) => renderForm(req, res, 400, f, msg, field);
      if ((await activeCount(req.user.id)) >= banners.MEMBER.limit) {
        return fail(`배너는 심사 중·게시 중인 것을 합쳐 ${banners.MEMBER.limit}개까지 신청할 수 있어요.`);
      }
      if (upErr) return fail(upErr.code === 'LIMIT_FILE_SIZE' ? '이미지는 5MB까지 올릴 수 있어요.' : '이미지를 올리지 못했어요. 다시 해주세요.', 'image');
      if (!f.place) return fail('배너가 나올 곳을 골라주세요.', 'place');
      if (f.place === 'store') {
        const ok = f.store_id && (await storeList()).some((s) => s.id === f.store_id);
        if (!ok) return fail('배너를 달 가게를 골라주세요.', 'store_id');
      }
      if (f.place === 'live' && !(await categoryList()).includes(f.category)) return fail('배너가 나올 업종을 골라주세요.', 'category');
      if (!f.title) return fail('배너 이름을 적어주세요.', 'title');
      const link = banners.cleanLink(f.link_url);
      // 회원 배너는 사이트 안 주소만 (외부 사이트로 보내는 배너는 안 받음)
      if (link === null || (link && !link.startsWith('/'))) return fail('강남의숲 안의 주소(/로 시작)만 넣을 수 있어요. 외부 사이트 주소는 안 돼요.', 'link_url');
      const today = banners.kstDay();
      const last = banners.kstDay(new Date(Date.now() + banners.MEMBER.startMaxDays * 86400e3));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start) || f.start < today || f.start > last) {
        return fail(`시작일은 오늘부터 ${banners.MEMBER.startMaxDays}일 안으로 골라주세요.`, 'start');
      }
      if (!req.file) return fail('배너 이미지를 골라주세요.', 'image');
      const image = await banners.saveImage(req.file.buffer);
      if (!image) return fail('jpg, png, webp 이미지만 올릴 수 있어요.', 'image');
      // 시작일 0시(한국 시간)부터 고른 날 수만큼. 승인이 시작일보다 늦으면 승인할 때 기간을 그만큼 뒤로 미룸
      const starts = banners.fromKstInput(`${f.start}T00:00`);
      const ends = new Date(starts.getTime() + banners.MEMBER.days * 86400e3);
      await db.query(
        `INSERT INTO banners (place, store_id, category, title, image, link_url, starts_at, ends_at, is_active, user_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'pending')`,
        [f.place, f.place === 'store' ? f.store_id : null, f.place === 'live' ? f.category : null, f.title, image, link || null, starts, ends, req.user.id]
      );
      res.redirect('/banners/mine?notice=applied');
    } catch (err) {
      next(err);
    }
  });
});

// 신청 취소(심사 중) / 내리기(승인)
router.post('/banners/:id/end', requireLogin, async (req, res, next) => {
  try {
    const id = toId(req.params.id);
    const b = id && (await db.one(`SELECT id, status FROM banners WHERE id = ? AND user_id = ? AND status IN ('pending','approved')`, [id, req.user.id]));
    if (b) {
      await db.query(`UPDATE banners SET status = 'ended' WHERE id = ?`, [id]);
      banners.clearCache();
    }
    res.redirect(`/banners/mine?notice=${b && b.status === 'pending' ? 'canceled' : 'ended'}`);
  } catch (err) {
    next(err);
  }
});

// 반려·내린 배너는 목록에서 지울 수 있음 (이미지도 지움)
router.post('/banners/:id/delete', requireLogin, async (req, res, next) => {
  try {
    const id = toId(req.params.id);
    const b = id && (await db.one(`SELECT id, image FROM banners WHERE id = ? AND user_id = ? AND (status IN ('rejected','ended') OR ends_at <= ?)`, [id, req.user.id, new Date()]));
    if (b) {
      await db.query('DELETE FROM banners WHERE id = ?', [id]);
      await banners.removeImage(b.image);
      banners.clearCache();
    }
    res.redirect('/banners/mine?notice=deleted');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
