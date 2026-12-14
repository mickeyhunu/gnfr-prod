const db = require('../db');

// 기업회원의 광고·배너가 지금 게재 중인지
async function bizOnAir(userId) {
  const now = new Date();
  const [r] = await db.query(
    `SELECT EXISTS(SELECT 1 FROM ads WHERE user_id = ? AND status = 'approved')
          OR EXISTS(SELECT 1 FROM banners WHERE user_id = ? AND status = 'approved' AND is_active = 1 AND starts_at <= ? AND ends_at > ?) AS on_air`,
    [userId, userId, now, now]
  );
  return Boolean(Number(r.on_air));
}

// 게재 중인 광고가 없는 기업회원이 쓸 수 있는 곳: 마이페이지·광고/배너 신청·관리·알림·운영 규칙·로그인 관련
const BIZ_OK = /^\/(me|banners|notifications|rules|logout|start|login|signup|reset|guest)(\/|$)|^\/ads\/(new|check|images|cover|mine|tmp-img)(\/|$)|^\/ads\/\d+(\/(edit|end))?$|^\/(auth|kcp)\//;

// 광고 승인 전이거나 광고가 끝난 기업회원: 글·댓글·글 보기 등 나머지는 막고 안내
async function requireBizOnAir(req, res, next) {
  if (!req.user || !req.user.isBiz || req.user.bizActive || BIZ_OK.test(req.path)) return next();
  try {
    const now = new Date();
    const [s] = await db.query(
      `SELECT EXISTS(SELECT 1 FROM ads WHERE user_id = ? AND status = 'pending')
            OR EXISTS(SELECT 1 FROM banners WHERE user_id = ? AND status = 'pending') AS pending,
              EXISTS(SELECT 1 FROM ads WHERE user_id = ? AND status IN ('ended','suspended'))
            OR EXISTS(SELECT 1 FROM banners WHERE user_id = ? AND (status = 'ended' OR (status = 'approved' AND ends_at <= ?))) AS ended`,
      [req.user.id, req.user.id, req.user.id, req.user.id, now]
    );
    const state = Number(s.pending) ? 'pending' : Number(s.ended) ? 'ended' : 'none';
    const message = {
      pending: '광고를 심사하고 있어요. 광고가 승인되면 글 보기, 글·댓글 작성을 할 수 있어요.',
      ended: '게재 중인 광고가 끝나서 이용이 멈췄어요. 광고를 다시 신청해 승인되면 이용할 수 있어요.',
      none: '광고를 신청해 승인되면 글 보기, 글·댓글 작성을 할 수 있어요.',
    }[state];
    if (req.method !== 'GET' || req.get('X-CSRF-Token') !== undefined || req.accepts(['html', 'json']) === 'json') {
      return res.status(403).json({ ok: false, message });
    }
    res.status(403).render('biz-wait', { title: state === 'ended' ? '광고가 끝났어요' : '광고 승인 후 이용할 수 있어요', message, state });
  } catch (err) {
    next(err);
  }
}

// 매 요청마다 세션의 회원 정보를 불러옴
async function loadUser(req, res, next) {
  res.locals.user = null;
  if (!req.session.userId) return next();
  try {
    const user = await db.one('SELECT id, role, status, gender, is_guest, is_biz, password_hash IS NOT NULL AS has_password, created_at FROM users WHERE id = ?', [req.session.userId]);
    // 기업회원: 광고(승인) 또는 배너(승인·기간 안)가 게재 중일 때만 이용 (requireBizOnAir)
    if (user && user.is_biz && user.role !== 'admin') {
      user.isBiz = true;
      user.bizActive = await bizOnAir(user.id);
    }
    if (!user) {
      req.session.userId = null;
    } else {
      req.user = user;
      res.locals.user = user;
    }
    next();
  } catch (err) {
    next(err);
  }
}

// 시작 화면(/start) 위쪽 안내: 어디서 넘어왔는지 (/start?need=키). 키가 없거나 모르는 값이면 안내 없음
const LOGIN_NEEDS = {
  post: '게시글은 로그인 후 확인할 수 있어요.',
  write: '글쓰기는 로그인 후 할 수 있어요.',
  ad: '광고는 로그인 후 확인할 수 있어요.',
  adWrite: '광고 등록·관리는 로그인 후 할 수 있어요.',
  banner: '배너 등록·관리는 로그인 후 할 수 있어요.',
  fav: '즐겨찾기는 로그인 후 할 수 있어요.',
  helper: '도우미는 로그인 후 사용할 수 있어요.',
  me: '마이페이지는 로그인 후 볼 수 있어요.',
  notif: '알림은 로그인 후 확인할 수 있어요.',
  ledger: '가계부는 로그인 후 쓸 수 있어요.',
  login: '로그인 후 이용할 수 있어요.',
  denied: '강남의숲은 여성 및 광고중인 기업회원만 이용 가능합니다.',
};
// 요청 주소 → 안내 키
function needOf(req) {
  const p = String(req.originalUrl || '').split('?')[0]; // router.use('/ledger', …) 처럼 붙인 곳도 전체 주소로
  if (p === '/live/favorite') return 'fav';
  if (/^\/p\/\d+/.test(p)) return 'post';
  if (p === '/write') return 'write';
  if (/^\/ads\/(new|mine|check|images|cover|\d+\/edit)/.test(p)) return 'adWrite';
  if (/^\/ads\/\d+/.test(p)) return 'ad';
  if (p.startsWith('/banners')) return 'banner';
  if (p.startsWith('/notifications')) return 'notif';
  if (p.startsWith('/ledger')) return 'ledger';
  if (p === '/me' || p.startsWith('/me/')) return 'me';
  return 'login';
}

function requireLogin(req, res, next) {
  if (!req.user) {
    const need = needOf(req);
    // fetch 요청(즐겨찾기 등: X-CSRF-Token 헤더를 붙임)은 이동 대신 JSON 으로 → 화면 스크립트가 /start?need= 로 보냄
    if (req.get('X-CSRF-Token') !== undefined || req.accepts(['html', 'json']) === 'json') {
      return res.status(401).json({ ok: false, message: LOGIN_NEEDS[need], need });
    }
    // 둘러보다가 로그인이 필요한 화면(글·광고 상세 등)을 열면: 로그인 후 그 화면으로 돌아오게 기억
    if (req.method === 'GET') req.session.returnTo = req.originalUrl;
    return res.redirect(`/start?need=${need}`);
  }
  next();
}

// 글·댓글·추천 같은 활동: 이용 제한 계정은 막음
function requireActive(req, res, next) {
  let message = null;
  if (req.user && req.user.status === 'banned') message = '운영 규칙 위반으로 글과 댓글 작성이 제한된 계정이에요.';
  if (!message) return next();
  if (req.accepts(['html', 'json']) === 'json') return res.status(403).json({ ok: false, message });
  return res.status(403).render('error', { title: '이용 제한', message });
}

// 회원만 (비회원 막음): 광고·배너 신청, 정보 수정 등
function requireMember(req, res, next) {
  if (!req.user || !req.user.is_guest) return next();
  const message = '회원만 이용할 수 있어요. 회원가입하면 지금 쓴 글과 댓글이 그대로 이어져요.';
  if (req.get('X-CSRF-Token') !== undefined || req.accepts(['html', 'json']) === 'json') return res.status(403).json({ ok: false, message });
  return res.status(403).render('error', { title: '회원 전용', message });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(404).render('error', { title: '페이지 없음', message: '페이지를 찾을 수 없어요.' });
  }
  next();
}

module.exports = { loadUser, requireLogin, requireActive, requireMember, requireBizOnAir, requireAdmin, LOGIN_NEEDS };
