// 링크 미리보기 이미지와 앱 아이콘 만들기 (화면에는 쓰지 않음, <head> 메타·manifest 용)
//   node scripts/make-brand-images.js
//   만드는 파일 (public/images/brand/):
//     og-image.png       1200x630  카카오톡·페이스북·X 등에서 링크를 공유할 때 뜨는 이미지
//     apple-touch-icon.png 180x180 아이폰 홈 화면 아이콘
//     icon-192.png, icon-512.png    안드로이드 홈 화면 아이콘 (site.webmanifest)
// 글꼴은 이 컴퓨터에 깔린 맑은 고딕(Windows)을 씀. 만든 PNG 를 커밋하므로 서버에서는 실행할 필요 없음
const path = require('path');
const sharp = require('sharp');

const DIR = path.join(__dirname, '..', 'public', 'images', 'brand');
const LOGO = path.join(DIR, 'logo.webp');
const CREAM = '#F5F4EE';
const FONT = "'Malgun Gothic', 'Noto Sans KR', 'NanumGothic', sans-serif";

// 소나무 실루엣 한 줄 (밑변 base, 높이들 반복)
function pines(xs, base, heights, scale = 1) {
  return xs
    .map((x, i) => {
      const h = heights[i % heights.length] * scale;
      const w = h * 0.62;
      return [[0, 0.55, 0.62], [0.28, 0.8, 0.82], [0.55, 1, 1]]
        .map(([a, c, s]) => {
          const y0 = base - h + a * h;
          const y1 = base - h + c * h;
          const hw = (w * s) / 2;
          return `M${x} ${y0.toFixed(1)}L${(x + hw).toFixed(1)} ${y1.toFixed(1)}H${(x - hw).toFixed(1)}Z`;
        })
        .join('');
    })
    .join('');
}

async function ogImage() {
  const W = 1200;
  const H = 630;
  const step = (n, from, gap) => Array.from({ length: n }, (_, i) => from + i * gap);
  const back = pines(step(22, -10, 58), H, [120, 150, 104, 160, 130], 0.78);
  const front = pines(step(20, 20, 64), H, [150, 112, 176, 130, 190, 122, 164], 0.78);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2F8F68"/><stop offset="0.55" stop-color="#0F6B4C"/><stop offset="1" stop-color="#0A4F38"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.82" cy="0" r="0.75">
      <stop offset="0" stop-color="#FDE68A" stop-opacity="0.42"/><stop offset="1" stop-color="#FDE68A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <path d="${back}" fill="#0B5A3F" opacity="0.8"/>
  <path d="${front}" fill="#073827"/>
  <circle cx="${W / 2}" cy="168" r="96" fill="${CREAM}"/>
  <text x="${W / 2}" y="352" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="104" fill="#FFFFFF" letter-spacing="-2">강남의숲</text>
  <text x="${W / 2}" y="420" text-anchor="middle" font-family="${FONT}" font-weight="400" font-size="38" fill="#FFFFFF" fill-opacity="0.92">강남에서 일하는 사람들의 익명 이야기 공간</text>
  <rect x="${W / 2 - 150}" y="448" width="300" height="46" rx="23" fill="#FFFFFF" fill-opacity="0.18"/>
  <text x="${W / 2}" y="480" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="24" fill="#FDE68A">19세 이상 · 익명 커뮤니티</text>
</svg>`;
  const logo = await sharp(LOGO).resize({ height: 140 }).toBuffer();
  const meta = await sharp(logo).metadata();
  await sharp(Buffer.from(svg))
    .composite([{ input: logo, left: Math.round(W / 2 - meta.width / 2), top: 168 - 70 }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(DIR, 'og-image.png'));
}

// 크림색 바탕 가운데 로고 (홈 화면 아이콘은 투명 배경이면 검게 보이는 기기가 있어 바탕을 채움)
async function icon(size, file) {
  const logo = await sharp(LOGO).resize({ height: Math.round(size * 0.72) }).toBuffer();
  const meta = await sharp(logo).metadata();
  await sharp({ create: { width: size, height: size, channels: 4, background: CREAM } })
    .composite([{ input: logo, left: Math.round((size - meta.width) / 2), top: Math.round((size - meta.height) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(DIR, file));
}

(async () => {
  await ogImage();
  await icon(180, 'apple-touch-icon.png');
  await icon(192, 'icon-192.png');
  await icon(512, 'icon-512.png');
  console.log('만들었어요: og-image.png, apple-touch-icon.png, icon-192.png, icon-512.png (public/images/brand/)');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
