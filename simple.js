'use strict';
/* 실전 홀덤 랩 - 테이블 모드 (초보자용)
 * 테이블 위에서 내 자리·카드·보드와 상대 액션을 고르면 내 추천 액션을 알려줌
 * 프리플랍: 차트 + 승률 / 플랍~리버: 헤즈업 CFR 솔버 (펍 상대 기준) */

const POS_INFO = {
  UTG: ['언더더건', '가장 먼저 액션하는 자리. 뒤에 사람이 많아서 가장 조심해야 해요.'],
  'UTG+1': ['언더더건+1', '앞쪽 자리예요. 강한 핸드만 플레이하세요.'],
  'UTG+2': ['언더더건+2', '앞쪽 자리예요. 강한 핸드 위주로 플레이하세요.'],
  MP: ['미들', '중간 자리예요. 조금 더 넓게 플레이할 수 있어요.'],
  LJ: ['로우잭', '중간 자리예요.'],
  HJ: ['하이잭', '컷오프 바로 앞자리예요.'],
  CO: ['컷오프', '버튼 바로 오른쪽. 꽤 넓게 레이즈할 수 있어요.'],
  BTN: ['버튼 (딜러)', '가장 유리한 자리! 플랍 이후 항상 마지막에 액션해요.'],
  SB: ['스몰 블라인드', '0.5BB를 이미 냈어요. 플랍 이후 가장 먼저 액션해서 불리해요.'],
  BB: ['빅 블라인드', '1BB를 이미 냈어요. 싸게 플랍을 볼 수 있어서 조금 넓게 방어해요.'],
};
const STREET_KO = ['프리플랍', '플랍', '턴', '리버'];
const BET_SIZES = [[1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [1, '팟']];

// acts: 프리플랍 좌석 액션 ('fold' | 'call' | 'raise' | 'allin'), post[street][seat] = {a:'check'|'bet'|'call'|'fold', size}
const T = { n: 9, hero: 'BTN', acts: {}, street: 0, post: { 1: {}, 2: {}, 3: {} },
  game: 'cash', stack: 100, ante: true, defType: 'station', types: {}, amt: {}, stacks: {} }; // stacks: 자리별 스택(BB), 없으면 내 스택과 같다고 봄 // amt: 프리플랍 직접 입력한 레이즈 금액(BB)
const typeOf = p => T.types[p] || T.defType;
const stackOf = p => p === T.hero ? T.stack : (T.stacks[p] || T.stack);
const rangeKey = t => t === 'gto' ? 'gto' : t;
const anteBB = () => T.game === 'tour' && T.ante ? 1 : 0;
const fmt = x => +(+x).toFixed(1);

/* ---------- 프리플랍 상황 ---------- */
const preOrder = () => positions(T.n);
const actedBefore = p => preOrder().indexOf(p) < preOrder().indexOf(T.hero);

function tableState() {
  const LEVEL = T.game === 'tour' ? [1, 2.2, 6, 14] : [1, 3, 10, 23];
  let raises = 0, bet = 1, allin = false;
  const seat = {};
  let pot = 0, opp = 0, villain = null;
  for (const p of preOrder()) {
    const posted = postedBlind(p, T.n);
    if (p === T.hero) { seat[p] = { put: posted }; continue; }
    if (!actedBefore(p)) { seat[p] = { state: 'wait', put: posted, after: T.acts[p] || 'fold' }; continue; }
    const a = T.acts[p] || 'fold';
    let put = posted, label = '폴드';
    if (a === 'call') { put = Math.min(bet, stackOf(p)); label = raises === 0 ? (p === 'BB' ? '체크' : '림프') : '콜'; }
    else if (a === 'raise') {
      raises++;
      bet = Math.min(stackOf(p), T.amt[p] ? Math.max(T.amt[p], bet + 1) : LEVEL[Math.min(raises, 3)]);
      put = bet; label = ['', '레이즈', '3벳', '4벳'][Math.min(raises, 3)] + (T.amt[p] ? ` ${fmt(bet)}BB` : ''); villain = p;
    }
    else if (a === 'allin') { allin = true; put = stackOf(p); bet = Math.max(bet, put); label = T.stacks[p] ? '올인' : `올인 ${fmt(put)}BB`; villain = p; }
    if (a !== 'fold') { opp++; if (!villain) villain = p; }
    seat[p] = { state: a, put, label };
  }
  for (const p of preOrder()) pot += seat[p].put;
  pot += anteBB();
  const action = allin ? 'allin' : raises >= 3 ? '4bet' : raises === 2 ? '3bet' : raises === 1 ? 'raise' : opp > 0 ? 'limp' : 'none';
  const heroPosted = postedBlind(T.hero, T.n);
  const toCall = Math.max(0, Math.min(T.stack, action === 'none' ? heroPosted : bet) - heroPosted);
  // 유효 스택: 나와 메인 상대 중 작은 쪽
  const eff = villain ? Math.min(T.stack, stackOf(villain)) : T.stack;
  return { seat, action, pot, toCall, opp, villain, bet, eff };
}

/* ---------- 플랍 이후 상황 ---------- */
// 베팅 금액: 올인 · 직접 입력(amt, BB) · 팟 비율(size)
const betAmt = (a, pot, invested, p) => {
  const left = Math.max(0, stackOf(p) - invested);
  return Math.min(a.size === 'allin' ? left : a.amt != null ? a.amt : a.size * pot, left);
};
function postState() {
  const ts = tableState();
  // 프리플랍이 끝났을 때 한 사람당 낸 금액 (내가 오픈했으면 2.5BB, 림프 상대 아이솔이면 3+림퍼, 아니면 최종 베팅에 콜)
  const B = Math.min(T.stack, ts.action === 'none' ? (T.game === 'tour' ? 2.2 : 2.5) : ts.action === 'limp' ? 3 + ts.opp : ts.bet);
  const live = [T.hero];
  let pot = 0;
  for (const p of preOrder()) {
    if (p === T.hero) continue;
    const s = ts.seat[p];
    const inHand = s.state === 'wait' ? s.after === 'call' : s.state !== 'fold';
    if (inHand) live.push(p); else pot += s.put; // 죽은 블라인드
  }
  live.forEach(p => { pot += Math.min(B, stackOf(p)); });
  pot += anteBB();
  let invested = Math.min(B, T.stack);
  const order = POSTFLOP_ORDER.filter(p => live.includes(p));
  let cur = null, heroFolded = 0;
  const contStreets = {}; // seat → [베팅에 계속한 스트리트들]
  for (let st = 1; st <= T.street; st++) {
    const acts = T.post[st];
    let maxBet = 0, bettor = null;
    for (const p of order) {
      if (p === T.hero || !live.includes(p)) continue;
      const a = acts[p];
      if (a && a.a === 'bet') {
        const amt = betAmt(a, pot, invested, p);
        if (amt > maxBet) { maxBet = amt; bettor = p; }
      }
    }
    const callers = maxBet > 0 ? order.filter(p => p !== T.hero && p !== bettor && live.includes(p) && acts[p] && acts[p].a === 'call') : [];
    const folders = order.filter(p => p !== T.hero && acts[p] && acts[p].a === 'fold');
    if (st < T.street) { // 지난 스트리트
      const me = acts[T.hero];
      folders.forEach(p => live.splice(live.indexOf(p), 1));
      if (me && me.a === 'fold') { heroFolded = st; break; }
      const facedBet = maxBet > 0 || (me && me.a === 'bet');
      if (facedBet) live.forEach(q => {
        if (q === T.hero) return;
        const a = acts[q];
        if (a && (a.a === 'call' || a.a === 'bet')) (contStreets[q] = contStreets[q] || []).push(st);
      });
      if (maxBet > 0) { // 상대가 베팅 → 내가 콜했다고 봄
        const stayed = live.filter(p => p === T.hero || p === bettor || (acts[p] && acts[p].a === 'call'));
        live.splice(0, live.length, ...stayed);
        pot += maxBet * live.length;
        invested += maxBet;
      } else if (me && me.a === 'bet') { // 내가 베팅 → '콜'한 상대만 남음
        const amt = betAmt(me, pot, invested, T.hero);
        const stayed = live.filter(p => p === T.hero || (acts[p] && acts[p].a === 'call'));
        live.splice(0, live.length, ...stayed);
        if (live.length > 1) { pot += amt * live.length; invested += amt; }
      }
    } else {
      cur = { maxBet, bettor, callers, folders };
    }
  }
  const opps = heroFolded ? [] : live.filter(p => p !== T.hero && !(cur && cur.folders.includes(p)));
  const villain = (cur && cur.bettor) || (opps.includes(ts.villain) ? ts.villain : POSTFLOP_ORDER.find(p => opps.includes(p)));
  return {
    ts, live, opps, villain, startPot: pot, heroFolded, contStreets,
    toCall: cur ? cur.maxBet : 0,
    potWithBets: pot + (cur ? cur.maxBet * (1 + cur.callers.length) : 0),
    stack: Math.max(0.5, Math.min(T.stack, stackOf(villain || T.hero)) - invested),
    acts: T.post[T.street], bettor: cur && cur.bettor,
  };
}

const actText = a => a.a === 'check' ? '체크' : a.a === 'call' ? '콜' : a.a === 'fold' ? '폴드'
  : a.size === 'allin' ? '올인' : a.amt != null ? `벳 ${fmt(a.amt)}BB` : `벳 ${BET_SIZES.find(b => b[0] === a.size)[1]}`;
// 금액 직접 입력 줄
const amtRow = (kind, val, btn) => `<div class="amt-row"><input type="number" min="0.5" step="0.5" inputmode="decimal" placeholder="직접 입력" value="${val != null ? fmt(val) : ''}"><span>BB</span><button data-amt="${kind}">${btn}</button></div>`;

/* ---------- 테이블 그리기 ---------- */
function seatXY(k, n, r = 1) {
  const th = Math.PI / 2 + (k / n) * 2 * Math.PI;
  return { x: 50 + 45 * r * Math.cos(th), y: 50 + 43 * r * Math.sin(th) };
}

function renderStreetTabs() {
  $('#streetTabs').innerHTML = STREET_KO.map((s, i) => `<button class="${i === T.street ? 'on' : ''}" data-s="${i}">${s}</button>`).join('');
  $$('#streetTabs button').forEach(b => b.onclick = () => { T.street = +b.dataset.s; renderTable(); });
}

function renderTable() {
  const order = preOrder();
  if (!order.includes(T.hero)) T.hero = 'BTN';
  renderStreetTabs();
  $('.table-wrap').dataset.street = T.street;
  const pre = T.street === 0;
  const ts = tableState();
  const ps = pre ? null : postState();
  const hi = order.indexOf(T.hero);
  let html = '';
  order.forEach((p, idx) => {
    const k = (idx - hi + T.n) % T.n;
    const { x, y } = seatXY(k, T.n);
    const isHero = p === T.hero;
    let state, label, put = 0, dead = false;
    if (pre) {
      const s = ts.seat[p];
      state = s.state; put = s.put; dead = s.state === 'fold';
      label = isHero ? '나' : s.state === 'wait' ? (s.after === 'call' ? '내 뒤 · 콜 예정' : '내 뒤 · 대기') : s.label;
    } else {
      const inHand = ps.live.includes(p);
      const a = ps.acts[p];
      if (isHero) {
        const me = ps.acts[p];
        state = ''; label = me ? `나 · ${actText(me)}` : '나';
      }
      else if (!inHand) { state = 'fold'; label = '폴드'; }
      else if (!a) { state = 'wait'; label = '액션 선택'; }
      else if (a.a === 'check') { state = 'call'; label = '체크'; }
      else if (a.a === 'call') { state = 'call'; label = '콜'; put = ps.toCall; }
      else if (a.a === 'fold') { state = 'fold'; label = '폴드'; }
      else {
        state = a.size === 'allin' ? 'allin' : 'raise';
        put = p === ps.bettor ? ps.toCall : 0;
        label = actText(a);
      }
    }
    const cls = ['seat', isHero ? 'hero' : '', state === 'fold' ? 'folded' : '', state === 'wait' ? 'waiting' : '',
      state && !['fold', 'wait'].includes(state) ? 'active-' + state : ''].join(' ');
    html += `<div class="${cls}" style="left:${x}%;top:${y}%" data-p="${p}">
      ${isHero ? '<div class="slots hero-cards" data-group="simple"></div>' : '<div class="cardbacks"><i></i><i></i></div>'}
      <div class="plate"><b>${p}${isHero ? '' : `<span class="ti" title="${OPP_TYPES[typeOf(p)].name}">${OPP_TYPES[typeOf(p)].icon}</span>`}</b><span>${label}</span>${!isHero && T.stacks[p] ? `<em class="stk">${fmt(T.stacks[p])}BB</em>` : ''}</div>
    </div>`;
    if (put > 0) {
      const c = seatXY(k, T.n, 0.62);
      html += `<div class="bet-chip${dead ? ' dead' : ''}" style="left:${c.x}%;top:${c.y}%"><i></i>${fmt(put)}</div>`;
    }
    if (p === 'BTN') {
      const d = seatXY(k + 0.32, T.n, 0.74);
      html += `<div class="dealer" style="left:${d.x}%;top:${d.y}%">D</div>`;
    }
  });
  $('#seats').innerHTML = html;
  $('#potVal').textContent = `${fmt(pre ? ts.pot : ps.startPot)}BB`;
  $('#nVal').textContent = T.n;
  $$('#seats .seat').forEach(el => {
    if (el.classList.contains('hero')) {
      if (T.street > 0) $('.plate', el).onclick = e => { e.stopPropagation(); openSeatMenu(el.dataset.p, el, true); };
      return;
    }
    el.onclick = e => { e.stopPropagation(); openSeatMenu(el.dataset.p, el); };
  });
  T.rendering = true; renderGroup('sboard'); T.rendering = false;
  renderGroup('simple');
}

/* ---------- 좌석 메뉴 ---------- */
function openSeatMenu(p, el, isHero) {
  const menu = $('#seatMenu');
  let body = '';
  if (isHero) {
    const cur = T.post[T.street][p];
    const on = (a, s) => cur && cur.a === a && (s === undefined || cur.size === s) ? 'on' : '';
    menu.innerHTML = `<div class="menu-head"><b>내 액션</b> <small>${STREET_KO[T.street]}</small></div>
      <div class="menu-sub">이 스트리트에서 내가 실제로 한 액션을 남기면 다음 스트리트 팟 계산에 반영돼요.</div>
      <button data-pa="check" class="${on('check')}">체크</button>
      <div class="menu-grid">${BET_SIZES.map(([v, l]) => `<button data-pa="bet" data-size="${v}" class="${on('bet', v)}">벳 ${l}</button>`).join('')}</div>
      ${amtRow('post', cur && cur.amt, '벳')}
      <button data-pa="bet" data-size="allin" class="${on('bet', 'allin')}">올인</button>
      <button data-pa="call" class="${on('call')}">콜</button>
      <button data-pa="fold" class="${on('fold')}">폴드</button>
      <button data-pa="clear">선택 지우기</button>`;
    placeMenu(menu, el);
    bindPostMenu(menu, p);
    return;
  }
  if (T.street === 0) {
    const before = actedBefore(p);
    const cur = T.acts[p] || 'fold';
    const opts = before
      ? [['fold', '폴드'], ['call', '콜 / 림프'], ['raise', '레이즈'], ['allin', '올인']]
      : [['fold', '폴드'], ['call', '내 액션 뒤에 콜']];
    body = `<div class="menu-sub">${before ? '이 사람이 한 액션' : '내 뒤 자리 · 플랍에 같이 가나요?'}</div>
      ${opts.map(([v, l]) => `<button data-a="${v}" class="${cur === v && !(v === 'raise' && T.amt[p]) ? 'on' : ''}">${l}${v === 'raise' ? ' (보통 크기)' : ''}</button>`).join('')}
      ${before ? `<div class="menu-sub">레이즈 금액을 알면 입력하세요 (총 금액)</div>${amtRow('pre', cur === 'raise' ? T.amt[p] : null, '레이즈')}` : ''}`;
  } else {
    const ps = postState();
    if (!ps.live.includes(p)) body = '<div class="menu-sub">이전에 폴드한 자리예요.</div>';
    else {
      const cur = ps.acts[p];
      const on = (a, s) => cur && cur.a === a && (s === undefined || cur.size === s) ? 'on' : '';
      body = `<div class="menu-sub">${STREET_KO[T.street]}에서 이 사람이 한 액션</div>
        <button data-pa="check" class="${on('check')}">체크</button>
        <div class="menu-grid">${BET_SIZES.map(([v, l]) => `<button data-pa="bet" data-size="${v}" class="${on('bet', v)}">벳 ${l}</button>`).join('')}</div>
        ${amtRow('post', cur && cur.amt, '벳')}
        <button data-pa="bet" data-size="allin" class="${on('bet', 'allin')}">올인</button>
        <button data-pa="call" class="${on('call')}">콜</button>
        <button data-pa="fold" class="${on('fold')}">폴드</button>
        <button data-pa="clear">선택 지우기</button>`;
    }
  }
  const typeRow = `<div class="menu-sub">상대 성향</div><div class="type-row">${Object.entries(OPP_TYPES).map(([k, t]) =>
    `<button data-t="${k}" class="${typeOf(p) === k ? 'on' : ''}" title="${t.short}">${t.icon} ${t.name}</button>`).join('')}</div><div class="menu-sep"></div>`;
  const stackRow = `<div class="menu-sub">이 사람 스택 (비우면 내 스택과 같다고 봐요)</div>${amtRow('stk', T.stacks[p], '저장')}<div class="menu-sep"></div>`;
  menu.innerHTML = `<div class="menu-head"><b>${p}</b> <small>${POS_INFO[p][0]}</small></div>${typeRow}${stackRow}${body}
    <button data-sit="1" class="sit">여기가 내 자리</button>`;
  placeMenu(menu, el);
  $$('button[data-a]', menu).forEach(b => b.onclick = () => { T.acts[p] = b.dataset.a; delete T.amt[p]; closeSeatMenu(); renderTable(); });
  $$('button[data-amt=pre]', menu).forEach(b => {
    const inp = b.parentNode.querySelector('input');
    const go = () => { const v = +inp.value; if (!(v > 0)) { inp.focus(); return; }
      T.acts[p] = v >= stackOf(p) ? 'allin' : 'raise'; T.amt[p] = v; closeSeatMenu(); renderTable(); };
    b.onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
  $$('button[data-amt=stk]', menu).forEach(b => {
    const inp = b.parentNode.querySelector('input');
    const go = () => { const v = +inp.value; if (v > 0) T.stacks[p] = Math.min(1000, v); else delete T.stacks[p]; closeSeatMenu(); renderTable(); };
    b.onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
  $$('button[data-t]', menu).forEach(b => b.onclick = () => { T.types[p] = b.dataset.t; closeSeatMenu(); renderTable(); });
  bindPostMenu(menu, p);
  $('button[data-sit]', menu).onclick = () => { delete T.stacks[p]; T.hero = p; T.acts = {}; T.amt = {}; T.post = { 1: {}, 2: {}, 3: {} }; closeSeatMenu(); renderTable(); };
}
function placeMenu(menu, el) {
  const r = el.getBoundingClientRect();
  menu.hidden = false;
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = Math.min(window.innerWidth - mw - 8, Math.max(8, r.left + r.width / 2 - mw / 2)) + 'px';
  menu.style.top = Math.max(8, Math.min(window.innerHeight - mh - 8, r.bottom + 6)) + window.scrollY + 'px';
}
function bindPostMenu(menu, p) {
  $$('button[data-pa]', menu).forEach(b => b.onclick = () => {
    const a = b.dataset.pa;
    if (a === 'clear') delete T.post[T.street][p];
    else T.post[T.street][p] = { a, size: b.dataset.size === 'allin' ? 'allin' : b.dataset.size ? +b.dataset.size : undefined };
    closeSeatMenu(); renderTable();
  });
  $$('button[data-amt=post]', menu).forEach(b => {
    const inp = b.parentNode.querySelector('input');
    const go = () => { const v = +inp.value; if (!(v > 0)) { inp.focus(); return; }
      T.post[T.street][p] = { a: 'bet', amt: v }; closeSeatMenu(); renderTable(); };
    b.onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
}
function closeSeatMenu() { $('#seatMenu').hidden = true; }
document.addEventListener('click', e => { if (!e.target.closest('#seatMenu')) closeSeatMenu(); });

/* ---------- 공통 ---------- */
function grade(top) {
  if (top <= 5) return ['프리미엄', '최상급 핸드예요. 적극적으로 플레이하세요.'];
  if (top <= 15) return ['강함', '좋은 핸드예요. 대부분의 상황에서 플레이할 수 있어요.'];
  if (top <= 35) return ['보통', '자리와 상황에 따라 플레이 여부가 달라지는 핸드예요.'];
  return ['약함', '대부분 버리는 게 좋은 핸드예요. 늦은 자리에서만 가끔 플레이해요.'];
}
const ACTION_KO = { none: '모두 폴드 · 내가 처음', limp: '림프가 있음', raise: '레이즈가 있음', '3bet': '3벳이 나옴', '4bet': '4벳 이상', allin: '올인이 나옴' };

function setBubble(act, text) {
  const bub = $('#heroBubble');
  if (!act) { bub.hidden = true; return; }
  bub.hidden = false;
  bub.className = `hero-bubble act-${act}`;
  bub.innerHTML = text;
}

function posTip() {
  const info = POS_INFO[T.hero];
  return `<div class="pos-tip"><b>${T.hero} · ${info[0]}</b> — ${info[1]}</div>`;
}

let simpleWorker = null, solveTimer = null;
function stopSolver() { if (simpleWorker) { simpleWorker.terminate(); simpleWorker = null; } clearTimeout(solveTimer); }

function simpleUpdate() {
  stopSolver();
  const box = $('#sResult');
  if (slots.simple.some(c => c == null)) {
    setBubble(null);
    box.innerHTML = `${posTip()}<div class="empty"><p>테이블 아래 <b>내 카드 2장</b>을 눌러 고르면<br>바로 추천 액션을 알려드려요.</p>
      <ol class="howto"><li>자리를 눌러 <b>여기가 내 자리</b> 고르기</li><li>상대 자리를 눌러 액션 고르기</li><li>내 카드 2장 고르기</li><li>플랍 이후엔 위에서 <b>스트리트</b>를 바꾸고 가운데에 보드 카드 넣기</li></ol></div>`;
    return;
  }
  if (T.street === 0) preflopAdvice(); else postflopAdvice();
}

/* ---------- 프리플랍 추천 ---------- */
function friendlyPre(adv, st) {
  switch (adv.action) {
    case 'fold': return ['폴드', '이번 핸드는 버리고 다음 기회를 기다리세요.'];
    case 'check': return ['체크', '돈을 더 내지 않고 무료로 플랍을 보세요.'];
    case 'call': return ['콜', `상대가 건 만큼 따라가세요 (${fmt(st.toCall)}BB 더 내기).`];
    case 'allin': return ['올인', '칩을 전부 거세요.'];
    case 'raise':
      if (st.action === 'none') return ['레이즈', `빅블라인드의 ${adv.size.replace('BB', '')}배로 먼저 올리세요.`];
      if (st.action === 'limp') return ['레이즈', `림프한 사람들을 상대로 크게 올리세요 (${adv.size}).`];
      if (st.action === 'raise') return ['3벳', '상대 레이즈 금액의 약 3배로 다시 올리세요.'];
      return ['4벳', '상대 3벳 금액의 약 2.2배로 다시 올리세요.'];
  }
  return [ACTION_LABEL[adv.action], ''];
}

function preflopAdvice() {
  const box = $('#sResult');
  const ts = tableState();
  const opp = Math.max(1, ts.opp);
  const vType = typeOf(ts.villain || 'BB');
  const st = {
    game: T.game, mode: OPP_TYPES[vType].mode, n: T.n, pos: T.hero, vpos: ts.villain || 'BB',
    stack: ts.eff, pot: ts.pot, toCall: ts.toCall,
    hero: slots.simple.slice(), board: [], opp, action: ts.action,
    range: RANGE_PROFILE[rangeKey(vType)][ts.action], ante: anteBB(), budget: 1,
    stacks: positions(T.n).map(stackOf), icm: null,
  };
  // 토너먼트 숏스택: 내시 푸시/폴드
  if (T.game === 'tour') {
    const nash = pushFoldSpot(st);
    if (nash && !nash.error) { renderPushFoldSimple(nash, st, vType); return; }
  }
  const players = [{ cards: st.hero }];
  for (let i = 0; i < opp; i++) players.push({ cards: null, range: st.range });
  const E = simulate(players, [], Math.round(Math.min(20000, 50000 / players.length))).eq[0];
  const adv = advise(st, E);
  const cls = CLASSES[classOfCards(st.hero[0], st.hero[1])];
  const [gName, gDesc] = grade(cls.end);
  const [actName, actDesc] = friendlyPre(adv, st);
  const conf = { 확실: '강력 추천', 보통: '추천', 근소: '애매해요 · 어느 쪽도 큰 실수는 아니에요' }[adv.strength];
  const openOK = positions(T.n).filter(p => p !== 'BB' && cls.end <= preflopThresholds(p, T.n).open);
  const vsWho = ts.action === 'none' ? '랜덤 핸드 1개' : `상대 ${opp}명`;
  const why = [`<b>${cls.key}</b>는 169가지 시작 핸드 중 <b>상위 ${cls.end.toFixed(0)}%</b> (${gName})예요.`];
  if (ts.action === 'none' && T.hero !== 'BB') why.push(`${T.hero} 자리에서는 상위 ${preflopThresholds(T.hero, T.n).open}% 핸드까지 먼저 레이즈해요.`);
  if (st.toCall > 0) why.push(`콜하려면 승률이 <b>${pct(adv.req)}</b> 이상이어야 손해가 아니에요. 지금 내 승률은 <b>${pct(E)}</b>예요.`);
  if (['raise', '3bet', '4bet'].includes(ts.action)) why.push(vType === 'aggro' ? '공격적인 상대라 레이즈 범위가 넓어요. 평소보다 넓게 맞서도 돼요.' : vType === 'tight' ? '타이트한 상대의 레이즈는 정말 강한 핸드예요. 더 조심하세요.' : '펍에서는 레이즈가 클수록 진짜 강한 핸드인 경우가 많아요.');
  if (ts.eff < T.stack) why.push(`${ts.villain}의 스택이 ${fmt(ts.eff)}BB라서, 이 핸드에서 오갈 수 있는 돈은 최대 ${fmt(ts.eff)}BB예요.`);
  if (T.game === 'tour' && ts.eff <= 25 && ['raise', '3bet'].includes(ts.action)) why.push(`유효 스택이 ${fmt(ts.eff)}BB로 짧아서, 콜보다 올인으로 맞서는 게 나은 경우가 많아요.`);
  if (ts.action === 'allin') why.push('올인에 콜하면 지는 순간 스택을 전부 잃어요. 승률이 충분할 때만 콜하세요.');
  why.push(gDesc);

  setBubble(adv.action, `<b>${actName}</b>${/^[\d.~]+BB$/.test(adv.size || '') && adv.action !== 'call' ? ` <span>${adv.size}</span>` : ''}`);
  box.innerHTML = `
    <div class="verdict act-${adv.action}">
      <div class="label">프리플랍 · ${T.n}인 · ${T.hero} · ${ACTION_KO[ts.action]}</div>
      <div class="act">${actName}</div>
      <div class="size">${actDesc}</div>
      <div class="badge">${conf}</div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">핸드 등급</div><div class="v">${gName}</div></div>
      <div class="stat"><div class="k">승률 (${vsWho})</div><div class="v">${pct(E)}</div></div>
      <div class="stat"><div class="k">팟 / 콜 금액</div><div class="v" style="font-size:15px">${fmt(ts.pot)} / ${fmt(st.toCall)}BB</div></div>
    </div>
    <div class="bar"><i style="width:${E * 100}%"></i>${st.toCall > 0 ? `<b style="left:${adv.req * 100}%" title="필요 승률"></b>` : ''}</div>
    <div class="section-t">왜 그런가요?</div>
    <ul class="reasons">${why.map(w => `<li>${w}</li>`).join('')}</ul>
    <div class="section-t">이 핸드로 먼저 레이즈할 수 있는 자리</div>
    <div class="seat-row">${positions(T.n).filter(p => p !== 'BB').map(p => `<span class="seat-tag${openOK.includes(p) ? ' ok' : ''}${p === T.hero ? ' me' : ''}">${p}</span>`).join('')}</div>
    ${ts.action !== 'none' ? `<div class="opp-tip">${OPP_TYPES[vType].icon} <b>${ts.villain} · ${OPP_TYPES[vType].name}</b> — ${OPP_TYPES[vType].tip}</div>` : ''}
    ${posTip()}
    <div class="result-foot"><span class="hint">${T.game === 'tour' ? '토너먼트' : '캐시'} · 유효 스택 ${fmt(ts.eff)}BB · 플랍이 깔리면 위에서 <b>플랍</b>을 누르세요</span>
      <button class="btn small" id="toDetail">상세 분석으로</button></div>`;
  $('#toDetail').onclick = () => loadIntoForm(st);
}

/* ---------- 상대 레인지 좁히기 ----------
 * 지난 스트리트에서 베팅하거나 베팅에 콜한 상대는 그 보드에서
 * 최소 페어 이상(보드에 이미 있는 페어 제외) 또는 드로우(4아웃 이상)를 갖고 있었다고 봄 */
function narrowRange(combos, board, streets) {
  if (!streets || !streets.length) return combos;
  const kept = combos.filter(c => streets.every(st => {
    const b = board.slice(0, st + 2);
    const withHole = evaluate([c.a, c.b, ...b]) >> 20;
    const boardOnly = evaluate(b) >> 20;
    if (withHole > boardOnly) return true;
    return st < 3 && detectDraws([c.a, c.b], b).outs >= 4;
  }));
  const w = kept.reduce((x, c) => x + c.w, 0);
  return w >= 3 ? kept : combos; // 너무 좁아지면 원래 레인지 사용
}

/* ---------- 플랍 이후 추천 (솔버) ---------- */
function postflopAdvice() {
  const box = $('#sResult');
  const need = T.street + 2;
  const board = slots.sboard.slice(0, need);
  if (board.some(c => c == null)) {
    setBubble(null);
    box.innerHTML = `<div class="empty"><p>테이블 가운데에 <b>${STREET_KO[T.street]}</b> 보드 카드 ${need}장을 넣어주세요.</p></div>`;
    return;
  }
  const ps = postState();
  if (ps.heroFolded) {
    setBubble(null);
    box.innerHTML = `<div class="empty"><p>${STREET_KO[ps.heroFolded]}에서 내가 폴드한 핸드예요.<br>내 자리를 눌러 액션을 바꾸거나 <b>새 핸드</b>를 시작하세요.</p></div>`;
    return;
  }
  if (!ps.opps.length) {
    setBubble('allin', '<b>팟 획득!</b>');
    box.innerHTML = `<div class="empty"><p>남은 상대가 없어요. ${fmt(ps.startPot)}BB 팟은 내 거예요 🎉</p></div>`;
    return;
  }
  const ts = ps.ts;
  const villain = ps.villain;
  const heroSeat = isOOP(T.hero, villain, T.n) ? 0 : 1;
  const vType = typeOf(villain);
  const CALL_PCT = { station: 30, tight: 16, aggro: 35, gto: 22 };
  const vPct = villain === ts.villain ? RANGE_PROFILE[rangeKey(vType)][ts.action] : ts.action === 'none' ? CALL_PCT[vType] : CALL_PCT[vType] + 10;
  const hPct = heroRangePct(T.hero, T.n, ts.action);
  const hero = slots.simple.slice();
  const vFull = rangeCombos(vPct, board);
  const vRange = narrowRange(vFull, board, ps.contStreets[villain]);
  const hRange = rangeCombos(hPct, board);
  const narrowed = vRange !== vFull ? Math.round(vRange.reduce((x, c) => x + c.w, 0)) : 0;
  const st = {
    game: T.game, mode: OPP_TYPES[vType].mode, n: T.n, pos: T.hero, vpos: villain,
    stack: fmt(ps.stack), pot: fmt(ps.potWithBets), toCall: fmt(ps.toCall),
    hero, board, opp: ps.opps.length, action: ts.action, range: vPct, ante: 0, budget: 1,
  };
  // 멀티웨이 승률 (참고)
  const players = [{ cards: hero }].concat(ps.opps.map(() => ({ cards: null, range: vPct })));
  const E = simulate(players, board, Math.round(Math.min(12000, 30000 / players.length))).eq[0];
  const adv = advise(st, E);
  const cfg = {
    board, ranges: heroSeat === 0 ? [hRange, vRange] : [vRange, hRange], heroSeat, heroCombo: hero,
    P0: st.pot - st.toCall, stack: st.stack, toCall: st.toCall, mode: OPP_TYPES[vType].mode, profile: vType,
    timeMs: { 3: 4000, 4: 2500, 5: 1200 }[board.length], maxIters: 1e9,
    forced: st.toCall > 0 ? { seat: 1 - heroSeat, amount: st.toCall } : null,
  };
  const ctx = { st, E, adv, ps, villain, heroSeat, vType, narrowed, vFullN: Math.round(vFull.reduce((x, c) => x + c.w, 0)) };
  setBubble('check', '<b>계산 중…</b>');
  renderPost(ctx, null, false);
  solveTimer = setTimeout(() => {
    simpleWorker = new Worker('solver.js?v=13');
    simpleWorker.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') renderPost(ctx, m, false);
      else if (m.type === 'done') { renderPost(ctx, m, true); stopSolver(); }
      else if (m.type === 'error') { box.innerHTML = `<p class="err">계산 오류: ${m.message}</p>`; }
    };
    simpleWorker.postMessage({ type: 'solve', cfg });
  }, 250);
}

function friendlyPost(a, st) {
  const amt = (a.label.match(/([\d.]+)BB/) || [])[1];
  const pctPot = (a.label.match(/\((\d+)%\)/) || [])[1];
  switch (a.kind) {
    case 'f': return ['폴드', '이번엔 접는 게 이득이에요.'];
    case 'x': return ['체크', '돈을 더 내지 않고 넘기세요.'];
    case 'c': return ['콜', `${amt}BB를 내고 따라가세요.`];
    case 'b': return ['벳', `${amt}BB 베팅하세요${pctPot ? ` (팟의 ${pctPot}%)` : ''}.`];
    case 'r': return ['레이즈', `${amt}BB까지 올리세요.`];
    case 'a': return ['올인', `칩을 전부 거세요 (${amt}BB).`];
  }
}
const KIND_ACT2 = { f: 'fold', x: 'check', c: 'call', b: 'bet', r: 'raise', a: 'allin' };

function renderPost(ctx, m, done) {
  const { st, E, adv, ps, villain } = ctx;
  const box = $('#sResult');
  const made = HAND_NAMES[evaluate(st.hero.concat(st.board)) >> 20];
  const draws = detectDraws(st.hero, st.board);
  let acts = null;
  if (m && done) acts = m.actions;
  else if (m && m.acts) acts = m.acts.map((x, k) => ({ label: x.label, kind: x.kind, freq: m.strat[k], ev: null }));

  let head = `<div class="verdict act-check"><div class="label">${STREET_KO[T.street]} · ${T.hero} vs ${villain}</div><div class="act" style="font-size:24px">계산 중…</div><div class="size">${OPP_TYPES[ctx.vType].name} 상대 기준 최선의 액션을 찾고 있어요</div></div>`;
  let table = '';
  let top = null;
  if (acts) {
    const order = acts.map((_, k) => k).sort((x, y) => acts[y].freq - acts[x].freq);
    top = acts[order[0]];
    const second = acts[order[1]];
    const [name, desc] = friendlyPost(top, st);
    const conf = top.freq >= 0.85 ? '강력 추천' : top.freq >= 0.6 ? '추천' : `섞어서 · ${friendlyPost(second, st)[0]} ${pct(second.freq)}도 괜찮아요`;
    head = `<div class="verdict act-${KIND_ACT2[top.kind]}">
      <div class="label">${STREET_KO[T.street]} · ${T.hero} vs ${villain} · ${ps.toCall > 0 ? `${villain} ${fmt(ps.toCall)}BB 베팅` : '베팅 없음'}</div>
      <div class="act">${name}</div><div class="size">${desc}</div>
      <div class="badge">${done ? conf : '계산 중… ' + pct(top.freq)}</div></div>`;
    setBubble(KIND_ACT2[top.kind], `<b>${name}</b>${['b', 'r', 'a'].includes(top.kind) ? ` <span>${(top.label.match(/([\d.]+BB)/) || [])[1] || ''}</span>` : ''}`);
    table = `<div class="section-t">선택지별 추천도</div><div class="strat">${acts.map((x, k) => `
      <div class="strat-row${k === order[0] ? ' top' : ''}">
        <span class="l">${friendlyPost(x, st)[0]} ${['b', 'r', 'a', 'c'].includes(x.kind) ? (x.label.match(/([\d.]+BB)/) || [])[1] || '' : ''}</span>
        <div class="sbar"><i class="k-${x.kind}" style="width:${(x.freq * 100).toFixed(1)}%"></i></div>
        <span class="f">${pct(x.freq)}</span>
        <span class="ev">${x.ev == null ? '' : (x.ev >= 0 ? '+' : '') + x.ev.toFixed(1) + 'BB'}</span>
      </div>`).join('')}</div>`;
  }

  const why = [`지금 내 족보: <b>${made}</b>`];
  if (draws.outs) why.push(`${[draws.flush && '플러시 드로우', draws.oesd && '양방 스트레이트 드로우', draws.gutshot && '거셧 스트레이트 드로우'].filter(Boolean).join(' + ')} (완성 카드 약 ${draws.outs}장)`);
  why.push(`상대 ${ps.opps.length}명 대비 내 승률 약 <b>${pct(E)}</b>`);
  if (ps.toCall > 0) why.push(`${fmt(ps.toCall)}BB를 콜하려면 승률 <b>${pct(adv.req)}</b> 이상이 필요해요 (팟 오즈).`);
  if (top && done) {
    const vt = ctx.vType;
    if ((top.kind === 'x' || top.kind === 'f') && E < 0.5 && vt === 'station') why.push('이 상대는 잘 접지 않아서 블러프는 손해예요. 무리하지 마세요.');
    if (['b', 'r', 'a'].includes(top.kind) && E < 0.5 && vt === 'tight') why.push('타이트한 상대는 약하면 잘 접어요. 지금은 블러프가 통하는 상황이에요.');
    if (['b', 'r', 'a'].includes(top.kind) && E >= 0.55 && vt !== 'tight') why.push('이 상대는 콜을 많이 해요. 강한 핸드는 크게 베팅해서 돈을 받아내세요.');
    if (top.kind === 'c' && vt === 'aggro') why.push('공격적인 상대는 블러프가 많아서, 중간 핸드로도 따라가는 게 이득이에요.');
    if (top.kind === 'c') why.push('베팅 대비 승률이 충분해서 따라가는 게 이득이에요.');
    if (top.kind === 'f' && ps.toCall > 0 && vt !== 'aggro') why.push(`${OPP_TYPES[vt].name} 상대가 베팅하면 실제로 강한 경우가 많아요. 이 핸드로는 접는 게 이득이에요.`);
    if (top.kind === 'x' && E >= 0.5 && ps.opps.length > 1) why.push('상대가 여러 명이면 애매한 핸드로 팟을 키우지 않는 게 좋아요.');
  }
  const notes = [];
  if (ctx.narrowed) notes.push(`${villain}은(는) 지난 스트리트 베팅에 따라왔으니 페어 이상이나 드로우를 가졌다고 보고, 상대 핸드 후보를 ${ctx.vFullN}개 → ${ctx.narrowed}개 조합으로 좁혔어요.`);
  if (ps.opps.length > 1) notes.push(`상대가 ${ps.opps.length}명이라 ${villain}과의 1:1로 근사해서 계산했어요.`);
  box.innerHTML = `${head}
    <div class="progress">${done ? '✓ 계산 완료' : '<span class="spin"></span> 솔버 계산 중…'}${m ? ` · ${m.iters.toLocaleString()}회` : ''}</div>
    ${notes.map(n => `<div class="note">${n}</div>`).join('')}
    ${table}
    <div class="stats">
      <div class="stat"><div class="k">족보</div><div class="v" style="font-size:15px">${made}</div></div>
      <div class="stat"><div class="k">승률</div><div class="v">${pct(E)}</div></div>
      <div class="stat"><div class="k">팟 / 콜</div><div class="v" style="font-size:15px">${fmt(ps.potWithBets)} / ${fmt(ps.toCall)}BB</div></div>
    </div>
    <div class="section-t">왜 그런가요?</div>
    <ul class="reasons">${why.map(w => `<li>${w}</li>`).join('')}</ul>
    <div class="opp-tip">${OPP_TYPES[ctx.vType].icon} <b>${villain} · ${OPP_TYPES[ctx.vType].name}</b> — ${OPP_TYPES[ctx.vType].tip}</div>
    <div class="result-foot"><span class="hint">지난 스트리트에서 내 액션을 안 남기면, 상대 베팅엔 콜 · 베팅이 없으면 체크로 계산해요. 내 자리를 눌러 내 액션을 남길 수 있어요</span>
      <button class="btn small" id="toDetail">상세 분석으로</button></div>`;
  $('#toDetail').onclick = () => { stopSolver(); loadIntoForm(st); };
}

/* ---------- 토너먼트 숏스택: 푸시/폴드 ---------- */
function renderPushFoldSimple(nash, st, vType) {
  const box = $('#sResult');
  const usePub = st.mode === 'pub' && nash.role === 'push';
  let ev = usePub ? nash.pubEV : nash.chipEV;
  // 올인 받기: 상대 성향에 맞는 올인 범위로 다시 계산
  let shovePct = nash.main.pushPct, eqCall = nash.eqVsPush;
  if (nash.role === 'call' && vType !== 'gto') {
    shovePct = RANGE_PROFILE[vType].allin;
    const R = HAND_ORDER.map(k => CLASSES[k].end <= shovePct ? 1 : 0);
    eqCall = eqVsRange(R)[nash.h];
    ev = (eqCall - nash.reqChip) * (st.stack - (st.pos === 'BB' ? 1 : st.pos === 'SB' ? 0.5 : 0)) / nash.reqChip;
  }
  const go = ev > 0;
  const push = nash.role === 'push';
  const act = push ? (go ? 'allin' : 'fold') : (go ? 'call' : 'fold');
  const cls = CLASSES[classOfCards(st.hero[0], st.hero[1])];
  const [gName] = grade(cls.end);
  const name = act === 'allin' ? '올인' : act === 'call' ? '콜 (올인 받기)' : '폴드';
  const desc = push
    ? (go ? `스택이 ${T.stack}BB로 짧아요. 작게 레이즈하지 말고 바로 올인하세요.` : '스택이 짧을 땐 올인 아니면 폴드예요. 이 핸드는 올인하기엔 약해요.')
    : (go ? `${st.vpos}의 올인에 콜하세요.` : `${st.vpos}의 올인은 보내주세요.`);
  const main = nash.main;
  const why = [];
  why.push(`스택이 20BB 이하로 짧으면 레이즈·콜보다 <b>올인 아니면 폴드</b>가 가장 이득이에요.`);
  if (push) {
    why.push(`모두가 최선을 다할 때(내시 균형) ${T.hero} 자리에서는 <b>상위 ${main.pushPct.toFixed(0)}%</b> 핸드까지 올인해요. 내 ${cls.key}는 상위 ${cls.end.toFixed(0)}%예요.`);
    if (usePub) why.push(`${OPP_TYPES[vType].name} 상대들이 올인에 더 넓게 콜한다고 보고 다시 계산했어요.`);
  } else {
    why.push(`${OPP_TYPES[vType].name} ${st.vpos}의 올인 범위는 상위 ${shovePct.toFixed(0)}% 정도로 봤어요. 그 상대로 내 승률은 <b>${pct(eqCall)}</b>, 콜에 필요한 승률은 <b>${pct(nash.reqChip)}</b>예요.`);
  }
  why.push('상금 구간(버블, 파이널 테이블)에서는 이보다 더 조심하세요. 상세 분석 탭에서 ICM을 켜면 반영돼요.');
  setBubble(act, `<b>${name}</b>${act === 'allin' ? ` <span>${T.stack}BB</span>` : ''}`);
  box.innerHTML = `
    <div class="verdict act-${act}">
      <div class="label">프리플랍 · 토너먼트 ${T.stack}BB · ${T.hero}</div>
      <div class="act">${name}</div><div class="size">${desc}</div>
      <div class="badge">${Math.abs(ev) < 0.15 ? '애매해요 · 어느 쪽도 큰 실수는 아니에요' : '푸시/폴드 계산'}</div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">핸드 등급</div><div class="v">${gName}</div></div>
      <div class="stat"><div class="k">${push ? '올인' : '콜'}의 이득</div><div class="v">${(ev >= 0 ? '+' : '') + ev.toFixed(2)}BB</div></div>
      <div class="stat"><div class="k">${push ? '올인 범위' : '상대 올인 범위'}</div><div class="v">상위 ${(push ? main.pushPct : shovePct).toFixed(0)}%</div></div>
    </div>
    <div class="section-t">왜 그런가요?</div>
    <ul class="reasons">${why.map(w => `<li>${w}</li>`).join('')}</ul>
    ${push ? '' : `<div class="opp-tip">${OPP_TYPES[vType].icon} <b>${st.vpos} · ${OPP_TYPES[vType].name}</b> — ${OPP_TYPES[vType].tip}</div>`}
    ${posTip()}
    <div class="result-foot"><span class="hint">토너먼트 · ${T.stack}BB · ${T.ante ? 'BB 앤티' : '앤티 없음'} · 칩 기준</span>
      <button class="btn small" id="toDetail">상세 분석으로</button></div>`;
  $('#toDetail').onclick = () => loadIntoForm(st);
}

/* ---------- 설정 컨트롤 ---------- */
$('#tType').innerHTML = Object.entries(OPP_TYPES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.name}</option>`).join('');
$('#tType').onchange = e => { T.defType = e.target.value; renderTable(); };
$$('#tGame button').forEach(b => b.onclick = () => {
  T.game = b.dataset.v;
  $$('#tGame button').forEach(x => x.classList.toggle('on', x === b));
  $('#tAnteWrap').hidden = T.game !== 'tour';
  if (T.game === 'tour' && T.stack === 100) { T.stack = 30; $('#tStack').value = 30; }
  if (T.game === 'cash' && T.stack === 30) { T.stack = 100; $('#tStack').value = 100; }
  renderTable();
});
$('#tStack').onchange = e => { T.stack = Math.max(1, Math.min(500, +e.target.value || 100)); e.target.value = T.stack; renderTable(); };
$('#tAnte').onchange = e => { T.ante = e.target.checked; renderTable(); };

/* ---------- 시작 ---------- */
function newHand() {
  stopSolver();
  T.acts = {}; T.amt = {}; T.post = { 1: {}, 2: {}, 3: {} }; T.street = 0;
  slots.simple = [null, null]; slots.sboard = [null, null, null, null, null];
  renderTable();
}
$('#nMinus').onclick = () => { if (T.n > 2) { T.n--; T.acts = {}; T.amt = {}; T.post = { 1: {}, 2: {}, 3: {} }; renderTable(); } };
$('#nPlus').onclick = () => { if (T.n < 10) { T.n++; T.acts = {}; T.amt = {}; T.post = { 1: {}, 2: {}, 3: {} }; renderTable(); } };
$('#tableReset').onclick = newHand;
renderTable();
