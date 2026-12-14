// 관리자 계정 (아이디 + 비밀번호로 /admin/login 에서 로그인)
//   회원 번호 1번 = 최상위 관리자(master): 다른 관리자 계정을 만들고, 비밀번호를 바꾸고, 해제할 수 있음 (관리자 화면 → 관리자 탭)
//   관리자 계정은 회원 번호 1~100 중 빈 번호에 만듦 (가입한 회원은 101번부터, src/schema.js)
//   처음 만드는 관리자 계정(npm run admin-account)이 1번 = 최상위 관리자가 됨
const crypto = require('crypto');
const db = require('../db');
const { ADMIN_ID_MAX } = require('../schema');
const { hashPassword, checkPasswordRule } = require('./password');

const MASTER_ID = 1;
const LOGIN_ID_RULE = /^[A-Za-z][A-Za-z0-9_]{2,29}$/;
const LOGIN_ID_HINT = '아이디는 영문으로 시작하고 영문·숫자·_ 3~30자로 정해주세요.';

const isMaster = (user) => !!user && user.role === 'admin' && Number(user.id) === MASTER_ID;

// 실패하면 사용자에게 보여 줄 문장을 담은 오류
const fail = (message) => Object.assign(new Error(message), { userMessage: message });

function checkLoginId(loginId) {
  return LOGIN_ID_RULE.test(loginId) ? null : LOGIN_ID_HINT;
}

// 새 관리자 계정: 1~100 중 비어 있는 가장 작은 번호로. 만든 회원 번호를 돌려줌
async function createAdmin(loginId, password) {
  const idError = checkLoginId(loginId);
  if (idError) throw fail(idError);
  const ruleError = checkPasswordRule(password);
  if (ruleError) throw fail(ruleError);
  if (await db.one('SELECT id FROM users WHERE login_id = ?', [loginId])) throw fail('이미 있는 아이디예요.');

  const used = new Set((await db.query('SELECT id FROM users WHERE id <= ?', [ADMIN_ID_MAX])).map((r) => Number(r.id)));
  let id = 1;
  while (used.has(id)) id += 1;
  if (id > ADMIN_ID_MAX) throw fail(`관리자용 번호(1~${ADMIN_ID_MAX})가 모두 찼어요. 안 쓰는 관리자 계정을 정리해주세요.`);

  // 번호가 없는 계정이라 phone_hash 는 아이디로 만든 값 (실제 번호의 값과 겹치지 않음)
  const phoneHash = crypto.createHash('sha256').update('admin-login:' + loginId.toLowerCase()).digest('hex');
  try {
    await db.query(
      `INSERT INTO users (id, phone_hash, login_id, password_hash, role, privacy_agreed_at)
       VALUES (?, ?, ?, ?, 'admin', UTC_TIMESTAMP())`,
      [id, phoneHash, loginId, await hashPassword(password)]
    );
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw fail('이미 있는 아이디이거나 방금 같은 번호가 쓰였어요. 다시 해주세요.');
    throw err;
  }
  return id;
}

// 비밀번호 바꾸기 (관리자로 되돌리고 정지도 풂: 스크립트로 복구할 때도 씀)
async function setAdminPassword(userId, password) {
  const ruleError = checkPasswordRule(password);
  if (ruleError) throw fail(ruleError);
  await db.query(`UPDATE users SET password_hash = ?, role = 'admin', status = 'active' WHERE id = ?`, [await hashPassword(password), userId]);
}

// 관리자 해제: 최상위 관리자(1번)는 해제할 수 없음. 아이디 계정은 로그인도 못 하게 막음
async function removeAdmin(userId) {
  if (Number(userId) === MASTER_ID) throw fail('최상위 관리자는 해제할 수 없어요.');
  await db.query(
    `UPDATE users SET role = 'user', status = IF(login_id IS NULL, status, 'banned') WHERE id = ? AND role = 'admin'`,
    [userId]
  );
}

async function listAdmins() {
  return db.query(
    `SELECT id, login_id, phone, status, last_login_at, created_at FROM users WHERE role = 'admin' ORDER BY id ASC`
  );
}

module.exports = { MASTER_ID, isMaster, checkLoginId, createAdmin, setAdminPassword, removeAdmin, listAdmins };
