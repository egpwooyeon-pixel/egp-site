#!/usr/bin/env python3
"""EGP 마케팅 가이드 빌더 (비공개 도구 — 공개 저장소에 넣지 않음)
  python3 build.py ingest <txt...>   원고 검사 후 대기열(queue.json)에 추가
  python3 build.py publish [N]       대기열 앞에서 N편(기본1)을 사이트에 반영
  python3 build.py status            대기/공개 현황
환경변수: EGP_SITE(사이트 폴더, 기본 /home/user/egp-site), EGP_IMG(이미지 폴더)
"""
import sys, os, re, json, html, datetime, shutil
HERE=os.path.dirname(os.path.abspath(__file__))
SITE=os.environ.get('EGP_SITE',os.path.dirname(HERE) if os.path.basename(HERE)=='_queue' else '/home/user/egp-site')
IMG=os.environ.get('EGP_IMG',os.path.join(HERE,'images'))
Q=os.path.join(HERE,'queue.json'); BASE='https://medisite.shop'
CLOSING="내 병원 홈페이지가 검색과 AI에 잘 읽히는지 궁금하시다면 EGP의 무료 홈페이지 진단으로 참고용 점검을 해 보세요. 점검 결과는 참고용이며 검색·AI 노출을 보장하지 않습니다."
CATS={'A':'AI 검색(GEO) 기초','B':'검색(SEO) 기초','C':'외국인 환자·다국어 홈페이지','D':'홈페이지 점검·개선','E':'온라인 정보 관리','F':'기타'}
BAN=['1위','반드시','100%','무조건','확실히','확인 필요','http','www.','상위 노출됩니다','환자가 늘','매출이 늘']
MARK=re.compile(r'[*#`|>]|^\s*\d+\)',re.M)
def kst(): return (datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=9)).date()
def load():
    return json.load(open(Q,encoding='utf-8')) if os.path.exists(Q) else {'queue':[],'published':[]}
def save(d): json.dump(d,open(Q,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
NEG=re.compile(r'보장(하지|할 수|을 하지|이 아|은 아|처럼|되지|하는 표현|한다고|해서는|으로 오해|으로 읽)|보장을 (약속|전제)|보장으로')
def banned(s):
    if any(b in s for b in BAN): return True
    return ('보장' in s) and not NEG.search(s)
def sents(p): return [x for x in re.split(r'(?<=[.!?。])\s+',p.strip()) if x]
def clean(p,log,ctx):
    out=[]
    for s in sents(p):
        if banned(s): log.append(f'[{ctx}] 문장 삭제: {s[:60]}'); continue
        out.append(s)
    return ' '.join(out)
def parse(txt):
    txt=txt.replace('\r','')
    arts=re.findall(r'=====ARTICLE=====\n(.*?)\n=====END=====',txt,re.S)
    res=[]
    for raw in arts: res.append(parse_one(raw))
    if not arts: res.append({'error':'=====ARTICLE===== 블록 없음'})
    return res
def parse_one(raw):
    log=[]; e=lambda m:{'error':m,'log':log}
    head,_,rest=raw.partition('---ANSWER---')
    if not rest: return e('---ANSWER--- 없음')
    m={}
    for l in head.strip().split('\n'):
        k,_,v=l.partition(':'); m[k.strip()]=v.strip()
    for k in ['slug','category','title','description','keywords','imageAlt']:
        if not m.get(k): return e(f'{k} 누락')
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+){1,7}',m['slug']): return e('slug 형식 오류: '+m['slug'])
    m['category']=m['category'].strip()[:1].upper()
    if m['category'] not in CATS: return e('category 오류')
    # 구간 분리
    parts=re.split(r'^---(SECTION|FAQ|SUMMARY|CLOSING)---\s*$',raw.split('---ANSWER---',1)[1],flags=re.M)
    ans=parts[0].strip(); secs=[];faq=[];summ=[];closing=''
    for i in range(1,len(parts),2):
        kind,txt=parts[i],parts[i+1].strip()
        if kind=='SECTION':
            lines=txt.split('\n'); 
            if not lines[0].startswith('h:'): return e('SECTION h: 누락')
            secs.append((lines[0][2:].strip(),[l.strip() for l in lines[1:] if l.strip()]))
        elif kind=='FAQ':
            for qa in re.finditer(r'^q:\s*(.+?)\s*\n\s*a:\s*(.+?)(?=^q:|\Z)',txt+'\n',re.S|re.M): faq.append((qa.group(1).strip(),' '.join(qa.group(2).split())))
        elif kind=='SUMMARY': summ=[l.lstrip('- ').strip() for l in txt.split('\n') if l.strip()]
        else: closing=txt.strip()
    if not (3<=len(secs)<=6): return e(f'소제목 수 {len(secs)} (3~6 필요)')
    if len(faq)<3: return e(f'FAQ {len(faq)}개 (3개 필요)')
    if closing!=CLOSING: log.append('마무리 문구를 표준 문구로 교체')
    ctx=m['slug']
    for k in ['title','description','imageAlt','keywords']:
        if banned(m[k]): return e(f'{k}에 금지 표현')
    ans=clean(ans,log,'한줄답')
    if len(ans)<40: return e('한 줄 답이 너무 짧거나 금지 표현으로 삭제됨')
    S=[]
    for h,ps in secs:
        if banned(h): return e('소제목 금지 표현: '+h)
        items=[]
        for p in ps:
            if p.startswith('- '):
                t=clean(p[2:],log,ctx)
                if t: items.append(('li',t))
            else:
                t=clean(p,log,ctx)
                if t: items.append(('p',t))
        if not items: return e('빈 소제목: '+h)
        S.append((h,items))
    F=[]
    for q,a in faq[:3]:
        a2=clean(a,log,ctx)
        if q and len(a2)>=20 and not banned(q): F.append((q,a2))
    if len(F)<3: return e('FAQ 금지 표현으로 3개 미만')
    body=sum(len(t) for _,its in S for _,t in its)+len(ans)
    if body<700: return e(f'본문 너무 짧음({body}자)')
    _ks=[x.strip() for x in m['keywords'].split(',') if x.strip()]; kw=next((x for x in _ks if len(x)<=16),_ks[0]); alltxt=m['title']+ans+' '.join(h+' '.join(t for _,t in its) for h,its in S)+' '.join(q+a for q,a in F)
    n=alltxt.count(kw)
    if n<6: log.append(f'키워드 "{kw}" {n}회 — 반복이 적음(권장 6~10회)')
    elif n>14: log.append(f'키워드 "{kw}" {n}회 — 과다 반복 주의')
    if kw not in m['title']: log.append('핵심 키워드가 제목에 없음')
    if MARK.search(ans+''.join(t for _,its in S for _,t in its)): log.append('마크다운 기호 포함 — 확인')
    return {'slug':m['slug'],'category':m['category'],'title':m['title'],'description':m['description'][:140],
      'keywords':[k.strip() for k in m['keywords'].split(',') if k.strip()],'imageAlt':m['imageAlt'],
      'answer':ans,'sections':S,'faq':F,'summary':[clean(s,log,ctx) for s in summ if clean(s,log,ctx)][:5],'log':log,'no':m.get('no','')}
E=html.escape
def tmpl(a,pub,related,prev,nxt,has_img):
    url=f"{BASE}/guide/{a['slug']}.html"; img=f"{BASE}/assets/guide/{a['slug']}.jpg" if has_img else f"{BASE}/assets/og-index.png"
    j=[{"@context":"https://schema.org","@type":"Article","headline":a['title'],"description":a['description'],"datePublished":pub,"dateModified":pub,
        "inLanguage":"ko","image":img,"keywords":", ".join(a['keywords']),"articleSection":CATS[a['category']],
        "mainEntityOfPage":url,"author":{"@type":"Organization","name":"EGP","url":BASE+"/"},
        "publisher":{"@type":"Organization","name":"EGP","url":BASE+"/","logo":{"@type":"ImageObject","url":BASE+"/icon-512.png"}}},
       {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":t}} for q,t in a['faq']]},
       {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[
         {"@type":"ListItem","position":1,"name":"EGP","item":BASE+"/"},{"@type":"ListItem","position":2,"name":"마케팅 가이드","item":BASE+"/guide/"},
         {"@type":"ListItem","position":3,"name":a['title'],"item":url}]}]
    ld=''.join('<script type="application/ld+json">'+json.dumps(x,ensure_ascii=False)+'</script>\n' for x in j)
    sec=''
    for i,(h,its) in enumerate(a['sections']):
        sec+=f'<section class="gdx-s" id="s{i+1}"><h2>{E(h)}</h2>'
        ul=False
        for k,t in its:
            if k=='li':
                if not ul: sec+='<ul>'; ul=True
                sec+=f'<li>{E(t)}</li>'
            else:
                if ul: sec+='</ul>'; ul=False
                sec+=f'<p>{E(t)}</p>'
        if ul: sec+='</ul>'
        sec+='</section>\n'
    toc=''.join(f'<li><a href="#s{i+1}">{E(h)}</a></li>' for i,(h,_) in enumerate(a['sections']))
    faq=''.join(f'<div class="gdx-q"><h3>{E(q)}</h3><p>{E(t)}</p></div>' for q,t in a['faq'])
    summ=''.join(f'<li>{E(s)}</li>' for s in a['summary'])
    rel=''.join(f'<a href="/guide/{r["slug"]}.html"><small>{E(CATS[r["category"]])}</small><b>{E(r["title"])}</b></a>' for r in related)
    pn=''
    if prev: pn+=f'<a href="/guide/{prev["slug"]}.html"><small>← 이전 글</small><b>{E(prev["title"])}</b></a>'
    if nxt: pn+=f'<a href="/guide/{nxt["slug"]}.html"><small>다음 글 →</small><b>{E(nxt["title"])}</b></a>'
    fig=f'<figure class="gdx-fig"><img class="gdx-img" src="/assets/guide/{a["slug"]}.jpg" width="1200" height="630" alt="{E(a["imageAlt"])}" loading="eager"><figcaption>생성형 AI로 제작한 연출 이미지입니다. 실제 병원·직원·고객의 사진이 아닙니다.</figcaption></figure>' if has_img else ''
    d=datetime.date.fromisoformat(pub)
    return f'''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(a['title'])} | EGP 마케팅 가이드</title>
<link rel="canonical" href="{url}">
<meta name="description" content="{E(a['description'])}">
<meta name="keywords" content="{E(', '.join(a['keywords']))}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="article"><meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="EGP">
<meta property="og:title" content="{E(a['title'])}"><meta property="og:description" content="{E(a['description'])}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{img}">
<meta property="article:published_time" content="{pub}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,900&display=swap">
<link rel="stylesheet" href="/style.css">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
{ld}</head>
<body>
{HEADER}
<main id="top">
<article class="gdx-art"><div class="wrap gdx-wrap">
<nav class="gdx-bc" aria-label="경로"><a href="/">EGP</a> › <a href="/guide/">마케팅 가이드</a> › <span>{E(CATS[a['category']])}</span></nav>
<p class="gdx-cat">{E(CATS[a['category']])}</p>
<h1>{E(a['title'])}</h1>
<p class="gdx-meta"><time datetime="{pub}">{d.year}.{d.month:02d}.{d.day:02d}</time> · 작성 EGP</p>
{fig}
<div class="gdx-ans"><b>한 줄 답</b><p>{E(a['answer'])}</p></div>
<nav class="gdx-toc" aria-label="목차"><b>목차</b><ol>{toc}</ol></nav>
{sec}<section class="gdx-s" id="faq"><h2>자주 묻는 질문</h2>{faq}</section>
<section class="gdx-s gdx-sum"><h2>정리</h2><ul>{summ}</ul></section>
<aside class="gdx-cta"><p>{E(CLOSING)}</p><a class="btn lime" href="/diag.html">무료 홈페이지 진단 →</a></aside>
<nav class="gdx-rel" aria-label="관련 글"><h2>함께 읽으면 좋은 글</h2><div>{rel}</div></nav>
<nav class="gdx-pn" aria-label="이전·다음 글">{pn}</nav>
</div></article>
</main>
{FOOTER}
</body></html>
'''
HEADER='''<header class="hd"><div class="wrap">
 <a class="logo" href="/">EGP</a>
 <nav><a class="hl" href="/hospital.html">병원 홈페이지·SEO·GEO 마케팅</a><a class="hl" href="/diag.html">무료 홈페이지 진단</a><a class="btn lime" href="/#contact">무료 상담</a></nav>
<button class="mbtn" type="button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mnav"><i></i><i></i><i></i></button>
</div><div class="mpanel" id="mnav" hidden><a class="hl" href="/hospital.html">병원 홈페이지·SEO·GEO 마케팅</a><a class="hl" href="/diag.html">무료 홈페이지 진단</a></div></header>'''
FOOTER='''<footer class="ft"><div class="wrap">
 <div class="cols">
  <div><span class="logo" style="font-size:24px">EGP</span><br><span data-co="name">주식회사 이지피</span></div>
  <div><b>서비스</b><a href="/diag.html">무료 홈페이지 진단</a><br><a href="/guide/">마케팅 가이드</a><br><a href="/hospital.html">병원 홈페이지·SEO·GEO 마케팅</a><br><a href="/pay-ai.html">결제 데이터 타겟 마케팅</a></div>
  <div><b>고객센터</b><span data-co="phone">070-4518-9401</span><br><span data-co="email">wy.kim@egp.kr</span></div>
 </div>
 <div class="info">사업자등록번호 <span data-co="biz_no">653-87-02666</span> · 대표 <span data-co="ceo">김우형</span><br><span data-co="address">서울특별시 강남구 역삼동 680-1 4층</span><br><a href="/privacy.html" style="text-decoration:underline">개인정보처리방침</a><br>© 2026 EGP. All rights reserved.</div>
</div></footer>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script><script src="/utm.js"></script><script src="/config.js"></script><script src="/site.js"></script>
<script>
(function(){var b=document.querySelector('.mbtn'),p=document.getElementById('mnav');if(!b||!p)return;
function set(o){p.hidden=!o;b.setAttribute('aria-expanded',o);b.setAttribute('aria-label',o?'메뉴 닫기':'메뉴 열기');b.classList.toggle('on',o)}
b.addEventListener('click',function(){set(p.hidden)});p.addEventListener('click',function(e){if(e.target.closest('a'))set(false)})})();
</script>'''
def index_page(pubs):
    url=BASE+'/guide/'
    items=''.join(f'<a class="gdx-card" href="/guide/{p["slug"]}.html"><small>{E(CATS[p["category"]])} · {p["date"].replace("-",".")}</small><h2>{E(p["title"])}</h2><p>{E(p["description"])}</p></a>' for p in pubs)
    ld={"@context":"https://schema.org","@type":"CollectionPage","name":"EGP 마케팅 가이드","url":url,"inLanguage":"ko",
        "description":"병원·의원 홈페이지의 검색(SEO)·AI 검색(GEO) 준비, 외국인 환자용 다국어 홈페이지, 온라인 정보 관리를 쉽게 설명하는 가이드 모음",
        "hasPart":[{"@type":"Article","headline":p["title"],"url":f'{BASE}/guide/{p["slug"]}.html',"datePublished":p["date"]} for p in pubs]}
    bc={"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"EGP","item":BASE+"/"},{"@type":"ListItem","position":2,"name":"마케팅 가이드","item":url}]}
    return f'''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>병원 마케팅 가이드 | SEO·AI 검색(GEO)·다국어 홈페이지 | EGP</title>
<link rel="canonical" href="{url}">
<meta name="description" content="병원·의원 홈페이지의 검색(SEO)과 AI 검색(GEO) 준비, 외국인 환자용 다국어 홈페이지, 온라인 정보 관리를 쉽게 설명하는 EGP의 마케팅 가이드입니다.">
<meta name="robots" content="index, follow">
<meta property="og:type" content="website"><meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="EGP">
<meta property="og:title" content="병원 마케팅 가이드 | SEO·AI 검색(GEO)·다국어 홈페이지 | EGP"><meta property="og:url" content="{url}"><meta property="og:image" content="{BASE}/assets/og-index.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,900&display=swap">
<link rel="stylesheet" href="/style.css">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script type="application/ld+json">{json.dumps(ld,ensure_ascii=False)}</script>
<script type="application/ld+json">{json.dumps(bc,ensure_ascii=False)}</script>
</head>
<body>
{HEADER}
<main id="top"><section class="gdx-list"><div class="wrap gdx-wrap">
<p class="gdx-cat">마케팅 가이드</p>
<h1>병원 마케팅 가이드</h1>
<p class="gdx-lead">병원 홈페이지가 검색(SEO)과 AI 검색(GEO)에 잘 읽히려면 무엇을 알아야 하는지, 외국인 환자용 다국어 홈페이지와 온라인 정보 관리까지 쉽게 정리합니다. 새 글이 계속 추가됩니다.</p>
<div class="gdx-grid">{items}</div>
</div></section></main>
{FOOTER}
</body></html>
'''
def marked(path,start,end,content):
    s=open(path,encoding='utf-8').read()
    blk=f'{start}\n{content}\n{end}'
    if start in s: s=re.sub(re.escape(start)+r'.*?'+re.escape(end),lambda _:blk,s,flags=re.S)
    else: s=s.rstrip('\n')+'\n\n'+blk+'\n'
    open(path,'w',encoding='utf-8').write(s)
def ensure_index_links():
    p=os.path.join(SITE,'index.html'); s=open(p,encoding='utf-8').read()
    if 'href="guide/"' not in s:
        k='<a href="pay-ai.html">결제 데이터 타겟 마케팅</a></div>'
        if s.count(k)==1: s=s.replace(k,'<a href="pay-ai.html">결제 데이터 타겟 마케팅</a><br><a href="guide/">마케팅 가이드</a></div>')
        else: print('경고: index 푸터 위치를 찾지 못해 링크를 넣지 못했습니다')
        open(p,'w',encoding='utf-8').write(s)
    return 'href="guide/"' in s
def publish(n):
    d=load(); today=kst().isoformat(); done=[]
    if not d['queue'] and not d['published']: return []
    from PIL import Image
    for _ in range(n):
        if not d['queue']: break
        a=d['queue'].pop(0); a['date']=today
        has=False; src=next((os.path.join(IMG,a['slug']+e) for e in ('.png','.jpg','.jpeg','.webp') if os.path.exists(os.path.join(IMG,a['slug']+e))),None)
        if src:
            os.makedirs(os.path.join(SITE,'assets/guide'),exist_ok=True)
            im=Image.open(src).convert('RGB'); im=im.resize((1200,630),Image.LANCZOS)
            im.save(os.path.join(SITE,'assets/guide',a['slug']+'.jpg'),quality=84,optimize=True); has=True
        a['img']=has; d['published'].append(a); done.append(a['slug'])
    pubs=sorted(d['published'],key=lambda x:(x['date'],d['published'].index(x)),reverse=True)
    os.makedirs(os.path.join(SITE,'guide'),exist_ok=True)
    order=d['published']
    for i,a in enumerate(order):
        same=[r for r in reversed(order) if r['slug']!=a['slug'] and r['category']==a['category']]
        oth=[r for r in reversed(order) if r['slug']!=a['slug'] and r['category']!=a['category']]
        rel=(same+oth)[:3]
        prev=order[i-1] if i>0 else None; nxt=order[i+1] if i+1<len(order) else None
        open(os.path.join(SITE,'guide',a['slug']+'.html'),'w',encoding='utf-8').write(tmpl(a,a['date'],rel,prev,nxt,a.get('img')))
    open(os.path.join(SITE,'guide','index.html'),'w',encoding='utf-8').write(index_page(pubs))
    sm=os.path.join(SITE,'sitemap.xml'); s=open(sm,encoding='utf-8').read()
    s=re.sub(r'\s*<url><loc>'+re.escape(BASE)+r'/guide/.*?</url>','',s)
    ent=f'  <url><loc>{BASE}/guide/</loc><lastmod>{pubs[0]["date"]}</lastmod></url>\n'+''.join(f'  <url><loc>{BASE}/guide/{p["slug"]}.html</loc><lastmod>{p["date"]}</lastmod></url>\n' for p in pubs)
    s=s.replace('</urlset>',ent+'</urlset>'); open(sm,'w',encoding='utf-8').write(s)
    ll=os.path.join(SITE,'llms.txt'); t=open(ll,encoding='utf-8').read()
    t=re.sub(r'\n## 마케팅 가이드.*?(?=\n## |\Z)','',t,flags=re.S).rstrip('\n')
    sec='\n\n## 마케팅 가이드\n- [가이드 목록]('+BASE+'/guide/): 병원 홈페이지 SEO·AI 검색(GEO)·다국어 홈페이지 설명\n'+''.join(f'- [{p["title"]}]({BASE}/guide/{p["slug"]}.html): {p["description"]}\n' for p in pubs)
    i=t.find('\n## 문의'); t=(t[:i]+sec.rstrip('\n')+'\n'+t[i:]) if i>=0 else t+sec
    open(ll,'w',encoding='utf-8').write(t.rstrip('\n')+'\n')
    ensure_index_links(); save(d); return done
def main():
    c=sys.argv[1] if len(sys.argv)>1 else ''
    if c=='ingest':
        d=load(); have={a['slug'] for a in d['queue']+d['published']}; ok=0
        for f in sys.argv[2:]:
            for r in parse(open(f,encoding='utf-8').read()):
                if 'error' in r: print('✗',r.get('slug','?'),r['error']); [print('   ',x) for x in r.get('log',[])]; continue
                if r['slug'] in have: print('- 중복 건너뜀',r['slug']); continue
                d['queue'].append(r); have.add(r['slug']); ok+=1; print('✓',r['slug'],r['title']); [print('   ',x) for x in r['log']]
        save(d); print('대기열 추가',ok,'편')
    elif c=='daily':
        d=load(); t=kst().isoformat()
        if any(a['date']==t for a in d['published']): print('오늘 이미 공개됨 — 건너뜀')
        elif not d['queue']: print('대기열이 비었습니다 — 새 원고 필요')
        else: print('공개:',publish(1))
    elif c=='publish': print('공개:',publish(int(sys.argv[2]) if len(sys.argv)>2 else 1))
    elif c=='status':
        d=load(); print('공개',len(d['published']),'대기',len(d['queue'])); [print(' 대기:',a['slug']) for a in d['queue'][:50]]
    else: print(__doc__)
main()
