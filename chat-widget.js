/* EGP 상담 도우미 채팅창. 서버 함수가 켜져 있을 때만(키 설정 시) 나타난다. 접두어 egpc- */
(function () {
  var API = '/.netlify/functions/chat';
  fetch(API, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { if (j && j.enabled) init(); }).catch(function () {});
  function init() {
    var css = document.createElement('style');
    css.textContent = '.egpc-fab{position:fixed;right:16px;bottom:16px;z-index:250;border:0;border-radius:999px;background:#6d3fd1;color:#fff;font:700 15px/1 inherit;font-family:inherit;padding:0 20px;height:52px;min-width:52px;box-shadow:0 6px 20px rgba(28,31,43,.28);cursor:pointer}' +
      '.egpc-box{position:fixed;right:16px;bottom:16px;z-index:260;width:360px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);background:#fff;border-radius:20px;box-shadow:0 10px 40px rgba(28,31,43,.32);display:none;flex-direction:column;overflow:hidden;font-family:inherit;color:#1c1f2b}' +
      '.egpc-box.on{display:flex}.egpc-hd{background:#1c1f2b;color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:15px}' +
      '.egpc-x{background:none;border:0;color:#fff;font-size:22px;line-height:1;cursor:pointer;min-width:44px;min-height:44px;margin:-10px -10px -10px 0}' +
      '.egpc-log{flex:1;overflow-y:auto;padding:14px;background:#f6f4fc;display:flex;flex-direction:column;gap:10px;-webkit-overflow-scrolling:touch}' +
      '.egpc-m{max-width:86%;padding:10px 13px;border-radius:14px;font-size:14.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:break-word;word-break:keep-all}' +
      '.egpc-m.b{background:#fff;border:1px solid #e6e2f3;align-self:flex-start}.egpc-m.u{background:#6d3fd1;color:#fff;align-self:flex-end}' +
      '.egpc-note{font-size:11.5px;color:#5d6072;padding:8px 14px;border-top:1px solid #eee;background:#fff;line-height:1.5}.egpc-note a{color:#6d3fd1;font-weight:700}' +
      '.egpc-f{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}' +
      '.egpc-in{flex:1;min-width:0;border:1px solid #ddd6f3;border-radius:12px;padding:0 12px;font:inherit;font-size:16px;height:44px}' +
      '.egpc-go{border:0;border-radius:12px;background:#c6f55b;color:#1c1f2b;font:inherit;font-weight:800;font-size:14px;padding:0 16px;min-height:44px;cursor:pointer}.egpc-go:disabled{opacity:.5}' +
      '@media(max-width:480px){.egpc-box{right:8px;bottom:8px;width:calc(100vw - 16px)}}';
    document.head.appendChild(css);
    var fab = el('button', 'egpc-fab', '상담 도우미'); fab.type = 'button'; fab.setAttribute('aria-label', 'AI 상담 도우미 열기');
    var box = el('div', 'egpc-box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'AI 상담 도우미');
    var hd = el('div', 'egpc-hd'); hd.appendChild(el('span', '', 'EGP AI 상담 도우미'));
    var x = el('button', 'egpc-x', '×'); x.type = 'button'; x.setAttribute('aria-label', '닫기'); hd.appendChild(x);
    var log = el('div', 'egpc-log'); log.setAttribute('aria-live', 'polite');
    var note = el('div', 'egpc-note');
    note.innerHTML = 'AI 답변은 틀릴 수 있습니다. 이름·연락처 등 개인정보는 입력하지 마세요. <a href="/index.html#contact">상담 신청</a> · 070-4518-9401';
    var f = el('form', 'egpc-f'); var inp = el('input', 'egpc-in'); inp.type = 'text'; inp.maxLength = 500; inp.placeholder = '궁금한 점을 입력하세요'; inp.setAttribute('aria-label', '질문 입력');
    var go = el('button', 'egpc-go', '보내기'); go.type = 'submit'; f.appendChild(inp); f.appendChild(go);
    box.appendChild(hd); box.appendChild(log); box.appendChild(note); box.appendChild(f);
    document.body.appendChild(fab); document.body.appendChild(box);
    var hist = [], busy = false;
    add('b', '안녕하세요. EGP 서비스(병원 홈페이지·SEO·GEO, 결제 데이터 타겟 마케팅 등)에 대해 궁금한 점을 물어보세요.');
    function open() { box.classList.add('on'); fab.style.display = 'none'; inp.focus(); }
    function close() { box.classList.remove('on'); fab.style.display = ''; fab.focus(); }
    fab.onclick = open; x.onclick = close;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
    f.onsubmit = function (e) {
      e.preventDefault(); var t = inp.value.trim(); if (!t || busy) return;
      inp.value = ''; add('u', t); hist.push({ role: 'user', content: t }); busy = true; go.disabled = true;
      var wait = add('b', '답변을 작성 중입니다…');
      fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: hist.slice(-8) }) })
        .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
        .then(function (o) {
          var m = o.j && o.j.reply;
          if (!m) m = o.s === 429 ? '질문이 많아 잠시 쉬고 있어요. 1분 뒤 다시 시도해 주세요.' : '지금은 답변을 드릴 수 없습니다. 상담 신청이나 전화(070-4518-9401)로 문의해 주세요.';
          else hist.push({ role: 'assistant', content: m });
          wait.textContent = m;
        })
        .catch(function () { wait.textContent = '연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.'; })
        .then(function () { busy = false; go.disabled = false; log.scrollTop = log.scrollHeight; });
    };
    function add(c, t) { var d = el('div', 'egpc-m ' + c, t); log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
})();
