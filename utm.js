/* 광고 유입 기록: 처음 들어온 주소의 광고 구분 값(utm_*, 클릭ID 유무)과 방문 페이지·유입 도메인을 탭이 열려 있는 동안만 기억했다가,
   상담 신청 시 문의 내용 끝에 "[유입] …" 한 줄로 붙입니다. 이름·연락처·IP는 포함하지 않으며 브라우저를 닫으면 사라집니다. */
(function(){
var K='egp_utm',UT=['source','medium','campaign','content','term'],LB={source:'소스',medium:'매체',campaign:'캠페인',content:'콘텐츠',term:'키워드'};
function clean(v){return String(v||'').replace(/[\u0000-\u001f\u007f<>\[\]]/g,' ').replace(/\s+/g,' ').trim().slice(0,60)}
function read(){try{return JSON.parse(sessionStorage.getItem(K)||'null')}catch(e){return null}}
function write(o){try{sessionStorage.setItem(K,JSON.stringify(o))}catch(e){}}
var q;try{q=new URLSearchParams(location.search)}catch(e){q=new URLSearchParams('')}
var cur=read(),found={};
UT.forEach(function(k){var v=clean(q.get('utm_'+k));if(v)found[k]=v});
/* 네이버 검색광고 등에서 붙이는 값(설정한 경우에만 존재) */
var nm=clean(q.get('n_media')),nk=clean(q.get('n_keyword')||q.get('n_query'));
if(nm&&!found.source){found.source='naver';found.medium=found.medium||nm}
if(nk&&!found.term)found.term=nk;
var cid=q.get('gclid')?'gclid':q.get('fbclid')?'fbclid':q.get('wbraid')||q.get('gbraid')?'google':'';
var ref='';try{ref=document.referrer?new URL(document.referrer).hostname:''}catch(e){}if(ref===location.hostname)ref='';
var landing=location.pathname.replace(/index\.html$/,'')||'/';
var hasNew=Object.keys(found).length||cid;
if(hasNew||!cur){/* 새 광고 값이 있으면 덮어쓰고, 처음 방문이면 방문 페이지·유입 도메인만 기록 */
 var o={landing:landing.slice(0,100),ref:clean(ref).slice(0,100)};UT.forEach(function(k){if(found[k])o[k]=found[k]});if(cid)o.cid=cid;write(o)}
window.EGPUTM={tag:function(){var o=read();if(!o)return '';var p=[];
 UT.forEach(function(k){if(o[k])p.push(LB[k]+'='+o[k])});
 if(o.cid)p.push('클릭ID='+o.cid);if(o.landing)p.push('랜딩='+o.landing);if(o.ref)p.push('유입도메인='+o.ref);
 return p.length?'[유입] '+p.join(' / '):''}};
})();
