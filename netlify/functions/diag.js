'use strict';
/* EGP 무료 홈페이지 진단 — 입력한 주소의 첫 화면과 robots.txt·sitemap.xml·llms.txt를 읽어
   20개 항목을 규칙으로 판정한다. 외부 서비스·키 없음. 결과는 참고용 자동 점검이다. */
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
    const req = lib.request(url, {
      method: 'GET', lookup: safeLookup, timeout: TIMEOUT,
      headers: { 'User-Agent': ua, 'Accept': 'text/html,text/plain,application/xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'ko,en;q=0.8', 'Accept-Encoding': 'gzip, deflate, br' }
    }, res => {
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      let stream = res;
      if (enc === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (enc === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      const chunks = []; let n = 0, done = false;
      const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); };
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

/* ---------- 20개 항목 ---------- */
function build(ctx) {
  const { html, headers, finalUrl, robotsTxt, robotsStatus, sitemapOk, llmsOk, aiBotStatus, normalStatus, httpsOk, text } = ctx;
  const ms = metas(html); const ld = jsonLdTypes(html);
  const items = []; const add = (id, group, name, status, desc) => items.push({ id, group, name, status, desc: desc || '' });
  const jsSite = text.length < 200 && /<div[^>]+id=["'](root|app|__next|__nuxt)["']/i.test(html);

  /* AI가 읽는 정보 */
  add(1, 'ai', '구조화 데이터(JSON-LD)', ld.valid ? (ld.broken ? 'warn' : 'pass') : 'fail',
    ld.valid ? (ld.broken ? '구조화 데이터 일부에 오류가 있어 읽히지 않을 수 있습니다.' : '') : '병원 정보를 AI·검색엔진이 정확히 읽을 수 있는 구조화 데이터가 없습니다.');
  const medT = ld.types.find(t => /^(Hospital|MedicalClinic|MedicalBusiness|Physician|Dentist|MedicalOrganization|LocalBusiness|HealthAndBeautyBusiness|ProfessionalService)$/i.test(t));
  const orgT = ld.types.find(t => /^(Organization|WebSite|Corporation)$/i.test(t));
  add(2, 'ai', '병원·업체 유형 정보', medT ? 'pass' : (orgT ? 'warn' : 'fail'),
    medT ? '' : (orgT ? '일반 조직 정보만 있고 병원·의원·전문 서비스업 같은 구체적인 유형이 없습니다.' : '어떤 종류의 업체인지 알려주는 유형 정보가 없습니다.'));
  const telRe = /(0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}|1[5-9]\d{2}[-.\s]?\d{4})/;
  const hasTelTxt = telRe.test(text) || /href=["']tel:/i.test(html);
  const hasAddrTxt = /(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충[북남]|전[북남]|경[북남]|제주)[^.]{0,30}(로|길|동|읍|면)\s?\d/.test(text);
  const contact = (ld.hasAddr || hasAddrTxt) + (ld.hasTel || hasTelTxt);
  add(3, 'ai', '주소·전화 등 연락 정보', contact === 2 ? 'pass' : contact === 1 ? 'warn' : 'fail',
    contact === 2 ? '' : contact === 1 ? '주소 또는 전화번호 중 하나만 확인됩니다.' : '첫 화면에서 주소와 전화번호를 확인하기 어렵습니다.');
  const faqTxt = /<details\b/i.test(html) || /(자주\s?묻는|FAQ|Q\.\s|질문과 답변)/i.test(text);
  add(4, 'ai', '질문·답변(FAQ) 구성', ld.faq ? 'pass' : (faqTxt ? 'warn' : 'fail'),
    ld.faq ? '' : (faqTxt ? '질문·답변 내용은 있으나 AI가 읽는 구조화 표기가 없습니다.' : '고객이 자주 묻는 질문과 답변이 없어 AI의 질문형 답변에 활용되기 어렵습니다.'));
  add(5, 'ai', 'AI 안내 파일(llms.txt)', llmsOk ? 'pass' : 'fail', llmsOk ? '' : 'AI에게 사이트의 핵심 정보를 안내하는 llms.txt 파일이 없습니다. (효과가 검증된 표준은 아니며 참고 항목입니다.)');
  if (jsSite) add(6, 'ai', '본문 글자 정보량', 'na', '화면을 자바스크립트로 그리는 사이트라 이 방식으로는 본문을 읽지 못했습니다. 판정에서 제외합니다.');
  else add(6, 'ai', '본문 글자 정보량', text.length >= 1000 ? 'pass' : text.length >= 300 ? 'warn' : 'fail',
    text.length >= 1000 ? '' : '첫 화면의 글자 정보가 적어(이미지 위주일 수 있음) AI와 검색엔진이 읽을 내용이 부족합니다.');

  /* AI 접근 */
  if (robotsStatus !== 200) add(7, 'ai', 'AI 봇 접근 허용(robots.txt)', 'warn', 'robots.txt를 읽지 못했습니다. 없으면 기본적으로 허용되지만, 안내 파일을 두는 것이 좋습니다.');
  else {
    const rb = parseRobots(robotsTxt); const blocked = AI_BOTS.filter(b => botBlocked(rb, b));
    add(7, 'ai', 'AI 봇 접근 허용(robots.txt)', blocked.length === 0 ? 'pass' : blocked.length === AI_BOTS.length ? 'fail' : 'warn',
      blocked.length === 0 ? '' : 'robots.txt에서 일부 AI 봇(' + blocked.join(', ') + ')의 접근을 막고 있습니다.');
  }
  const aiBad = [401, 403, 429, 503].includes(aiBotStatus) && normalStatus === 200;
  add(8, 'ai', 'AI 봇 이름으로 접속 가능 여부', aiBotStatus === 0 ? 'na' : aiBad ? 'fail' : 'pass',
    aiBotStatus === 0 ? '확인하지 못했습니다.' : aiBad ? '일반 접속은 되지만 AI 봇 이름으로 접속하면 차단됩니다(방화벽·보안 설정 가능성).' : '');
  const robotsMeta = (metaVal(ms, 'robots') + ',' + metaVal(ms, 'googlebot')).toLowerCase();
  const xr = String(headers['x-robots-tag'] || '').toLowerCase();
  const noindex = /noindex/.test(robotsMeta) || /noindex/.test(xr);
  add(9, 'ai', '검색 노출 허용(noindex 아님)', noindex ? 'fail' : 'pass', noindex ? '검색 결과에서 제외하라는 noindex 설정이 있습니다.' : '');

  /* 검색 기본 */
  const title = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
  add(10, 'search', '페이지 제목', !title ? 'fail' : (title.length < 10 || title.length > 70 ? 'warn' : 'pass'),
    !title ? '검색 결과에 보이는 제목이 없습니다.' : (title.length < 10 || title.length > 70 ? '제목 길이가 너무 짧거나 길어(권장 약 10~60자) 검색 결과에서 잘리거나 의미가 부족할 수 있습니다.' : ''));
  const desc = metaVal(ms, 'description');
  add(11, 'search', '검색 결과 설명문', !desc ? 'fail' : (desc.length < 50 || desc.length > 170 ? 'warn' : 'pass'),
    !desc ? '검색 결과 아래에 보이는 소개 문구가 없습니다.' : (desc.length < 50 || desc.length > 170 ? '설명문이 너무 짧거나 길어(권장 약 70~150자) 검색 결과에서 효과가 떨어질 수 있습니다.' : ''));
  const h1n = (html.match(/<h1\b/gi) || []).length;
  add(12, 'search', '대표 제목(H1)', h1n === 1 ? 'pass' : h1n === 0 ? 'fail' : 'warn',
    h1n === 1 ? '' : h1n === 0 ? '페이지의 핵심 주제를 알려주는 대표 제목(H1)이 없습니다.' : '대표 제목이 ' + h1n + '개라 주제 파악이 어려울 수 있습니다(권장 1개).');
  const h2n = (html.match(/<h2\b/gi) || []).length;
  add(13, 'search', '소제목(H2) 구조', h2n >= 3 ? 'pass' : h2n >= 1 ? 'warn' : 'fail',
    h2n >= 3 ? '' : h2n >= 1 ? '소제목이 적어 내용 구분이 약합니다.' : '내용이 소제목으로 나뉘어 있지 않아 AI가 질문에 맞는 부분을 찾기 어렵습니다.');
  const can = (html.match(/<link\b[^>]*rel=["']?canonical["']?[^>]*>/i) || [])[0];
  add(14, 'search', '대표 주소(canonical)', can && attr(can, 'href') ? 'pass' : 'fail', can && attr(can, 'href') ? '' : '대표 주소 지정이 없어 비슷한 주소로 검색 평가가 나뉠 수 있습니다.');
  const vp = metaVal(ms, 'viewport');
  add(15, 'search', '모바일 화면 설정', /width\s*=\s*device-width/i.test(vp) ? 'pass' : 'fail', /width\s*=\s*device-width/i.test(vp) ? '' : '모바일 화면 설정(viewport)이 없어 휴대폰에서 작게 보이거나 깨질 수 있습니다.');
  const lang = (html.match(/<html\b[^>]*\blang\s*=\s*["']?([\w-]+)/i) || [])[1];
  add(16, 'search', '사이트 언어 표시', lang ? 'pass' : 'fail', lang ? '' : '사이트 언어 정보가 없어 검색엔진이 언어를 판단하기 어렵습니다.');
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const withAlt = imgs.filter(t => (attr(t, 'alt') || '').trim()).length;
  const ratio = imgs.length ? withAlt / imgs.length : 1;
  add(17, 'search', '이미지 설명(alt)', !imgs.length ? 'na' : ratio >= 0.8 ? 'pass' : ratio >= 0.4 ? 'warn' : 'fail',
    !imgs.length ? '이미지가 없어 판정에서 제외합니다.' : ratio >= 0.8 ? '' : '이미지 ' + imgs.length + '개 중 ' + withAlt + '개만 설명이 있어 검색엔진과 AI가 이미지를 이해하기 어렵습니다.');

  /* 공유·기술 */
  const og = ['og:title', 'og:description', 'og:image'].filter(k => metaVal(ms, k)).length;
  add(18, 'search', '공유 미리보기(OG)', og === 3 ? 'pass' : og >= 1 ? 'warn' : 'fail',
    og === 3 ? '' : og >= 1 ? '카카오톡·SNS 공유 정보(제목·설명·이미지) 중 일부가 없습니다.' : '카카오톡·SNS로 공유할 때 제목·설명·이미지가 제대로 나오지 않을 수 있습니다.');
  add(19, 'search', '보안 연결(HTTPS)', /^https:/i.test(finalUrl) ? 'pass' : (httpsOk ? 'warn' : 'fail'),
    /^https:/i.test(finalUrl) ? '' : (httpsOk ? 'https로 접속은 되지만 기본 주소가 https로 연결되지 않습니다.' : '보안 연결(HTTPS)이 적용되어 있지 않습니다.'));
  add(20, 'search', '사이트 지도(sitemap)', sitemapOk ? 'pass' : 'fail', sitemapOk ? '' : '검색엔진용 사이트 지도(sitemap.xml)를 찾지 못했습니다.');
  return items;
}

function score(items) {
  const w = { pass: 1, warn: 0.5, fail: 0 };
  const calc = arr => { const a = arr.filter(i => i.status !== 'na'); return a.length ? Math.round(a.reduce((s, i) => s + w[i.status], 0) / a.length * 1000) / 10 : null; };
  const total = calc(items), ai = calc(items.filter(i => i.group === 'ai')), search = calc(items.filter(i => i.group === 'search'));
  let grade = total === null ? '-' : total >= 85 ? 'A' : total >= 70 ? 'B' : total >= 55 ? 'C' : total >= 40 ? 'D' : 'E';
  /* 핵심 기본 설정이 없으면 최고 등급을 제한한다(점수 자체는 그대로) */
  const st = id => (items.find(i => i.id === id) || {}).status;
  const capNotes = [];
  if (st(15) === 'fail') capNotes.push('모바일 화면 설정이 없어 최고 등급이 제한되었습니다.');
  if (st(1) === 'fail') capNotes.push('구조화 데이터가 없어 최고 등급이 제한되었습니다.');
  const capped = capNotes.length > 0 && (grade === 'A' || grade === 'B');
  if (capped) grade = 'C';
  return { total, ai, search, grade, capped, capNotes: capped ? capNotes : [] };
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
  if ([401, 403, 429, 503].includes(home.status)) { const e = bad('이 사이트는 자동 접속을 막고 있어 점검할 수 없습니다. (보안 설정·방화벽 때문일 수 있으며, 이 경우 AI 봇도 접근하지 못할 가능성이 있습니다.)'); e.blocked = true; throw e; }
  if (home.status >= 400) throw bad('사이트가 오류(' + home.status + ')를 반환해 점검하지 못했습니다.');
  const origin = new URL(home.finalUrl).origin;
  const side = async (path, ua) => { try { return await get(origin + path, ua); } catch (e) { return { status: 0, body: '', headers: {} }; } };
  let httpsOk = /^https:/i.test(home.finalUrl);
  const [robots, llms, aiHome] = await Promise.all([side('/robots.txt'), side('/llms.txt'), get(home.finalUrl, UA_AI).catch(() => ({ status: 0 }))]);
  let smUrls = ['/sitemap.xml'];
  const rb = robots.status === 200 ? parseRobots(robots.body) : { sitemaps: [] };
  rb.sitemaps.slice(0, 1).forEach(s => { try { const x = new URL(s, origin); if (x.origin === origin) smUrls.unshift(x.pathname + x.search); } catch (e) { } });
  let sitemapOk = false;
  for (const p of smUrls) { const r = await side(p); if (r.status === 200 && /<(urlset|sitemapindex)\b/i.test(r.body)) { sitemapOk = true; break; } }
  if (!httpsOk) { try { const r = await get('https://' + new URL(home.finalUrl).host + '/', UA); httpsOk = r.status > 0 && r.status < 400; } catch (e) { } }
  const html = home.body || '';
  const text = stripTags(html);
  const llmsOk = llms.status === 200 && llms.body.trim().length > 30 && !/^\s*<(!doctype|html)/i.test(llms.body);
  const items = build({ html, headers: home.headers || {}, finalUrl: home.finalUrl, robotsTxt: robots.body || '', robotsStatus: robots.status, sitemapOk, llmsOk, aiBotStatus: aiHome.status || 0, normalStatus: home.status, httpsOk, text });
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
