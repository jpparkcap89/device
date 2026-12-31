/* 백엔드: 구글 앱스 스크립트 웹 앱 주소 (코드: gas/Code.gs) */
const API_URL = 'https://script.google.com/macros/s/AKfycbx00aciAubh29DoxtLmfljImlWIJdWNb4aeGxs4RZCfdg8BxZ22VgPfasxH1m27xCdH/exec';
const $ = s => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { list: [], app: null, admin: false, period: 'all', status: '', page: 1, view: 'list', photo: null, sig: '' };
const PER = 10, ORDER = { '접수': 1, '진행 중': 2, '완료': 3 };
let token = '';
try { token = sessionStorage.getItem('device_token') || ''; } catch (e) {}
function setToken(t) { token = t; try { t ? sessionStorage.setItem('device_token', t) : sessionStorage.removeItem('device_token'); } catch (e) {} }

// QR 로 들어온 주소(#p=사용자 비밀번호)는 읽자마자 주소창에서 지웁니다
let qrPw = '';
if (location.hash.startsWith('#p=')) {
  try { qrPw = decodeURIComponent(location.hash.slice(3)); } catch (e) {}
  history.replaceState(null, '', location.pathname);
}

function toast(msg, bad) {
  const d = document.createElement('div');
  d.textContent = msg; if (bad) d.className = 'bad';
  $('#toast').append(d); setTimeout(() => d.remove(), bad ? 4500 : 2600);
}
async function call(action, payload) {
  let r;
  try {
    // text/plain 으로 보내야 사전 요청(preflight) 없이 앱스 스크립트에 닿습니다
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload: payload || {}, token }) });
    r = await res.json();
  } catch (e) { throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'); }
  if (!r.ok) {
    if (/관리자 로그인이 필요/.test(r.error)) { S.admin = false; paint(); }
    else if (/로그인이 필요/.test(r.error)) { setToken(''); if (S.app) location.reload(); }
    throw new Error(r.error || '서버 오류입니다.');
  }
  return r.data;
}

/* ---------- 불러오기 ---------- */
function take(d) {
  if (d.app) S.app = d.app;
  if (d.qr) drawQr(d.qr);
  if (d.list) S.list = d.list.sort((a, b) => (ORDER[a.status] || 9) - (ORDER[b.status] || 9) || b.received.localeCompare(a.received) || b.row - a.row);
  S.admin = !!d.admin;
}
// 접속 QR: 사용자 비밀번호가 들어 있어 로그인한 화면에서만 그립니다
function drawQr(pw) {
  const q = qrcode(0, 'M'); q.addData(location.origin + '/#p=' + encodeURIComponent(pw)); q.make();
  $('#qr').src = 'data:image/svg+xml,' + encodeURIComponent(q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }));
}
// 로그인 전에는 비밀번호 화면만 보여 줍니다
function gate() {
  $('#loading').hidden = true; $('#login').hidden = false;
  if (!document.documentElement.classList.contains('intro')) $('#pw').focus();
}
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); const b = $('#loginBtn'), err = $('#loginErr'); if (b.disabled) return;
  b.disabled = true; b.textContent = '확인 중…'; err.textContent = '';
  try {
    setToken((await call('login', { password: $('#pw').value })).token);
    $('#pw').value = ''; $('#login').hidden = true; $('#loading').hidden = false; window.SyncLoader.start(); boot();
  } catch (x) { err.textContent = x.message; $('#pw').select(); }
  b.disabled = false; b.textContent = '들어가기';
};
async function boot() {
  if (!token && qrPw) {
    const p = qrPw; qrPw = '';
    try { setToken((await call('login', { password: p })).token); }
    catch (e) { gate(); $('#loginErr').textContent = /틀렸/.test(e.message) ? '비밀번호가 바뀐 예전 QR 코드입니다. 새 QR을 찍거나 비밀번호로 들어와 주세요.' : e.message; return; }
  }
  if (!token) return gate();
  const SL = window.SyncLoader, sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    const d = await call('bootstrap');
    await sleep(Math.max(0, (window.INTRO_END || 0) - performance.now()));
    SL.done(); await sleep(still ? 200 : 950);
    take(d); $('#loading').hidden = true; $('#nav').hidden = false; show(S.view); paint();
  } catch (e) {
    if (!token) return qrPw ? boot() : gate();
    SL.fail(); await sleep(1200);
    $('#loading').hidden = true; $('#failMsg').textContent = '⚠️ ' + e.message; $('#failed').hidden = false;
  }
}
async function refresh(quiet) { try { take(await call('list')); paint(); } catch (e) { if (!quiet) toast(e.message, true); } }
// 60초마다 새로 고침 (고르는 중이거나 창이 열려 있으면 쉼)
setInterval(() => { if (S.app && S.view === 'list' && !document.hidden && !$('#dlg').open && !$('#rows').contains(document.activeElement)) refresh(true); }, 60000);

/* ---------- 화면 ---------- */
function show(v) {
  S.view = v; seg($('#tabs'), v);
  if (!S.app) return;
  $('#v-list').hidden = v !== 'list'; $('#v-form').hidden = v !== 'form';
  if (v === 'list') seg($('#period'), S.period, true);
}
function paint() {
  if (!S.app) return;
  const a = S.app, c = a.company;
  $('#school').textContent = a.schoolName; $('#firm').textContent = c.name; $('#phone').textContent = c.phone || '-'; $('#visit').textContent = c.visitDay;
  $('#notices').innerHTML = a.notices.map(n => `<li>${esc(n)}</li>`).join('') || '<li>등록된 알림이 없습니다.</li>';
  $('#sms').hidden = !c.phone;
  $('#sms').href = `sms:${c.phone.replace(/[^0-9+]/g, '')}?body=${encodeURIComponent(`안녕하세요, ${a.schoolName}입니다.\n장소: \n신청자: \n접수 내역이 긴급하여 문자 드리니 확인 부탁드립니다. 감사합니다.`)}`;
  $('#adminBtn').textContent = S.admin ? '⚙️ 설정' : '🔐 관리자';
  stats(); table();
}
const ST = [['접수', '접수', '📥', '#b45309'], ['진행 중', '진행 중', '🔧', '#3b63f6'], ['완료', '처리 완료', '✅', '#16836d'], ['', '전체 건수', '🗂️', '#5b4fd6']];
const DIG = '01234567890123456789'.split('').map(d => `<b>${d}</b>`).join('');
function stats() {
  const box = $('#stats');
  if (!box.children.length) box.innerHTML = ST.map(s => `<button type="button" class="u228-c tilt stat" data-s="${s[0]}" style="--c:${s[3]}"><span class="u228-in"><span><small>${s[1]}</small><span class="u426-n" aria-hidden="true"></span></span><span class="em" aria-hidden="true">${s[2]}</span></span></button>`).join('');
  [...box.children].forEach((el, i) => {
    const n = String(ST[i][0] ? S.list.filter(x => x.status === ST[i][0]).length : S.list.length);
    el.setAttribute('aria-pressed', String(S.status === ST[i][0]));
    el.setAttribute('aria-label', `${ST[i][1]} ${n}건, 눌러서 목록 보기`);
    if (el.dataset.n === n) return;
    el.dataset.n = n;
    const w = el.querySelector('.u426-n');
    w.innerHTML = n.split('').map((d, k) => `<span class="u426-col"><span data-d="${d}" style="--k:${k}">${DIG}</span></span>`).join('') + '<i>건</i>';
    roll(w, 0);
  });
}
function roll(w, from) {
  const cs = [...w.querySelectorAll('[data-d]')];
  cs.forEach(c => { c.style.transition = 'none'; c.style.setProperty('--d', from === null ? c.dataset.d : from); });
  void w.offsetWidth;
  cs.forEach(c => { c.style.transition = ''; c.style.setProperty('--d', +c.dataset.d + 10); });
}
function photoHtml(x) {
  if (!x.hasPhoto) return '';
  return /^https:\/\//.test(x.photo || '') ? `<a class="soft" href="${esc(x.photo)}" target="_blank" rel="noopener">🖼️ 사진 보기</a>` : '<span class="soft">🖼️ 사진 첨부</span>';
}
function rowHtml(x) {
  const tel = x.contacts ? `<a class="nw" href="tel:${esc(x.contacts.replace(/[^0-9+]/g, ''))}">${esc(x.contacts)}</a>` : '';
  return `<tr>
    <td data-l="상태"><span class="chip s${ORDER[x.status] || 1}">${esc(x.status)}</span></td>
    <td data-l="접수일" class="nw">${x.received ? esc(x.received) : '<span class="soft">날짜 확인</span>'}</td>
    <td data-l="위치"><div class="loc" title="${esc(x.location)}">${esc(x.location)}</div></td>
    <td data-l="접수자"><div class="who">${esc(x.from)}${tel}</div></td>
    <td data-l="내용" class="body"><div class="line"><button class="more" type="button" data-more aria-expanded="false" title="눌러서 전체 내용 보기"><span class="desc">${esc(x.desc)}</span>${x.note.trim() ? `<span class="memo">💬 ${esc(x.note)}</span>` : ''}</button>${photoHtml(x)}</div></td>
    <td data-l="완료일" class="nw">${esc(x.fixed || '-')}</td>
    <td data-l="관리"><div class="acts"><button class="btn ghost sm" type="button" data-act="manage" data-row="${x.row}" aria-label="${esc(x.location)} 접수 건 관리">🔧 관리</button>${S.admin ? `<button class="btn danger sm" type="button" data-act="del" data-row="${x.row}">삭제</button>` : ''}</div></td></tr>`;
}
function table() {
  const now = new Date(), ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const from = S.period === '7' ? ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7)) : S.period === 'month' ? ymd(now).slice(0, 7) : '';
  const f = S.list.filter(x => (!S.status || x.status === S.status) && x.received >= from);
  const pages = Math.max(1, Math.ceil(f.length / PER));
  S.page = Math.min(Math.max(1, S.page), pages);
  const st = (S.page - 1) * PER;
  $('#status').value = S.status;
  const html = f.slice(st, st + PER).map(rowHtml).join('') || `<tr><td colspan="7" class="empty">${S.list.length ? '조건에 맞는 내역이 없습니다.' : '아직 접수된 내역이 없습니다.'}</td></tr>`;
  if (html !== S.sig) {
    S.sig = html;
    $('#thead').innerHTML = '<tr>' + ['상태', '접수일', '위치', '접수자', '고장 내역 및 조치 결과', '완료일'].concat('관리').map(h => `<th>${h}</th>`).join('') + '</tr>';
    $('#rows').innerHTML = html;
  }
  $('#pinfo').textContent = f.length ? `총 ${f.length}건 중 ${st + 1}-${Math.min(st + PER, f.length)}` : '총 0건';
  $('#pbtn').innerHTML = pages > 1 ? `<button class="btn ghost sm" type="button" data-p="${S.page - 1}" ${S.page === 1 ? 'disabled' : ''}>이전</button><span>${S.page} / ${pages}</span><button class="btn ghost sm" type="button" data-p="${S.page + 1}" ${S.page === pages ? 'disabled' : ''}>다음</button>` : '';
}

/* ---------- 미끄러지는 메뉴 (Lucian #416 손잡이) ---------- */
function seg(nav, v, instant) {
  const btns = [...nav.querySelectorAll('.tab')], i = Math.max(0, btns.findIndex(b => b.dataset.v === v));
  btns.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });
  const t = btns[i], th = nav.querySelector('.tab-th');
  if (!t.offsetWidth) return;
  const dir = i >= Number(nav.dataset.cur || i) ? 1 : -1;
  instant = instant || !nav.classList.contains('ready');
  th.style.setProperty('--tl', dir > 0 ? '.62s' : '.38s'); th.style.setProperty('--tr', dir > 0 ? '.38s' : '.62s');
  if (instant) th.style.transition = 'none';
  th.style.setProperty('--l', t.offsetLeft + 'px'); th.style.setProperty('--r', nav.clientWidth - t.offsetLeft - t.offsetWidth + 'px');
  th.style.setProperty('--t', t.offsetTop + 'px'); th.style.setProperty('--b', nav.clientHeight - t.offsetTop - t.offsetHeight + 'px');
  if (instant) { void th.offsetWidth; th.style.transition = ''; nav.classList.add('ready'); }
  nav.dataset.cur = i;
}
function wire(nav, pick) {
  nav.addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) pick(b.dataset.v); });
  nav.addEventListener('keydown', e => {
    const bs = [...nav.querySelectorAll('.tab')], n = bs.length, c = bs.findIndex(b => b.classList.contains('on'));
    const to = { ArrowRight: c + 1, ArrowLeft: c - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); const b = bs[(to + n) % n]; b.click(); b.focus({ preventScroll: true });
  });
  nav.addEventListener('pointermove', e => {
    const b = e.target.closest('.tab'); if (!b || still || e.pointerType !== 'mouse') return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--ry', (((e.clientX - r.left) / r.width - .5) * 16).toFixed(1) + 'deg');
    b.style.setProperty('--rx', (-((e.clientY - r.top) / r.height - .5) * 18).toFixed(1) + 'deg');
  });
  nav.addEventListener('pointerout', e => { const b = e.target.closest('.tab'); if (b && !b.contains(e.relatedTarget)) { b.style.removeProperty('--rx'); b.style.removeProperty('--ry'); } });
}
wire($('#tabs'), show);
wire($('#period'), v => { S.period = v; S.page = 1; seg($('#period'), v); table(); });
const refit = () => { seg($('#tabs'), S.view, true); seg($('#period'), S.period, true); };
window.addEventListener('resize', refit);
if (document.fonts) document.fonts.ready.then(refit);
refit();

/* ---------- 카드 효과: 이웃 카드까지 번지는 빛(#228) + 기울기(#050) ---------- */
(function () {
  const root = $('#main');
  let p = null, o = 0, oT = 0, raf = 0, last = 0, live = null;
  function apply() {
    root.querySelectorAll('.u228-c').forEach(c => {
      if (!c.offsetWidth || !p) return;
      const r = c.getBoundingClientRect(), x = p.x - r.left, y = p.y - r.top, q = c.firstElementChild;
      c.style.setProperty('--cx', x.toFixed(1) + 'px'); c.style.setProperty('--cy', y.toFixed(1) + 'px'); c.style.setProperty('--o', o.toFixed(3));
      q.style.setProperty('--cx', (x - 1.5).toFixed(1) + 'px'); q.style.setProperty('--cy', (y - 1.5).toFixed(1) + 'px');
    });
  }
  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    o += (oT - o) * (still ? 1 : Math.min(1, dt * (oT ? 8 : 2.5)));
    apply();
    if (Math.abs(oT - o) > .005) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function flat() { if (live) { live.classList.remove('is-live'); live.style.removeProperty('--rx'); live.style.removeProperty('--ry'); live = null; } }
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    p = { x: e.clientX, y: e.clientY }; oT = 1; kick();
    const t = e.target.closest('.tilt');
    if (t !== live) flat();
    if (!t || still) return;
    live = t; t.classList.add('is-live');
    const r = t.getBoundingClientRect(), k = Math.min(1, 300 / r.width);   // 넓은 카드일수록 덜 기울입니다
    t.style.setProperty('--ry', (((p.x - r.left) / r.width - .5) * 12 * k).toFixed(2) + 'deg');
    t.style.setProperty('--rx', ((.5 - (p.y - r.top) / r.height) * 8 * k).toFixed(2) + 'deg');
  });
  root.addEventListener('pointerleave', () => { oT = 0; kick(); flat(); });
  $('#stats').addEventListener('pointerover', e => {
    const s = e.target.closest('.stat');
    if (!s || still || s.contains(e.relatedTarget) || Date.now() - (s._t || 0) < 1400) return;
    s._t = Date.now(); roll(s.querySelector('.u426-n'), null);
  });
})();

/* ---------- 창 ---------- */
const dlg = $('#dlg');
function ask({ title, body, ok, danger, run }) {
  dlg.innerHTML = `<form><h3>${title}</h3>${body}<p class="err" role="alert"></p><div class="end"><button class="btn ghost" type="button" data-x>취소</button><button class="btn${danger ? ' danger' : ''}" type="submit">${ok}</button></div></form>`;
  const f = dlg.querySelector('form'), b = f.querySelector('[type=submit]'), err = f.querySelector('.err');
  f.querySelector('[data-x]').onclick = () => dlg.close();
  f.onsubmit = async e => {
    e.preventDefault(); b.disabled = true; b.textContent = '처리 중…'; err.textContent = '';
    try { await run(Object.fromEntries(new FormData(f))); dlg.close(); }
    catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = ok; }
  };
  dlg.showModal();
  const i = f.querySelector('input:checked,input,textarea'); if (i) i.focus();
}
const fld = (l, n, v, a) => `<label class="fld"><span>${l}</span><input name="${n}" value="${esc(v)}" ${a || ''}></label>`;
$('#adminBtn').onclick = () => {
  if (!S.app) return;
  if (!S.admin) return ask({
    title: '🔐 관리자 로그인', ok: '로그인', body: fld('관리자 비밀번호', 'pw', '', 'type="password" required autocomplete="current-password"'),
    run: async d => { const r = await call('login', { password: d.pw }); if (!r.admin) throw new Error('관리자 비밀번호가 아닙니다.'); setToken(r.token); take(await call('list')); paint(); toast('관리자로 로그인했습니다.'); }
  });
  const a = S.app, c = a.company;
  ask({
    title: '⚙️ 설정', ok: '저장하기',
    body: `<div class="f2">${fld('학교명', 'schoolName', a.schoolName, 'required')}${fld('업체명', 'companyName', c.name, 'required')}</div>
      <div class="f2">${fld('담당자 연락처', 'phone', c.phone)}${fld('정기 방문일', 'visitDay', c.visitDay)}</div>
      <label class="fld"><span>알림 (한 줄에 하나씩)</span><textarea name="notices" rows="5">${esc(a.notices.join('\n'))}</textarea></label>
      <div class="f2">${fld('새 관리자 비밀번호', 'newAdmin', '', 'type="password" minlength="6" autocomplete="new-password" placeholder="바꿀 때만, 6자 이상"')}${fld('새 사용자 비밀번호', 'newUser', '', 'type="password" minlength="6" autocomplete="new-password" placeholder="바꿀 때만, 6자 이상"')}</div>`,
    run: async d => { const r = await call('settings', d); if (r.token) setToken(r.token); S.app = r.app; if (r.qr) drawQr(r.qr); paint(); toast('설정을 저장했습니다.'); }
  });
};
$('#logoutBtn').onclick = async () => {
  try { await call('logout'); } catch (e) {}
  setToken(''); location.reload();
};

/* ---------- 목록 조작 (관리: 교직원 / 삭제: 관리자) ---------- */
const item = el => S.list.find(x => x.row === +el.dataset.row);
$('#rows').addEventListener('click', e => {
  const m = e.target.closest('[data-more]');
  if (m) { m.setAttribute('aria-expanded', String(m.closest('tr').classList.toggle('open'))); return; }
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const x = item(b), head = `<p class="hint"><b>${esc(x.location)}</b> · ${esc(x.desc.slice(0, 80))}</p>`;
  if (b.dataset.act === 'manage') ask({
    title: '🔧 접수 건 관리', ok: '저장하기',
    body: `${head}<fieldset class="pickst"><legend>처리 상태</legend>${Object.keys(ORDER).map(o => `<label><input type="radio" name="status" value="${o}"${o === x.status ? ' checked' : ''}><span>${o}</span></label>`).join('')}</fieldset>
      <label class="fld"><span>조치 내용</span><textarea name="note" rows="4" maxlength="2000" placeholder="처리한 내용을 적어 주세요.">${esc(x.note)}</textarea></label>`,
    run: async d => {
      // 바뀐 것만 보냅니다. 하나만 저장된 뒤 실패해도 다시 누르면 나머지가 저장됩니다.
      const id = { row: x.row, key: x.key };
      if (d.note.trim() !== x.note.trim()) { await call('note', Object.assign({ note: d.note }, id)); x.note = d.note; }
      if (d.status && d.status !== x.status) { await call('status', Object.assign({ status: d.status }, id)); x.status = d.status; }
      toast('저장했습니다.'); refresh();
    }
  });
  else ask({
    title: '🗑️ 접수 내역 삭제', ok: '삭제', danger: true, body: `${head}<p>시트에서도 지워지며 되돌릴 수 없습니다.</p>`,
    run: async () => { await call('remove', { row: x.row, key: x.key }); toast('삭제했습니다.'); refresh(); }
  });
});
$('#pbtn').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { S.page = +b.dataset.p; table(); } });
$('#status').onchange = e => { S.status = e.target.value; S.page = 1; paint(); };
$('#stats').addEventListener('click', e => { const s = e.target.closest('.stat'); if (s) { S.status = s.dataset.s; S.page = 1; paint(); } });
$('#goForm').onclick = () => { show('form'); scrollTo({ top: 0 }); };
$('#cancel').onclick = () => show('list');
$('#retry').onclick = () => location.reload();

/* ---------- 접수 ---------- */
const form = $('#form');
form.elements.contacts.oninput = e => {
  const v = e.target.value.replace(/[^0-9]/g, '').slice(0, 11), n = v.length, a = v.startsWith('02') ? 2 : 3;
  e.target.value = n < 9 ? v : `${v.slice(0, a)}-${v.slice(a, n - 4)}-${v.slice(n - 4)}`;
};
// 사진은 긴 변 1600px 이하 JPEG 로 줄여 접수할 때 함께 보냅니다
$('#photo').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    const d = c.toDataURL('image/jpeg', .82);
    S.photo = { type: 'image/jpeg', data: d.split(',')[1] };
    $('#thumb').src = d; $('#thumb').hidden = false; $('#pickTxt').textContent = file.name; $('#unpick').hidden = false;
  } catch (x) { unpick(); toast('이 사진은 읽을 수 없습니다. 다른 사진을 골라 주세요.', true); }
};
function unpick() {
  S.photo = null; $('#photo').value = ''; $('#thumb').hidden = true; $('#thumb').removeAttribute('src');
  $('#pickTxt').textContent = '📷 사진 선택 또는 촬영'; $('#unpick').hidden = true;
}
$('#unpick').onclick = unpick;
form.onsubmit = async e => {
  e.preventDefault(); const b = $('#send'); if (b.disabled) return;
  b.disabled = true; b.textContent = '접수 중…';
  try {
    await call('add', Object.assign(Object.fromEntries(new FormData(form)), { photo: S.photo }));
    form.reset(); unpick(); toast('접수했습니다.'); S.status = ''; show('list'); await refresh();
  } catch (x) { toast(x.message, true); }
  b.disabled = false; b.textContent = '접수하기';
};

/* ---------- 첫 화면 인트로 (반투명 막에 제목 자리만 뚫기) ---------- */
(function () {
  const html = document.documentElement;
  window.INTRO_END = 0;
  if (!html.classList.contains('intro')) return;
  window.INTRO_END = performance.now() + 1900;
  const veil = document.getElementById('introVeil');
  function hole() {
    const el = document.getElementById('appTitle');
    if (!el || !veil) return;
    const r = el.getBoundingClientRect(), pad = 10;
    veil.style.setProperty('--tx', (r.left - pad) + 'px');
    veil.style.setProperty('--ty', (r.top - pad) + 'px');
    veil.style.setProperty('--tw', (r.width + pad * 2) + 'px');
    veil.style.setProperty('--th', (r.height + pad * 2) + 'px');
  }
  hole();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(hole);
  window.addEventListener('resize', hole);
  setTimeout(() => { html.classList.remove('intro'); window.removeEventListener('resize', hole); }, 2400);
})();

/* ---------- 동기화 로더 (Lucian #080: 궤도 행성 + 단계 문구 + 완료 ✓) ---------- */
(function () {
  const root = document.getElementById('syncLoader');
  if (!root) return;
  const tWrap = root.querySelector('.u080-t'), sub = root.querySelector('.u080-sub');
  const rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state = 'run', step = -1;
  let t0 = performance.now();
  const sys = root.querySelector('.u080-sys'), core = root.querySelector('.u080-core');
  const O = [[105, -18, 5.5, '#22C3A6', 12], [75, 24, 3.6, '#FF6B8B', 10], [50, -58, 2.2, '#FFB547', 9]];
  const planets = [];
  O.forEach((o, i) => {
    [0, Math.PI].forEach((ph, k) => {
      const p = document.createElement('i');
      p.className = 'u080-p';
      p.style.setProperty('--c', o[3]); p.style.setProperty('--s', (k ? o[4] - 4 : o[4]) + 'px');
      if (k) p.style.opacity = '.7';
      sys.insertBefore(p, core);
      planets.push({ el: p, o: o, ph: ph + i });
    });
  });
  let orbitT = 0, lastF = performance.now();
  function orbit(now) {
    if (!root.isConnected) return;
    if (state === 'run' && !rm) orbitT += (now - lastF) / 1000;
    lastF = now;
    planets.forEach(p => {
      const o = p.o, a = p.ph + orbitT * Math.PI * 2 / o[2], tl = o[1] * Math.PI / 180;
      const x = Math.cos(a) * o[0], y = Math.sin(a) * o[0] * 0.38;
      const rx = x * Math.cos(tl) - y * Math.sin(tl), ry = x * Math.sin(tl) + y * Math.cos(tl);
      p.el.style.transform = 'translate(' + (115 + rx).toFixed(1) + 'px,' + (100 + ry).toFixed(1) + 'px)';
      p.el.style.zIndex = Math.sin(a) < 0 ? 0 : 2;
    });
    if (state === 'run') requestAnimationFrame(orbit);
  }
  const STEPS = [[0, '구글 시트에 연결하는 중', '잠시만 기다려 주세요'], [1400, '접수 내역을 불러오는 중', '수리 요청 · 처리 현황'], [3200, '업체 정보를 정리하는 중', '알림 · 정기 방문일'], [6000, '조금만 더 기다려 주세요', '자료가 많으면 시간이 걸려요']];
  function title(txt) {
    const old = tWrap.querySelector('b:not(.out)'), b = document.createElement('b');
    b.textContent = txt; b.className = 'in';
    tWrap.appendChild(b); void b.offsetWidth; b.className = '';
    if (old) { old.className = 'out'; setTimeout(() => old.remove(), 450); }
  }
  function tick(now) {
    if (state !== 'run' || !root.isConnected) return;
    const el = now - t0; let s = 0;
    STEPS.forEach((x, i) => { if (el >= x[0]) s = i; });
    if (s !== step) { if (step !== -1) title(STEPS[s][1]); step = s; sub.textContent = STEPS[s][2]; }
    requestAnimationFrame(tick);
  }
  window.SyncLoader = {
    start() { t0 = performance.now(); },
    done() { if (state !== 'run') return; state = 'done'; root.classList.add('is-done'); title('불러오기를 마쳤어요'); sub.textContent = '방금 · 최신 상태'; },
    fail() { state = 'fail'; root.classList.add('is-fail'); title('불러오지 못했어요'); sub.textContent = '잠시 뒤 다시 시도해 주세요'; }
  };
  requestAnimationFrame(tick);
  requestAnimationFrame(orbit);
})();

boot();
