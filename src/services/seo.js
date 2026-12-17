// 검색엔진(SEO)·생성형 AI 검색(GEO)용 메타 정보. 화면에는 보이지 않고 <head> 와 robots.txt·sitemap.xml·llms.txt 에만 들어감.
// 회원 전용 화면(글·댓글·마이페이지 등)은 익명 커뮤니티라 절대 색인되지 않게 noindex 로 막고,
// 로그인 없이 보이는 소개 화면만 색인을 허용함.
const config = require('../config');

const SITE = {
  name: '강남의숲',
  alternateName: ['Gangnam Forest', '강남의 숲'],
  tagline: '강남에서 일하는 사람들의 19세 이상 익명 커뮤니티',
  description:
    '강남의숲은 강남의밤을 일하며 보내는 사람들을 위한 19세 이상 익명 커뮤니티예요. 강남 구인구직·고수익알바(하퍼·룸·쩜오·바 알바) 정보, 가게별 초이스톡을 실시간으로 보는 실시간강남과 도우미, 숲 게시판, 가계부를 한곳에서 써요.',
  // 검색어: 사이트 이름 → 여성 구인구직(알바) → 커뮤니티 → 지역 순. 제목·설명·본문 글에도 자연스럽게 들어가야 효과가 있음 (meta keywords 만으로는 거의 반영 안 됨)
  keywords: [
    '강남의숲', '강남 구인구직', '강남 고수익알바', '강남 여자알바', '여성 구인구직', '아가씨알바', '하퍼알바', '하퍼 구인구직', '하이퍼블릭 알바',
    '룸알바', '강남 룸알바', '쩜오 알바', '쩜오 구인구직', '텐프로 알바', '바알바', '강남 바알바', '여성 바텐더', '토킹바 알바', '밤알바',
    '강남의밤', '강남 익명 커뮤니티', '강남 커뮤니티', '실시간강남', '강남 초이스', '역삼', '선릉', '논현', '삼성동', '청담',
  ],
  // 구인구직 화면·시작 화면 글에 쓰는 업종별 알바 이름 (화면에 보이는 글과 맞춤)
  jobTerms: ['하퍼알바', '룸알바', '쩜오 알바', '텐프로 알바', '바알바', '여성 바텐더', '토킹바 알바'],
  locale: 'ko_KR',
  // 서비스 지역: 서울 강남구 (강남역 좌표)
  geo: { region: 'KR-11', placename: '서울특별시 강남구', lat: 37.4979, lng: 127.0276 },
  logo: { path: '/images/brand/logo.webp', width: 1199, height: 1312 },
  // 링크 공유 미리보기 이미지 (scripts/make-brand-images.js 로 만듦)
  ogImage: { path: '/images/brand/og-image.png', width: 1200, height: 630, alt: '강남의숲 · 강남에서 일하는 사람들의 익명 이야기 공간' },
};

// 로그인 없이 볼 수 있고 색인을 허용하는 화면
//   제목은 '강남의숲 - …' 로 사이트 이름을 앞에 (검색 결과에서 이름이 먼저 보이게)
//   '/' 는 로그인 안 한 방문자에게 보이는 홈: 구글이 사이트 이름(강남의숲)을 읽는 곳이라 색인 허용 (로그인한 회원 홈은 그대로 noindex)
const PUBLIC_PAGES = {
  '/': {
    title: `${SITE.name} - 강남 익명 커뮤니티 · 강남 구인구직 고수익알바`,
    h1: `${SITE.name} - 강남 익명 커뮤니티 · 강남 구인구직`,
    description: '강남의숲은 강남에서 일하는 사람들의 19세 이상 익명 커뮤니티예요. 하퍼알바·룸알바·쩜오 알바·바알바·여성 바텐더 등 강남 여성 구인구직과 고수익알바, 실시간강남 초이스톡, 인기 글을 한곳에서 봐요.',
    priority: '1.0',
    changefreq: 'hourly',
  },
  '/start': {
    title: `${SITE.name} - 강남 익명 커뮤니티 · 실시간강남 초이스 · 구인구직`,
    description: SITE.description,
    priority: '1.0',
    changefreq: 'weekly',
    // 시작 화면의 '자주 묻는 질문' (views/start.ejs 에 그대로 보이고 구조화 데이터 FAQPage 로도 들어감)
    faq: [
      ['강남의숲은 누가 쓰는 곳인가요?', '역삼·선릉·논현·신사·삼성동·청담 등 강남에서 밤에 일하는 사람들을 위한 19세 이상 익명 커뮤니티예요. 강남의밤 일 이야기, 가게 이야기, 사람 이야기를 이름 없이 나눠요.'],
      ['실시간강남은 무엇인가요?', '강남 가게별 초이스톡을 실시간으로 모아 보는 화면이에요. 지금 어느 가게에 초이스 새 글이 올라왔는지, 어디가 영업 중인지 한눈에 볼 수 있어요.'],
      ['강남 구인구직·고수익알바 정보도 볼 수 있나요?', '네. 구인구직에서 하퍼알바(하이퍼블릭), 룸알바, 쩜오 알바, 텐프로 알바, 바알바, 여성 바텐더 같은 강남 여성 구인구직을 볼 수 있어요. 국세청에서 계속사업자로 확인된 업체가 직접 올린 구인만 받고, 선불금·소개소 구인은 받지 않아요.'],
      ['구인구직 말고 다른 광고도 있나요?', '룸·바·라운지 같은 가게 광고와 헤어·메이크업, 홀복, 원룸·숙소처럼 강남에서 일하며 필요한 업체 광고도 업종별로 볼 수 있어요.'],
      ['가입하면 내 정보가 드러나나요?', '아니요. 19세 이상 여부와 성별만 확인하고, 휴대폰 번호와 이름은 글과 댓글에 표시되지 않아요. 댓글도 글마다 익명1, 익명2처럼 새 번호가 붙어요.'],
    ],
  },
  '/rules': {
    title: `${SITE.name} - 운영 규칙`,
    description: '강남의숲 운영 규칙: 특정인 저격·신상 노출 금지, 욕설·비하 금지, 광고·불법 내용 금지, 신고와 자동 숨김 기준, 이용 제한 기준을 안내해요.',
    priority: '0.5',
    changefreq: 'monthly',
  },
};

const baseUrl = () => config.baseUrl.replace(/\/+$/, '');
const abs = (p) => baseUrl() + p;

// 화면에 보여줄 사이트 주소 (초대 링크 등). 보통은 BASE_URL
//   BASE_URL 이 비었거나 localhost 인데 실제로는 다른 주소(도메인·IP)로 접속했으면 그 접속 주소를 씀
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
function siteOrigin(req) {
  const fixed = baseUrl();
  let fixedHost = '';
  try {
    fixedHost = new URL(fixed).host;
  } catch (_) {
    /* 잘못된 BASE_URL 은 접속 주소로 대체 */
  }
  const host = req && req.get('host');
  if (fixedHost && !LOCAL_HOST.test(fixedHost)) return fixed;
  if (!host || LOCAL_HOST.test(host)) return fixed;
  return `${req.protocol}://${host}`; // 운영은 trust proxy 라 nginx 의 https 가 반영됨
}

// <script type="application/ld+json"> 안에 넣어도 태그가 깨지지 않게
const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

function organization() {
  return {
    '@type': 'Organization',
    '@id': abs('/#organization'),
    name: SITE.name,
    alternateName: SITE.alternateName,
    url: abs('/'),
    logo: { '@type': 'ImageObject', url: abs(SITE.logo.path), width: SITE.logo.width, height: SITE.logo.height },
    areaServed: { '@type': 'AdministrativeArea', name: SITE.geo.placename },
  };
}

function website() {
  return {
    '@type': 'WebSite',
    '@id': abs('/#website'),
    name: SITE.name,
    alternateName: SITE.alternateName,
    url: abs('/'),
    description: SITE.description,
    inLanguage: 'ko-KR',
    image: abs(SITE.ogImage.path),
    publisher: { '@id': abs('/#organization') },
    audience: { '@type': 'PeopleAudience', suggestedMinAge: 19 },
    isFamilyFriendly: false,
    keywords: SITE.keywords.join(', '),
  };
}

function jsonLdFor(pathname, page) {
  const graph = [organization(), website()];
  const webPage = {
    '@type': 'WebPage',
    '@id': abs(pathname) + '#webpage',
    url: abs(pathname),
    name: page.title,
    description: page.description,
    inLanguage: 'ko-KR',
    isPartOf: { '@id': abs('/#website') },
    about: { '@id': abs('/#organization') },
    primaryImageOfPage: { '@type': 'ImageObject', url: abs(SITE.ogImage.path), width: SITE.ogImage.width, height: SITE.ogImage.height },
    contentLocation: {
      '@type': 'Place',
      name: SITE.geo.placename,
      geo: { '@type': 'GeoCoordinates', latitude: SITE.geo.lat, longitude: SITE.geo.lng },
    },
  };
  if (pathname === '/rules') {
    webPage.breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE.name, item: abs('/') },
        { '@type': 'ListItem', position: 2, name: '운영 규칙', item: abs('/rules') },
      ],
    };
  }
  graph.push(webPage);
  if (page.faq) {
    graph.push({
      '@type': 'FAQPage',
      '@id': abs(pathname) + '#faq',
      isPartOf: { '@id': abs(pathname) + '#webpage' },
      mainEntity: page.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    });
  }
  return jsonForScript({ '@context': 'https://schema.org', '@graph': graph });
}

// 검색엔진에 보여 줄 화면의 res.locals.seo (색인 허용)
const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1';
function indexable(res, data) {
  res.removeHeader('X-Robots-Tag');
  res.locals.seo = { indexable: true, robots: INDEX_ROBOTS, ...data };
}

// 글자만 남겨 한 줄로 줄임 (설명·구조화 데이터용)
const plain = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const iso = (d) => (d ? new Date(d).toISOString() : undefined);
const crumbs = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })),
});
const graphOf = (...items) => jsonForScript({ '@context': 'https://schema.org', '@graph': [organization(), website(), ...items] });

// 공개 게시판(여성의숲·남성의숲 제외)과 광고 업종: 목록 화면 색인용
const publicBoards = () => config.boards;
// cat=job 은 업종이 아니라 '구인구직' 묶음 (routes/ads.js)
const adCategories = () => new Map([['job', '구인구직'], ...config.ads.categories.map((c) => [c.key, c.name])]);
// 게시판 설명에 넣는 주제 (없으면 '이야기')
const BOARD_TOPIC = { 자유의숲: '자유로운 이야기', 후기의숲: '강남 가게 후기', 썰의숲: '일하며 겪은 썰', 질문의숲: '일 관련 질문과 답' };
const forestUrl = (board) => (board ? `/forest?board=${encodeURIComponent(board)}` : '/forest');
const adsUrl = (cat) => (cat ? `/ads?cat=${encodeURIComponent(cat)}` : '/ads');

// 목록 화면: 조건 없이 열었거나 공개 게시판·업종 하나만 고른 화면만 색인 (검색·필터·정렬 화면은 제외)
function listPage(req) {
  const keys = Object.keys(req.query);
  if (req.path === '/forest') {
    const board = req.query.board;
    if (keys.length === 0) return { url: '/forest', title: `${SITE.name} - 강남 익명 커뮤니티 게시판 · 숲`, description: `강남에서 일하는 사람들이 익명으로 쓰는 ${publicBoards().join('·')} 최신 글 모음이에요. 역삼·선릉·논현·신사·청담 강남의밤 일 이야기와 가게 후기를 나눠요.`, name: '숲' };
    if (keys.length === 1 && typeof board === 'string' && publicBoards().includes(board)) {
      return { url: forestUrl(board), title: `${SITE.name} - ${board} · 강남 익명 커뮤니티`, description: `강남의숲 ${board} 게시판: 강남의밤을 보내는 사람들이 익명으로 나누는 ${BOARD_TOPIC[board] || '이야기'} 최신 글이에요.`, name: board };
    }
  }
  if (req.path === '/ads') {
    const cat = req.query.cat;
    const name = typeof cat === 'string' ? adCategories().get(cat) : null;
    if (keys.length === 0) return { url: '/ads', title: `${SITE.name} - 강남 구인구직 · 고수익알바 · 광고`, description: '강남 구인구직·고수익알바와 강남의밤 가게·업체 광고 모음이에요. 하퍼알바·룸알바·쩜오 알바·바알바 구인, 룸·바·라운지, 헤어·메이크업, 홀복, 원룸·숙소까지 국세청에서 계속사업자로 확인된 업체만 올라와요.', name: '광고' };
    if (keys.length === 1 && cat === 'job') return { url: adsUrl(cat), title: `${SITE.name} - 강남 구인구직 · 여성 고수익알바 · 하퍼 룸 쩜오 바알바`, description: `강남 여성 구인구직·고수익알바 모음이에요. ${SITE.jobTerms.join('·')} 구인을 사업자 확인을 거친 업체가 직접 올려요. 선불금·소개소 구인은 받지 않아요.`, name };
    if (keys.length === 1 && name) return { url: adsUrl(cat), title: `${SITE.name} - 강남 ${name} · 광고`, description: `강남 ${name} 업체 광고 모음이에요. 사업자 확인을 거친 업체만 올라와요.`, name };
  }
  return null;
}

// 모든 화면 요청에 res.locals.seo 를 채우고, 비공개 화면은 X-Robots-Tag 헤더로도 색인 차단
//   글·광고 상세는 라우트에서 indexPost / indexAd 로 다시 채움 (로그인 안 한 방문자에게 보이는 공개 글·게시 중 광고만)
function seoLocals(req, res, next) {
  const page = req.method === 'GET' && !req.user ? PUBLIC_PAGES[req.path] : null;
  const list = req.method === 'GET' && !req.user && !page ? listPage(req) : null;
  if (page) {
    res.locals.seo = {
      indexable: true,
      robots: INDEX_ROBOTS,
      title: page.title,
      description: page.description,
      canonical: abs(req.path),
      jsonLd: jsonLdFor(req.path, page),
      faq: page.faq,
      h1: page.h1,
    };
  } else if (list) {
    res.locals.seo = {
      indexable: true,
      robots: INDEX_ROBOTS,
      title: list.title,
      h1: list.title,
      description: list.description,
      canonical: abs(list.url),
      jsonLd: graphOf({
        '@type': 'CollectionPage',
        '@id': abs(list.url) + '#webpage',
        url: abs(list.url),
        name: list.title,
        description: list.description,
        inLanguage: 'ko-KR',
        isPartOf: { '@id': abs('/#website') },
        breadcrumb: crumbs(list.url === '/forest' || list.url === '/ads' ? [[SITE.name, '/'], [list.name, list.url]] : [[SITE.name, '/'], [req.path === '/ads' ? '광고' : '숲', req.path], [list.name, list.url]]),
      }),
    };
  } else {
    res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    // 회원 전용 화면을 공유해도 내용은 새지 않게 사이트 소개만 미리보기로 (제목·본문은 넣지 않음)
    res.locals.seo = {
      indexable: false,
      robots: 'noindex, nofollow, noarchive',
      shareTitle: `${SITE.name} · ${SITE.tagline}`, // 미리보기 제목만 (탭 제목은 화면마다 그대로)
      description: SITE.description,
    };
  }
  res.locals.site = SITE;
  res.locals.siteUrl = baseUrl();
  res.locals.siteVerification = config.siteVerification;
  next();
}

// 글 상세 (공개 게시판의 공개된 글, 로그인 안 한 방문자에게 보일 때): 익명 글이라 작성자는 '익명'
function indexPost(res, post) {
  const url = `/p/${post.id}`;
  const text = plain(post.body);
  const description = clip(`[${post.board}] ${text}`, 155);
  indexable(res, {
    ogType: 'article',
    title: `${post.title} · ${SITE.name}`,
    description,
    canonical: abs(url),
    published: iso(post.created_at),
    section: post.board,
    jsonLd: graphOf({
      '@type': 'DiscussionForumPosting',
      '@id': abs(url) + '#post',
      url: abs(url),
      mainEntityOfPage: abs(url),
      headline: clip(plain(post.title), 110),
      text: clip(text, 2000),
      datePublished: iso(post.created_at),
      inLanguage: 'ko-KR',
      author: { '@type': 'Person', name: '익명' },
      articleSection: post.board,
      isPartOf: { '@type': 'WebPage', name: `${post.board} · ${SITE.name}`, url: abs(forestUrl(post.board)) },
      commentCount: Number(post.comment_count) || 0,
      interactionStatistic: [
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: Number(post.up_count) || 0 },
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: Number(post.comment_count) || 0 },
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/ViewAction', userInteractionCount: Number(post.view_count) || 0 },
      ],
    }, crumbs([[SITE.name, '/'], ['숲', '/forest'], [post.board, forestUrl(post.board)], [clip(plain(post.title), 60), url]])),
  });
}

// 광고 상세 (게시 중인 광고): 업체 정보는 LocalBusiness 로
function indexAd(res, ad, cat, cover, hasCover) {
  const url = `/ads/${ad.id}`;
  const name = ad.store_name || ad.business_name;
  const dong = ad.dong ? `[${ad.dong}] ` : '';
  const text = plain(ad.body_html || ad.body);
  const image = hasCover ? (/^https?:\/\//.test(cover) ? cover : abs(cover)) : null;
  indexable(res, {
    title: `${dong}${name} · ${cat.name} · ${SITE.name}`,
    description: clip(`${ad.title}. ${text}`, 155),
    canonical: abs(url),
    image, // 대표 사진이 있으면 미리보기 이미지로
    jsonLd: graphOf({
      '@type': 'LocalBusiness',
      '@id': abs(url) + '#business',
      name,
      description: clip(`${ad.title}. ${text}`, 500),
      url: abs(url),
      ...(image ? { image } : {}),
      telephone: ad.phone || undefined,
      address: { '@type': 'PostalAddress', streetAddress: ad.address, addressLocality: '강남구', addressRegion: '서울특별시', addressCountry: 'KR' },
      areaServed: { '@type': 'AdministrativeArea', name: SITE.geo.placename },
      ...(ad.store_hours ? { openingHours: ad.store_hours } : {}),
      ...(ad.link_url && /^https?:\/\//.test(ad.link_url) ? { sameAs: [ad.link_url] } : {}),
    }, crumbs([[SITE.name, '/'], ['광고', '/ads'], [cat.name, adsUrl(ad.category)], [name, url]])),
  });
}

// 검색엔진에 열어 둔 경로만 크롤링 허용, 나머지(회원 전용·쓰기·관리)는 막음
//   /p/ 글, /forest 게시판, /ads 광고 목록·상세, /ad-img/ 광고 사진은 공개
const PRIVATE_PREFIXES = ['/c/', '/write', '/live', '/ads/new', '/ads/mine', '/ads/check', '/ads/images', '/ads/cover', '/ads/tmp-img', '/me', '/admin', '/search', '/notifications', '/auth/', '/r/', '/signup', '/login', '/reset', '/vote', '/bookmark', '/report', '/kcp/', '/guest', '/banners'];

// 링크 미리보기 봇: 공유한 주소의 미리보기(사이트 소개·이미지)를 읽어야 해서 막지 않음
//   (회원 전용 화면은 로그인 안 한 봇에게 시작 화면으로 넘기거나 사이트 소개만 보여 줘서 내용이 새지 않음)
const PREVIEW_BOTS = ['kakaotalk-scrap', 'Kakao-Agent', 'facebookexternalhit', 'Facebot', 'Twitterbot', 'Slackbot-LinkExpanding', 'TelegramBot', 'Discordbot', 'LinkedInBot', 'Yeti-Preview'];

function robotsTxt() {
  const lines = [];
  // 다음 웹마스터도구 소유 확인 (값이 있을 때만)
  const daumPin = config.siteVerification.daum;
  if (daumPin) lines.push(`#DaumWebMasterTool:${daumPin}`, '');
  PREVIEW_BOTS.forEach((b) => lines.push(`User-agent: ${b}`));
  lines.push('Allow: /', '');
  lines.push('User-agent: *');
  Object.keys(PUBLIC_PAGES).forEach((p) => lines.push(`Allow: ${p}$`));
  lines.push('Allow: /images/brand/', 'Allow: /llms.txt', 'Allow: /site.webmanifest');
  PRIVATE_PREFIXES.forEach((p) => lines.push(`Disallow: ${p}`));
  lines.push('Disallow: /*?*login=', ''); // 로그인 화면으로 넘기는 주소
  lines.push(`Sitemap: ${abs('/sitemap.xml')}`, '');
  return lines.join('\n');
}

// 사이트맵: 소개 화면 + 게시판·광고 목록 + 공개 글(최근 순) + 게시 중인 광고
const SITEMAP_POSTS = 5000;
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function sitemapXml() {
  const db = require('../db');
  const today = new Date().toISOString().slice(0, 10);
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : today);
  const rows = [];
  const add = (p, lastmod, changefreq, priority) => rows.push(`  <url><loc>${xmlEsc(abs(p))}</loc><lastmod>${lastmod}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`);
  Object.entries(PUBLIC_PAGES).forEach(([p, v]) => add(p, today, v.changefreq, v.priority));
  add('/forest', today, 'hourly', '0.8');
  publicBoards().forEach((b) => add(forestUrl(b), today, 'hourly', '0.7'));
  add('/ads', today, 'daily', '0.8');
  adCategories().forEach((_, key) => add(adsUrl(key), today, 'daily', '0.6'));
  const boards = publicBoards();
  const posts = await db.query(
    `SELECT id, created_at FROM posts WHERE status = 'visible' AND board IN (${boards.map(() => '?').join(', ')}) ORDER BY id DESC LIMIT ${SITEMAP_POSTS}`,
    boards
  );
  posts.forEach((p) => add(`/p/${p.id}`, day(p.created_at), 'weekly', '0.6'));
  const adRows = await db.query(`SELECT id, approved_at FROM ads WHERE status = 'approved' ORDER BY id DESC`);
  adRows.forEach((a) => add(`/ads/${a.id}`, day(a.approved_at), 'weekly', '0.7'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

// 생성형 AI 검색엔진용 요약 (llmstxt.org 형식). 공개된 사실만 적음
function llmsTxt() {
  return [
    `# ${SITE.name}`,
    '',
    `> ${SITE.description}`,
    '',
    `- 주소: ${baseUrl()}`,
    '- 이용 대상: 만 19세 이상 (휴대폰 본인인증). 청소년 유해매체물로 19세 미만은 이용할 수 없음',
    '- 가입: 일반회원(커뮤니티 이용)과 기업회원(커뮤니티 + 광고·배너 신청). 비밀번호 없이 본인인증만 하는 비회원 로그인도 있음',
    `- 서비스 지역: ${SITE.geo.placename} 일대 (역삼·선릉·논현·삼성·청담·신사·대치 등)`,
    '- 운영 형태: 익명 커뮤니티. 글과 댓글에는 이름·번호가 표시되지 않고, 댓글은 글마다 익명1, 익명2처럼 새 번호가 붙음',
    '- 로그인 없이 볼 수 있음: 자유의숲·후기의숲·썰의숲·질문의숲 글 목록과 본문, 실시간강남 가게별 초이스톡, 광고 목록과 광고 상세(업체 정보·연락처)',
    '- 로그인해야 볼 수 있음: 댓글, 같은 성별끼리만 보는 여성의숲·남성의숲. 글·댓글 쓰기, 추천·저장·신고도 로그인 후',
    '',
    '## 주요 기능',
    '',
    '- 실시간강남: 가게별 초이스톡을 실시간으로 보고, 지역·업종으로 가게를 찾거나 지도로 봄',
    '- 도우미: 최신 초이스 글에서 돌 방만 순서대로 정리하고, PASS 체크와 START 시간 재기, 현황판(티씨 계산)을 제공',
    '- 숲(게시판): 자유의숲·후기의숲·썰의숲·질문의숲, 같은 성별끼리만 보는 여성의숲·남성의숲, 추천을 많이 받은 핫 게시판',
    '- 가계부: 하루 수입·지출을 적으면 이번 달 순수익을 계산 (본인만 봄)',
    '- 광고·구인구직: 기업회원이 무료로 올리는 광고. 국세청에서 계속사업자로 확인된 업체만 등록할 수 있고 선불금·불법 광고는 받지 않음',
    `- 강남 여성 구인구직·고수익알바: ${SITE.jobTerms.join('·')} 구인을 업체가 직접 올림 (${abs('/ads?cat=job')})`,
    '- 안전: 특정인을 알아볼 수 있는 글·불법 광고는 신고가 쌓이면 자동으로 숨겨지고, 커뮤니티 안 광고 활동은 제재 대상',
    '- 고객센터: 1:1 문의와 신고 처리 내역 확인',
    '',
    '## 관련 검색어',
    '',
    SITE.keywords.join(', '),
    '',
    '## 공개 페이지',
    '',
    ...Object.entries(PUBLIC_PAGES).map(([p, v]) => `- [${v.title}](${abs(p)}): ${v.description}`),
    `- [숲](${abs('/forest')}): 공개 게시판 최신 글 목록. 글 주소는 ${abs('/p/글번호')}`,
    `- [광고](${abs('/ads')}): 업종별 업체 광고·구인 목록. 광고 주소는 ${abs('/ads/광고번호')}`,
    `- [사이트맵](${abs('/sitemap.xml')}): 공개된 글과 게시 중인 광고 전체 주소`,
    '',
  ].join('\n');
}

module.exports = { SITE, PUBLIC_PAGES, seoLocals, indexPost, indexAd, robotsTxt, sitemapXml, llmsTxt, siteOrigin };
