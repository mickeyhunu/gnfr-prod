// 아이디로 로그인하는 관리자 계정 만들기 (이미 있으면 비밀번호만 바꿈)
//   npm run admin-account -- MASTER
// 비밀번호는 실행하면 물어봄 (화면에 안 보임). 로그인은 /admin/login 에서
// 처음 만드는 관리자 계정이 회원 번호 1번 = 최상위 관리자. 그 뒤 관리자 계정은 관리자 화면(관리자 탭)에서도 만들 수 있음
const readline = require('readline');
const db = require('../src/db');
const { applySchema } = require('../src/schema');
const admins = require('../src/services/admins');

// 입력한 글자를 화면에 찍지 않고 한 줄 받기
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
      else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

(async () => {
  const loginId = String(process.argv[2] || '').trim();
  if (admins.checkLoginId(loginId)) {
    console.error('사용법: npm run admin-account -- 아이디   (영문으로 시작, 영문·숫자·_ 3~30자)');
    process.exit(1);
  }
  await applySchema(db.pool);

  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = await askHidden('비밀번호: ');
    if (password !== (await askHidden('비밀번호 확인: '))) {
      console.error('비밀번호 확인이 일치하지 않아요.');
      process.exit(1);
    }
  }

  const existing = await db.one('SELECT id FROM users WHERE login_id = ?', [loginId]);
  if (existing) {
    await admins.setAdminPassword(existing.id, password);
    console.log(`관리자 계정 ${loginId} (회원 번호 ${existing.id}) 의 비밀번호를 바꿨어요.`);
  } else {
    const id = await admins.createAdmin(loginId, password);
    const role = id === admins.MASTER_ID ? ' · 최상위 관리자' : '';
    console.log(`관리자 계정 ${loginId} 을 만들었어요 (회원 번호 ${id}${role}). /admin/login 에서 로그인하세요.`);
  }
  await db.pool.end();
})().catch((err) => {
  console.error(err.userMessage || err);
  process.exit(1);
});
