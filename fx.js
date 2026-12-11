/* 등장 효과: ① 스크롤 시 순서대로 나타남 ② 히어로 제목 줄별 등장 ③ 메인 ChatGPT 답변 카드 반복 연출.
   모션 줄이기 설정이거나 IntersectionObserver가 없으면 아무것도 바꾸지 않고 완성된 화면을 그대로 보여줍니다. */
(function(){
if(!('IntersectionObserver' in window))return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var root=document.documentElement,$=function(s,c){return [].slice.call((c||document).querySelectorAll(s))};

/* ② 히어로 제목: <br> 기준으로 줄을 나눠 아래에서 위로 올라오게 함 */
var h1=document.querySelector('.hero-card h1');
if(h1&&!h1.querySelector('.ln')){var parts=h1.innerHTML.split(/<br\s*\/?>/i);
 h1.innerHTML=parts.map(function(t){return '<span class="ln"><span>'+t+'</span></span>'}).join('');}

/* ① 등장 대상 */
var single='section:not(#market) .wrap>.eyebrow,section:not(#market) .wrap>h2,section:not(#market) .wrap>.sub,section:not(#market) .wrap>.note,section:not(#market) .wrap>.pnote,section:not(#market) .wrap>.pbn,section:not(#market) .wrap>.stabs,section:not(#market) .wrap>.tbl,section:not(#market) .wrap>form.inq,section:not(#market) .wrap>.demo,section:not(#market) .wrap>.pill,.cta .wrap>*';
var kids='.chips3>*,.cards>*,.s3>*,.g4>*,.pf>li:not(.arr),.worry ul>li,.how>li,.pa-vs>div,.pa-sb>div,.pa-g>div,.ps>li,.ps2>li,.pt-logos>div,.pa-pane:not([hidden]),.flow3>li,.rep,.vs>div,section:not(#market) .wrap>details,.samples>*';
var hero='.hero-card .pill,.hero-card>p,.hero-card .row,.hero-img';
var els=$(single).concat($(kids));
var heroEls=$(hero),lines=$('.hero-card h1 .ln');
heroEls.forEach(function(e,i){e.style.setProperty('--d',(380+i*110)+'ms')});
lines.forEach(function(e,i){e.style.setProperty('--d',(i*140)+'ms')});
els.forEach(function(e){e.classList.add('rv')});heroEls.forEach(function(e){e.classList.add('rv')});lines.forEach(function(e){e.classList.add('rl')});
void root.offsetWidth;root.classList.add('fx-go');   /* 준비가 끝난 뒤에만 전환 효과를 켭니다(첫 화면 깜빡임 방지) */

var hks=$('.hk');hks.forEach(function(e){e.classList.add('hkz');e.style.setProperty('--d',(e.closest('.hero-card')?1000:350)+'ms')});
var io=new IntersectionObserver(function(es){
 var vis=es.filter(function(x){return x.isIntersecting}).sort(function(a,b){return a.boundingClientRect.top-b.boundingClientRect.top||a.boundingClientRect.left-b.boundingClientRect.left});
 vis.forEach(function(x,i){var e=x.target;io.unobserve(e);
  if(!e.style.getPropertyValue('--d'))e.style.setProperty('--d',Math.min(i,5)*80+'ms');
  e.classList.add('on');setTimeout(function(){e.classList.add('done')},1600)})
},{threshold:.12,rootMargin:'0px 0px -6% 0px'});
els.concat(heroEls,lines,hks).forEach(function(e){io.observe(e)});

/* ③ 메인 ChatGPT 답변 카드: 질문 입력 → 답변 등장 → 핵심 문구 강조 → 잠시 후 반복(화면에 보일 때만) */
var card=document.querySelector('.chatcard'),q=card&&card.querySelector('.chat-q'),a=card&&card.querySelector('.chat-a');
if(q&&a){var full=q.textContent,ps=$('p,h4',a),bs=$('b',a),timers=[],run=0,playing=false;
 bs.forEach(function(b){b.classList.add('hl')});
 function T(fn,ms){timers.push(setTimeout(fn,ms))}
 function clear(){timers.forEach(clearTimeout);timers=[]}
 function reset(){q.textContent=full;q.style.minWidth=q.style.minHeight='';
  var r=q.getBoundingClientRect();q.style.minWidth=r.width+'px';q.style.minHeight=r.height+'px';
  q.textContent='';ps.forEach(function(p){p.classList.remove('shown')});bs.forEach(function(b){b.classList.remove('on')});}
 function play(){var my=++run;clear();card.classList.add('cc-go');
  card.classList.remove('cc-out');reset();
  var i=0;function type(){if(my!==run)return;i++;q.textContent=full.slice(0,i);if(i<full.length)T(type,55);else after()}
  function after(){T(function(){ps[0]&&ps[0].classList.add('shown')},350);
   T(function(){bs.forEach(function(b){b.classList.add('on')})},1100);
   T(function(){ps[1]&&ps[1].classList.add('shown')},1900);
   T(function(){ps[2]&&ps[2].classList.add('shown')},2500);
   T(function(){card.classList.add('cc-out')},6200);
   T(function(){if(my===run&&playing)play()},6900)}
  T(type,600)}
 function stop(){run++;clear();playing=false;q.textContent=full;q.style.minWidth=q.style.minHeight='';card.classList.remove('cc-go','cc-out');ps.forEach(function(p){p.classList.remove('shown')});bs.forEach(function(b){b.classList.remove('on')})}
 var cio=new IntersectionObserver(function(es){es.forEach(function(x){
   if(x.isIntersecting&&!document.hidden){if(!playing){playing=true;play()}}else if(playing){stop()}})},{threshold:.35});
 cio.observe(card);
 document.addEventListener('visibilitychange',function(){if(document.hidden&&playing)stop()});
}
})();
