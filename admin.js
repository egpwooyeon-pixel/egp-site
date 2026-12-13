/* EGP 관리자: 대시보드 / 상담 신청 / 디자인 / 설정(일반·SEO·도메인·SSL·약관·보안) */
(function(){
'use strict';
var C=window.EGP||{},$=function(i){return document.getElementById(i)};
var SITE='https://medisite.shop';
if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY||!window.supabase){$('le').textContent='config.js 또는 Supabase 라이브러리를 불러오지 못했습니다.';$('go').disabled=true;return}
var sb=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
var HEX=/^#[0-9a-fA-F]{6}$/;
var ST_LABEL={new:'신규',doing:'처리중',done:'완료'};
var TITLES={dash:'대시보드',inq:'상담 신청',prop:'캠페인 제안서',diag:'홈페이지 진단 기록',slides:'팝업 배너',design:'디자인',general:'설정 · 일반',seo:'설정 · SEO',domain:'설정 · 도메인·SSL',terms:'설정 · 약관·데이터',security:'설정 · 보안'};
var DEF_CO={name:'주식회사 이지피',ceo:'김우형',biz_no:'653-87-02666',address:'서울특별시 강남구 역삼동 680-1 4층',email:'wy.kim@egp.kr',phone:'070-4518-9401'};
var DEF_BANNER={on:false,text:'',link:'',bg:'#c6f55b',color:'#1c1f2b'};
var DEF_THEME={lime:'#c6f55b',pur:'#6d3fd1',navy:'#1c1f2b'};
var PRESETS=[['기본',DEF_THEME],['블루',{lime:'#7dd3fc',pur:'#1d4ed8',navy:'#0f172a'}],['그린',{lime:'#86efac',pur:'#047857',navy:'#052e2b'}],['웜',{lime:'#fdba74',pur:'#c2410c',navy:'#1f1a17'}]];
var INQ=[],DG=[],dgOk=false,dgQ='',S={},ST={},PV=[],DL=null,pvOk=false,setupNeeded=false,AUD=null,user=null,view='dash',inqFilter='all',inqQ='',dTab='tpl';

/* ---------- 유틸 ---------- */
function h(tag,a){var e=document.createElement(tag);a=a||{};
 for(var k in a){var v=a[k];if(v==null||v===false)continue;
  if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),v);else if(k==='value')e.value=v;else if(k==='checked')e.checked=!!v;else e.setAttribute(k,v===true?'':v)}
 function add(c){if(c==null||c===false)return;if(Array.isArray(c))c.forEach(add);else e.appendChild(typeof c==='string'?document.createTextNode(c):c)}
 for(var i=2;i<arguments.length;i++)add(arguments[i]);
 return e}
var kstFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
function kst(d){return kstFmt.format(d instanceof Date?d:new Date(d))}
function lastDays(n){var o=[];for(var i=n-1;i>=0;i--)o.push(kst(new Date(Date.now()-i*864e5)));return o}
function esc(s){return String(s==null?'':s)}
function isMissing(err){return !!err&&(err.code==='PGRST205'||err.code==='42P01'||err.code==='PGRST202'||/schema cache|does not exist|Could not find/i.test(err.message||''))}
function toast(msg,bad){var t=h('div',{text:msg});t.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:'+(bad?'#c0392b':'#1c1f2b')+';color:#fff;padding:12px 20px;border-radius:12px;z-index:99;font-weight:700;max-width:90vw';document.body.appendChild(t);setTimeout(function(){t.remove()},2600)}
function lum(hex){var c=[1,3,5].map(function(i){var v=parseInt(hex.substr(i,2),16)/255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]}
function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
async function upsert(table,key,value){var r=await sb.from(table).upsert({key:key,value:value,updated_at:new Date().toISOString()},{onConflict:'key'});return r.error}
async function remove(table,key){var r=await sb.from(table).delete().eq('key',key);return r.error}
function csvDownload(name,rows){var csv='﻿'+rows.map(function(r){return r.map(function(v){v=esc(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')}).join('\r\n');
 var a=h('a',{href:URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),download:name});document.body.appendChild(a);a.click();a.remove()}
function field(label,input,hint){return [h('label',{text:label}),input,hint?h('div',{class:'hint',text:hint}):null]}
function badge(kind,text){return h('span',{class:'badge '+kind,text:text})}
function companyOf(){return Object.assign({},DEF_CO,S.company||{})}
function companyFilled(){return !!S.company&&['name','email','phone','address'].every(function(k){return S.company[k]&&String(S.company[k]).trim()})}
function domainOk(){var hn=location.hostname;return location.protocol==='https:'&&hn!=='localhost'&&!/\.netlify\.app$/.test(hn)}
function oldInqCount(){var lim=Date.now()-183*864e5;return INQ.filter(function(x){return new Date(x.created_at).getTime()<lim}).length}

/* ---------- 데이터 로드 ---------- */
async function loadAll(){
 var r=await Promise.all([sb.from('inquiries').select('*').order('created_at',{ascending:false}).limit(2000),sb.from('site_settings').select('key,value'),sb.from('admin_state').select('key,value'),sb.rpc('pv_daily',{days:35}),sb.from('pageviews').select('created_at').eq('path','/download/proposal').gte('created_at',new Date(Date.now()-35*864e5).toISOString()).order('created_at',{ascending:false}).limit(5000)]);
 DL=r[4].error?null:r[4].data.map(function(x){return kst(x.created_at)});
 INQ=r[0].error?[]:r[0].data;
 var dr=await sb.from('diag_logs').select('*').order('created_at',{ascending:false}).limit(2000);dgOk=!dr.error;DG=dr.error?[]:dr.data;
 setupNeeded=false;S={};ST={};PV=[];pvOk=false;
 if(r[1].error){if(isMissing(r[1].error))setupNeeded=true}else r[1].data.forEach(function(x){S[x.key]=x.value});
 if(r[2].error){if(isMissing(r[2].error))setupNeeded=true}else r[2].data.forEach(function(x){ST[x.key]=x.value});
 if(r[3].error){if(isMissing(r[3].error))setupNeeded=true}else{pvOk=true;PV=r[3].data.map(function(x){return{day:String(x.day).slice(0,10),views:Number(x.views),visitors:Number(x.visitors)}})}
 var n=INQ.filter(function(x){return x.status==='new'}).length;$('nb').textContent=n;$('nb').classList.toggle('hide',!n)}
function setupNotice(){return h('div',{class:'notice bad'},h('b',{text:'추가 설정이 필요합니다. '}),'디자인·설정·방문 통계를 저장하려면 Supabase의 SQL Editor에서 ',h('span',{class:'mono',text:'002_admin.sql'}),' 파일을 한 번 실행해 주세요. 실행 후 이 화면을 새로고침하세요.')}

/* ---------- 차트 ---------- */
function lineChart(labels,series){
 var W=window.innerWidth>900?500:Math.max(260,Math.min(560,window.innerWidth-76)),H=240,L=34,R=14,T=12,B=28,NS='http://www.w3.org/2000/svg';
 var mx=Math.max.apply(null,[4].concat.apply([],series.map(function(s){return s.data}))),raw=mx/4,mag=Math.pow(10,Math.floor(Math.log10(raw))),stp=[1,2,5,10].map(function(m){return m*mag}).filter(function(s){return s>=raw})[0],max=stp*4;
 var svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('role','img');svg.setAttribute('aria-label','일별 추이 그래프');
 function el(n,a,t){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);if(t!=null)e.textContent=t;svg.appendChild(e);return e}
 var X=function(i){return labels.length<2?L:L+i*(W-L-R)/(labels.length-1)},Y=function(v){return T+(H-T-B)*(1-v/max)};
 for(var g=0;g<=4;g++){var v=stp*g;el('line',{x1:L,x2:W-R,y1:Y(v),y2:Y(v),stroke:'#e6e9f1'});el('text',{x:L-6,y:Y(v)+4,'text-anchor':'end','font-size':11,fill:'#7a7f90'},Math.round(v))}
 labels.forEach(function(l,i){if(W<400&&i%2)return;el('text',{x:X(i),y:H-8,'text-anchor':'middle','font-size':11,fill:'#7a7f90'},l.slice(5))});
 series.forEach(function(s,si){var pts=s.data.map(function(v,i){return X(i)+','+Y(v)}).join(' ');
  if(si===0)el('polygon',{points:X(0)+','+Y(0)+' '+pts+' '+X(s.data.length-1)+','+Y(0),fill:s.color,opacity:.16});
  el('polyline',{points:pts,fill:'none',stroke:s.color,'stroke-width':2.2,'stroke-linejoin':'round'});
  s.data.forEach(function(v,i){var c=el('circle',{cx:X(i),cy:Y(v),r:3.6,fill:s.color});var t=document.createElementNS(NS,'title');t.textContent=s.name+' '+labels[i]+': '+v;c.appendChild(t)})});
 return svg}

/* ---------- 대시보드 ---------- */
async function runAudit(){if(AUD)return AUD;try{AUD=await auditAll()}catch(e){AUD=null}return AUD}
function ckItem(it){return h('a',{class:'ck',href:'#'+it.go},h('span',{text:it.t}),it.done?h('span',{class:'dot',text:'✓'}):h('span',{class:'dot no',text:'›'}))}
function ckBox(title,icon,items){var n=items.filter(function(i){return i.done}).length;
 return h('div',{},h('div',{class:'gh'},h('span',{text:icon+' '+title}),h('small',{text:n+'/'+items.length+'개 완료'})),items.map(ckItem))}
async function vDash(root){
 if(setupNeeded)root.appendChild(setupNotice());
 else if(!(S.analytics&&S.analytics.enabled))root.appendChild(h('div',{class:'notice'},'방문 통계가 꺼져 있습니다. ',h('a',{href:'#general',text:'설정 · 일반',style:'font-weight:800'}),'에서 켜면 페이지뷰·방문자가 집계됩니다. 켜기 전에 개인정보처리방침 문구를 확인해 주세요.'));
 var aud=await runAudit(),seoDone=!!aud&&aud.every(function(p){return p.items.every(function(i){return i.k!=='bad'})});
 var basic=[{t:'사이트 정보 설정하기',done:companyFilled(),go:'general'},{t:'사이트 디자인 편집하기',done:!!(S.banner||S.theme||S.hero_index||S.hero_hospital),go:'design'},{t:'약관·개인정보 확인하기',done:!!ST.terms_ok,go:'terms'},{t:'도메인 연결하기',done:domainOk(),go:'domain'}];
 var growth=[{t:'검색엔진 등록하기',done:!!(ST.google||ST.naver),go:'seo'},{t:'검색엔진 최적화 점검',done:seoDone,go:'seo'},{t:'방문 통계 켜기',done:!!(S.analytics&&S.analytics.enabled),go:'general'},{t:'첫 상담 신청 받기',done:INQ.length>0,go:'inq'}];
 var rec=[{t:'비밀번호 변경하기',done:!!ST.pw_changed,go:'security'},{t:'6개월 지난 신청 정리하기'+(oldInqCount()?' ('+oldInqCount()+'건)':''),done:oldInqCount()===0,go:'terms'}];
 root.appendChild(h('div',{class:'sec'},h('h2',{class:'big',text:'요약'})));
 root.appendChild(h('div',{class:'grid3'},ckBox('기본 설정','🏠',basic),ckBox('성장하기','🌱',growth),ckBox('추천 작업','✨',rec)));
 var newN=INQ.filter(function(x){return x.status==='new'}).length,days=lastDays(7),mk=kst(new Date()).slice(0,7);
 var inqBy={};INQ.forEach(function(x){var d=kst(x.created_at);inqBy[d]=(inqBy[d]||0)+1});
 var pvBy={};PV.forEach(function(p){pvBy[p.day]=p});
 var dlBy={};(DL||[]).forEach(function(d){dlBy[d]=(dlBy[d]||0)+1});var d7=days.reduce(function(a,d){return a+(dlBy[d]||0)},0);
 var v7=days.reduce(function(a,d){return a+(pvBy[d]?pvBy[d].views:0)},0),u7=days.reduce(function(a,d){return a+(pvBy[d]?pvBy[d].visitors:0)},0),q7=days.reduce(function(a,d){return a+(inqBy[d]||0)},0);
 root.appendChild(h('div',{class:'kpis'},h('div',{class:'kpi'},h('small',{text:'신규 상담 신청'}),h('b',{text:String(newN)})),h('div',{class:'kpi'},h('small',{text:'최근 7일 상담 신청'}),h('b',{text:String(q7)})),h('div',{class:'kpi'},h('small',{text:'최근 7일 페이지뷰'}),h('b',{text:pvOk?String(v7):'-'})),h('div',{class:'kpi'},h('small',{text:'최근 7일 방문자(일별 합)'}),h('b',{text:pvOk?String(u7):'-'})),h('div',{class:'kpi'},h('small',{text:'최근 7일 제안서 다운로드'}),h('b',{text:DL?String(d7):'-'}))));
 root.appendChild(h('div',{class:'sec'},h('h2',{class:'big',text:'통계'})));
 var series=[];if(pvOk)series.push({name:'페이지뷰',color:'#8ad0fb',data:days.map(function(d){return pvBy[d]?pvBy[d].views:0})},{name:'방문자',color:'#2563eb',data:days.map(function(d){return pvBy[d]?pvBy[d].visitors:0})});
 series.push({name:'상담 신청',color:'#6d3fd1',data:days.map(function(d){return inqBy[d]||0})});
 var legend=h('div',{class:'legend'},series.map(function(s){return h('span',{},h('i',{style:'background:'+s.color}),s.name)}));
 var chartCard=h('div',{class:'card'},h('div',{class:'gh'},h('span',{text:'일별 추이'}),h('small',{text:'최근 7일 · 한국 시간'})),legend,h('div',{class:'chartbox'},lineChart(days,series)));
 if(!pvOk)chartCard.appendChild(h('div',{class:'hint',text:'방문 통계는 002_admin.sql 실행 후, 설정 · 일반에서 켜면 표시됩니다.',style:'margin-top:8px'}));
 var rows=days.slice().reverse(),mPV=PV.filter(function(p){return p.day.slice(0,7)===mk}),mq=INQ.filter(function(x){return kst(x.created_at).slice(0,7)===mk}).length;
 var tb=h('tbody');rows.forEach(function(d){var p=pvBy[d];tb.appendChild(h('tr',{},h('td',{text:d}),h('td',{text:pvOk?String(p?p.views:0):'-'}),h('td',{text:pvOk?String(p?p.visitors:0):'-'}),h('td',{text:String(inqBy[d]||0)}),h('td',{text:DL?String(dlBy[d]||0):'-'})))});
 tb.appendChild(h('tr',{class:'sum'},h('td',{text:'최근 7일 합계'}),h('td',{text:pvOk?String(v7):'-'}),h('td',{text:pvOk?String(u7):'-'}),h('td',{text:String(q7)})));
 tb.appendChild(h('tr',{class:'sum'},h('td',{text:'이번 달 합계'}),h('td',{text:pvOk?String(mPV.reduce(function(a,p){return a+p.views},0)):'-'}),h('td',{text:pvOk?String(mPV.reduce(function(a,p){return a+p.visitors},0)):'-'}),h('td',{text:String(mq)}),h('td',{text:DL?String(Object.keys(dlBy).filter(function(d){return d.slice(0,7)===mk}).reduce(function(a,d){return a+dlBy[d]},0)):'-'})));
 var tcard=h('div',{class:'card'},h('div',{class:'gh'},h('span',{text:'기간별 분석'})),h('div',{class:'tw'},h('table',{class:'t'},h('thead',{},h('tr',{},h('th',{text:'일자'}),h('th',{text:'페이지뷰'}),h('th',{text:'방문자'}),h('th',{text:'상담 신청'}),h('th',{text:'제안서 다운로드'}))),tb)));
 root.appendChild(h('div',{class:'two'},chartCard,tcard));
 var rc=h('div',{class:'card',style:'margin-top:16px'},h('div',{class:'gh'},h('span',{text:'최근 상담 신청'}),h('a',{href:'#inq',text:'전체 보기',style:'font-size:12px'})));
 if(!INQ.length)rc.appendChild(h('div',{class:'empty',text:'아직 상담 신청이 없습니다.'}));
 INQ.slice(0,5).forEach(function(x){rc.appendChild(h('a',{class:'ck',href:'#inq'},h('span',{text:x.company+' · '+x.name+' · '+x.industry+' · '+kst(x.created_at)}),h('span',{class:'st '+x.status,text:ST_LABEL[x.status]})))});
 root.appendChild(rc)}

/* ---------- 홈페이지 진단 기록 ---------- */
function hostOf(u){try{return new URL(/^https?:\/\//i.test(u)?u:'https://'+u).hostname.replace(/^www\./,'').toLowerCase()}catch(e){return String(u||'').toLowerCase()}}
function vDiag(root){
 if(!dgOk){root.appendChild(h('div',{class:'notice bad'},h('b',{text:'진단 기록 저장소가 없습니다. '}),'Supabase의 SQL Editor에서 ',h('span',{class:'mono',text:'004_diag.sql'}),' 파일을 한 번 실행한 뒤 이 화면을 새로고침해 주세요.'));return}
 var inqHosts={};INQ.forEach(function(x){if(x.url)inqHosts[hostOf(x.url)]=1});
 var okN=DG.filter(function(x){return x.ok}).length,sc=DG.filter(function(x){return x.ok&&x.total!=null}),avg=sc.length?Math.round(sc.reduce(function(a,x){return a+Number(x.total)},0)/sc.length*10)/10:null;
 root.appendChild(h('div',{class:'kpis'},h('div',{class:'kpi'},h('b',{text:String(DG.length)}),h('span',{text:'전체 점검'})),h('div',{class:'kpi'},h('b',{text:String(okN)}),h('span',{text:'결과가 나온 점검'})),h('div',{class:'kpi'},h('b',{text:avg==null?'-':String(avg)}),h('span',{text:'평균 점수'}))));
 var q=h('input',{type:'search',class:'inp',placeholder:'주소 검색',value:dgQ,oninput:function(e){dgQ=e.target.value;draw()}});
 var old=DG.filter(function(x){return new Date(x.created_at).getTime()<Date.now()-183*864e5}).length;
 root.appendChild(h('div',{class:'tools'},q,h('button',{class:'btn2 s',text:'CSV 내보내기',onclick:function(){csvDownload('홈페이지진단-'+kst(new Date())+'.csv',[['점검일시','입력 주소','점검된 주소','결과','종합','검색','AI','등급','양호','일부 미흡','개선 필요','실패 사유','유입']].concat(DG.map(function(x){return[new Date(x.created_at).toLocaleString('ko-KR'),x.input_url,x.final_url,x.ok?'성공':'실패',x.total,x.search,x.ai,x.grade,x.n_pass,x.n_warn,x.n_fail,x.error,x.src]})))}}),
  h('button',{class:'btn2 s d',text:'6개월 지난 기록 삭제 ('+old+')',disabled:!old,onclick:async function(){if(!confirm(old+'건을 삭제할까요? 되돌릴 수 없습니다.'))return;var r=await sb.from('diag_logs').delete().lt('created_at',new Date(Date.now()-183*864e5).toISOString());if(r.error)toast('삭제 실패: '+r.error.message,true);else{toast('삭제했습니다');await loadAll();render()}}})));
 var list=h('div');root.appendChild(list);
 function draw(){list.textContent='';var qq=dgQ.trim().toLowerCase();
  var v=DG.filter(function(x){return !qq||(x.input_url+' '+(x.final_url||'')).toLowerCase().indexOf(qq)>=0});
  if(!v.length){list.appendChild(h('div',{class:'empty',text:'진단 기록이 없습니다.'}));return}
  var tb=h('tbody');v.slice(0,300).forEach(function(x){
   var host=hostOf(x.final_url||x.input_url),inq=!!inqHosts[host];
   var u=x.final_url||x.input_url;
   tb.appendChild(h('tr',{},
    h('td',{style:'word-break:break-all;min-width:150px'},h('a',{href:/^https?:\/\//i.test(u)?u:'#',target:'_blank',rel:'noopener noreferrer',text:u}),h('div',{class:'hint',style:'margin-top:2px',text:kst(x.created_at)+' '+new Date(x.created_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})}),inq?badge('ok','상담 접수'):null),
    h('td',{style:'min-width:110px'},x.ok?h('b',{text:x.grade+' · '+x.total+'점'}):h('b',{text:'점검 실패'}),h('div',{class:'hint',style:'margin-top:2px;white-space:normal',text:x.ok?('개선 '+x.n_fail+' · 미흡 '+x.n_warn):(x.error||'')}))))});
  list.appendChild(h('div',{class:'card'},h('div',{class:'tw'},h('table',{class:'t'},h('thead',{},h('tr',{},h('th',{text:'주소 · 점검일시'}),h('th',{text:'결과'}))),tb))));
  if(v.length>300)list.appendChild(h('div',{class:'hint',text:'최근 300건만 표시합니다. 전체는 CSV로 내보내세요.'}))}
 draw()}

/* ---------- 상담 신청 ---------- */
function vInq(root){
 var chips=h('div',{class:'chips'});
 [['all','전체']].concat(Object.keys(ST_LABEL).map(function(k){return[k,ST_LABEL[k]]})).forEach(function(p){var n=p[0]==='all'?INQ.length:INQ.filter(function(x){return x.status===p[0]}).length;
  chips.appendChild(h('button',{class:inqFilter===p[0]?'on':'',text:p[1]+' '+n,onclick:function(){inqFilter=p[0];render()}}))});
 var q=h('input',{type:'search',class:'inp',placeholder:'업체명·담당자·연락처 검색',value:inqQ,oninput:function(e){inqQ=e.target.value;drawList()}});
 root.appendChild(chips);
 root.appendChild(h('div',{class:'tools'},q,h('button',{class:'btn2 s',text:'CSV 내보내기',onclick:function(){csvDownload('상담신청-'+kst(new Date())+'.csv',[['접수일시','업체명','담당자','연락처','진료과','홈페이지','문의내용','상태','메모']].concat(INQ.map(function(x){return[new Date(x.created_at).toLocaleString('ko-KR'),x.company,x.name,x.phone,x.industry,x.url,x.message,ST_LABEL[x.status],x.memo]})))}}),h('span',{class:'hint',text:'내보낸 파일에는 개인정보가 있으니 안전하게 보관하세요.',style:'margin:0'})));
 var list=h('div');root.appendChild(list);
 function drawList(){list.textContent='';var qq=inqQ.trim().toLowerCase();
  var v=INQ.filter(function(x){return(inqFilter==='all'||x.status===inqFilter)&&(!qq||[x.company,x.name,x.phone,x.industry].join(' ').toLowerCase().indexOf(qq)>=0)});
  if(!v.length){list.appendChild(h('div',{class:'empty',text:'신청이 없습니다.'}));return}
  v.forEach(function(x){
   var sel=h('select',{},Object.keys(ST_LABEL).map(function(k){return h('option',{value:k,text:ST_LABEL[k],selected:k===x.status})}));
   var memo=h('textarea',{rows:2,placeholder:'메모',value:x.memo||''});
   var sv=h('button',{class:'btn2',text:'저장',onclick:async function(){var r=await sb.from('inquiries').update({status:sel.value,memo:memo.value||null}).eq('id',x.id);if(r.error)toast('저장 실패: '+r.error.message,true);else{toast('저장했습니다');await loadAll();render()}}});
   var dl=h('button',{class:'btn2 d',text:'삭제',style:'margin-top:6px',onclick:async function(){if(!confirm('삭제할까요? 되돌릴 수 없습니다.'))return;var r=await sb.from('inquiries').delete().eq('id',x.id);if(r.error)toast('삭제 실패: '+r.error.message,true);else{await loadAll();render()}}});
   list.appendChild(h('div',{class:'ic'},h('div',{class:'h'},h('span',{text:new Date(x.created_at).toLocaleString('ko-KR')}),h('span',{class:'st '+x.status,text:ST_LABEL[x.status]})),h('h3',{text:x.company+' · '+x.name}),h('div',{class:'h'},h('span',{text:'연락처 '+x.phone+' · 진료과 '+x.industry}),x.url?h('span',{text:'홈페이지 '+x.url}):null),x.message?h('div',{class:'msg',text:x.message}):null,h('div',{class:'irow'},sel,memo,h('div',{},sv,h('br'),dl))))})}
 drawList()}

/* ---------- 디자인 ---------- */
function previewBanner(b){var d=h('div',{text:b.text||'(공지 문구 미리보기)'});d.style.cssText='text-align:center;padding:10px 16px;font-size:14px;font-weight:700;background:'+(HEX.test(b.bg)?b.bg:DEF_BANNER.bg)+';color:'+(HEX.test(b.color)?b.color:DEF_BANNER.color);return h('div',{class:'pv'},d)}
function applyNote(){return h('div',{class:'hint',text:'저장하면 방문자가 페이지를 새로고침할 때부터 반영됩니다. 검색엔진·카카오톡 미리보기는 코드 기본 문구를 읽으므로, 소개 문구 변경은 검색 결과에는 반영되지 않을 수 있습니다.',style:'margin-top:10px'})}
/* ---------- 디자인: 템플릿 (이미지 등록) ---------- */
var TPLS=[
 {name:'멜론 템플릿',tag:'첫 번째 템플릿',state:'병원 확인 전 시안',thumb:'assets/sample-homepage-thumb.webp',imgs:[['홈페이지 전체','assets/sample-homepage.webp']]},
 {name:'오드의원 템플릿',tag:'두 번째 템플릿',state:'참고 자료 등록 · 제작 전',thumb:'assets/tpl-b-thumb.webp',imgs:[['홈','assets/tpl-b-1.webp'],['소개','assets/tpl-b-2.webp'],['시술 안내','assets/tpl-b-3.webp'],['이벤트·가격','assets/tpl-b-4.webp'],['칼럼','assets/tpl-b-5.webp']]},
 {name:'오드의원 디자인 + 멜론 정보',tag:'한국어 시안',state:'내부 확인용 · 인물 비공개 처리',thumb:'assets/tpl-c-thumb.webp',imgs:[['홈','assets/tpl-c-1.webp'],['칼럼','assets/tpl-c-2.webp']]}
,
 {name:'세 번째 템플릿',tag:'다국어 시안',state:'10개 국어 제작 중 · 병원명 가림',thumb:'assets/tpl-d-thumb.webp',imgs:[['홈 (일부)','assets/tpl-d-1.webp']]}
,
 {name:'네 번째 템플릿',tag:'치과 시안',state:'원본 확인 · 병원명·인물 가림',thumb:'assets/tpl-e-thumb.webp',imgs:[['홈 (일부)','assets/tpl-e-1.webp']]}
];
function openTpl(t){
 var dlg=h('dialog',{class:'tplm'}),body=h('div',{class:'tplb'});
 t.imgs.forEach(function(i){body.appendChild(h('figure',{},h('figcaption',{text:i[0]}),h('img',{src:i[1],alt:t.name+' '+i[0],loading:'lazy'})))});
 dlg.appendChild(h('div',{class:'tplh'},h('b',{text:t.name}),h('button',{type:'button',class:'btn2',text:'닫기',onclick:function(){dlg.close()}})));
 dlg.appendChild(body);dlg.addEventListener('close',function(){dlg.remove()});dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close()});
 document.body.appendChild(dlg);dlg.showModal()}
function vTemplates(root){
 root.appendChild(h('div',{class:'hint',text:'지금 참고하고 있는 템플릿 목록입니다. 카드를 누르면 화면을 크게 볼 수 있습니다. 병원명·로고·인물 사진은 가려 두었습니다.',style:'margin-bottom:12px'}));
 var g=h('div',{class:'tpls'});
 TPLS.forEach(function(t){
  g.appendChild(h('button',{type:'button',class:'tpl',onclick:function(){openTpl(t)},'aria-label':t.name+' 크게 보기'},
   h('span',{class:'tt'},h('img',{src:t.thumb,alt:t.name+' 미리보기',loading:'lazy'})),
   h('span',{class:'tn',text:t.name}),
   h('span',{class:'tg'},h('i',{text:t.tag}),h('i',{text:t.state}))))});
 root.appendChild(g);
 var PROMPT=['[요청] 세 번째 템플릿(다국어 시안) 디자인으로, 아래에 붙여넣은 "현재 병원 홈페이지"의 내용을 옮겨 새 홈페이지를 만들어 주세요.','',
  '1. 비공개 저장소 중 다국어 템플릿 빌더 구조(틀 파일 + 언어별 내용 파일)를 가진 저장소를 찾아 그 디자인·구성을 뼈대로 씁니다. 병원 자료는 공개 저장소에 올리지 않습니다.',
  '2. 아래 HTML/CSS에서 병원명, 진료·시술 항목, 의료진, 위치·연락처, 진료시간, 글, 이미지를 추출합니다. 외부 주소로만 걸린 이미지는 파일이 필요하니 목록으로 알려 주세요.',
  '3. 템플릿에서 이 병원에 필요 없는 섹션은 삭제합니다. 작업 전에 "남길 섹션 / 뺄 섹션" 목록을 먼저 보여 주세요.',
  '4. 글과 사진만 교체하고 디자인(색, 폰트, 레이아웃)은 템플릿 그대로 둡니다.',
  '5. 메뉴에 "칼럼"을 항상 만듭니다. 이름은 "○○칼럼"(병원 이름 + 칼럼)으로 하고, PC 메뉴와 모바일 메뉴 모두에 둡니다. 병원 원본에 칼럼이 없어도 만듭니다. 글은 병원이 나중에 주므로, 글이 없으면 "준비 중" 안내가 있는 칼럼 목록 화면으로 둡니다. 칼럼 글에는 카테고리 칩이 있어 글을 분류해서 볼 수 있어야 합니다.',
  '6. 병원 원본의 문구와 이미지는 의료광고 심의를 받은 자료로 보고 그대로 옮깁니다. 심의 번호·표기가 있으면 함께 유지해 주세요.',
  '7. 의료진 사진은 사용 동의가 확인된 것만 씁니다. 모르면 가림 처리하거나 제외합니다.',
  '8. 한국어 먼저 만들고, 영어 등 다른 언어는 별도로 요청하겠습니다.',
  '9. 병원 정보에 없는 내용은 지어내지 말고 빈칸으로 표시합니다.',
  '10. 작업 후 모바일(390·360·320px)과 PC(1280px) 점검 결과를 보고하고, 비공개 저장소에 올려 검토용 주소를 알려 주세요.','',
  '--- 아래에 현재 병원 홈페이지의 HTML/CSS 코드를 붙여넣기 ---',''].join('\n');
 var ta=h('textarea',{rows:16,readonly:true,style:'width:100%;font:inherit;font-size:13px;line-height:1.55;box-sizing:border-box'});ta.value=PROMPT;
 var cp=h('button',{type:'button',class:'btn2',text:'프롬프트 복사',onclick:function(){
  var ok=function(){toast('복사했습니다. 이 글 아래에 병원 홈페이지 코드를 붙여 넣어 보내세요')};
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(PROMPT).then(ok,function(){ta.select();toast('복사하지 못했습니다. 글을 선택해 직접 복사해 주세요',true)})}
  else{ta.select();try{document.execCommand('copy');ok()}catch(e){toast('복사하지 못했습니다. 글을 선택해 직접 복사해 주세요',true)}}}});
 var pc=h('div',{class:'card',style:'margin-top:18px;max-width:760px'});
 pc.appendChild(h('h2',{text:'세 번째 템플릿으로 만들기 프롬프트'}));
 pc.appendChild(h('p',{class:'hint',text:'아래 글을 복사한 뒤, 그 밑에 현재 병원 홈페이지의 HTML/CSS 코드를 붙여 넣어 보내면 세 번째 템플릿 디자인으로 옮겨 만듭니다. 권리 확인이 끝난 자료만 사용하세요.',style:'margin:0 0 10px'}));
 pc.appendChild(ta);pc.appendChild(h('div',{class:'actions'},cp));root.appendChild(pc)}
function vDesign(root){
 if(setupNeeded)root.appendChild(setupNotice());
 var tabs=h('div',{class:'chips'});[['tpl','템플릿'],['banner','공지 배너'],['theme','색상'],['hero','메인 문구']].forEach(function(p){tabs.appendChild(h('button',{class:dTab===p[0]?'on':'',text:p[1],onclick:function(){dTab=p[0];render()}}))});
 root.appendChild(tabs);if(dTab==='tpl'){vTemplates(root);return}var card=h('div',{class:'card'});root.appendChild(card);
 if(dTab==='banner'){
  var b=Object.assign({},DEF_BANNER,S.banner||{}),pv=h('div'),redraw=function(){pv.textContent='';pv.appendChild(previewBanner(b))};
  var on=h('input',{type:'checkbox',checked:b.on,onchange:function(e){b.on=e.target.checked;redraw()}}),
   tx=h('input',{type:'text',maxlength:120,value:b.text,placeholder:'예) 12월 한정 무료 진단 상담 진행 중',oninput:function(e){b.text=e.target.value;redraw()}}),
   lk=h('input',{type:'url',value:b.link,placeholder:'https://… 또는 /hospital.html (선택)',oninput:function(e){b.link=e.target.value.trim()}}),
   bg=h('input',{type:'color',value:HEX.test(b.bg)?b.bg:DEF_BANNER.bg,oninput:function(e){b.bg=e.target.value;redraw()}}),
   fg=h('input',{type:'color',value:HEX.test(b.color)?b.color:DEF_BANNER.color,oninput:function(e){b.color=e.target.value;redraw()}});
  redraw();
  card.appendChild(h('h2',{text:'공지 배너'}));card.appendChild(h('p',{class:'hint',text:'모든 공개 페이지 맨 위에 한 줄 공지를 띄웁니다. 의료·광고 표현은 관련 규정을 확인한 뒤 사용하세요.',style:'margin:0 0 10px'}));card.appendChild(pv);
  var f=h('div',{class:'f'},field('표시',h('label',{class:'sw'},on,'공지 배너 켜기')),field('문구',tx),field('링크',lk),field('배경색',bg),field('글자색',fg));card.appendChild(f);
  var warn=h('div',{class:'hint'});card.appendChild(warn);
  card.appendChild(h('div',{class:'actions'},h('button',{class:'btn2',text:'저장',onclick:async function(){
   if(b.link&&!/^(https?:\/\/|\/|#)/i.test(b.link)){toast('링크는 https://, / 또는 # 로 시작해야 합니다',true);return}
   if(ratio(HEX.test(b.bg)?b.bg:DEF_BANNER.bg,HEX.test(b.color)?b.color:DEF_BANNER.color)<4.5)if(!confirm('배경색과 글자색 대비가 낮아 읽기 어려울 수 있습니다. 그래도 저장할까요?'))return;
   var e=await upsert('site_settings','banner',b);if(e)toast('저장 실패: '+e.message,true);else{S.banner=b;toast('저장했습니다')}}}),h('button',{class:'btn2 s',text:'초기화',onclick:async function(){var e=await remove('site_settings','banner');if(e)toast('실패: '+e.message,true);else{delete S.banner;toast('초기화했습니다');render()}}})));
  card.appendChild(applyNote())}
 else if(dTab==='theme'){
  var t=Object.assign({},DEF_THEME,S.theme||{}),info=h('div',{class:'hint',style:'grid-column:1/-1;margin:0 0 6px'}),sw=h('div',{class:'swatches'});
  var inputs={};function check(){var w=[];if(ratio(t.pur,'#ffffff')<4.5)w.push('대표색 위의 흰 글씨 대비가 낮습니다');if(ratio(t.lime,t.navy)<4.5)w.push('강조색과 어두운색 대비가 낮습니다');info.textContent=w.length?'⚠ '+w.join(' · '):'대비 검사 통과';info.style.color=w.length?'#b7791f':'#14a44d'}
  function set(n,v){t[n]=v;inputs[n].value=v;check();drawSw()}
  function drawSw(){sw.textContent='';PRESETS.forEach(function(p){var on=['lime','pur','navy'].every(function(k){return t[k].toLowerCase()===p[1][k]});sw.appendChild(h('button',{class:'swatch'+(on?' on':''),type:'button',onclick:function(){['lime','pur','navy'].forEach(function(k){set(k,p[1][k])})}},h('i',{style:'background:'+p[1].lime}),h('i',{style:'background:'+p[1].pur}),h('i',{style:'background:'+p[1].navy}),p[0]))})}
  [['lime','강조색'],['pur','대표색'],['navy','어두운색(헤더·글자)']].forEach(function(p){inputs[p[0]]=h('input',{type:'color',value:t[p[0]],oninput:function(e){t[p[0]]=e.target.value;check();drawSw()}})});
  card.appendChild(h('h2',{text:'색상'}));card.appendChild(h('p',{class:'hint',text:'공개 사이트의 강조색(라임), 대표색(보라), 어두운색(헤더)을 바꿉니다. 로고 글씨체와 레이아웃은 그대로입니다. 로고 색은 강조색을 따라갑니다.',style:'margin:0 0 10px'}));
  card.appendChild(sw);card.appendChild(h('div',{class:'f'},field('강조색',inputs.lime),field('대표색',inputs.pur),field('어두운색',inputs.navy),info));drawSw();check();
  card.appendChild(h('div',{class:'actions'},h('button',{class:'btn2',text:'저장',onclick:async function(){if(!HEX.test(t.lime)||!HEX.test(t.pur)||!HEX.test(t.navy)){toast('색상 값이 올바르지 않습니다',true);return}var e=await upsert('site_settings','theme',t);if(e)toast('저장 실패: '+e.message,true);else{S.theme=Object.assign({},t);toast('저장했습니다')}}}),h('button',{class:'btn2 s',text:'기본값으로 되돌리기',onclick:async function(){var e=await remove('site_settings','theme');if(e)toast('실패: '+e.message,true);else{delete S.theme;toast('초기화했습니다');render()}}})));
  card.appendChild(applyNote())}
 else{
  var page=card.dataset.page||'index';card.appendChild(h('h2',{text:'메인 문구'}));
  var sel=h('select',{onchange:function(e){hp=e.target.value;load()}},h('option',{value:'index',text:'메인 페이지'}),h('option',{value:'hospital',text:'병원 페이지'})),hp='index';
  var ti=h('textarea',{rows:3,maxlength:120}),su=h('textarea',{rows:4,maxlength:240}),body=h('div');
  card.appendChild(h('div',{class:'f'},field('페이지',sel)));card.appendChild(body);
  async function load(){body.textContent='불러오는 중…';var key='hero_'+hp,cur=S[key]||{},def={title:'',sub:''};
   try{var res=await fetch(hp==='index'?'index.html':'hospital.html',{cache:'no-store'});var d=new DOMParser().parseFromString(await res.text(),'text/html');
    var gt=function(el){if(!el)return '';var c=el.cloneNode(true);c.querySelectorAll('br').forEach(function(b){b.replaceWith('\n')});return c.textContent.trim()};
    def.title=gt(d.querySelector('.hero-card h1'));def.sub=gt(d.querySelector('.hero-card > p:not(.pill)'))}catch(e){}
   ti.value=cur.title||def.title;su.value=cur.sub||def.sub;body.textContent='';
   body.appendChild(h('div',{class:'f'},field('큰 제목',ti,'줄바꿈은 Enter로 입력합니다.'),field('설명 문구',su)));
   body.appendChild(h('div',{class:'actions'},h('button',{class:'btn2',text:'저장',onclick:async function(){if(!ti.value.trim()){toast('제목을 입력해 주세요',true);return}var v={title:ti.value,sub:su.value},e=await upsert('site_settings',key,v);if(e)toast('저장 실패: '+e.message,true);else{S[key]=v;toast('저장했습니다')}}}),h('button',{class:'btn2 s',text:'기본 문구로 되돌리기',onclick:async function(){var e=await remove('site_settings',key);if(e)toast('실패: '+e.message,true);else{delete S[key];toast('초기화했습니다');load()}}}),h('a',{class:'btn2 s',href:hp==='index'?'/':'hospital.html',target:'_blank',rel:'noopener',text:'사이트에서 보기 ↗',style:'text-decoration:none;display:inline-flex;align-items:center'})));
   body.appendChild(applyNote())}
  load()}}

/* ---------- 설정 · 일반 ---------- */
function vGeneral(root){
 if(setupNeeded)root.appendChild(setupNotice());
 var c=companyOf(),F={};[['name','상호'],['ceo','대표자'],['biz_no','사업자등록번호'],['address','주소'],['email','고객 이메일'],['phone','고객센터 전화']].forEach(function(p){F[p[0]]=h('input',{type:p[0]==='email'?'email':'text',value:c[p[0]],maxlength:120})});
 var cc=h('div',{class:'card'},h('h2',{text:'회사 정보'}),h('p',{class:'hint',text:'공개 페이지 하단(푸터)에 표시됩니다. 검색 결과용 구조화 데이터와 메타 태그는 코드의 기본값을 쓰므로 함께 바꾸려면 개발 작업이 필요합니다.',style:'margin:0 0 10px'}),
  h('div',{class:'f'},[['name','상호'],['ceo','대표자'],['biz_no','사업자등록번호'],['address','주소'],['email','고객 이메일'],['phone','고객센터 전화']].map(function(p){return field(p[1],F[p[0]])})),
  h('div',{class:'actions'},h('button',{class:'btn2',text:'저장',onclick:async function(){var v={};for(var k in F)v[k]=F[k].value.trim();if(!v.name||!v.email){toast('상호와 이메일은 필수입니다',true);return}var e=await upsert('site_settings','company',v);if(e)toast('저장 실패: '+e.message,true);else{S.company=v;toast('저장했습니다')}}}),h('button',{class:'btn2 s',text:'기본값으로 되돌리기',onclick:async function(){var e=await remove('site_settings','company');if(e)toast('실패: '+e.message,true);else{delete S.company;toast('초기화했습니다');render()}}})));
 root.appendChild(cc);
 var on=h('input',{type:'checkbox',checked:!!(S.analytics&&S.analytics.enabled)});
 root.appendChild(h('div',{class:'card'},h('h2',{text:'방문 통계'}),h('p',{class:'hint',text:'켜면 공개 페이지 방문 시 방문 경로(페이지), 시각, 유입 도메인, 임의 세션 식별값이 저장됩니다(이름·연락처·IP는 저장하지 않음). 브라우저의 추적 방지 설정, 봇, 이 관리자 브라우저는 제외됩니다. 데이터는 90일 후 삭제하도록 안내합니다(설정 · 약관·데이터).',style:'margin:0 0 10px'}),
  h('div',{class:'f'},field('수집',h('label',{class:'sw'},on,'방문 통계 켜기'),'켜기 전 개인정보처리방침의 "방문 통계" 항목을 확인하세요. 법적 의무 여부는 전문가 확인을 권합니다.')),
  h('div',{class:'actions'},h('button',{class:'btn2',text:'저장',onclick:async function(){var v={enabled:on.checked},e=await upsert('site_settings','analytics',v);if(e)toast('저장 실패: '+e.message,true);else{S.analytics=v;toast(v.enabled?'방문 통계를 켰습니다':'방문 통계를 껐습니다')}}}))))}

/* ---------- SEO ---------- */
async function auditPage(path,label){
 var res=await fetch(path,{cache:'no-store'});if(!res.ok)throw new Error(path+' '+res.status);var d=new DOMParser().parseFromString(await res.text(),'text/html'),it=[];
 function add(k,name,detail){it.push({k:k,name:name,detail:detail})}
 var title=(d.title||'').trim(),desc=((d.querySelector('meta[name=description]')||{}).content||'').trim();
 add(!title?'bad':(title.length<15||title.length>60?'warn':'ok'),'제목(title)',title?title.length+'자 · '+title:'없음');
 add(!desc?'bad':(desc.length<50||desc.length>160?'warn':'ok'),'설명(description)',desc?desc.length+'자':'없음');
 add(d.querySelector('link[rel=canonical]')?'ok':'warn','대표 주소(canonical)',(d.querySelector('link[rel=canonical]')||{}).href||'없음');
 add(d.querySelector('meta[property="og:title"]')&&d.querySelector('meta[property="og:description"]')?'ok':'warn','공유 미리보기(og:title·description)','');
 add(d.querySelector('meta[property="og:image"]')?'ok':'warn','공유 이미지(og:image)',d.querySelector('meta[property="og:image"]')?'있음':'없음 — 카카오톡·SNS 공유 시 이미지 없이 표시됩니다');
 add(d.documentElement.lang?'ok':'warn','언어 표시(lang)',d.documentElement.lang||'없음');
 var h1=d.querySelectorAll('h1').length;add(h1===1?'ok':'warn','제목 태그(h1)',h1+'개');
 var noalt=[].filter.call(d.querySelectorAll('img'),function(i){return !i.hasAttribute('alt')}).length;add(noalt?'warn':'ok','이미지 대체 텍스트(alt)',noalt?noalt+'개 누락':'모두 있음');
 add(d.querySelector('script[type="application/ld+json"]')?'ok':'warn','구조화 데이터(JSON-LD)',d.querySelector('script[type="application/ld+json"]')?'있음':'없음');
 var rb=(d.querySelector('meta[name=robots]')||{}).content||'';add(/noindex/i.test(rb)?'bad':'ok','검색 노출 허용(noindex 아님)',rb||'제한 없음');
 return{path:path,label:label,items:it}}
async function auditAll(){var out=[];for(var p of [['index.html','메인 페이지'],['hospital.html','병원 페이지'],['pay-ai.html','결제기반 마케팅 페이지'],['privacy.html','개인정보처리방침']])out.push(await auditPage(p[0],p[1]));return out}
async function vSeo(root){
 root.appendChild(h('div',{class:'notice'},'이 점검은 페이지 코드의 기본 항목을 확인하는 것이며, 검색·AI 답변 노출 순위나 노출 자체를 보장하거나 예측하지 않습니다.'));
 var body=h('div',{text:'점검 중…'});root.appendChild(body);
 var reg=h('div',{class:'card'},h('h2',{text:'검색엔진 등록'}),h('p',{class:'hint',text:'등록은 각 서비스에서 직접 진행합니다. 완료하면 체크해 두세요(사이트맵 주소: '+SITE+'/sitemap.xml).',style:'margin:0 0 10px'}),
  [['google','Google Search Console','https://search.google.com/search-console'],['naver','네이버 서치어드바이저','https://searchadvisor.naver.com']].map(function(p){
   var cb=h('input',{type:'checkbox',checked:!!ST[p[0]],onchange:async function(e){var e2=await upsert('admin_state',p[0],e.target.checked);if(e2){toast('저장 실패: '+e2.message,true);e.target.checked=!e.target.checked}else ST[p[0]]=e.target.checked}});
   return h('div',{class:'ck'},h('label',{class:'sw'},cb,p[1]+' 사이트맵 제출 완료'),h('a',{href:p[2],target:'_blank',rel:'noopener',text:'열기 ↗'}))}));
 root.appendChild(reg);
 try{AUD=await auditAll();body.textContent='';
  var sm='확인 못 함',rbt='확인 못 함';try{var r1=await fetch('sitemap.xml',{cache:'no-store'});sm=r1.ok?((await r1.text()).match(/<loc>/g)||[]).length+'개 주소':'없음'}catch(e){}
  try{var r2=await fetch('robots.txt',{cache:'no-store'});rbt=r2.ok?(/sitemap:/i.test(await r2.text())?'있음(사이트맵 안내 포함)':'있음'):'없음'}catch(e){}
  AUD.forEach(function(p){var n=p.items.filter(function(i){return i.k==='ok'}).length;body.appendChild(h('div',{class:'card'},h('div',{class:'gh'},h('span',{text:p.label}),h('small',{text:n+'/'+p.items.length+' 통과'})),h('div',{class:'tw'},h('table',{class:'t'},h('tbody',{},p.items.map(function(i){return h('tr',{},h('td',{text:i.name}),h('td',{text:i.detail,style:'color:#6b6f80;text-align:left;max-width:360px;overflow-wrap:anywhere'}),h('td',{},badge(i.k==='ok'?'ok':i.k,i.k==='ok'?'통과':i.k==='warn'?'확인':'문제')))}))))))});
  body.appendChild(h('div',{class:'card'},h('h2',{text:'사이트맵·robots'}),h('dl',{class:'dl'},h('dt',{text:'sitemap.xml'}),h('dd',{text:sm,style:'margin:0'}),h('dt',{text:'robots.txt'}),h('dd',{text:rbt,style:'margin:0'}))))
 }catch(e){body.textContent='점검에 실패했습니다: '+e.message}}

/* ---------- 도메인·SSL ---------- */
function ping(u){return new Promise(function(res){var c=new AbortController(),t=setTimeout(function(){c.abort()},8000);fetch(u,{mode:'no-cors',cache:'no-store',signal:c.signal}).then(function(){clearTimeout(t);res(true)}).catch(function(){clearTimeout(t);res(false)})})}
async function vDomain(root){
 root.appendChild(h('div',{class:'card'},h('h2',{text:'현재 접속'}),h('dl',{class:'dl'},h('dt',{text:'주소'}),h('dd',{text:location.host,style:'margin:0'}),h('dt',{text:'보안 연결(HTTPS)'}),h('dd',{style:'margin:0'},badge(location.protocol==='https:'?'ok':'bad',location.protocol==='https:'?'사용 중':'미사용')))));
 var list=h('div',{class:'card'},h('h2',{text:'연결 상태 점검'}),h('div',{class:'hint',text:'브라우저에서 각 주소에 접속해 보는 간이 점검입니다. 실패는 DNS 미반영, 인증서 미발급, 일시적 네트워크 문제 중 무엇인지 구분하지 못합니다.',style:'margin:0 0 10px'}));root.appendChild(list);
 var targets=[['https://medisite.shop/','medisite.shop (대표 주소)'],['https://www.medisite.shop/','www.medisite.shop'],['https://egp-site.netlify.app/','egp-site.netlify.app (Netlify 기본 주소)']],rows=targets.map(function(t){var b=h('span',{},badge('n','확인 중'));list.appendChild(h('div',{class:'ck'},h('span',{text:t[1]}),b));return b});
 root.appendChild(h('div',{class:'card'},h('h2',{text:'DNS 설정 기준값 (Gabia)'}),h('div',{class:'tw'},h('table',{class:'t'},h('thead',{},h('tr',{},h('th',{text:'타입'}),h('th',{text:'호스트'}),h('th',{text:'값'}))),h('tbody',{},h('tr',{},h('td',{text:'A'}),h('td',{text:'@'}),h('td',{text:'75.2.60.5'})),h('tr',{},h('td',{text:'CNAME'}),h('td',{text:'www'}),h('td',{text:'egp-site.netlify.app.'}))))),h('div',{class:'hint',text:'호스트 칸에는 점 없이 www만 입력합니다. 값 끝의 점(.)은 유지합니다. 인증서 발급·강제 HTTPS 설정은 Netlify의 Domain management에서 합니다.',style:'margin-top:10px'}),h('div',{class:'actions'},h('a',{class:'btn2 s',href:'https://app.netlify.com',target:'_blank',rel:'noopener',text:'Netlify 열기 ↗',style:'text-decoration:none'}),h('a',{class:'btn2 s',href:'https://www.gabia.com',target:'_blank',rel:'noopener',text:'Gabia 열기 ↗',style:'text-decoration:none'}))));
 targets.forEach(async function(t,i){var ok=await ping(t[0]);rows[i].textContent='';rows[i].appendChild(badge(ok?'ok':'bad',ok?'연결됨':'연결 안 됨'))})}

/* ---------- 약관·데이터 ---------- */
function vTerms(root){
 var cb=h('input',{type:'checkbox',checked:!!ST.terms_ok,onchange:async function(e){var er=await upsert('admin_state','terms_ok',e.target.checked);if(er){toast('저장 실패: '+er.message,true);e.target.checked=!e.target.checked}else ST.terms_ok=e.target.checked}});
 root.appendChild(h('div',{class:'card'},h('h2',{text:'개인정보처리방침'}),h('p',{class:'hint',text:'현재 내용: 상담 신청 정보 6개월 보관, 처리 위탁(Netlify·Supabase), 방문 통계 항목 포함. 내용 수정은 코드(privacy.html)에서 합니다.',style:'margin:0 0 10px'}),h('div',{class:'actions'},h('a',{class:'btn2 s',href:'privacy.html',target:'_blank',rel:'noopener',text:'처리방침 보기 ↗',style:'text-decoration:none'}),h('label',{class:'sw'},cb,'내용 확인 완료'))));
 var oi=oldInqCount();
 var card=h('div',{class:'card'},h('h2',{text:'보관 기간 지난 데이터 정리'}),h('p',{class:'hint',text:'처리방침 기준: 상담 신청 6개월, 방문 통계 90일. 삭제하면 되돌릴 수 없습니다. 필요하면 먼저 CSV로 내보내세요.',style:'margin:0 0 10px'}),
  h('div',{class:'dl'},h('dt',{text:'6개월이 지난 상담 신청'}),h('dd',{text:oi+'건',style:'margin:0'})));
 card.appendChild(h('div',{class:'actions',style:'margin-top:12px'},h('button',{class:'btn2 d',text:'6개월 지난 상담 신청 삭제',disabled:!oi,onclick:async function(){if(!confirm(oi+'건을 삭제할까요? 되돌릴 수 없습니다.'))return;var r=await sb.from('inquiries').delete().lt('created_at',new Date(Date.now()-183*864e5).toISOString());if(r.error)toast('삭제 실패: '+r.error.message,true);else{toast('삭제했습니다');await loadAll();render()}}}),h('button',{class:'btn2 d',text:'90일 지난 방문 통계 삭제',disabled:!pvOk,onclick:async function(){if(!confirm('90일이 지난 방문 통계를 삭제할까요?'))return;var r=await sb.from('pageviews').delete().lt('created_at',new Date(Date.now()-90*864e5).toISOString());if(r.error)toast('삭제 실패: '+r.error.message,true);else toast('삭제했습니다')}})));
 root.appendChild(card)}

/* ---------- 보안 ---------- */
function vSecurity(root){
 var last=user&&user.last_sign_in_at?new Date(user.last_sign_in_at).toLocaleString('ko-KR'):'-';
 root.appendChild(h('div',{class:'card'},h('h2',{text:'내 계정'}),h('dl',{class:'dl'},h('dt',{text:'이메일'}),h('dd',{text:user?user.email:'-',style:'margin:0'}),h('dt',{text:'마지막 로그인'}),h('dd',{text:last,style:'margin:0'}))));
 var p1=h('input',{type:'password',autocomplete:'new-password',maxlength:72}),p2=h('input',{type:'password',autocomplete:'new-password',maxlength:72}),msg=h('div',{class:'hint',style:'grid-column:1/-1;margin:0'});
 root.appendChild(h('div',{class:'card'},h('h2',{text:'비밀번호 변경'}),h('div',{class:'f'},field('새 비밀번호',p1,'12자 이상, 영문·숫자·기호를 섞어 주세요. 다른 곳에서 쓰는 비밀번호는 피하세요.'),field('새 비밀번호 확인',p2),msg),
  h('div',{class:'actions'},h('button',{class:'btn2',text:'변경',onclick:async function(){msg.textContent='';
   if(p1.value.length<12){msg.textContent='12자 이상 입력해 주세요.';msg.style.color='#c0392b';return}
   if(p1.value!==p2.value){msg.textContent='두 값이 일치하지 않습니다.';msg.style.color='#c0392b';return}
   var r=await sb.auth.updateUser({password:p1.value});if(r.error){msg.textContent='변경 실패: '+r.error.message;msg.style.color='#c0392b';return}
   p1.value=p2.value='';msg.textContent='변경했습니다.';msg.style.color='#14a44d';ST.pw_changed=true;upsert('admin_state','pw_changed',true)}}))));
 root.appendChild(h('div',{class:'card'},h('h2',{text:'2단계 인증'}),h('p',{class:'hint',text:'아직 지원하지 않습니다. 관리자 계정에는 고객 정보가 있으니 긴 비밀번호를 쓰고, 공용 PC에서는 로그인하지 마세요.',style:'margin:0'})))}

/* ---------- 슬라이드 배너 ---------- */
var SL_BUCKET='banners',SL_MAX=8;
function resizeImg(file,maxW){return new Promise(function(res,rej){var u=URL.createObjectURL(file),im=new Image();
 im.onload=function(){var w=im.naturalWidth,hh=im.naturalHeight;if(w>maxW){hh=Math.round(hh*maxW/w);w=maxW}
  var c=document.createElement('canvas');c.width=w;c.height=hh;var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,hh);x.drawImage(im,0,0,w,hh);URL.revokeObjectURL(u);
  c.toBlob(function(b){b?res(b):rej(new Error('이미지를 변환하지 못했습니다'))},'image/jpeg',.85)};
 im.onerror=function(){URL.revokeObjectURL(u);rej(new Error('이미지를 읽지 못했습니다'))};im.src=u})}
function slName(url){var i=String(url||'').indexOf('/'+SL_BUCKET+'/');return i<0?null:url.slice(i+SL_BUCKET.length+2)}
async function vSlides(root){
 if(setupNeeded)root.appendChild(setupNotice());
 var cur=S.slides||{on:true,sec:5,items:[{title:'무료 홈페이지 진단',link:'/diag.html',img:'assets/slides/s1.jpg'},{title:'병원 다국어 홈페이지',link:'/hospital.html',img:'assets/slides/s2.jpg'},{title:'AI 카드결제 타겟 마케팅',link:'/pay-ai.html',img:'assets/slides/s3.jpg'}]},d={on:cur.on===true,sec:Math.min(Math.max(parseInt(cur.sec,10)||5,3),15),items:(Array.isArray(cur.items)?cur.items:[]).map(function(i){return{title:i.title||'',link:i.link||'',img:i.img||''}})},
  orig=d.items.map(function(i){return i.img}),card=h('div',{class:'card'}),list=h('div');
 var on=h('input',{type:'checkbox',checked:d.on,onchange:function(e){d.on=e.target.checked}}),
  sec=h('input',{type:'number',min:3,max:15,value:d.sec,oninput:function(e){d.sec=Math.min(Math.max(parseInt(e.target.value,10)||5,3),15)}});
 card.appendChild(h('h2',{text:'팝업 배너'}));
 card.appendChild(h('p',{class:'hint',style:'margin:0 0 10px',text:'메인 홈에 처음 들어온 방문자에게 팝업으로 보여줍니다. 오른쪽(모바일은 아래) 목록의 제목을 누르면 해당 이미지로 넘어가고, 방문자가 "오늘은 그만 볼게요"를 누르면 그날은 다시 뜨지 않습니다. 이미지는 가로 1200px 이내 JPG로 자동 변환·저장됩니다. 의료·광고 표현은 관련 규정을 확인한 뒤 사용하세요.'}));
 card.appendChild(h('div',{class:'f'},field('표시',h('label',{class:'sw'},on,'팝업 배너 켜기')),field('넘김 간격(초)',sec,'3~15초. 마우스를 올리거나 터치 중에는 멈춥니다.')));
 function draw(){list.textContent='';
  d.items.forEach(function(it,i){
   var thumb=h('div',{style:'width:96px;height:96px;border-radius:10px;background:#eee9fa center/cover no-repeat;flex:none;display:flex;align-items:center;justify-content:center;font-size:12px;color:#777'},it.img?null:'이미지 없음');
   if(it.img)thumb.style.backgroundImage='url("'+it.img.replace(/["\\\s]/g,'')+'")';
   var file=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp',style:'display:none',onchange:async function(e){var f=e.target.files[0];if(!f)return;
     if(f.size>12*1024*1024){toast('12MB 이하 이미지만 올릴 수 있습니다',true);return}
     btn.disabled=true;btn.textContent='올리는 중…';
     try{var blob=await resizeImg(f,1200),name=Date.now().toString(36)+Math.random().toString(36).slice(2,8)+'.jpg';
      var r=await sb.storage.from(SL_BUCKET).upload(name,blob,{contentType:'image/jpeg',cacheControl:'31536000'});
      if(r.error){toast(/not found|bucket/i.test(r.error.message)?'이미지 저장소 설정(SQL)이 필요합니다':'업로드 실패: '+r.error.message,true)}
      else{it.img=sb.storage.from(SL_BUCKET).getPublicUrl(name).data.publicUrl;draw()}}
     catch(err){toast(err.message,true)}
     btn.disabled=false;btn.textContent=it.img?'이미지 바꾸기':'이미지 올리기'}}),
    btn=h('button',{type:'button',class:'btn2 s',text:it.img?'이미지 바꾸기':'이미지 올리기',onclick:function(){file.click()}});
   var ti=h('input',{type:'text',maxlength:30,value:it.title,placeholder:'목록에 보일 제목 (예: 12월 휴진 안내)',oninput:function(e){it.title=e.target.value}}),
    lk=h('input',{type:'url',value:it.link,placeholder:'클릭 시 이동할 주소 (선택) https://… 또는 /hospital.html',oninput:function(e){it.link=e.target.value.trim()}});
   list.appendChild(h('div',{style:'display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;border:1px solid #e6e8f0;border-radius:14px;padding:12px;margin-bottom:10px'},thumb,
    h('div',{class:'slx',style:'flex:1;min-width:220px;display:grid;gap:8px'},h('b',{text:(i+1)+'번째 슬라이드'}),ti,lk,
     h('div',{class:'actions'},btn,file,
      h('button',{type:'button',class:'btn2 s',text:'↑',disabled:i===0,'aria-label':'위로',onclick:function(){d.items.splice(i-1,0,d.items.splice(i,1)[0]);draw()}}),
      h('button',{type:'button',class:'btn2 s',text:'↓',disabled:i===d.items.length-1,'aria-label':'아래로',onclick:function(){d.items.splice(i+1,0,d.items.splice(i,1)[0]);draw()}}),
      h('button',{type:'button',class:'btn2 d s',text:'삭제',onclick:function(){if(confirm('이 슬라이드를 삭제할까요? (저장을 눌러야 반영됩니다)')){d.items.splice(i,1);draw()}}})))))});
  add.disabled=d.items.length>=SL_MAX;add.textContent=d.items.length>=SL_MAX?'최대 '+SL_MAX+'개':'+ 슬라이드 추가'}
 var add=h('button',{type:'button',class:'btn2 s',text:'+ 슬라이드 추가',onclick:function(){d.items.push({title:'',link:'',img:''});draw()}});
 card.appendChild(list);
 card.appendChild(h('div',{class:'actions'},add,h('button',{class:'btn2',text:'저장',onclick:async function(){
  for(var i=0;i<d.items.length;i++){var it=d.items[i];
   if(!it.img){toast((i+1)+'번째 슬라이드에 이미지를 올려 주세요',true);return}
   if(!it.title.trim()){toast((i+1)+'번째 슬라이드의 제목을 입력해 주세요',true);return}
   if(it.link&&!/^(https?:\/\/|\/[^\/]|#)/i.test(it.link)){toast((i+1)+'번째 링크는 https://, / 또는 # 로 시작해야 합니다',true);return}}
  if(d.on&&!d.items.length){toast('슬라이드를 1개 이상 추가해 주세요',true);return}
  var v={on:d.on,sec:d.sec,items:d.items.map(function(i){return{title:i.title.trim(),link:i.link,img:i.img}})};
  var e=await upsert('site_settings','slides',v);if(e){toast('저장 실패: '+e.message,true);return}
  S.slides=v;toast('저장했습니다');
  var keep=v.items.map(function(i){return i.img}),gone=orig.filter(function(u){return u&&keep.indexOf(u)<0}).map(slName).filter(Boolean);
  if(gone.length)sb.storage.from(SL_BUCKET).remove(gone).catch(function(){});orig=keep.slice()}})));
 card.appendChild(applyNote());
 root.appendChild(card);draw()}

/* ---------- 라우터·로그인 ---------- */
/* ---------- 캠페인 제안서 ---------- */
var PST={new:'신규',review:'검토 중',fix:'수정 요청',ok:'가능 확정',no:'진행 불가',ordered:'발주 완료',done:'완료'};
var propF='all',propQ='';
async function vProp(root){
 var r=await sb.from('proposals').select('*').order('created_at',{ascending:false}).limit(1000);
 if(r.error){root.appendChild(h('div',{class:'empty',text:'제안서를 불러오지 못했습니다. SQL(006_proposals)을 실행했는지 확인해 주세요. ('+r.error.message+')'}));return}
 var P=r.data;
 var chips=h('div',{class:'chips'});
 [['all','전체'],['flag','검토 필요(민감)']].concat(Object.keys(PST).map(function(k){return[k,PST[k]]})).forEach(function(p){
  var n=p[0]==='all'?P.length:p[0]==='flag'?P.filter(function(x){return x.sensitive}).length:P.filter(function(x){return x.status===p[0]}).length;
  chips.appendChild(h('button',{class:propF===p[0]?'on':'',text:p[1]+' '+n,onclick:function(){propF=p[0];render()}}))});
 root.appendChild(chips);
 var q=h('input',{type:'search',class:'inp',placeholder:'접수번호·대행사·광고주 검색',value:propQ,oninput:function(e){propQ=e.target.value;draw()}});
 root.appendChild(h('div',{class:'tools'},q));
 var list=h('div');root.appendChild(list);
 function line(k,v){return v?h('div',{style:'font-size:14px;line-height:1.7;margin-top:2px'},h('b',{text:k+' '}),document.createTextNode(v)):null}
 function draw(){list.textContent='';var qq=propQ.trim().toLowerCase();
  var v=P.filter(function(x){return(propF==='all'||(propF==='flag'?x.sensitive:x.status===propF))&&(!qq||[x.ref,x.agency_company,x.agency_name,x.adv_name,x.adv_industry,x.summary].join(' ').toLowerCase().indexOf(qq)>=0)});
  if(!v.length){list.appendChild(h('div',{class:'empty',text:'제안서가 없습니다.'}));return}
  v.forEach(function(x){
   var sel=h('select',{},Object.keys(PST).map(function(k){return h('option',{value:k,text:PST[k],selected:k===x.status})}));
   var quote=h('input',{type:'text',class:'inp',placeholder:'견적·회신 요약 (예: 건당 00원, 최소 0건)',value:x.quote||'',maxlength:500});
   var memo=h('textarea',{rows:2,placeholder:'내부 메모(대행사에게 보이지 않음)',value:x.admin_memo||''});
   var sv=h('button',{class:'btn2',text:'저장',onclick:async function(){var u=await sb.from('proposals').update({status:sel.value,quote:quote.value||null,admin_memo:memo.value||null}).eq('id',x.id);if(u.error)toast('저장 실패: '+u.error.message,true);else{toast('저장했습니다');render()}}});
   var dl=h('button',{class:'btn2 d',text:'삭제',style:'margin-top:6px',onclick:async function(){if(!confirm('삭제할까요? 되돌릴 수 없습니다.'))return;var d=await sb.from('proposals').delete().eq('id',x.id);if(d.error)toast('삭제 실패: '+d.error.message,true);else render()}});
   var conds=(x.conditions||[]).map(function(c){return h('li',{text:(c.m==='out'?'[제외] ':'[포함] ')+(c.k||'')+(c.k&&c.t?': ':'')+(c.t||'')})});
   var card=h('div',{class:'ic'},
    h('div',{class:'h'},h('span',{text:x.ref+' · '+new Date(x.created_at).toLocaleString('ko-KR')}),h('span',{class:'st '+(x.status==='new'?'new':x.status==='done'?'done':'doing'),text:PST[x.status]})),
    x.sensitive?h('div',{style:'background:#fff4e5;color:#9a5b00;border-radius:8px;padding:8px 10px;margin-top:8px;font-weight:700;font-size:13px',text:'⚠ 민감할 수 있는 조건이 포함되어 있습니다. 진행 전에 법적·제휴사 기준을 확인하세요.'}):null,
    h('h3',{text:x.agency_company+' · '+x.agency_name}),
    line('연락처',x.agency_phone+' · '+x.agency_email+(x.agency_biz_no?' · 사업자 '+x.agency_biz_no:'')+(x.invite_code?' · 초대코드 '+x.invite_code:'')),
    line('광고주',x.adv_industry+(x.adv_name?' · '+x.adv_name:'')+(x.adv_hidden?' (비공개 요청)':'')+(x.region?' · '+x.region:'')),
    line('목적',x.goal),line('타겟 요약',x.summary),
    conds.length?h('ul',{style:'margin:6px 0 0 18px;font-size:14px;line-height:1.7'},conds):null,
    line('설명',x.detail),line('규모·예산',[x.volume,x.budget].filter(Boolean).join(' / ')),
    line('기간',[x.start_date,x.end_date].filter(Boolean).join(' ~ ')),line('소재',x.creative),line('심의',x.review_note),
    h('div',{style:'margin-top:10px;display:grid;gap:6px'},sel,quote,memo,h('div',{class:'actions'},sv,dl)));
   list.appendChild(card)})}
 draw()}

var VIEWS={dash:vDash,inq:vInq,prop:vProp,diag:vDiag,slides:vSlides,design:vDesign,general:vGeneral,seo:vSeo,domain:vDomain,terms:vTerms,security:vSecurity};
async function render(){var root=$('view');root.textContent='';root.appendChild(h('div',{class:'empty',text:'불러오는 중…'}));var tmp=h('div');
 try{await VIEWS[view](tmp)}catch(e){tmp.textContent='화면을 불러오지 못했습니다: '+e.message}
 root.textContent='';while(tmp.firstChild)root.appendChild(tmp.firstChild);$('ttl').textContent=TITLES[view];
 document.querySelectorAll('#side a[data-v]').forEach(function(a){a.classList.toggle('on',a.dataset.v===view)});closeMenu()}
function route(){var v=(location.hash||'#dash').slice(1);view=VIEWS[v]?v:'dash';render()}
function closeMenu(){$('side').classList.remove('open');$('scrim').classList.remove('on')}
async function show(){
 var u=(await sb.auth.getUser()).data.user;
 if(!u){$('L').classList.remove('hide');$('A').classList.add('hide');return}
 var ok=await sb.rpc('is_admin');
 if(!ok.data){$('le').textContent='관리자 권한이 없는 계정입니다.';await sb.auth.signOut();return}
 user=u;try{localStorage.setItem('egp_admin','1')}catch(e){}
 $('L').classList.add('hide');$('A').classList.remove('hide');$('who').textContent=u.email;
 await loadAll();route()}
$('go').onclick=async function(){$('le').textContent='';var r=await sb.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value});if(r.error)$('le').textContent='로그인 실패: '+r.error.message;else show()};
$('pw').addEventListener('keydown',function(e){if(e.key==='Enter')$('go').click()});
$('out').onclick=async function(){await sb.auth.signOut();user=null;show()};
$('burger').onclick=function(){$('side').classList.add('open');$('scrim').classList.add('on')};
$('scrim').onclick=closeMenu;
window.addEventListener('hashchange',function(){if(user)route()});
show();
})();
