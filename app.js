'use strict';
/* 실전 홀덤 랩 - UI */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- 상태 ---------- */
const slots = { simple: [null, null], sboard: [null, null, null, null, null], hero: [null, null], board: [null, null, null, null, null], eqBoard: [null, null, null, null, null] };
let eqPlayers = []; // [{id, range}]
let eqSeq = 0;
let game = 'cash';
let lastAnalysis = null;

/* ---------- 카드 렌더링 ---------- */
function cardHTML(c, mini) {
  const r = RANKS[rankOf(c)] === 'T' ? '10' : RANKS[rankOf(c)];
  return `<div class="pcard s${suitOf(c)}${mini ? ' mini' : ''}"><span>${r}</span><span class="s">${SUIT_SYM[suitOf(c)]}</span></div>`;
}

function renderGroup(group) {
  const box = $(`.slots[data-group="${group}"]`);
  if (!box) return;
  box.innerHTML = slots[group].map((c, i) =>
    c == null ? `<div class="slot" data-i="${i}">+</div>` : cardHTML(c).replace('class="pcard', `data-i="${i}" class="pcard`)
  ).join('');
  $$('[data-i]', box).forEach(el => el.onclick = () => openPicker(group, +el.dataset.i));
  if (group === 'board') updateStreetHint();
  if ((group === 'simple' || group === 'sboard') && typeof simpleUpdate === 'function' && !T.rendering) simpleUpdate();
}

/* ---------- 카드 선택기 ---------- */
let pickTarget = null;
const scopeGroups = g => g === 'simple' || g === 'sboard' ? ['simple', 'sboard'] : g.startsWith('eq') ? Object.keys(slots).filter(k => k.startsWith('eq')) : ['hero', 'board'];

function usedCards(group, idx) {
  const used = new Set();
  scopeGroups(group).forEach(g => slots[g].forEach((c, i) => {
    if (c != null && !(g === group && i === idx)) used.add(c);
  }));
  return used;
}

const GROUP_NAME = g => g === 'hero' || g === 'simple' ? '내 카드' : g.endsWith('oard') ? '보드' : '플레이어 카드';
const BOARD_NAME = ['플랍 1', '플랍 2', '플랍 3', '턴', '리버'];

function openPicker(group, idx) {
  pickTarget = { group, idx };
  const used = usedCards(group, idx);
  $('#pickerTitle').textContent = `${GROUP_NAME(group)}${group.endsWith('oard') ? ' · ' + BOARD_NAME[idx] : ` ${idx + 1}`}`;
  let html = '';
  for (let s = 0; s < 4; s++) for (let r = 12; r >= 0; r--) {
    const c = r * 4 + s;
    html += cardHTML(c).replace('class="pcard', `data-c="${c}" class="pcard${used.has(c) ? ' used' : ''}`);
  }
  $('#deck').innerHTML = html;
  $$('#deck [data-c]').forEach(el => el.onclick = () => { if (!el.classList.contains('used')) pick(+el.dataset.c); });
  $('#picker').hidden = false;
}

function pick(c) {
  const { group, idx } = pickTarget;
  slots[group][idx] = c;
  renderGroup(group);
  // 다음 칸 자동 이동: 홀카드 2장, 플랍 3장까지
  const isBoard = group.endsWith('oard');
  const limit = isBoard ? (idx < 2 ? 2 : idx) : 1;
  const next = idx + 1;
  if (next <= limit && slots[group][next] == null) openPicker(group, next);
  else closePicker();
}
function closePicker() { $('#picker').hidden = true; pickTarget = null; }
$('#pickerClose').onclick = closePicker;
$('#pickerClear').onclick = () => { slots[pickTarget.group][pickTarget.idx] = null; renderGroup(pickTarget.group); closePicker(); };
$('#picker').onclick = e => { if (e.target.id === 'picker') closePicker(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePicker(); });

/* ---------- 탭 ---------- */
$$('.tab').forEach(t => t.onclick = () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === t));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === t.dataset.tab));
  if (t.dataset.tab === 'history') renderHistory();
  if (t.dataset.tab === 'ranges') renderMatrix();
});

/* ---------- 보드 유효성 ---------- */
function boardCards(group) {
  const b = slots[group];
  const k = b.filter(c => c != null).length;
  for (let i = 0; i < k; i++) if (b[i] == null) return { error: '보드는 플랍 → 턴 → 리버 순서로 채워주세요.' };
  if (k === 1 || k === 2) return { error: '플랍은 3장을 모두 입력해야 합니다.' };
  return { cards: b.slice(0, k) };
}
function updateStreetHint() {
  const k = slots.board.filter(c => c != null).length;
  $('#streetHint').textContent = ['프리플랍', '플랍 입력 중', '플랍 입력 중', '플랍', '턴', '리버'][k];
}

/* ---------- 핸드 리뷰 폼 ---------- */
const nSel = $('#n'), posSel = $('#pos'), oppSel = $('#opp'), vposSel = $('#vpos');
for (let i = 2; i <= 10; i++) nSel.add(new Option(`${i}인`, i));
nSel.value = 9;
let mode = 'pub';

function fillPositions(sel, n, keep) {
  const prev = keep ?? sel.value;
  sel.innerHTML = '';
  positions(n).forEach(p => sel.add(new Option(p, p)));
  if (positions(n).includes(prev)) sel.value = prev; else sel.value = 'BTN';
}
function fillOpp() {
  const n = +nSel.value, prev = +oppSel.value || 1;
  oppSel.innerHTML = '';
  for (let i = 1; i < n; i++) oppSel.add(new Option(`${i}명`, i));
  oppSel.value = Math.min(prev, n - 1);
}
function fillVpos(keep) {
  const prev = keep ?? vposSel.value;
  const list = positions(+nSel.value).filter(p => p !== posSel.value);
  vposSel.innerHTML = '';
  list.forEach(p => vposSel.add(new Option(p, p)));
  vposSel.value = list.includes(prev) ? prev : list.includes('BB') ? 'BB' : list[list.length - 1];
}
const stackVals = {}; // 포지션 → 입력값
function fillStacks() {
  const grid = $('#stacksGrid');
  $$('input[data-sp]', grid).forEach(el => { stackVals[el.dataset.sp] = el.value; });
  grid.innerHTML = positions(+nSel.value).map(p => p === posSel.value
    ? `<div class="me">${p} (나)<input type="number" value="${$('#stack').value}" disabled></div>`
    : `<div>${p}<input type="number" min="0" step="0.5" data-sp="${p}" value="${stackVals[p] ?? ''}" placeholder="${$('#stack').value}"></div>`).join('');
}
$('#stack').addEventListener('input', fillStacks);
$('#icmOn').onchange = () => { $('#icmFields').hidden = !$('#icmOn').checked; };
nSel.onchange = () => { fillPositions(posSel, +nSel.value); fillOpp(); fillVpos(); fillStacks(); };
posSel.onchange = () => { fillVpos(); fillStacks(); };
fillPositions(posSel, 9, 'BTN');
fillOpp();
fillVpos('BB');
fillStacks();

$$('#game button').forEach(b => b.onclick = () => {
  game = b.dataset.v;
  $$('#game button').forEach(x => x.classList.toggle('on', x === b));
  $('#anteWrap').hidden = game !== 'tour';
  $('#tourBox').hidden = game !== 'tour';
});
const MODE_HINT = {
  pub: '펍 익스플로잇: 상대를 "콜 많고, 블러프 적고, 강할 때만 레이즈"하는 펍 성향으로 고정하고 그에 대한 최선의 대응을 계산합니다.',
  gto: 'GTO: 상대도 최적으로 플레이한다고 가정한 균형 전략입니다. 어떤 상대에게도 크게 지지 않는 기준선입니다.',
};
$$('#mode button').forEach(b => b.onclick = () => {
  mode = b.dataset.v;
  $$('#mode button').forEach(x => x.classList.toggle('on', x === b));
  $('#modeHint').textContent = MODE_HINT[mode];
  syncRange();
});
$('#modeHint').textContent = MODE_HINT[mode];

const rangeEl = $('#range'), rangeAuto = $('#rangeAuto');
function syncRange() {
  if (rangeAuto.checked) rangeEl.value = RANGE_PROFILE[mode][$('#action').value];
  rangeEl.disabled = rangeAuto.checked;
  $('#rangeVal').textContent = +rangeEl.value >= 100 ? '· 랜덤 (100%)' : `· 상위 ${rangeEl.value}%`;
}
rangeEl.oninput = syncRange;
rangeAuto.onchange = syncRange;
$('#action').onchange = syncRange;
syncRange();

function readForm() {
  const b = boardCards('board');
  if (b.error) return { error: b.error };
  if (slots.hero.some(c => c == null)) return { error: '내 카드 2장을 입력해주세요.' };
  const st = {
    game, mode, n: +nSel.value, pos: posSel.value, vpos: vposSel.value,
    ante: game === 'tour' && $('#ante').checked ? 1 : 0,
    stack: +$('#stack').value || 0, pot: +$('#pot').value || 0, toCall: +$('#toCall').value || 0,
    hero: slots.hero.slice(), board: b.cards, opp: +oppSel.value, action: $('#action').value, range: +rangeEl.value,
    budget: +$('#budget').value,
  };
  if (game === 'tour') {
    st.stacks = positions(st.n).map(p => {
      if (p === st.pos) return st.stack;
      const el = $(`#stacksGrid [data-sp="${p}"]`);
      return el && +el.value > 0 ? +el.value : st.stack;
    });
    if ($('#icmOn').checked) {
      const payouts = parsePayouts($('#payouts').value);
      if (!payouts) return { error: '상금 비율을 쉼표로 입력해주세요. 예: 50, 30, 20' };
      const others = $('#others').value.split(/[,\s]+/).map(Number).filter(x => x > 0);
      if (others.length > 60) return { error: '다른 테이블 스택은 60명까지 입력할 수 있습니다.' };
      st.icm = { payouts, others };
    }
  }
  if (st.pot <= 0) return { error: '현재 팟은 0보다 커야 합니다.' };
  if (st.stack <= 0) return { error: '유효 스택을 입력해주세요.' };
  if (st.toCall >= st.pot) return { error: '현재 팟에는 상대 베팅이 포함되어야 합니다 (콜 금액 < 팟).' };
  if (st.action === 'allin' && st.board.length === 0 && st.toCall <= 0) return { error: '상대 올인이면 콜 금액을 입력해주세요.' };
  return { st };
}

function equityOf(st) {
  const players = [{ cards: st.hero }];
  for (let i = 0; i < st.opp; i++) players.push({ cards: null, range: st.range });
  const iters = Math.round(Math.min(25000, 60000 / players.length));
  const sim = simulate(players, st.board, iters);
  return { E: sim.eq[0], win: sim.win[0], tie: sim.tie[0], iters };
}

let worker = null;
$('#analyze').onclick = () => {
  const f = readForm();
  $('#reviewErr').textContent = f.error || '';
  if (f.error) return;
  if (worker) { worker.terminate(); worker = null; }
  $('#result').innerHTML = '<div class="spinner"></div>';
  setTimeout(() => {
    const st = f.st;
    const a = Object.assign({ st, time: Date.now() }, equityOf(st));
    a.adv = advise(st, a.E);
    if (st.board.length === 0) {
      const nash = pushFoldSpot(st);
      if (nash) { a.nash = nash; renderNash(a); }
      else renderChart(a);
    } else {
      runSolver(a);
    }
    if (window.innerWidth < 860) $('#result').scrollIntoView({ behavior: 'smooth' });
  }, 30);
};

$('#reset').onclick = () => {
  if (worker) { worker.terminate(); worker = null; }
  slots.hero = [null, null]; slots.board = [null, null, null, null, null];
  renderGroup('hero'); renderGroup('board');
  $('#pot').value = 1.5; $('#toCall').value = 0; $('#stack').value = 100; $('#action').value = 'none';
  rangeAuto.checked = true; syncRange();
  $('#reviewErr').textContent = '';
};

function pct(x) { return (x * 100).toFixed(1) + '%'; }
const signed = (x, d = 2) => (x >= 0 ? '+' : '') + x.toFixed(d);
const KIND_ACT = { f: 'fold', x: 'check', c: 'call', b: 'bet', r: 'raise', a: 'allin' };
const gameLabel = st => `${st.game === 'cash' ? '캐시' : '토너먼트'} ${st.n}인`;
const heroClass = st => CLASSES[classOfCards(st.hero[0], st.hero[1])];

function verdictHTML(act, size, label, badge) {
  return `<div class="verdict act-${act}">
      <div class="label">${label}</div>
      <div class="act">${ACTION_LABEL[act]}</div>
      ${size ? `<div class="size">${size}</div>` : ''}
      ${badge ? `<div class="badge">${badge}</div>` : ''}
    </div>`;
}
const stat = (k, v, small) => `<div class="stat"><div class="k">${k}</div><div class="v"${small ? ' style="font-size:14px"' : ''}>${v}</div></div>`;
function footHTML(text) {
  return `<div class="result-foot"><span class="hint">${text}</span><button class="btn small" id="saveHist">기록에 저장</button></div>`;
}
function bindSave(a, action, size) {
  $('#saveHist').onclick = e => { saveHistory(a, action, size); e.target.textContent = '저장됨 ✓'; e.target.disabled = true; };
}

/* ----- 프리플랍: 내시 푸시/폴드 (칩 EV / ICM) ----- */
function pushFoldSpot(st) {
  if (st.game !== 'tour' || !pfEq()) return null;
  const pos = positions(st.n);
  const h = CLASS_IDX[heroClass(st).key];
  const base = { n: st.n, stacks: st.stacks, ante: st.ante };
  const pushLimit = st.icm ? 25 : 20;
  let role, pusherPos;
  if (st.stack <= pushLimit && st.action === 'none' && st.pos !== 'BB') { role = 'push'; pusherPos = st.pos; }
  else if (st.action === 'allin') {
    if (pos.indexOf(st.vpos) >= pos.indexOf(st.pos)) return { error: `올인한 상대(${st.vpos})는 프리플랍에서 나보다 먼저 액션하는 포지션이어야 합니다.` };
    role = 'call'; pusherPos = st.vpos;
  } else return null;

  const chip = solvePushFold(Object.assign({ pusherPos }, base));
  const icm = st.icm ? solvePushFold(Object.assign({ pusherPos, icm: st.icm }, base)) : null;
  const main = icm || chip;
  const res = { role, pusherPos, h, chip, icm, main };
  if (role === 'push') {
    res.chipEV = chip.evPushMinusFold(h);
    res.icmEV = icm ? icm.evPushMinusFold(h) : null;
    res.freq = main.push[h];
    if (st.mode === 'pub') {
      res.pubCallPcts = main.callPct.map(c => Math.min(100, c * 1.35));
      const pubRes = solvePushFold(Object.assign({ pusherPos, icm: st.icm || null, fixedCallPcts: res.pubCallPcts }, base));
      res.pubEV = pubRes.evPushMinusFold(h);
    }
  } else {
    const c = main.callers.indexOf(st.pos);
    res.c = c;
    res.chipEV = chip.evCallMinusFold(c, h);
    res.icmEV = icm ? icm.evCallMinusFold(c, h) : null;
    res.freq = main.call[c][h];
    res.eqVsPush = eqVsRange(main.push)[h];
    res.reqChip = chip.callReqEq(c);
    res.reqIcm = icm ? icm.callReqEq(c) : null;
  }
  if (icm) res.heroIcmNow = icm.heroEquityNow[pos.indexOf(st.pos)] * 100;
  return res;
}

function renderNash(a) {
  const { st, nash } = a;
  if (nash.error) { $('#result').innerHTML = `<p class="err">${nash.error}</p>`; return; }
  const cls = heroClass(st);
  const usePub = st.mode === 'pub' && nash.role === 'push';
  const ev = usePub ? nash.pubEV : nash.icm ? nash.icmEV : nash.chipEV;
  const unit = nash.icm ? '%p' : 'BB';
  const go = ev > 0;
  const act = nash.role === 'push' ? (go ? 'allin' : 'fold') : (go ? 'call' : 'fold');
  const size = act === 'allin' ? `${st.stack}BB 푸시` : act === 'call' ? `${st.toCall}BB 콜` : '';
  const mixed = nash.freq > 0.05 && nash.freq < 0.95;
  const basis = nash.icm ? 'ICM' : '칩 EV';
  const badge = usePub ? `${basis} · 펍 콜러 기준 최선 대응` : `${basis} 내시 균형${mixed ? ` · 혼합 ${pct(nash.freq)}` : ''}`;
  const main = nash.main;
  const stackOf = p => st.stacks[positions(st.n).indexOf(p)];

  // ICM과 칩 EV 판단이 갈리는지
  let diffNote = '';
  if (nash.icm) {
    const chipGo = nash.chipEV > 0, icmGo = (usePub ? nash.pubEV : nash.icmEV) > 0;
    const verb = nash.role === 'push' ? ['푸시', '폴드'] : ['콜', '폴드'];
    diffNote = chipGo !== icmGo
      ? `<div class="note">칩 EV로는 <b>${chipGo ? verb[0] : verb[1]}</b>(${signed(nash.chipEV)}BB)이지만, 상금 구조(ICM)를 반영하면 <b>${icmGo ? verb[0] : verb[1]}</b>입니다. 토너먼트에서는 칩을 잃는 손해가 같은 양의 칩을 따는 이득보다 크기 때문입니다.</div>`
      : `<div class="note">칩 EV(${signed(nash.chipEV)}BB)와 ICM의 판단이 같습니다.</div>`;
  }

  const rangesHTML = nash.role === 'push'
    ? main.callers.map((c, j) => `<li>${c} (${stackOf(c)}BB): ${basis} 콜 레인지 상위 ${main.callPct[j].toFixed(1)}%${nash.icm ? ` (칩 EV면 ${nash.chip.callPct[j].toFixed(1)}%)` : ''}${usePub ? ` → 펍 가정 ${nash.pubCallPcts[j].toFixed(1)}%` : ''}</li>`).join('')
    : `<li>${st.vpos} (${stackOf(st.vpos)}BB)의 ${basis} 푸시 레인지: 상위 ${main.pushPct.toFixed(1)}%</li>
       <li>내 ${basis} 콜 레인지 (${st.pos}): 상위 ${main.callPct[nash.c].toFixed(1)}%${nash.icm ? ` (칩 EV면 ${nash.chip.callPct[nash.c].toFixed(1)}%)` : ''}</li>
       <li>콜에 필요한 승률: 칩 EV ${pct(nash.reqChip)}${nash.icm ? ` → ICM ${pct(nash.reqIcm)} (리스크 프리미엄 +${((nash.reqIcm - nash.reqChip) * 100).toFixed(1)}%p)` : ''}</li>`;

  $('#result').innerHTML = `
    ${verdictHTML(act, size, `프리플랍 · ${st.pos} · ${gameLabel(st)} · ${st.stack}BB`, badge)}
    <div class="stats">
      ${stat(nash.role === 'push' ? 'EV(푸시) − EV(폴드)' : 'EV(콜) − EV(폴드)', signed(ev) + unit)}
      ${nash.role === 'push' ? stat(`내 푸시 레인지 (${basis})`, '상위 ' + main.pushPct.toFixed(1) + '%') : stat('푸시 레인지 대비 승률', pct(nash.eqVsPush))}
      ${stat('핸드', `${cls.key} (상위 ${cls.end.toFixed(0)}%)`, true)}
      ${nash.icm ? stat('칩 EV 기준', signed(nash.chipEV) + 'BB') : ''}
      ${nash.icm ? stat('현재 내 상금 기대값', nash.heroIcmNow.toFixed(1) + '%', true) : ''}
      ${nash.icm ? stat('상금 구조', st.icm.payouts.map(x => Math.round(x * 100)).join(' / ') + '%', true) : ''}
    </div>
    ${diffNote}
    ${usePub ? `<div class="note">펍에서는 숏스택 올인에 콜이 넓은 편이라, 콜 레인지를 균형보다 35% 넓게 잡고 다시 계산했습니다. 균형 기준 EV는 ${signed(nash.icm ? nash.icmEV : nash.chipEV)}${unit} 입니다.</div>` : ''}
    <div class="section-t">${basis} 균형 레인지 (${st.ante ? 'BB 앤티 포함' : '앤티 없음'})</div>
    <ul class="reasons">${rangesHTML}
      ${nash.icm ? '<li>%p = 전체 상금풀 대비 퍼센트포인트. +0.5%p는 기대 상금이 상금풀의 0.5%만큼 늘어난다는 뜻입니다.</li>' : '<li>ICM(상금 구조)은 반영하지 않았습니다. 버블·파이널 테이블이라면 "ICM 적용"을 켜세요.</li>'}
    </ul>
    ${footHTML(`승률 표: 169×169 프리플랍 매치업 · ${nash.icm ? `ICM: Malmuth-Harville (테이블 ${st.n}명${st.icm.others.length ? ` + 다른 테이블 ${st.icm.others.length}명` : ''})` : '칩 EV'} · 피티셔스 플레이 400회`)}`;
  bindSave(a, act, size);
}

/* ----- 프리플랍: 솔버 근사 차트 ----- */
function renderChart(a) {
  const { st, E, adv } = a;
  const cls = heroClass(st);
  $('#result').innerHTML = `
    ${verdictHTML(adv.action, adv.size, `프리플랍 · ${st.pos} · ${gameLabel(st)} · ${st.mode === 'pub' ? '펍 보정' : 'GTO 근사'}`, `판단 강도: ${adv.strength}`)}
    <div class="stats">
      ${stat('실제 승률 (vs 레인지)', pct(E))}
      ${stat('필요 승률 (팟 오즈)', st.toCall > 0 ? pct(adv.req) : '-')}
      ${stat('콜 EV', adv.evCall == null ? '-' : signed(adv.evCall) + 'BB')}
      ${stat('핸드', `${cls.key} (상위 ${cls.end.toFixed(0)}%)`, true)}
      ${stat('상대', `${st.opp}명 · ${st.range >= 100 ? '랜덤' : '상위 ' + st.range + '%'}`, true)}
      ${stat('유효 스택', st.stack + 'BB')}
    </div>
    <div class="bar" title="노란 선 = 필요 승률"><i style="width:${E * 100}%"></i>${st.toCall > 0 ? `<b style="left:${adv.req * 100}%"></b>` : ''}</div>
    <ul class="reasons">${adv.reasons.map(r => `<li>${r}</li>`).join('')}</ul>
    ${footHTML(`승률: 몬테카를로 ${a.iters.toLocaleString()}회 · 승 ${pct(a.win)} / 무 ${pct(a.tie)}`)}`;
  bindSave(a, adv.action, adv.size);
}

/* ----- 포스트플랍: CFR 솔버 ----- */
function runSolver(a) {
  const { st } = a;
  const heroSeat = isOOP(st.pos, st.vpos, st.n) ? 0 : 1;
  const vRange = rangeCombos(st.range, st.board);
  const hRange = rangeCombos(heroRangePct(st.pos, st.n, st.action), st.board);
  const ranges = heroSeat === 0 ? [hRange, vRange] : [vRange, hRange];
  const baseMs = { 3: 7000, 4: 4000, 5: 1500 }[st.board.length];
  const cfg = {
    board: st.board, ranges, heroSeat, heroCombo: st.hero,
    P0: st.pot - st.toCall, stack: st.stack, toCall: st.toCall, mode: st.mode,
    timeMs: baseMs * st.budget, maxIters: 1e9,
    forced: st.toCall > 0 ? { seat: 1 - heroSeat, amount: st.toCall } : null,
  };
  a.heroSeat = heroSeat;
  worker = new Worker('solver.js?v=13');
  worker.onmessage = e => {
    const m = e.data;
    if (m.type === 'progress') renderSolver(a, m, false);
    else if (m.type === 'done') { renderSolver(a, m, true); worker.terminate(); worker = null; }
    else if (m.type === 'error') { $('#result').innerHTML = `<p class="err">솔버 오류: ${m.message}</p>`; }
  };
  worker.postMessage({ type: 'solve', cfg });
  renderSolver(a, { iters: 0, elapsed: 0, strat: null }, false, cfg.timeMs);
  a.timeMs = cfg.timeMs;
}

function renderSolver(a, m, done) {
  const { st, E, adv } = a;
  const streetKo = { 3: '플랍', 4: '턴', 5: '리버' }[st.board.length];
  const made = HAND_NAMES[evaluate(st.hero.concat(st.board)) >> 20];
  let actions = m.actions;
  if (!done && m.strat && m.acts) actions = m.acts.map((x, k) => ({ label: x.label, kind: x.kind, freq: m.strat[k], ev: null }));
  let verdict = '', table = '';
  if (actions) {
    a.lastActs = actions.map(x => ({ label: x.label, kind: x.kind, freq: x.freq, ev: x.ev, rangeFreq: x.rangeFreq }));
    const order = actions.map((x, k) => k).sort((x, y) => actions[y].freq - actions[x].freq);
    const top = actions[order[0]], second = actions[order[1]];
    const mixed = second && second.freq >= 0.2;
    const act = KIND_ACT[top.kind];
    const sizeTxt = ['b', 'r', 'a', 'c'].includes(top.kind) ? top.label.replace(/^(벳|레이즈|올인|콜)\s*/, '') : '';
    a.final = { action: act, size: sizeTxt, freq: top.freq };
    verdict = verdictHTML(act, sizeTxt, `${streetKo} · ${st.pos} vs ${st.vpos} (${a.heroSeat === 0 ? 'OOP' : 'IP'}) · ${gameLabel(st)}`,
      `${st.mode === 'pub' ? '펍 익스플로잇' : 'GTO'} · 빈도 ${pct(top.freq)}${mixed ? ` · 혼합 (${second.label} ${pct(second.freq)})` : ''}`);
    table = `<div class="section-t">${st.mode === 'pub' ? '펍 상대 최선 대응' : 'GTO 전략'} · 내 핸드 ${cardText(st.hero[0])}${cardText(st.hero[1])}</div>
      <div class="strat-head"><span>액션</span><span></span><span>빈도</span><span>EV</span></div>
      <div class="strat">${actions.map((x, k) => `
        <div class="strat-row${k === order[0] ? ' top' : ''}">
          <span class="l">${x.label}</span>
          <div class="sbar"><i class="k-${x.kind}" style="width:${(x.freq * 100).toFixed(1)}%"></i></div>
          <span class="f">${pct(x.freq)}</span>
          <span class="ev">${x.ev == null ? (done ? '-' : '…') : signed(x.ev) + 'BB'}</span>
        </div>`).join('')}</div>`;
  } else {
    verdict = '<div class="spinner" style="margin:30px auto"></div>';
  }
  const prog = done
    ? `반복 ${m.iters.toLocaleString()}회 · ${(m.elapsed / 1000).toFixed(1)}초 · 트리 노드 ${m.nodes} · 레인지 ${m.combos[0]}/${m.combos[1]} 콤보`
    : `솔버 계산 중… 반복 ${m.iters.toLocaleString()}회 · ${(m.elapsed / 1000).toFixed(1)} / ${((a.timeMs || 0) / 1000).toFixed(1)}초`;
  const notes = [];
  if (st.opp > 1) notes.push(`멀티웨이(${st.opp + 1}명) 팟은 GTO가 정의되지 않아, 주 상대(${st.vpos})와의 헤즈업으로 근사했습니다. 승률은 ${st.opp}명 전체 기준입니다.`);
  if (st.board.length === 3) notes.push('플랍 솔브는 턴·리버를 샘플링하고 핸드 강도 버킷으로 추상화한 근사 결과입니다.');
  if (done && m.villainReach === 0) notes.push('상대 레인지가 이 라인(베팅 사이즈)에 거의 도달하지 않아 EV가 불안정할 수 있습니다.');
  $('#result').innerHTML = `
    ${verdict}
    <div class="progress">${done ? '✓' : '<span class="spin"></span>'} ${prog}</div>
    ${notes.map(n => `<div class="note">${n}</div>`).join('')}
    ${table}
    <div class="stats">
      ${stat('승률 (vs 프리플랍 레인지)', pct(E))}
      ${stat('필요 승률 (팟 오즈)', st.toCall > 0 ? pct(adv.req) : '-')}
      ${stat('SPR', isFinite(adv.spr) ? adv.spr.toFixed(1) : '-')}
      ${stat('현재 족보', made, true)}
      ${stat('상대 레인지', `상위 ${st.range}%`, true)}
      ${stat('내 레인지 (밸런스용)', `상위 ${heroRangePct(st.pos, st.n, st.action)}%`, true)}
    </div>
    <div class="bar" title="노란 선 = 필요 승률"><i style="width:${E * 100}%"></i>${st.toCall > 0 ? `<b style="left:${adv.req * 100}%"></b>` : ''}</div>
    <div class="section-t">참고</div>
    <ul class="reasons">${adv.reasons.filter(r => /^현재 족보|드로우|^팟 오즈/.test(r)).map(r => `<li>${r}</li>`).join('')}</ul>
    ${done ? footHTML(`EV = 이 시점부터 이 스트리트 시작 팟(${st.pot - st.toCall}BB)을 포함해 회수하는 기대 칩`) : ''}`;
  if (done) bindSave(a, a.final.action, a.final.size);
}

/* ---------- 기록 ---------- */
const HKEY = 'holdem-lab-history';
const loadHist = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } };
function saveHistory(a, action, size) {
  const list = loadHist();
  list.unshift({ time: a.time, st: a.st, E: a.E, action, size });
  localStorage.setItem(HKEY, JSON.stringify(list.slice(0, 200)));
}
function renderHistory() {
  const list = loadHist();
  const box = $('#histList');
  if (!list.length) { box.innerHTML = '<p class="hint">저장된 분석이 없습니다. 핸드 리뷰 결과에서 "기록에 저장"을 눌러보세요.</p>'; return; }
  box.innerHTML = list.map((h, i) => `
    <div class="hist">
      <div class="cards">${h.st.hero.map(c => cardHTML(c, true)).join('')}<span style="width:8px"></span>${h.st.board.map(c => cardHTML(c, true)).join('')}</div>
      <div class="meta"><b>${ACTION_LABEL[h.action]}</b> ${h.size || ''} · 승률 ${pct(h.E)}<br>
        ${h.st.game === 'cash' ? '캐시' : '토너먼트'} ${h.st.n}인 · ${h.st.pos} · 팟 ${h.st.pot}BB / 콜 ${h.st.toCall}BB · ${new Date(h.time).toLocaleString('ko-KR')}</div>
      <div class="acts"><button class="btn small" data-load="${i}">불러오기</button><button class="x" data-del="${i}">×</button></div>
    </div>`).join('');
  $$('[data-del]', box).forEach(b => b.onclick = () => { const l = loadHist(); l.splice(+b.dataset.del, 1); localStorage.setItem(HKEY, JSON.stringify(l)); renderHistory(); });
  $$('[data-load]', box).forEach(b => b.onclick = () => loadIntoForm(loadHist()[+b.dataset.load].st));
}
$('#histClear').onclick = () => { if (confirm('기록을 모두 삭제할까요?')) { localStorage.removeItem(HKEY); renderHistory(); } };

function loadIntoForm(st) {
  game = st.game; $$('#game button').forEach(x => x.classList.toggle('on', x.dataset.v === game));
  $('#anteWrap').hidden = game !== 'tour';
  $('#tourBox').hidden = game !== 'tour';
  if (st.mode) { mode = st.mode; $$('#mode button').forEach(x => x.classList.toggle('on', x.dataset.v === mode)); $('#modeHint').textContent = MODE_HINT[mode]; }
  nSel.value = st.n; fillPositions(posSel, st.n, st.pos); fillOpp(); oppSel.value = st.opp; fillVpos(st.vpos);
  $('#stack').value = st.stack; $('#pot').value = st.pot; $('#toCall').value = st.toCall; $('#action').value = st.action;
  rangeAuto.checked = st.range === RANGE_PROFILE[mode][st.action]; rangeEl.value = st.range; syncRange();
  slots.hero = st.hero.slice(); slots.board = st.board.concat(Array(5 - st.board.length).fill(null));
  renderGroup('hero'); renderGroup('board');
  $('.tab[data-tab=review]').click();
}

/* ---------- 승률 계산기 ---------- */
function addEqPlayer() {
  if (eqPlayers.length >= 10) return;
  const id = eqSeq++;
  slots['eqP' + id] = [null, null];
  eqPlayers.push({ id, range: 100 });
  renderEqPlayers();
}
function renderEqPlayers() {
  const box = $('#eqPlayers');
  box.innerHTML = eqPlayers.map((p, i) => `
    <div class="eq-row">
      <div class="name">P${i + 1}</div>
      <div class="slots" data-group="eqP${p.id}"></div>
      <div class="rng">비었을 때 레인지 <b data-rv="${p.id}">${p.range >= 100 ? '랜덤' : '상위 ' + p.range + '%'}</b>
        <input type="range" min="2" max="100" value="${p.range}" data-r="${p.id}"></div>
      <div class="eq-out" id="eqOut${p.id}"></div>
      <button class="x" data-rm="${p.id}" ${eqPlayers.length <= 2 ? 'disabled' : ''}>×</button>
    </div>`).join('');
  eqPlayers.forEach(p => renderGroup('eqP' + p.id));
  $$('[data-r]', box).forEach(el => el.oninput = () => {
    const p = eqPlayers.find(x => x.id === +el.dataset.r);
    p.range = +el.value;
    $(`[data-rv="${p.id}"]`).textContent = p.range >= 100 ? '랜덤' : '상위 ' + p.range + '%';
  });
  $$('[data-rm]', box).forEach(el => el.onclick = () => {
    if (eqPlayers.length <= 2) return;
    eqPlayers = eqPlayers.filter(x => x.id !== +el.dataset.rm);
    delete slots['eqP' + el.dataset.rm];
    renderEqPlayers();
  });
  $('#eqAdd').disabled = eqPlayers.length >= 10;
}
$('#eqAdd').onclick = addEqPlayer;
$('#eqClear').onclick = () => {
  eqPlayers.forEach(p => delete slots['eqP' + p.id]);
  eqPlayers = []; slots.eqBoard = [null, null, null, null, null];
  addEqPlayer(); addEqPlayer(); renderGroup('eqBoard');
  $('#eqErr').textContent = ''; $('#eqInfo').textContent = '';
};
$('#eqRun').onclick = () => {
  const b = boardCards('eqBoard');
  let err = b.error || '';
  const players = eqPlayers.map(p => {
    const c = slots['eqP' + p.id];
    const k = c.filter(x => x != null).length;
    if (k === 1) err = '플레이어 카드는 2장 모두 입력하거나 모두 비워주세요.';
    return k === 2 ? { cards: c.slice() } : { cards: null, range: p.range };
  });
  $('#eqErr').textContent = err;
  if (err) return;
  $('#eqInfo').textContent = '계산 중...';
  setTimeout(() => {
    const t0 = performance.now();
    const iters = Math.round(Math.min(40000, 120000 / players.length));
    const r = simulate(players, b.cards, iters);
    eqPlayers.forEach((p, i) => {
      $('#eqOut' + p.id).innerHTML = `<div class="pct">${pct(r.eq[i])}</div>
        <div class="bar" style="margin:4px 0"><i style="width:${r.eq[i] * 100}%"></i></div>
        <div class="sub">승 ${pct(r.win[i])} · 무 ${pct(r.tie[i])}</div>`;
    });
    $('#eqInfo').textContent = `시뮬레이션 ${iters.toLocaleString()}회 · ${(performance.now() - t0).toFixed(0)}ms`;
  }, 30);
};

/* ---------- 레인지 차트 ---------- */
const rgN = $('#rgN'), rgPos = $('#rgPos'), rgSpot = $('#rgSpot');
for (let i = 2; i <= 10; i++) rgN.add(new Option(`${i}인`, i));
rgN.value = 9;
fillPositions(rgPos, 9, 'CO');
rgN.onchange = () => { fillPositions(rgPos, +rgN.value); renderMatrix(); };
rgPos.onchange = rgSpot.onchange = renderMatrix;

function renderMatrix() {
  const T = preflopThresholds(rgPos.value, +rgN.value);
  const spot = rgSpot.value;
  let legend, classify;
  if (spot === 'open') {
    legend = rgPos.value === 'BB' ? [['--c:#22332a', 'BB는 오픈 없음 (림프/폴드 시 체크)']] : [['--c:#2fae5c', `레이즈 (상위 ${T.open}%)`], ['--c:#22332a', '폴드']];
    classify = top => top <= T.open ? 'raise' : '';
  } else if (spot === 'vsOpen') {
    legend = [['--c:#e5484d', `3벳 (${T.threeBet}%)`], ['--c:#3d8ef5', `콜 (${T.call}%)`], ['--c:#22332a', '폴드']];
    classify = top => top <= T.threeBet ? 'three' : top <= T.call ? 'call' : '';
  } else {
    legend = [['--c:#e7b94c', '4벳 (JJ+, AK, A5s)'], ['--c:#3d8ef5', `콜 (${T.call3b}%)`], ['--c:#22332a', '폴드']];
    classify = (top, key) => FOURBET_SET.has(key) ? 'allin' : top <= T.call3b ? 'call' : '';
  }
  $('#rgLegend').innerHTML = legend.map(([s, t]) => `<span style="${s}">${t}</span>`).join('');
  let html = '';
  for (let i = 12; i >= 0; i--) for (let j = 12; j >= 0; j--) {
    const key = i === j ? classKey(i, i) : i > j ? classKey(i, j, true) : classKey(j, i, false);
    const c = CLASSES[key];
    html += `<div class="cell ${classify(c.end, key)}" title="${key} · 상위 ${c.end.toFixed(1)}%">${key}</div>`;
  }
  $('#matrix').innerHTML = html;
}

/* ---------- 시작 ---------- */
renderGroup('hero'); renderGroup('board'); renderGroup('eqBoard');
addEqPlayer(); addEqPlayer();
