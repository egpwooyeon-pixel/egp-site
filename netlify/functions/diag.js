'use strict';
/* EGP 무료 홈페이지 진단 — 입력한 주소의 첫 화면과 robots.txt·sitemap.xml·llms.txt를 읽어
   60개 안팎의 항목을 규칙으로 판정한다. 외부 서비스·키 없음. 결과는 참고용 자동 점검이다. */
const dns = require('dns');
const net = require('net');
const http = require('http');
const https = require('https');
const zlib = require('zlib');

const UA = 'Mozilla/5.0 (compatible; EGPDiagBot/1.0; +https://medisite.shop/diag.html)';
const UA_AI = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)';
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT = 7000;
const TEST_LOCAL = process.env.DIAG_TEST_ALLOW_LOCAL === '1'; /* 로컬 테스트 전용. 배포 환경에는 설정하지 않는다 */

/* ---------- 안전장치: 내부망 주소 차단 ---------- */
function isPrivateIp(ip) {
  if (TEST_LOCAL && /^127\./.test(ip)) return false;
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    if (p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 192 && p[1] === 0 && p[2] === 0) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::') return true;
    if (/^f[cd]/.test(l) || /^fe[89ab]/.test(l)) return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPrivateIp(m[1]);
    return false;
  }
  return true;
}
function safeLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) {
      const e = new Error('blocked-address'); e.code = 'EBLOCKED'; return cb(e);
    }
    if (options && options.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}

function parseTarget(raw) {
  let s = String(raw || '').trim();
  if (!s || s.length > 300) throw bad('주소를 확인해 주세요.');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch (e) { throw bad('주소 형식이 올바르지 않습니다.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw bad('http 또는 https 주소만 가능합니다.');
  if (u.username || u.password) throw bad('주소 형식이 올바르지 않습니다.');
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  if (!TEST_LOCAL && port !== '80' && port !== '443') throw bad('일반 웹 주소만 점검할 수 있습니다.');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(h)) { if (isPrivateIp(h)) throw bad('점검할 수 없는 주소입니다.'); }
  else if (!h.includes('.') || /\.(local|internal|localhost|lan)$/i.test(h)) throw bad('점검할 수 없는 주소입니다.');
  u.hash = '';
  return u;
}
function bad(m) { const e = new Error(m); e.user = true; return e; }

/* ---------- 가져오기(리다이렉트 3회, 크기·시간 제한) ---------- */
function getOnce(url, ua) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const t0 = Date.now(); let tf = 0;
    const req = lib.request(url, {
      method: 'GET', lookup: safeLookup, timeout: TIMEOUT,
      headers: { 'User-Agent': ua, 'Accept': 'text/html,text/plain,application/xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'ko,en;q=0.8', 'Accept-Encoding': 'gzip, deflate, br' }
    }, res => {
      tf = Date.now() - t0;
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      let stream = res;
      if (enc === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (enc === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      const chunks = []; let n = 0, done = false;
      const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), ttfb: tf, ms: Date.now() - t0, bytes: n }); };
      stream.on('data', c => { n += c.length; if (n > MAX_BYTES) { chunks.push(c.slice(0, c.length - (n - MAX_BYTES))); req.destroy(); finish(); } else chunks.push(c); });
      stream.on('end', finish);
      stream.on('error', e => { if (!done) { done = true; reject(e); } });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })));
    req.on('error', e => reject(e));
    req.end();
  });
}
async function get(urlStr, ua) {
  let u = new URL(urlStr);
  const chain = [u.href];
  for (let i = 0; i <= 3; i++) {
    parseTarget(u.href); /* 매 이동마다 다시 검사 */
    const r = await getOnce(u, ua || UA);
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      if (i === 3) throw Object.assign(new Error('too-many-redirects'), { code: 'EREDIRECT' });
      u = new URL(r.headers.location, u); chain.push(u.href); continue;
    }
    r.finalUrl = u.href; r.chain = chain; return r;
  }
}

/* ---------- 분석 보조 ---------- */
const stripTags = h => h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
function attr(tag, name) { const m = tag.match(new RegExp('\\b' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')); return m ? (m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]) : ''; }
function metas(html) { return (html.match(/<meta\b[^>]*>/gi) || []).map(t => ({ name: (attr(t, 'name') || attr(t, 'property')).toLowerCase(), content: attr(t, 'content') })); }
function metaVal(ms, n) { const m = ms.find(x => x.name === n); return m ? m.content.trim() : ''; }
function jsonLdTypes(html) {
  const types = []; let hasAddr = false, hasTel = false, faq = false, valid = 0, broken = 0;
  (html.match(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []).forEach(s => {
    const body = s.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    let j; try { j = JSON.parse(body); valid++; } catch (e) { broken++; return; }
    (function walk(o) {
      if (Array.isArray(o)) return o.forEach(walk);
      if (!o || typeof o !== 'object') return;
      const t = o['@type']; if (t) [].concat(t).forEach(x => { types.push(String(x)); if (/^FAQPage$/i.test(x)) faq = true; });
      if (o.address) hasAddr = true; if (o.telephone) hasTel = true;
      Object.keys(o).forEach(k => walk(o[k]));
    })(j);
  });
  return { types, hasAddr, hasTel, faq, valid, broken };
}
function parseRobots(txt) {
  const groups = []; let cur = null; const sitemaps = [];
  txt.split(/\r?\n/).forEach(line => {
    line = line.replace(/#.*$/, '').trim(); if (!line) return;
    const i = line.indexOf(':'); if (i < 0) return;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if (k === 'sitemap') sitemaps.push(v);
    else if ((k === 'disallow' || k === 'allow') && cur) cur.rules.push([k, v]);
  });
  return { groups, sitemaps };
}
function botBlocked(rb, bot) {
  const b = bot.toLowerCase();
  let g = rb.groups.find(x => x.agents.includes(b)) || rb.groups.find(x => x.agents.includes('*'));
  if (!g) return false;
  const dis = g.rules.some(r => r[0] === 'disallow' && r[1] === '/');
  const allow = g.rules.some(r => r[0] === 'allow' && r[1] === '/');
  return dis && !allow;
}

const AI_BOTS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'];

/* ---------- 진단 항목 ---------- */
function build(ctx) {
  const { html, headers, finalUrl, robotsTxt, robotsStatus, sitemapOk, llmsOk, aiBotStatus, normalStatus, httpsOk, text } = ctx;
  const X = ctx.extra || {};
  const ms = metas(html); const ld = jsonLdTypes(html);
  const items = []; const add = (id, group, name, status, desc) => items.push({ id, group, name, status, desc: desc || '' });
  const jsSite = text.length < 200 && /<div[^>]+id=["'](root|app|__next|__nuxt)["']/i.test(html);

  /* AI가 읽는 정보 */
  add(1, 'ai', '업체 정보 정리', ld.valid ? (ld.broken ? 'warn' : 'pass') : 'fail',
    ld.valid ? (ld.broken ? '정리된 정보 일부에 오류가 있습니다.' : '') : '업체 정보가 AI·검색엔진이 읽기 쉽게 정리되어 있지 않습니다.');
  const medT = ld.types.find(t => /^(Hospital|MedicalClinic|MedicalBusiness|Physician|Dentist|MedicalOrganization|LocalBusiness|HealthAndBeautyBusiness|ProfessionalService)$/i.test(t));
  const orgT = ld.types.find(t => /^(Organization|WebSite|Corporation)$/i.test(t));
  add(2, 'ai', '병원·업체 유형 정보', medT ? 'pass' : (orgT ? 'warn' : 'fail'),
    medT ? '' : (orgT ? '업체 종류가 구체적으로 표시되어 있지 않습니다.' : '업체 종류를 알 수 있는 표시가 없습니다.'));
  const telRe = /(0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}|1[5-9]\d{2}[-.\s]?\d{4})/;
  const hasTelTxt = telRe.test(text) || /href=["']tel:/i.test(html);
  const hasAddrTxt = /(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충[북남]|전[북남]|경[북남]|제주)[^.]{0,30}(로|길|동|읍|면)\s?\d/.test(text);
  const contact = (ld.hasAddr || hasAddrTxt) + (ld.hasTel || hasTelTxt);
  add(3, 'ai', '주소·전화 등 연락 정보', contact === 2 ? 'pass' : contact === 1 ? 'warn' : 'fail',
    contact === 2 ? '' : contact === 1 ? '주소 또는 전화번호 중 하나만 확인됩니다.' : '첫 화면에서 주소와 전화번호를 확인하기 어렵습니다.');
  const faqTxt = /<details\b/i.test(html) || /(자주\s?묻는|FAQ|Q\.\s|질문과 답변)/i.test(text);
  const faqN = (html.match(/<details\b/gi) || []).length;
  add(4, 'ai', '자주 묻는 질문(FAQ) 구성', faqN >= 3 ? 'pass' : (faqTxt ? 'warn' : 'fail'),
    faqN >= 3 ? '' : (faqTxt ? '질문·답변이 있으나 항목이 적거나 구분이 약합니다.' : '자주 묻는 질문과 답변이 없습니다.'));
  add(5, 'ai', 'AI 안내 정보', llmsOk ? 'pass' : 'fail', llmsOk ? '' : 'AI에게 사이트를 안내하는 정보가 없습니다. (참고 항목입니다.)');
  if (jsSite) add(6, 'ai', '본문 글자 정보량', 'na', '이 방식으로는 본문을 읽지 못해 판정에서 제외합니다.');
  else add(6, 'ai', '본문 글자 정보량', text.length >= 1500 ? 'pass' : text.length >= 500 ? 'warn' : 'fail',
    text.length >= 1500 ? '' : '첫 화면의 글자 정보가 적습니다.');

  /* AI 접근 */
  if (robotsStatus !== 200) add(7, 'ai', 'AI 접근 허용', 'warn', '접근 설정을 확인하지 못했습니다.');
  else {
    const rb = parseRobots(robotsTxt); const blocked = AI_BOTS.filter(b => botBlocked(rb, b));
    add(7, 'ai', 'AI 접근 허용', blocked.length === 0 ? 'pass' : blocked.length === AI_BOTS.length ? 'fail' : 'warn',
      blocked.length === 0 ? '' : 'AI의 접근을 일부 막고 있습니다.');
  }
  const aiBad = [401, 403, 429, 503].includes(aiBotStatus) && normalStatus === 200;
  add(8, 'ai', 'AI 접속 가능 여부', aiBotStatus === 0 ? 'na' : aiBad ? 'fail' : 'pass',
    aiBotStatus === 0 ? '확인하지 못했습니다.' : aiBad ? '일반 접속은 되지만 AI 접속은 차단될 수 있습니다.' : '');
  const robotsMeta = (metaVal(ms, 'robots') + ',' + metaVal(ms, 'googlebot')).toLowerCase();
  const xr = String(headers['x-robots-tag'] || '').toLowerCase();
  const noindex = /noindex/.test(robotsMeta) || /noindex/.test(xr);
  add(9, 'ai', '검색 노출 허용', noindex ? 'fail' : 'pass', noindex ? '검색 결과에서 제외되도록 설정되어 있습니다.' : '');

  /* 검색 기본 */
  const title = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
  add(10, 'search', '페이지 제목', !title ? 'fail' : (title.length < 15 || title.length > 60 ? 'warn' : 'pass'),
    !title ? '검색 결과에 보이는 제목이 없습니다.' : (title.length < 15 || title.length > 60 ? '제목 길이가 너무 짧거나 길어 검색 결과에서 잘리거나 의미가 부족할 수 있습니다.' : ''));
  const desc = metaVal(ms, 'description');
  add(11, 'search', '검색 결과 설명문', !desc ? 'fail' : (desc.length < 70 || desc.length > 160 ? 'warn' : 'pass'),
    !desc ? '검색 결과 아래에 보이는 소개 문구가 없습니다.' : (desc.length < 70 || desc.length > 160 ? '설명문이 너무 짧거나 길어 검색 결과에서 효과가 떨어질 수 있습니다.' : ''));
  const h1n = (html.match(/<h1\b/gi) || []).length;
  add(12, 'search', '대표 제목', h1n === 1 ? 'pass' : h1n === 0 ? 'fail' : 'warn',
    h1n === 1 ? '' : h1n === 0 ? '페이지의 대표 제목이 없습니다.' : '대표 제목이 여러 개라 주제 파악이 어려울 수 있습니다.');
  const h2n = (html.match(/<h2\b/gi) || []).length;
  add(13, 'search', '소제목 구성', h2n >= 4 ? 'pass' : h2n >= 2 ? 'warn' : 'fail',
    h2n >= 4 ? '' : h2n >= 2 ? '소제목이 적어 내용 구분이 약합니다.' : '내용이 소제목으로 나뉘어 있지 않습니다.');
  const can = (html.match(/<link\b[^>]*rel=["']?canonical["']?[^>]*>/i) || [])[0];
  add(14, 'search', '대표 주소 지정', can && attr(can, 'href') ? 'pass' : 'fail', can && attr(can, 'href') ? '' : '대표 주소 지정이 없어 비슷한 주소로 검색 평가가 나뉠 수 있습니다.');
  const vp = metaVal(ms, 'viewport');
  add(15, 'search', '모바일 화면 설정', /width\s*=\s*device-width/i.test(vp) ? 'pass' : 'fail', /width\s*=\s*device-width/i.test(vp) ? '' : '모바일 화면 설정이 없어 휴대폰에서 작게 보이거나 깨질 수 있습니다.');
  const lang = (html.match(/<html\b[^>]*\blang\s*=\s*["']?([\w-]+)/i) || [])[1];
  add(16, 'search', '사이트 언어 표시', lang ? 'pass' : 'fail', lang ? '' : '사이트 언어 정보가 없어 검색엔진이 언어를 판단하기 어렵습니다.');
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const withAlt = imgs.filter(t => (attr(t, 'alt') || '').trim()).length;
  const ratio = imgs.length ? withAlt / imgs.length : 1;
  add(17, 'search', '이미지 설명', !imgs.length ? 'na' : ratio >= 0.95 ? 'pass' : ratio >= 0.6 ? 'warn' : 'fail',
    !imgs.length ? '이미지가 없어 판정에서 제외합니다.' : ratio >= 0.95 ? '' : '이미지 ' + imgs.length + '개 중 ' + withAlt + '개만 설명이 있어 검색엔진과 AI가 이미지를 이해하기 어렵습니다.');

  /* 공유·기술 */
  const og = ['og:title', 'og:description', 'og:image'].filter(k => metaVal(ms, k)).length;
  add(18, 'search', '공유 미리보기', og === 3 ? 'pass' : og >= 1 ? 'warn' : 'fail',
    og === 3 ? '' : og >= 1 ? '카카오톡·SNS 공유 정보(제목·설명·이미지) 중 일부가 없습니다.' : '카카오톡·SNS로 공유할 때 제목·설명·이미지가 제대로 나오지 않을 수 있습니다.');
  add(19, 'search', '보안 연결(HTTPS)', /^https:/i.test(finalUrl) ? 'pass' : (httpsOk ? 'warn' : 'fail'),
    /^https:/i.test(finalUrl) ? '' : (httpsOk ? '보안 연결로 접속은 되지만 기본 주소가 연결되지 않습니다.' : '보안 연결(HTTPS)이 적용되어 있지 않습니다.'));
  add(20, 'search', '사이트 지도', sitemapOk ? 'pass' : 'fail', sitemapOk ? '' : '검색엔진용 사이트 지도를 찾지 못했습니다.');

  /* ===== 추가 항목 ===== */
  const nowMs = Date.now();
  const lower = html.toLowerCase();
  /* 구조화 정보 */
  add(21, 'ai', '정보표 오류 여부', !ld.valid && !ld.broken ? 'na' : ld.broken ? 'fail' : 'pass', ld.broken ? '업체 정보표에 읽을 수 없는 오류가 있어 AI가 정보를 못 읽을 수 있습니다.' : (!ld.valid ? '정리된 정보표가 없어 판정에서 제외합니다.' : ''));
  const linked = /"@graph"|"@id"|"sameAs"/.test(html);
  add(22, 'ai', '정보 연결 구조', ld.valid ? (linked ? 'pass' : 'warn') : 'fail', ld.valid ? (linked ? '' : '정보표가 서로 연결되어 있지 않아 AI가 한 업체의 정보로 묶어 읽기 어렵습니다.') : '업체 정보가 연결된 구조로 정리되어 있지 않습니다.');
  const crumbLd = ld.types.some(t => /^BreadcrumbList$/i.test(t));
  const crumbHtml = /aria-label=["']?breadcrumb/i.test(html) || /class=["'][^"']*breadcrumb/i.test(html);
  add(23, 'ai', '페이지 위치 안내 정보', crumbLd ? 'pass' : crumbHtml ? 'warn' : 'fail', crumbLd ? '' : crumbHtml ? '화면에는 현재 위치가 있으나 AI·검색엔진용 정보로는 등록되어 있지 않습니다.' : '현재 페이지가 사이트의 어디에 있는지 알려주는 정보가 없습니다.');
  const pageT = ld.types.some(t => /^(WebPage|AboutPage|ContactPage|CollectionPage|MedicalWebPage|Article|BlogPosting|NewsArticle|ProfilePage|FAQPage)$/i.test(t));
  add(24, 'ai', '페이지 유형 정보', pageT ? 'pass' : ld.valid ? 'warn' : 'fail', pageT ? '' : '이 페이지가 어떤 종류(소개·상담·글 등)인지 AI에게 알려주는 정보가 없습니다.');
  const hoursLd = /"openingHours(Specification)?"/.test(html);
  const hoursTx = /(진료\s?시간|영업\s?시간|운영\s?시간|점심\s?시간|휴진|정기\s?휴무)/.test(text);
  add(25, 'ai', '운영시간 정보', hoursLd ? 'pass' : hoursTx ? 'warn' : 'fail', hoursLd ? '' : hoursTx ? '운영시간은 글로 있으나 AI가 읽는 정보로는 등록되어 있지 않습니다.' : '진료·영업 시간 정보를 찾지 못했습니다.');
  const logoLd = /"logo"|"image"/.test(html);
  add(26, 'ai', '대표 이미지·로고 정보', logoLd ? 'pass' : metaVal(ms, 'og:image') ? 'warn' : 'fail', logoLd ? '' : '업체를 대표하는 이미지·로고 정보가 정보표에 없습니다.');

  /* AI 접근 */
  const lb = X.llmsBody || '';
  const llmsLinks = (lb.match(/https?:\/\//g) || []).length;
  add(27, 'ai', 'AI 안내문 구성 품질', llmsOk ? (lb.length >= 400 && llmsLinks >= 3 ? 'pass' : 'warn') : 'fail', llmsOk ? (lb.length >= 400 && llmsLinks >= 3 ? '' : 'AI 안내문이 짧거나 주요 페이지 안내가 부족합니다.') : 'AI 안내문이 없어 구성을 확인할 수 없습니다.');
  add(28, 'ai', 'AI 상세 지식 문서', X.llmsFullOk ? 'pass' : 'fail', X.llmsFullOk ? '' : 'AI가 참고할 수 있는 상세 안내 문서가 없습니다.');
  const rbp = robotsStatus === 200 ? parseRobots(robotsTxt) : { sitemaps: [] };
  add(29, 'ai', '사이트 지도 알림', rbp.sitemaps.length ? 'pass' : sitemapOk ? 'warn' : 'fail', rbp.sitemaps.length ? '' : sitemapOk ? '사이트 지도는 있으나 접근 설정 파일에 알려주지 않았습니다.' : '검색엔진에 사이트 지도를 알려주지 않았습니다.');

  /* 콘텐츠 구성 */
  const semN = ['main', 'nav', 'header', 'footer', 'article', 'section'].filter(tg => new RegExp('<' + tg + '\\b', 'i').test(html)).length;
  add(30, 'ai', '페이지 영역 구분 구조', semN >= 4 ? 'pass' : semN >= 2 ? 'warn' : 'fail', semN >= 4 ? '' : '머리말·본문·바닥글 등 영역 구분이 약해 AI가 본문 핵심을 가려내기 어렵습니다.');
  const listN = (html.match(/<(ul|ol|table|dl)\b/gi) || []).length;
  const pN = (html.match(/<p\b/gi) || []).length;
  add(31, 'ai', 'AI가 답변하기 좋은 글 구성', listN >= 3 && pN >= 5 && h2n >= 4 ? 'pass' : listN >= 1 && pN >= 3 ? 'warn' : 'fail', listN >= 3 && pN >= 5 && h2n >= 4 ? '' : '목록·표와 문단으로 나뉜 글이 적어 AI가 답변에 그대로 가져가기 어렵습니다.');
  add(32, 'ai', 'FAQ 정보 AI 연결', ld.faq ? 'pass' : 'fail', ld.faq ? '' : '질문·답변이 AI가 읽는 정보로 연결되어 있지 않아 답변에 활용되기 어렵습니다.');
  const personLd = ld.types.some(t => /^(Person|Physician)$/i.test(t));
  const personTx = /(대표\s?원장|원장|전문의|의료진|대표자|대표이사|CEO|Founder|약력|학력|경력)/i.test(text);
  add(33, 'ai', '전문가·대표자 정보', personLd ? 'pass' : personTx ? 'warn' : 'fail', personLd ? '' : personTx ? '대표자·전문가 소개는 있으나 AI가 읽는 정보로는 등록되어 있지 않습니다.' : '대표자나 전문가를 확인할 수 있는 정보가 없습니다.');
  const mapOk = /(map\.naver|map\.kakao|kko\.to|naver\.me|google\.[a-z.]+\/maps|maps\.app\.goo\.gl|maps\.google)/i.test(html) || /"(hasMap|geo)"/.test(html);
  add(34, 'ai', '지역 검색(지도) 정보', mapOk ? 'pass' : 'fail', mapOk ? '' : '지도 링크나 위치 정보가 없어 지역 검색에서 불리할 수 있습니다.');
  const socials = new Set((html.match(/https?:\/\/(www\.)?(instagram\.com|youtube\.com|youtu\.be|blog\.naver\.com|facebook\.com|pf\.kakao\.com|tiktok\.com|band\.us|post\.naver\.com)/gi) || []).map(s => s.toLowerCase().replace(/^https?:\/\/(www\.)?/, '')));
  add(35, 'ai', '공식 SNS 채널 연결', socials.size >= 2 ? 'pass' : socials.size === 1 ? 'warn' : 'fail', socials.size >= 2 ? '' : socials.size === 1 ? '공식 채널이 1개만 연결되어 있습니다.' : '공식 SNS·블로그 채널 연결이 없습니다.');
  const blogLink = /href=["'][^"']*(blog|news|column|columns|post|posts|insight|칼럼|소식)/i.test(html) || /(칼럼|블로그|소식|뉴스|공지)/.test(text);
  const articleLd = ld.types.some(t => /^(Article|BlogPosting|NewsArticle)$/i.test(t));
  add(36, 'ai', '칼럼·소식 글 정보', articleLd ? 'pass' : blogLink ? 'warn' : 'fail', articleLd ? '' : blogLink ? '칼럼·소식 메뉴는 있으나 글 정보가 AI가 읽는 형태로 등록되어 있지 않습니다.' : '칼럼·소식 같은 지속적인 글을 찾지 못했습니다.');
  const feed = /<link\b[^>]*rel=["']?alternate["']?[^>]*type=["']?application\/(rss|atom)\+xml/i.test(html);
  add(37, 'ai', '새 글 알림 피드', feed ? 'pass' : 'fail', feed ? '' : '새 글을 검색엔진·AI에 빠르게 알릴 수 있는 피드가 없습니다.');
  let newest = 0;
  (html.match(/"(dateModified|datePublished)"\s*:\s*"([^"]+)"/g) || []).concat(html.match(/<time\b[^>]*datetime=["'][^"']+["']/gi) || []).forEach(s => { const m = s.match(/(\d{4}-\d{2}-\d{2})/); if (m) { const d = Date.parse(m[1]); if (d && d > newest && d <= nowMs + 864e5) newest = d; } });
  const ageDays = newest ? (nowMs - newest) / 864e5 : null;
  add(38, 'ai', '최신 콘텐츠 업데이트', ageDays === null ? 'fail' : ageDays <= 180 ? 'pass' : ageDays <= 365 ? 'warn' : 'fail', ageDays === null ? '글의 작성·수정 날짜가 표시되어 있지 않아 최신 정보인지 판단하기 어렵습니다.' : ageDays <= 180 ? '' : '최근 업데이트가 오래되어 AI가 최신 정보로 선택할 가능성이 낮아집니다.');
  const videoEl = /<video\b|youtube\.com\/embed|youtu\.be|player\.vimeo\.com/i.test(html);
  const videoLd = ld.types.some(t => /^VideoObject$/i.test(t));
  add(39, 'ai', '영상 정보 등록', videoLd ? 'pass' : videoEl ? 'warn' : 'fail', videoLd ? '' : videoEl ? '영상은 있으나 AI가 읽는 정보로는 등록되어 있지 않습니다.' : '소개 영상이 없거나 영상 정보가 등록되어 있지 않습니다.');
  const hreflangN = (html.match(/<link\b[^>]*hreflang=/gi) || []).length;
  add(40, 'ai', '다국어 페이지 연결', hreflangN >= 2 ? 'pass' : 'warn', hreflangN >= 2 ? '' : '언어별 페이지 연결이 없습니다. (한 가지 언어만 제공한다면 참고 항목입니다.)');

  /* 검색 기본 */
  const h1t = (((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const tw = new Set(title.split(/[\s|·\-–—:,]+/).filter(w => w.length >= 2));
  const common = h1t.split(/[\s|·\-–—:,]+/).filter(w => w.length >= 2 && tw.has(w)).length;
  add(41, 'search', '제목과 대표 제목 일치', !title || !h1t ? 'fail' : common >= 1 ? 'pass' : 'warn', !title || !h1t ? '제목 또는 대표 제목이 없어 비교할 수 없습니다.' : common >= 1 ? '' : '페이지 제목과 대표 제목의 주제가 달라 검색엔진이 주제를 헷갈릴 수 있습니다.');
  const lv = (html.match(/<h([1-6])\b/gi) || []).map(s => +s.slice(2, 3));
  let skip = false; for (let i = 1; i < lv.length; i++) if (lv[i] - lv[i - 1] > 1) { skip = true; break; }
  add(42, 'search', '소제목 순서 구조', lv.length < 2 ? 'fail' : skip ? 'warn' : 'pass', lv.length < 2 ? '제목 구조가 거의 없습니다.' : skip ? '제목 단계가 건너뛰어져 내용 구조가 흐트러집니다.' : '');
  const aTags = html.match(/<a\b[^>]*href=[^>]*>[\s\S]*?<\/a>/gi) || [];
  let host = ''; try { host = new URL(finalUrl).hostname.replace(/^www\./, ''); } catch (e) { }
  const internal = aTags.filter(a => { const h = attr(a.match(/<a\b[^>]*>/i)[0], 'href'); return h && !/^(#|mailto:|tel:|javascript:)/i.test(h) && (!/^https?:/i.test(h) || h.includes(host)); }).length;
  add(43, 'search', '내부 링크 구성', internal >= 12 ? 'pass' : internal >= 4 ? 'warn' : 'fail', internal >= 12 ? '' : '사이트 안의 다른 페이지로 이어지는 링크가 적어 검색엔진이 사이트를 파악하기 어렵습니다.');
  const emptyA = aTags.filter(a => !stripTags(a).trim() && !/aria-label=|<img\b[^>]*alt=["'][^"']/i.test(a)).length;
  add(44, 'search', '링크 설명', !aTags.length ? 'fail' : emptyA === 0 ? 'pass' : emptyA <= 2 ? 'warn' : 'fail', !aTags.length ? '링크가 없습니다.' : emptyA === 0 ? '' : '글자나 설명이 없는 링크가 ' + emptyA + '개 있습니다.');
  const generic = imgs.filter(t => { const a = (attr(t, 'alt') || '').trim(); return a && (/^(image|img|photo|picture|banner|사진|이미지|배너|logo|로고)\s*\d*$/i.test(a) || /\.(jpe?g|png|webp|gif)$/i.test(a)); }).length;
  add(45, 'search', '이미지 설명 품질', !withAlt ? (imgs.length ? 'fail' : 'na') : generic / withAlt <= 0.1 ? 'pass' : generic / withAlt <= 0.3 ? 'warn' : 'fail', !withAlt ? (imgs.length ? '이미지 설명이 거의 없습니다.' : '이미지가 없어 판정에서 제외합니다.') : generic / withAlt <= 0.1 ? '' : '“이미지”, 파일명 같은 의미 없는 설명이 많습니다.');

  /* 공유·기술 */
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  const hasIcon = linkTags.some(t => /\brel=["']?(shortcut )?icon/i.test(t));
  add(46, 'search', '브라우저 탭 아이콘', hasIcon ? 'pass' : 'fail', hasIcon ? '' : '브라우저 탭과 검색 결과에 보이는 아이콘이 지정되어 있지 않습니다.');
  const hasApple = linkTags.some(t => /apple-touch-icon/i.test(t));
  add(47, 'search', '모바일 홈 화면 아이콘', hasApple ? 'pass' : 'fail', hasApple ? '' : '휴대폰 홈 화면에 추가할 때 쓰는 아이콘이 없어 빈 화면이나 캡처로 대신 표시됩니다.');
  const ogImg = metaVal(ms, 'og:image'); const ogW = parseInt(metaVal(ms, 'og:image:width'), 10) || 0;
  add(48, 'search', '공유 이미지 품질', !ogImg ? 'fail' : (/^https:\/\//i.test(ogImg) && ogW >= 1200 ? 'pass' : 'warn'), !ogImg ? '공유할 때 보이는 이미지가 없습니다.' : (/^https:\/\//i.test(ogImg) && ogW >= 1200 ? '' : '공유 이미지의 크기 정보(가로 1200px 이상)나 전체 주소 지정이 부족해 흐리게 또는 잘려 보일 수 있습니다.'));
  const tc = metaVal(ms, 'twitter:card');
  add(49, 'search', 'SNS 카드 미리보기', tc ? 'pass' : og >= 1 ? 'warn' : 'fail', tc ? '' : 'X(트위터) 등 일부 SNS에서 큰 이미지 카드로 표시되지 않습니다.');
  add(50, 'search', '보안 주소 자동 이동', X.httpRedirect === 'na' ? 'na' : X.httpRedirect === 'pass' ? 'pass' : 'fail', X.httpRedirect === 'na' ? '확인하지 못해 판정에서 제외합니다.' : X.httpRedirect === 'pass' ? '' : 'http 주소로 접속해도 보안 주소(https)로 자동 이동하지 않습니다.');
  add(51, 'search', '오류 페이지 처리', X.nf === 0 ? 'na' : X.nf === 404 || X.nf === 410 ? 'pass' : X.nf === 200 ? 'fail' : 'warn', X.nf === 0 ? '확인하지 못해 판정에서 제외합니다.' : X.nf === 404 || X.nf === 410 ? '' : X.nf === 200 ? '없는 주소도 정상 페이지로 응답해 검색엔진이 불필요한 페이지를 수집할 수 있습니다.' : '없는 주소에 대한 응답 방식이 일반적이지 않습니다.');
  const sec = ['strict-transport-security', 'x-content-type-options', 'referrer-policy', 'content-security-policy', 'x-frame-options', 'permissions-policy'].filter(h => headers[h]).length;
  add(52, 'search', '보안 설정(헤더)', sec >= 3 ? 'pass' : sec >= 1 ? 'warn' : 'fail', sec >= 3 ? '' : '접속 보안 설정이 부족해 신뢰도와 안정성 점검에서 불리할 수 있습니다.');
  const hasCharset = /<meta\b[^>]*charset=/i.test(html) || /charset=/i.test(String(headers['content-type'] || ''));
  add(53, 'search', '문자 인코딩 지정', hasCharset ? 'pass' : 'warn', hasCharset ? '' : '문자 인코딩이 지정되어 있지 않아 글자가 깨질 수 있습니다.');

  /* 페이지 속도 */
  add(54, 'search', '서버 응답 속도', !X.ttfb ? 'na' : X.ttfb <= 600 ? 'pass' : X.ttfb <= 1500 ? 'warn' : 'fail', !X.ttfb ? '측정하지 못해 판정에서 제외합니다.' : X.ttfb <= 600 ? '' : '서버의 첫 응답이 느립니다. (EGP 점검 서버 기준 약 ' + X.ttfb + 'ms)');
  add(55, 'search', '페이지 로딩 속도', !X.ms ? 'na' : X.ms <= 1500 ? 'pass' : X.ms <= 3500 ? 'warn' : 'fail', !X.ms ? '측정하지 못해 판정에서 제외합니다.' : X.ms <= 1500 ? '' : '첫 화면 문서를 받는 데 시간이 오래 걸립니다. (EGP 점검 서버 기준 약 ' + X.ms + 'ms)');
  const tagN = (html.match(/<[a-z][a-z0-9-]*\b/gi) || []).length;
  add(56, 'search', '페이지 구조 복잡도', tagN <= 1500 ? 'pass' : tagN <= 3000 ? 'warn' : 'fail', tagN <= 1500 ? '' : '화면 구성 요소가 많아 느려지거나 AI가 핵심을 찾기 어려울 수 있습니다.');
  const enc = String(headers['content-encoding'] || '').toLowerCase();
  add(57, 'search', '데이터 압축 전송', !html.length || (X.bytes || 0) < 10240 ? 'pass' : /gzip|br|deflate/.test(enc) ? 'pass' : 'fail', /gzip|br|deflate/.test(enc) || (X.bytes || 0) < 10240 ? '' : '데이터를 압축해서 보내지 않아 로딩이 느려질 수 있습니다.');
  const headHtml = (html.match(/<head\b[\s\S]*?<\/head>/i) || [''])[0];
  const blockJs = (headHtml.match(/<script\b[^>]*\bsrc=[^>]*>/gi) || []).filter(s => !/\b(async|defer)\b/i.test(s) && !/type=["']module/i.test(s)).length;
  const cssN = (headHtml.match(/<link\b[^>]*rel=["']?stylesheet/gi) || []).length;
  add(58, 'search', '화면 표시 지연 요소', blockJs === 0 && cssN <= 5 ? 'pass' : blockJs <= 2 && cssN <= 8 ? 'warn' : 'fail', blockJs === 0 && cssN <= 5 ? '' : '화면이 그려지기 전에 불러오는 스크립트·스타일이 많아 첫 화면이 늦게 보일 수 있습니다.');
  const lazy = imgs.filter(t => /\bloading=["']?lazy/i.test(t)).length; const dims = imgs.filter(t => attr(t, 'width') && attr(t, 'height')).length;
  const modern = imgs.filter(t => /\.(webp|avif)(\?|["' ]|$)/i.test(t)).length;
  const lazyOk = imgs.length <= 3 || lazy / imgs.length >= 0.5; const dimOk = dims / (imgs.length || 1) >= 0.7;
  add(59, 'search', '이미지 최적화', !imgs.length ? 'na' : lazyOk && dimOk && (modern / imgs.length >= 0.3) ? 'pass' : (lazyOk && dimOk) || modern / imgs.length >= 0.5 ? 'warn' : 'fail', !imgs.length ? '이미지가 없어 판정에서 제외합니다.' : lazyOk && dimOk && modern / imgs.length >= 0.3 ? '' : '이미지 크기 지정, 지연 로딩, 최신 형식(WebP 등) 적용이 부족해 페이지가 무겁고 느려질 수 있습니다.');
  const kb = Math.round((X.bytes || html.length) / 1024);
  add(60, 'search', '페이지 용량', kb <= 300 ? 'pass' : kb <= 1000 ? 'warn' : 'fail', kb <= 300 ? '' : '첫 화면 문서가 큽니다. (약 ' + kb + 'KB)');
  const cc = String(headers['cache-control'] || '');
  add(61, 'search', '캐시 설정', cc && !/no-store/i.test(cc) ? 'pass' : (headers.etag || headers['last-modified']) ? 'warn' : 'fail', cc && !/no-store/i.test(cc) ? '' : '재방문 때 빠르게 열리도록 하는 캐시 설정이 부족합니다.');
  const fileN = (html.match(/<script\b[^>]*\bsrc=/gi) || []).length + (html.match(/<link\b[^>]*rel=["']?stylesheet/gi) || []).length;
  add(62, 'search', '외부 파일 수', fileN <= 15 ? 'pass' : fileN <= 30 ? 'warn' : 'fail', fileN <= 15 ? '' : '불러오는 외부 스크립트·스타일 파일이 많아 로딩이 느려질 수 있습니다.');
  items.sort((a, b) => a.id - b.id);
  return items;
}

function score(items) {
  const w = { pass: 1, warn: 0.4, fail: 0 };
  const CRIT = new Set([1, 7, 9, 10, 11, 12, 15, 19]); /* 핵심 항목은 2배 반영 */
  const wt = i => (CRIT.has(i.id) ? 2 : 1);
  const calc = arr => { const a = arr.filter(i => i.status !== 'na'); const d = a.reduce((s, i) => s + wt(i), 0); return d ? Math.round(a.reduce((s, i) => s + w[i.status] * wt(i), 0) / d * 1000) / 10 : null; };
  const total = calc(items), ai = calc(items.filter(i => i.group === 'ai')), search = calc(items.filter(i => i.group === 'search'));
  const fails = items.filter(i => i.status === 'fail').length;
  let grade = total === null ? '-' : (total >= 90 && fails <= 2) ? 'A' : (total >= 78 && fails <= 6) ? 'B' : total >= 62 ? 'C' : total >= 45 ? 'D' : 'E';
  /* 핵심 기본 설정이 없으면 등급을 제한한다(점수 자체는 그대로) */
  const st = id => (items.find(i => i.id === id) || {}).status;
  const capNotes = []; let cap = null;
  if (st(15) === 'fail') { capNotes.push('모바일 화면 설정이 없어 등급이 제한되었습니다.'); cap = 'C'; }
  if (st(1) === 'fail') { capNotes.push('구조화 데이터가 없어 등급이 제한되었습니다.'); cap = 'C'; }
  if (st(9) === 'fail') { capNotes.push('검색 노출이 막혀 있어 등급이 크게 제한되었습니다.'); cap = 'D'; }
  const order = ['A', 'B', 'C', 'D', 'E'];
  const capped = cap && grade !== '-' && order.indexOf(grade) < order.indexOf(cap);
  if (capped) grade = cap;
  return { total, ai, search, grade, capped: !!capped, capNotes: capped ? capNotes : [] };
}

async function analyze(target) {
  const u = target;
  let home;
  try { home = await get(u.href, UA); }
  catch (e) {
    if (e.code === 'EBLOCKED') throw bad('점검할 수 없는 주소입니다.');
    const code = e.code || '';
    const m = code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? '주소를 찾을 수 없습니다. 주소를 다시 확인해 주세요.' : code === 'ETIMEOUT' ? '사이트 응답이 너무 늦어 점검하지 못했습니다.' : '사이트에 접속하지 못했습니다.';
    throw bad(m);
  }
  if ([401, 403, 429, 503].includes(home.status)) { const e = bad('이 사이트는 자동 접속을 막고 있어 점검할 수 없습니다. (보안 설정 때문일 수 있습니다.)'); e.blocked = true; throw e; }
  if (home.status >= 400) throw bad('사이트가 오류(' + home.status + ')를 반환해 점검하지 못했습니다.');
  const origin = new URL(home.finalUrl).origin;
  const side = async (path, ua) => { try { return await get(origin + path, ua); } catch (e) { return { status: 0, body: '', headers: {} }; } };
  let httpsOk = /^https:/i.test(home.finalUrl);
  const httpRedirectP = (async () => { try { const hu = new URL(home.finalUrl); const hr = await getOnce(new URL('http://' + hu.host + '/'), UA); return (hr.status >= 300 && hr.status < 400 && /^https:/i.test(String(hr.headers.location || '').trim())) ? 'pass' : (hr.status >= 200 && hr.status < 300 ? 'fail' : 'na'); } catch (e) { return 'na'; } })();
  const [robots, llms, aiHome, llmsFull, nf, httpRedirect] = await Promise.all([side('/robots.txt'), side('/llms.txt'), get(home.finalUrl, UA_AI).catch(() => ({ status: 0 })), side('/llms-full.txt'), side('/egp-diag-' + Math.random().toString(36).slice(2, 10) + '-404'), httpRedirectP]);
  let smUrls = ['/sitemap.xml'];
  const rb = robots.status === 200 ? parseRobots(robots.body) : { sitemaps: [] };
  rb.sitemaps.slice(0, 1).forEach(s => { try { const x = new URL(s, origin); if (x.origin === origin) smUrls.unshift(x.pathname + x.search); } catch (e) { } });
  let sitemapOk = false;
  for (const p of smUrls) { const r = await side(p); if (r.status === 200 && /<(urlset|sitemapindex)\b/i.test(r.body)) { sitemapOk = true; break; } }
  if (!httpsOk) { try { const r = await get('https://' + new URL(home.finalUrl).host + '/', UA); httpsOk = r.status > 0 && r.status < 400; } catch (e) { } }
  const html = home.body || '';
  const text = stripTags(html);
  const llmsOk = llms.status === 200 && llms.body.trim().length > 30 && !/^\s*<(!doctype|html)/i.test(llms.body);
  const items = build({ html, headers: home.headers || {}, finalUrl: home.finalUrl, robotsTxt: robots.body || '', robotsStatus: robots.status, sitemapOk, llmsOk, aiBotStatus: aiHome.status || 0, normalStatus: home.status, httpsOk, text, extra: { ttfb: home.ttfb || 0, ms: home.ms || 0, bytes: home.bytes || 0, llmsBody: llms.body || '', llmsFullOk: llmsFull.status === 200 && llmsFull.body.trim().length > 100 && !/^\s*<(!doctype|html)/i.test(llmsFull.body), httpRedirect, nf: nf.status || 0 } });
  const sc = score(items);
  return { ok: true, url: home.finalUrl, checkedAt: new Date().toISOString(), score: sc, counts: { total: items.filter(i => i.status !== 'na').length, pass: items.filter(i => i.status === 'pass').length, warn: items.filter(i => i.status === 'warn').length, fail: items.filter(i => i.status === 'fail').length }, jsSite: items.some(i => i.id === 6 && i.status === 'na'), items };
}

/* ---------- 요청 처리(간단한 횟수 제한 포함) ---------- */
const hits = new Map();
function limited(ip) {
  const now = Date.now(), win = 3600e3, max = 12;
  const a = (hits.get(ip) || []).filter(t => now - t < win);
  if (a.length >= max) { hits.set(ip, a); return true; }
  a.push(now); hits.set(ip, a);
  if (hits.size > 2000) hits.clear();
  return false;
}
const json = (code, obj) => ({ statusCode: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: '잘못된 요청입니다.' });
  const ip = (event.headers && (event.headers['x-nf-client-connection-ip'] || String(event.headers['x-forwarded-for'] || '').split(',')[0])) || 'x';
  if (limited(ip)) return json(429, { ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { ok: false, error: '잘못된 요청입니다.' }); }
  try {
    const r = await analyze(parseTarget(body.url));
    return json(200, r);
  } catch (e) {
    if (e.user) return json(200, { ok: false, blocked: !!e.blocked, error: e.message });
    return json(200, { ok: false, error: '점검 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' });
  }
};
exports._t = { parseTarget, isPrivateIp, analyze, parseRobots, botBlocked, build, score };
