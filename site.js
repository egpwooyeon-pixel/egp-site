/* 공개 페이지: 관리자에서 저장한 설정(공지 배너·색상·문구·회사 정보)을 적용하고, 켜져 있을 때만 방문 통계를 기록합니다. */
(function(){
var C=window.EGP||{},U=C.SUPABASE_URL,K=C.SUPABASE_ANON_KEY;if(!U||!K)return;
var host=location.hostname;if(host==='localhost'||host==='127.0.0.1'||location.protocol==='file:')return;
var CK='egp_site_cache',HEX=/^#[0-9a-fA-F]{6}$/;
function lines(el,t){if(!el||typeof t!=='string'||!t.trim())return;el.textContent='';t.split('\n').forEach(function(s,i){if(i)el.appendChild(document.createElement('br'));el.appendChild(document.createTextNode(s))})}
function safeUrl(u){return typeof u==='string'&&(/^https?:\/\//i.test(u)||/^\/[^\/]/.test(u)||/^#/.test(u))?u:''}
function banner(b){var old=document.getElementById('egp-banner');if(old)old.remove();
 if(!b||!b.on||typeof b.text!=='string'||!b.text.trim())return;
 var d=document.createElement('div');d.id='egp-banner';d.setAttribute('role','status');
 d.style.cssText='text-align:center;padding:10px 16px;font-size:14px;font-weight:700;line-height:1.5;background:'+(HEX.test(b.bg)?b.bg:'#c6f55b')+';color:'+(HEX.test(b.color)?b.color:'#1c1f2b');
 var l=safeUrl(b.link);if(l){var a=document.createElement('a');a.href=l;a.textContent=b.text;a.style.cssText='color:inherit;text-decoration:underline';d.appendChild(a)}else d.textContent=b.text;
 document.body.insertBefore(d,document.body.firstChild)}
function theme(t){var r=document.documentElement.style;[['lime','--lime'],['pur','--pur-d'],['navy','--navy']].forEach(function(p){if(t&&HEX.test(t[p[0]]))r.setProperty(p[1],t[p[0]]);else r.removeProperty(p[1])})}
function hero(s){var h=s[/hospital/.test(location.pathname)?'hero_hospital':'hero_index'];if(!h)return;
 lines(document.querySelector('.hero-card h1'),h.title);lines(document.querySelector('.hero-card > p:not(.pill)'),h.sub)}
function company(c){if(!c)return;document.querySelectorAll('[data-co]').forEach(function(e){var v=c[e.getAttribute('data-co')];if(typeof v==='string'&&v.trim())e.textContent=v})}
var SLT=null,DEFSL={on:true,sec:5,items:[{title:'무료 홈페이지 진단',link:'/diag.html',img:'assets/slides/s1.jpg'},{title:'병원 다국어 홈페이지',link:'/hospital.html',img:'assets/slides/s2.jpg'},{title:'AI 카드결제 타겟 마케팅',link:'/pay-ai.html',img:'assets/slides/s3.jpg'}]};
function slides(v){var old=document.getElementById('egpPop');if(old)old.remove();
 if(SLT){clearInterval(SLT);SLT=null}
 if(!document.body.hasAttribute('data-pop'))return;
 var today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 try{if(localStorage.getItem('egp_pop_hide')===today)return}catch(e){}
 if(!v||v.on!==true||!Array.isArray(v.items))return;
 var pre=U+'/storage/v1/object/public/banners/';
 var items=v.items.filter(function(i){return i&&typeof i.img==='string'&&(i.img.indexOf(pre)===0&&!/[\s"'<>]/.test(i.img)||/^assets\/slides\/[\w-]+\.jpg$/.test(i.img))}).slice(0,8);if(!items.length)return;
 var sec=Math.min(Math.max(parseInt(v.sec,10)||5,3),15),cur=0,slidesEl=[],tabs=[];
 var wrap=document.createElement('div');wrap.className='sl-in';
 var stage=document.createElement('div');stage.className='sl-stage';stage.setAttribute('role','group');stage.setAttribute('aria-roledescription','슬라이드');stage.setAttribute('aria-label','안내 슬라이드');
 var nav=document.createElement('div');nav.className='sl-nav';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','슬라이드 선택');
 items.forEach(function(it,i){
  var t=typeof it.title==='string'&&it.title.trim()?it.title.trim().slice(0,40):'안내 '+(i+1),l=safeUrl(it.link);
  var d=document.createElement('div');d.className='sl-s';
  var im=document.createElement('img');im.src=it.img;im.alt=t;im.decoding='async';if(i)im.loading='lazy';
  if(l){var a=document.createElement('a');a.href=l;a.appendChild(im);d.appendChild(a)}else d.appendChild(im);
  stage.appendChild(d);slidesEl.push(d);
  var b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.textContent=t;b.addEventListener('click',function(){go(i);restart()});nav.appendChild(b);tabs.push(b)});
 function go(n){cur=(n+items.length)%items.length;
  slidesEl.forEach(function(d,i){var on=i===cur;d.classList.toggle('on',on);d.setAttribute('aria-hidden',on?'false':'true');var a=d.querySelector('a');if(a)a.tabIndex=on?0:-1});
  tabs.forEach(function(b,i){b.classList.toggle('on',i===cur);b.setAttribute('aria-selected',i===cur?'true':'false')});
  var b=tabs[cur];if(nav.scrollWidth>nav.clientWidth+2&&nav.clientHeight<80)nav.scrollTo({left:b.offsetLeft-nav.clientWidth/2+b.offsetWidth/2,behavior:'smooth'})}
 var rm=window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches,hold=false;
 function restart(){if(SLT){clearInterval(SLT);SLT=null}if(items.length>1&&!rm)SLT=setInterval(function(){if(!hold&&!document.hidden)go(cur+1)},sec*1000)}
 ['mouseenter','focusin','touchstart'].forEach(function(e){wrap.addEventListener(e,function(){hold=true},{passive:true})});
 ['mouseleave','focusout','touchend'].forEach(function(e){wrap.addEventListener(e,function(){hold=false},{passive:true})});
 var x0=null;stage.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
 stage.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>40){go(cur+(dx<0?1:-1));restart()}},{passive:true});
 wrap.appendChild(stage);if(items.length>1)wrap.appendChild(nav);else wrap.classList.add('one');
 var pop=document.createElement('div');pop.id='egpPop';pop.className='egp-pop';
 var box=document.createElement('div');box.className='egp-pop-box';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','안내 팝업');
 var x=document.createElement('button');x.type='button';x.className='egp-pop-x';x.setAttribute('aria-label','팝업 닫기');x.textContent='×';
 var ft=document.createElement('div');ft.className='egp-pop-ft';
 var td=document.createElement('button');td.type='button';td.textContent='오늘은 그만 볼게요';
 var cl=document.createElement('button');cl.type='button';cl.textContent='닫기';ft.appendChild(td);ft.appendChild(cl);
 var prev=document.activeElement;
 function close(){if(SLT){clearInterval(SLT);SLT=null}document.removeEventListener('keydown',key);pop.remove();document.documentElement.classList.remove('egp-pop-open');try{prev&&prev.focus&&prev.focus()}catch(e){}}
 function key(e){if(e.key==='Escape')close();else if(e.key==='Tab'){var f=box.querySelectorAll('button,a[href]'),fl=[].filter.call(f,function(n){return n.tabIndex>=0&&!n.closest('[aria-hidden="true"]')});if(!fl.length)return;var a=fl[0],z=fl[fl.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
 x.addEventListener('click',close);cl.addEventListener('click',close);
 td.addEventListener('click',function(){try{localStorage.setItem('egp_pop_hide',today)}catch(e){}close()});
 pop.addEventListener('click',function(e){if(e.target===pop)close()});
 box.appendChild(wrap);box.appendChild(ft);box.appendChild(x);pop.appendChild(box);
 setTimeout(function(){if(document.getElementById('egpPop'))return;document.body.appendChild(pop);document.documentElement.classList.add('egp-pop-open');document.addEventListener('keydown',key);go(0);restart();x.focus()},500)}
function apply(s){try{banner(s.banner);theme(s.theme);hero(s);company(s.company);slides(s.slides||DEFSL)}catch(e){}}
var AN=null;
function ok(a){if(!a||a.enabled!==true||navigator.doNotTrack==='1')return false;
 if(/bot|crawl|spider|headless|lighthouse|preview/i.test(navigator.userAgent))return false;
 try{if(localStorage.getItem('egp_admin'))return false}catch(e){}
 return true}
function send(p,ref){var sid;try{sid=sessionStorage.getItem('egp_sid');if(!sid){sid=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():String(Math.random()).slice(2)+String(Date.now());sessionStorage.setItem('egp_sid',sid)}}catch(e){return}
 fetch(U+'/rest/v1/pageviews',{method:'POST',keepalive:true,headers:{apikey:K,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({path:p.slice(0,200),sid:sid.slice(0,64),ref:ref?ref.slice(0,100):null})}).catch(function(){})}
function track(a){AN=a;if(!ok(a))return;
 var p=location.pathname.replace(/index\.html$/,'');if(p.charAt(0)!=='/')p='/'+p;
 var ref='';try{ref=document.referrer?new URL(document.referrer).hostname:''}catch(e){}if(ref===host)ref='';
 send(p,ref)}
/* 제안서 다운로드 클릭 집계: 통계가 켜져 있을 때만 '/download/proposal' 경로로 기록 */
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-dl]');if(a&&ok(AN))send('/download/'+String(a.getAttribute('data-dl')).replace(/[^a-z0-9-]/gi,'').slice(0,40),'')});
var c=null;try{c=JSON.parse(localStorage.getItem(CK)||'null')}catch(e){}
function run(){if(c)apply(c);
 fetch(U+'/rest/v1/site_settings?select=key,value',{headers:{apikey:K}}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(rows){var s={};rows.forEach(function(x){s[x.key]=x.value});try{localStorage.setItem(CK,JSON.stringify(s))}catch(e){}apply(s);track(s.analytics)}).catch(function(){})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();
