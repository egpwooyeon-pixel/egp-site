(function(){
var $=function(i){return document.getElementById(i)},f=$('avForm'),q=$('avQ'),btn=$('avBtn'),msg=$('avMsg'),det=$('avDetail'),cur=null,N=12;
var fmt=function(n){return n<10?'10 미만':n.toLocaleString('ko-KR')};
function left(l,fr){$('avLeft').innerHTML='비회원 남은 조회 <b>'+l+'</b> / '+fr+'회'}
function say(t,kind){msg.textContent=t;msg.className='av-msg '+(kind||'');msg.hidden=!t}
function setC(est){document.querySelectorAll('#avCards [data-k]').forEach(function(b){var v=est?est[b.dataset.k]:null;b.textContent=v==null?'—':fmt(v);b.nextElementSibling.hidden=v!=null&&v<10})}
function chart(){
 if(!cur)return;var s=cur.series.slice(-N),box=$('avSvg');box.textContent='';
 if(s.length<2){document.querySelector('.av-chart').hidden=true;return}document.querySelector('.av-chart').hidden=false;
 var W=640,H=240,pl=44,pr=14,pt=16,pb=30,mx=Math.max.apply(null,s.map(function(x){return x.v}))||1,top=Math.ceil(mx*1.15/10)*10;
 var X=function(i){return pl+(W-pl-pr)*i/(s.length-1)},Y=function(v){return pt+(H-pt-pb)*(1-v/top)};
 var ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('role','img');
 function el(n,a,t){var e=document.createElementNS(ns,n);for(var k in a)e.setAttribute(k,a[k]);if(t!=null)e.textContent=t;svg.appendChild(e);return e}
 for(var g=0;g<=4;g++){var v=top*g/4,y=Y(v);el('line',{x1:pl,x2:W-pr,y1:y,y2:y,stroke:'#ece9f7'});el('text',{x:pl-6,y:y+4,'text-anchor':'end','font-size':11,fill:'#6b6f82'},Math.round(v).toLocaleString('ko-KR'))}
 var pts=s.map(function(d,i){return X(i)+','+Y(d.v)}).join(' ');
 el('polygon',{points:X(0)+','+Y(0)+' '+pts+' '+X(s.length-1)+','+Y(0),fill:'rgba(109,63,209,.12)'});
 el('polyline',{points:pts,fill:'none',stroke:'#6d3fd1','stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round'});
 var every=s.length>8?2:1;
 s.forEach(function(d,i){if(i%every===0||i===s.length-1)el('text',{x:X(i),y:H-8,'text-anchor':'middle','font-size':11,fill:'#6b6f82'},d.m.slice(5)+'월')});
 var dot=el('circle',{r:6,fill:'#fff',stroke:'#6d3fd1','stroke-width':3,visibility:'hidden'});
 function show(cx){var r=svg.getBoundingClientRect(),x=(cx-r.left)*W/r.width,i=Math.max(0,Math.min(s.length-1,Math.round((x-pl)/((W-pl-pr)/(s.length-1)))));dot.setAttribute('cx',X(i));dot.setAttribute('cy',Y(s[i].v));dot.setAttribute('visibility','visible');$('avTip').textContent=s[i].m.replace('-','년 ')+'월 · 추정 '+fmt(s[i].v)+'회'}
 svg.addEventListener('mousemove',function(e){show(e.clientX)});svg.addEventListener('touchstart',function(e){show(e.touches[0].clientX)},{passive:true});svg.addEventListener('touchmove',function(e){show(e.touches[0].clientX)},{passive:true});
 box.appendChild(svg);
}
function render(j){
 cur=j;setC(j.est);$('avKw').textContent=j.keyword;$('avNv').textContent=j.naverMonthly.toLocaleString('ko-KR');$('avAsOf').textContent=j.asOf;
 $('avRatio').textContent=String(j.ratio);$('avSplit').textContent=[j.share.chatgpt,j.share.gemini,j.share.perplexity].map(function(x){return Math.round(x*100)}).join(' : ');
 var rel=$('avRel');rel.textContent='';
 if(j.related&&j.related.length){var h=document.createElement('b');h.textContent='함께 많이 찾는 키워드 (네이버 월간 검색량)';rel.appendChild(h);var ul=document.createElement('div');ul.className='av-tags';j.related.forEach(function(r){var s=document.createElement('span');s.textContent=r.k+' · '+r.v.toLocaleString('ko-KR');ul.appendChild(s)});rel.appendChild(ul)}
 $('avMock').hidden=!j.mock;det.hidden=false;chart();left(j.left,j.free);say('');
}
document.querySelectorAll('.av-tabs button').forEach(function(b){b.addEventListener('click',function(){N=+b.dataset.n;document.querySelectorAll('.av-tabs button').forEach(function(x){x.classList.toggle('on',x===b)});chart()})});
document.querySelectorAll('.av-chips button').forEach(function(b){b.addEventListener('click',function(){q.value=b.dataset.q;f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit',{cancelable:true}))})});
function call(body){return fetch('/.netlify/functions/aivol',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin'}).then(function(r){return r.json()})}
f.addEventListener('submit',function(e){
 e.preventDefault();var v=q.value.trim();if(v.length<2){say('질문을 2자 이상 입력해 주세요.','warn');q.focus();return}
 btn.disabled=true;btn.textContent='조회 중…';say('조회하고 있어요…');
 call({q:v}).then(function(j){btn.disabled=false;btn.textContent='조회하기';
  if(j.ok)return render(j);
  if(typeof j.left==='number')left(j.left,j.free);
  if(j.limit){say(j.error+' 더 많은 조회가 필요하시면 상담을 신청해 주세요.','warn')}else say((j.error||'조회하지 못했습니다.')+(j.detail?' (오류: '+j.detail+')':''),'warn');setC(null);det.hidden=true;
 }).catch(function(){btn.disabled=false;btn.textContent='조회하기';say('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.','warn')});
});
call({q:'확인',peek:true}).then(function(j){if(j&&j.peek)left(j.left,j.free)}).catch(function(){});
})();
