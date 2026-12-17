/* AI 질문량 추정 (netlify function)
 * 네이버 검색광고 API(월간 검색량) + 네이버 데이터랩(월별 추이)로 계산한 "추정치"입니다.
 * 키는 Netlify 환경변수에만 둡니다: NAVER_AD_API_KEY, NAVER_AD_SECRET, NAVER_AD_CUSTOMER (필수), NAVER_DL_ID, NAVER_DL_SECRET (선택: 월별 그래프)
 * 선택: AIVOL_SECRET(쿠키 서명), AIVOL_RATIO, AIVOL_SPLIT("60,33,7"), AIVOL_FREE(기본 5), AIVOL_MOCK=1(로컬 시험 전용) */
const crypto = require('crypto');
const CFG = require('./aivol-config.json');

/* ---------- 질문 → 핵심 키워드 (단순 규칙) ---------- */
const DROP = ['추천해줘', '추천해주세요', '추천해', '추천', '알려줘', '알려주세요', '알려', '잘하는곳', '잘하는', '잘하는지', '잘 하는', '좋은곳', '좋은', '유명한', '인기', '순위', '베스트', 'top', '후기', '리뷰', '어디야', '어디에', '어디가', '어디', '어떤', '어느', '있나요', '있어', '있을까', '인가요', '일까', '할까', '해줘', '해주세요', '찾아줘', '찾아', '비교', '가격', '비용', '곳', '업체', '전문', '궁금', '질문'];
const TAIL = /(은|는|이|가|을|를|에서|에|의|도|좀|요|\?|!|\.|,)$/;
function extractKeyword(q) {
  let s = String(q || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const words = s.split(' ').map(w => {
    for (const d of DROP.slice().sort((a, b) => b.length - a.length)) { if (w === d || (w.endsWith(d) && w.length > d.length && d.length >= 2)) { w = w.slice(0, w.length - d.length); } }
    if (w.length > 2 && TAIL.test(w)) w = w.replace(TAIL, '');
    return w;
  }).filter(w => w && !DROP.includes(w) && w.length >= 1);
  return words.slice(0, 3).join('').slice(0, 30);
}

/* ---------- 계산 ---------- */
function params() {
  const ratio = Number(process.env.AIVOL_RATIO) > 0 ? Number(process.env.AIVOL_RATIO) : CFG.ratio;
  let sp = CFG.split;
  if (process.env.AIVOL_SPLIT) { const a = process.env.AIVOL_SPLIT.split(',').map(Number); if (a.length === 3 && a.every(x => x >= 0)) sp = { chatgpt: a[0], gemini: a[1], perplexity: a[2] }; }
  const sum = sp.chatgpt + sp.gemini + sp.perplexity || 1;
  return { ratio, share: { chatgpt: sp.chatgpt / sum, gemini: sp.gemini / sum, perplexity: sp.perplexity / sum } };
}
const round10 = n => (n < 5 ? 0 : Math.round(n / 10) * 10);
function estimate(V, p) {
  const total = V * p.ratio;
  return { total: round10(total), chatgpt: round10(total * p.share.chatgpt), gemini: round10(total * p.share.gemini), perplexity: round10(total * p.share.perplexity) };
}
/* 데이터랩 비율(최대=100)을 가장 최근 완료 월 = V 가 되도록 환산 */
function series(V, data, p) {
  const now = new Date(), cur = now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0');
  const rows = data.filter(d => d.period.slice(0, 7) < cur).slice(-12);
  if (!rows.length) return [];
  const last = rows[rows.length - 1].ratio || 0;
  if (!(last > 0)) return [];
  return rows.map(d => ({ m: d.period.slice(0, 7), v: round10(V * (d.ratio / last) * p.ratio) }));
}
const num = x => { const n = parseInt(String(x).replace(/[^0-9]/g, ''), 10); return /<\s*10/.test(String(x)) ? 5 : (isNaN(n) ? 0 : n); };

/* ---------- 네이버 API ---------- */
async function adVolume(kw) {
  const ts = String(Date.now()), uri = '/keywordstool', key = String(process.env.NAVER_AD_API_KEY).trim(), sec = String(process.env.NAVER_AD_SECRET).trim(), cus = String(process.env.NAVER_AD_CUSTOMER).trim();
  const sig = crypto.createHmac('sha256', sec).update(ts + '.GET.' + uri).digest('base64');
  const r = await fetch('https://api.searchad.naver.com' + uri + '?showDetail=1&hintKeywords=' + encodeURIComponent(kw), { headers: { 'X-Timestamp': ts, 'X-API-KEY': key, 'X-Customer': cus, 'X-Signature': sig } });
  if (!r.ok) { let m = ''; try { m = (await r.text()).slice(0, 80); } catch (x) {} throw new Error('ad ' + r.status + ' ' + m); }
  const j = await r.json(); const list = (j.keywordList || []);
  const norm = x => String(x.relKeyword).replace(/\s/g, '').toLowerCase();
  const row = list.find(x => norm(x) === kw) || null;
  const toV = x => num(x.monthlyPcQryCnt) + num(x.monthlyMobileQryCnt);
  return { V: row ? toV(row) : 0, found: !!row, n: list.length, first: list.slice(0, 3).map(x => x.relKeyword + ':' + x.monthlyPcQryCnt + '/' + x.monthlyMobileQryCnt).join(', '), related: list.filter(x => x !== row).sort((a, b) => toV(b) - toV(a)).slice(0, 5).map(x => ({ k: x.relKeyword, v: toV(x) })) };
}
async function dlTrend(kw) {
  const end = new Date(), start = new Date(Date.UTC(end.getUTCFullYear() - 1, end.getUTCMonth() - 1, 1));
  const f = d => d.toISOString().slice(0, 10);
  const r = await fetch('https://openapi.naver.com/v1/datalab/search', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Naver-Client-Id': process.env.NAVER_DL_ID, 'X-Naver-Client-Secret': process.env.NAVER_DL_SECRET }, body: JSON.stringify({ startDate: f(start), endDate: f(end), timeUnit: 'month', keywordGroups: [{ groupName: kw, keywords: [kw] }] }) });
  if (!r.ok) throw new Error('dl ' + r.status);
  const j = await r.json(); return (j.results && j.results[0] && j.results[0].data) || [];
}
function mock(kw) {   // 로컬 시험 전용 (AIVOL_MOCK=1). 실제 서비스에서는 켜지 않습니다.
  let h = 0; for (const c of kw) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const V = 300 + (h % 9000), data = []; const d = new Date();
  for (let i = 13; i >= 0; i--) { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); data.push({ period: t.toISOString().slice(0, 10), ratio: 55 + ((h >> (i % 8)) % 40) + i }); }
  return { ad: { V, found: true, related: [{ k: kw + '추천', v: Math.round(V * .4) }] }, data };
}

/* ---------- 횟수 제한 (쿠키 서명 + IP 보조) ---------- */
const FREE = () => Math.max(1, Number(process.env.AIVOL_FREE) || 5);
const SECRET = () => process.env.AIVOL_SECRET || (process.env.NAVER_AD_SECRET ? 'v1:' + process.env.NAVER_AD_SECRET : 'egp-aivol-fallback');
const sign = s => crypto.createHmac('sha256', SECRET()).update(s).digest('hex').slice(0, 24);
function readCount(cookie) {
  const m = /(?:^|;\s*)av=(\d+)\.(\d+)\.([0-9a-f]+)/.exec(cookie || '');
  if (!m) return 0;
  const [, n, day, sg] = m; if (sg !== sign(n + '.' + day)) return 0;
  return Number(n);   // 한 번 가입 전까지는 누적(기간 제한 없음)
}
function setCookie(n) { const day = Math.floor(Date.now() / 864e5); return `av=${n}.${day}.${sign(n + '.' + day)}; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax`; }
const ipHits = new Map();
function ipLimited(ip) { const now = Date.now(), a = (ipHits.get(ip) || []).filter(t => now - t < 864e5); if (a.length >= FREE() * 4) { ipHits.set(ip, a); return true; } a.push(now); ipHits.set(ip, a); if (ipHits.size > 3000) ipHits.clear(); return false; }
const cache = new Map();

const json = (code, obj, extra) => ({ statusCode: code, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra || {}), body: JSON.stringify(obj) });

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: '잘못된 요청입니다.' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { ok: false, error: '잘못된 요청입니다.' }); }
  const q = String(body.q || '').trim();
  if (q.length < 2 || q.length > 60) return json(200, { ok: false, error: '질문을 2~60자로 입력해 주세요.' });
  const used = readCount(event.headers && (event.headers.cookie || event.headers.Cookie)), free = FREE();
  if (body.peek) return json(200, { ok: true, peek: true, left: Math.max(0, free - used), free });
  if (used >= free) return json(200, { ok: false, limit: true, left: 0, free, error: `무료 조회 ${free}회를 모두 사용했습니다.` });
  const ip = (event.headers && (event.headers['x-nf-client-connection-ip'] || String(event.headers['x-forwarded-for'] || '').split(',')[0])) || 'x';
  if (ipLimited(ip)) return json(200, { ok: false, limit: true, left: 0, free, error: '이 환경에서의 조회가 너무 많습니다. 내일 다시 시도해 주세요.' });
  const kw = extractKeyword(q);
  if (kw.length < 2) return json(200, { ok: false, error: '핵심 키워드를 찾지 못했습니다. 예) 강남 성형외과 추천' });
  const mockOn = process.env.AIVOL_MOCK === '1';
  const hasKeys = process.env.NAVER_AD_API_KEY && process.env.NAVER_AD_SECRET && process.env.NAVER_AD_CUSTOMER;   // 데이터랩 키는 선택(없으면 월별 그래프만 빠짐)
  const hasDl = process.env.NAVER_DL_ID && process.env.NAVER_DL_SECRET;
  if (!hasKeys && !mockOn) return json(200, { ok: false, pending: true, left: free - used, free, error: '데이터 연결을 준비하고 있습니다. 곧 이용하실 수 있습니다.' });
  try {
    const ck = kw + '|' + new Date().toISOString().slice(0, 10); let c = cache.get(ck);
    if (!c) {
      if (mockOn) { c = mock(kw); if (process.env.AIVOL_MOCK_NODL === '1') c.data = []; } else { const [ad, data] = await Promise.all([adVolume(kw), hasDl ? dlTrend(kw).catch(() => []) : Promise.resolve([])]); c = { ad, data }; }
      cache.set(ck, c); if (cache.size > 500) cache.clear();
    }
    const p = params();
    if (!c.ad.found || c.ad.V <= 0) return json(200, { ok: false, nodata: true, keyword: kw, detail: `응답 ${c.ad.n}건, 일치=${c.ad.found}, 앞부분: ${String(c.ad.first).slice(0, 90)}`, left: free - used, free, error: `‘${kw}’의 검색량 데이터를 찾지 못했습니다. 더 일반적인 표현으로 다시 입력해 보세요.` });
    const V = c.ad.V, est = estimate(V, p);
    const n = used + 1;
    return json(200, { ok: true, keyword: kw, naverMonthly: V, est, series: series(V, c.data, p), related: c.ad.related, ratio: p.ratio, share: p.share, left: Math.max(0, free - n), free, mock: mockOn && !hasKeys, asOf: new Date().toISOString().slice(0, 10) }, { 'Set-Cookie': setCookie(n) });
  } catch (e) {
    const code = String(e && e.message || 'error').replace(/[^\w .:-]/g, '').slice(0, 60);   // 비밀 값 없는 오류 종류만 알려줌(원인 파악용)
    let shape = '';   // 값 자체는 알리지 않고 '모양'만 점검(원인 파악용)
    if (/^ad 40/.test(code)) {
      const k = String(process.env.NAVER_AD_API_KEY || '').trim(), sc = String(process.env.NAVER_AD_SECRET || '').trim(), cu = String(process.env.NAVER_AD_CUSTOMER || '').trim();
      shape = ' | 고객ID ' + (/^\d+$/.test(cu) ? cu.length + '자리 숫자' : '숫자 아님') + ', 라이선스 ' + (/^0100000000[0-9a-f]{54}$/i.test(k) ? '모양 정상' : '모양 이상(길이 ' + k.length + ')') + ', 비밀키 길이 ' + sc.length + (/\s/.test(sc) ? '(공백포함)' : '') + (/^0100000000/.test(sc) ? '(라이선스와 같은 모양!)' : '');
    }
    return json(200, { ok: false, detail: code + shape, error: '데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
};
exports._t = { extractKeyword, estimate, series, params, readCount, sign };
