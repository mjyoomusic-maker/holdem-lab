'use strict';
/* =========================================================
 * 실전 홀덤 랩 - 엔진
 * 카드 표기: 0~51 정수.  rank = c >> 2 (0=2 ... 12=A), suit = c & 3 (♠♥♦♣)
 * ========================================================= */

const RANKS = '23456789TJQKA';
const SUITS = 'shdc';
const SUIT_SYM = ['♠', '♥', '♦', '♣'];
const HAND_NAMES = ['하이카드', '원페어', '투페어', '트리플', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'];

const rankOf = c => c >> 2;
const suitOf = c => c & 3;
const cardText = c => (RANKS[rankOf(c)] === 'T' ? '10' : RANKS[rankOf(c)]) + SUIT_SYM[suitOf(c)];

/* ---------- 족보 평가 (5~7장) ---------- */
// mask: 랭크 비트마스크. 스트레이트 최고 랭크(0~12) 또는 -1
function straightHigh(mask) {
  const m = (mask << 1) | ((mask >> 12) & 1); // A를 로우(비트0)로도 취급
  for (let hi = 13; hi >= 4; hi--) {
    if (((m >> (hi - 4)) & 31) === 31) return hi - 1;
  }
  return -1;
}

function kick(mask, n) {
  let v = 0, cnt = 0;
  for (let r = 12; r >= 0 && cnt < n; r--) {
    if (mask & (1 << r)) { v = (v << 4) | r; cnt++; }
  }
  while (cnt < n) { v <<= 4; cnt++; }
  return v;
}

// 높을수록 강한 정수 점수. (카테고리 << 20) | 키커
function evaluate(cards) {
  const rc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const sm = [0, 0, 0, 0], sc = [0, 0, 0, 0];
  let rm = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i], r = c >> 2, s = c & 3;
    rc[r]++; sm[s] |= 1 << r; sc[s]++; rm |= 1 << r;
  }
  for (let s = 0; s < 4; s++) {
    if (sc[s] >= 5) {
      const sh = straightHigh(sm[s]);
      if (sh >= 0) return (8 << 20) | sh;
      return (5 << 20) | kick(sm[s], 5);
    }
  }
  let quad = -1;
  const trips = [], pairs = [];
  for (let r = 12; r >= 0; r--) {
    if (rc[r] === 4) quad = r;
    else if (rc[r] === 3) trips.push(r);
    else if (rc[r] === 2) pairs.push(r);
  }
  if (quad >= 0) return (7 << 20) | (quad << 4) | kick(rm & ~(1 << quad), 1);
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const p = Math.max(trips.length > 1 ? trips[1] : -1, pairs.length ? pairs[0] : -1);
    return (6 << 20) | (trips[0] << 4) | p;
  }
  const sh = straightHigh(rm);
  if (sh >= 0) return (4 << 20) | sh;
  if (trips.length) return (3 << 20) | (trips[0] << 8) | kick(rm & ~(1 << trips[0]), 2);
  if (pairs.length >= 2) {
    const a = pairs[0], b = pairs[1];
    return (2 << 20) | (a << 8) | (b << 4) | kick(rm & ~(1 << a) & ~(1 << b), 1);
  }
  if (pairs.length) return (1 << 20) | (pairs[0] << 12) | kick(rm & ~(1 << pairs[0]), 3);
  return kick(rm, 5);
}

/* ---------- 프리플랍 핸드 순위 ----------
 * 169개 핸드를 몬테카를로 승률(헤즈업 vs 랜덤 + 4인 멀티웨이 vs 랜덤 평균)로 미리 정렬한 순서 */
const HAND_ORDER = ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AQs", "88", "AJs", "AKo", "ATs", "AQo", "KQs", "KJs", "77", "AJo", "KQo", "A9s", "KTs", "ATo", "QJs", "QTs", "KJo", "A8s", "66", "K9s", "A7s", "JTs", "KTo", "A5s", "A6s", "QJo", "A9o", "A4s", "A8o", "K8s", "Q9s", "QTo", "K7s", "A3s", "55", "J9s", "JTo", "A2s", "A7o", "A5o", "T9s", "K9o", "Q8s", "K6s", "Q9o", "A6o", "K5s", "K4s", "A4o", "J8s", "K8o", "44", "Q6s", "Q7s", "T8s", "98s", "K3s", "J9o", "A3o", "K7o", "T9o", "J7s", "K2s", "A2o", "Q8o", "K6o", "Q5s", "T7s", "97s", "J8o", "Q4s", "33", "87s", "J6s", "Q3s", "K5o", "T8o", "J5s", "K4o", "T6s", "Q2s", "Q7o", "Q6o", "98o", "K3o", "J4s", "96s", "J7o", "J3s", "K2o", "76s", "86s", "22", "Q5o", "T5s", "97o", "T7o", "Q4o", "T3s", "T4s", "J2s", "87o", "95s", "75s", "65s", "85s", "J6o", "Q3o", "J5o", "T6o", "T2s", "Q2o", "94s", "96o", "54s", "J4o", "76o", "J3o", "86o", "93s", "64s", "84s", "74s", "92s", "T5o", "53s", "65o", "T4o", "J2o", "63s", "95o", "83s", "75o", "85o", "73s", "82s", "T3o", "43s", "52s", "T2o", "62s", "84o", "54o", "72s", "74o", "94o", "42s", "64o", "93o", "32s", "53o", "92o", "63o", "83o", "73o", "43o", "82o", "52o", "62o", "72o", "42o", "32o"];

function classKey(hi, lo, suited) {
  return hi === lo ? RANKS[hi] + RANKS[lo] : RANKS[hi] + RANKS[lo] + (suited ? 's' : 'o');
}

const CLASSES = (() => {
  const list = [];
  for (let hi = 12; hi >= 0; hi--) {
    for (let lo = hi; lo >= 0; lo--) {
      if (hi === lo) list.push({ key: classKey(hi, lo), hi, lo, suited: false, pair: true, combos: 6 });
      else {
        list.push({ key: classKey(hi, lo, true), hi, lo, suited: true, pair: false, combos: 4 });
        list.push({ key: classKey(hi, lo, false), hi, lo, suited: false, pair: false, combos: 12 });
      }
    }
  }
  const idx = Object.fromEntries(HAND_ORDER.map((k, i) => [k, i]));
  list.sort((a, b) => idx[a.key] - idx[b.key]);
  let cum = 0;
  list.forEach(c => { c.start = cum / 1326 * 100; cum += c.combos; c.end = cum / 1326 * 100; });
  const map = {};
  list.forEach(c => { map[c.key] = c; });
  return map;
})();

// 클래스의 모든 콤보 (예: 'AKs' → 4개)
function classCombos(key) {
  const hi = RANKS.indexOf(key[0]), lo = RANKS.indexOf(key[1]);
  const out = [];
  for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
    const a = hi * 4 + s1, b = lo * 4 + s2;
    if (hi === lo ? s2 <= s1 : key[2] === 's' ? s1 !== s2 : s1 === s2) continue;
    out.push([a, b]);
  }
  return out;
}

function classOfCards(a, b) {
  const r1 = rankOf(a), r2 = rankOf(b);
  return classKey(Math.max(r1, r2), Math.min(r1, r2), suitOf(a) === suitOf(b));
}

// 두 카드 조합의 "상위 몇 % 시작 지점" 미리 계산
const START_PCT = (() => {
  const t = new Float32Array(52 * 52);
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) {
    if (a !== b) t[a * 52 + b] = CLASSES[classOfCards(a, b)].start;
  }
  return t;
})();
const inTopRange = (a, b, pct) => START_PCT[a * 52 + b] < pct;

/* ---------- 몬테카를로 승률 ---------- */
// players: [{cards:[c,c] | null, range: 상위%(100=랜덤)}], board: 0~5장
function simulate(players, board, iters) {
  const known = [];
  players.forEach(p => { if (p.cards) known.push(...p.cards); });
  known.push(...board);
  const deck = [];
  for (let c = 0; c < 52; c++) if (!known.includes(c)) deck.push(c);

  const np = players.length;
  const eq = new Float64Array(np), win = new Float64Array(np), tie = new Float64Array(np);
  const hands = new Array(np), scores = new Array(np);
  const seven = new Array(7);

  for (let it = 0; it < iters; it++) {
    let n = deck.length;
    const draw = () => {
      const i = (Math.random() * n) | 0;
      const c = deck[i]; deck[i] = deck[n - 1]; deck[n - 1] = c; n--;
      return c;
    };
    for (let p = 0; p < np; p++) {
      const pl = players[p];
      if (pl.cards) { hands[p] = pl.cards; continue; }
      let a, b, t = 0;
      for (;;) {
        a = draw(); b = draw();
        if (pl.range >= 100 || t >= 60 || inTopRange(a, b, pl.range)) break;
        n += 2; t++; // 되돌리기
      }
      hands[p] = [a, b];
    }
    for (let i = 0; i < board.length; i++) seven[2 + i] = board[i];
    for (let i = board.length; i < 5; i++) seven[2 + i] = draw();

    let best = -1, cnt = 0;
    for (let p = 0; p < np; p++) {
      seven[0] = hands[p][0]; seven[1] = hands[p][1];
      const s = evaluate(seven);
      scores[p] = s;
      if (s > best) { best = s; cnt = 1; } else if (s === best) cnt++;
    }
    for (let p = 0; p < np; p++) {
      if (scores[p] === best) {
        eq[p] += 1 / cnt;
        if (cnt === 1) win[p]++; else tie[p]++;
      }
    }
  }
  return {
    eq: Array.from(eq, x => x / iters),
    win: Array.from(win, x => x / iters),
    tie: Array.from(tie, x => x / iters),
  };
}

/* ---------- 드로우 감지 ---------- */
function detectDraws(hero, board) {
  const res = { flush: false, oesd: false, gutshot: false, outs: 0 };
  if (board.length < 3 || board.length >= 5) return res;
  const all = hero.concat(board);
  const sc = [0, 0, 0, 0];
  all.forEach(c => sc[suitOf(c)]++);
  const bsc = [0, 0, 0, 0];
  board.forEach(c => bsc[suitOf(c)]++);
  for (let s = 0; s < 4; s++) {
    if (sc[s] === 4 && bsc[s] < 4 && hero.some(c => suitOf(c) === s)) res.flush = true;
  }
  let mask = 0, bmask = 0;
  all.forEach(c => { mask |= 1 << rankOf(c); });
  board.forEach(c => { bmask |= 1 << rankOf(c); });
  if (straightHigh(mask) < 0) {
    let outRanks = 0;
    for (let r = 0; r < 13; r++) {
      if (mask & (1 << r)) continue;
      if (straightHigh(mask | (1 << r)) >= 0 && straightHigh(bmask | (1 << r)) < 0) outRanks++;
    }
    if (outRanks >= 2) res.oesd = true;
    else if (outRanks === 1) res.gutshot = true;
  }
  res.outs = (res.flush ? 9 : 0) + (res.oesd ? 8 : res.gutshot ? 4 : 0) - (res.flush && (res.oesd || res.gutshot) ? 2 : 0);
  return res;
}

/* ---------- 포지션 / 프리플랍 기준 ---------- */
const POS_10 = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
function positions(n) {
  if (n === 2) return ['BTN', 'BB'];
  return POS_10.slice(10 - n);
}

const OPEN_PCT = { UTG: 9, 'UTG+1': 10, 'UTG+2': 12, MP: 14, LJ: 17, HJ: 21, CO: 28, BTN: 45, SB: 40, BB: 0 };

// 포지션별 프리플랍 기준(상위 %)
function preflopThresholds(pos, n) {
  const open = n === 2 && pos === 'BTN' ? 80 : OPEN_PCT[pos];
  const late = pos === 'BTN' || pos === 'CO';
  return {
    open,
    threeBet: pos === 'BB' || pos === 'SB' || pos === 'BTN' ? 6.5 : 5, // vs 오픈
    call: pos === 'BB' ? (n === 2 ? 45 : 30) : pos === 'BTN' ? 18 : pos === 'CO' ? 13 : pos === 'SB' ? 8 : 9,
    call3b: late ? 7 : 5.5,
  };
}

// 상대의 가장 강한 프리플랍 액션 → 추정 레인지(상위 %)
// 좁은 레인지는 핸드로 직접 지정
const FOURBET_SET = new Set(['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'A5s']); // vs 3벳 (A5s = 블러프)
const JAM_VS_4BET = new Set(['AA', 'KK', 'QQ', 'AKs', 'AKo']);

const ACTION_RANGE = { none: 100, limp: 45, raise: 20, '3bet': 7, '4bet': 3 };

/* ---------- 액션 추천 ---------- */
// st: {game:'cash'|'tour', n, pos, stack, pot, toCall, hero:[c,c], board:[], opp, action}
// E: 상대 레인지 대비 히어로 승률(0~1)
function advise(st, E) {
  const reasons = [];
  const street = ['preflop', null, null, 'flop', 'turn', 'river'][st.board.length];
  const req = st.toCall > 0 ? st.toCall / (st.pot + st.toCall) : 0;
  const evCall = st.toCall > 0 ? E * st.pot - (1 - E) * st.toCall : null;
  const spr = st.pot > 0 ? st.stack / st.pot : Infinity;
  let action, size = '', margin;

  if (street === 'preflop') {
    const cls = CLASSES[classOfCards(st.hero[0], st.hero[1])];
    const top = cls.end;
    const T = preflopThresholds(st.pos, st.n);
    reasons.push(`${cls.key}는 전체 핸드 중 상위 ${top.toFixed(1)}% 입니다.`);
    const isBB = st.pos === 'BB';
    const pushMode = st.game === 'tour' && st.stack <= 12 && (st.action === 'none' || st.action === 'limp');

    if (pushMode) {
      const base = T.open || 25;
      const push = Math.min(100, base * (1 + (12 - st.stack) / 6));
      reasons.push(`토너먼트 숏스택(${st.stack}BB): 레이즈-폴드보다 올인/폴드 전략이 유리한 구간입니다.`);
      reasons.push(`${st.pos} 기준 푸시 레인지 ≈ 상위 ${push.toFixed(0)}%.`);
      if (top <= push) { action = 'allin'; size = `${st.stack}BB`; margin = (push - top) / push; }
      else if (isBB && st.toCall === 0) { action = 'check'; margin = 0.5; }
      else { action = 'fold'; margin = (top - push) / 100; }
    } else if (st.action === 'none') {
      if (isBB) { action = 'check'; margin = 0.5; reasons.push('모두 폴드/콜로 돌아왔다면 BB는 무료로 플랍을 볼 수 있습니다.'); }
      else {
        reasons.push(`${st.pos} 오픈 레인지 ≈ 상위 ${T.open}%.`);
        if (top <= T.open) {
          action = 'raise'; size = st.game === 'cash' ? '2.5BB' : '2.2BB'; margin = (T.open - top) / T.open;
          if (st.pos === 'SB') size = '3BB';
        } else { action = 'fold'; margin = Math.min(1, (top - T.open) / 30); }
      }
    } else if (st.action === 'limp') {
      const pub = st.mode === 'pub';
      const iso = isBB ? (pub ? 15 : 12) : T.open * (pub ? 1.0 : 0.8);
      reasons.push(pub
        ? `펍 림퍼는 레인지가 넓고 약해서, 상위 ${iso.toFixed(0)}%로 크게 아이솔레이트합니다 (콜이 많으니 사이즈 업).`
        : `림퍼 상대로는 오픈보다 타이트하게(≈ 상위 ${iso.toFixed(0)}%) 아이솔레이트 레이즈합니다.`);
      if (top <= iso) { action = 'raise'; size = pub ? `${4 + st.opp}~${5 + st.opp}BB` : `${3 + st.opp}~${4 + st.opp}BB`; margin = (iso - top) / iso; }
      else if (isBB) { action = 'check'; margin = 0.5; }
      else if (cls.pair || (cls.suited && cls.hi - cls.lo <= 2 && top <= 45)) {
        action = 'call'; size = '오버림프'; margin = 0.15;
        reasons.push('포켓페어/수티드 커넥터는 멀티웨이 팟에서 임플라이드 오즈가 좋습니다.');
      } else { action = 'fold'; margin = Math.min(1, (top - iso) / 30); }
    } else if (st.action === 'raise') {
      reasons.push(`오픈 레이즈 상대: 3벳 ≈ 상위 ${T.threeBet}%, 콜 ≈ 상위 ${T.call}%.`);
      if (st.game === 'tour' && st.stack <= 20 && top <= 8) {
        action = 'allin'; size = `${st.stack}BB`; margin = (8 - top) / 8;
        reasons.push('20BB 이하에서는 플랫 콜보다 3벳 올인(리스틸)이 효율적입니다.');
      } else if (top <= T.threeBet) {
        action = 'raise'; size = ['BB', 'SB'].includes(st.pos) ? '오픈의 약 4배 (3벳)' : '오픈의 약 3배 (3벳)'; margin = (T.threeBet - top) / T.threeBet;
      } else if (top <= T.call) {
        action = 'call'; margin = (T.call - top) / T.call;
      } else { action = 'fold'; margin = Math.min(1, (top - T.call) / 30); }
    } else if (st.action === '3bet') {
      const pub = st.mode === 'pub';
      const call3b = pub ? T.call3b * 0.8 : T.call3b;
      reasons.push(pub
        ? `펍의 3벳은 밸류 위주라 블러프 4벳은 빼고, 콜도 상위 ${call3b.toFixed(1)}%로 좁힙니다.`
        : `3벳 상대: 4벳은 JJ+, AK (+A5s 블러프), 콜 ≈ 상위 ${call3b}%.`);
      if (FOURBET_SET.has(cls.key) && !(pub && cls.key === 'A5s')) { action = st.stack <= 40 ? 'allin' : 'raise'; size = st.stack <= 40 ? `${st.stack}BB` : '3벳의 약 2.2배 (4벳)'; margin = cls.key === 'A5s' ? 0.15 : 0.6; }
      else if (top <= call3b) { action = 'call'; margin = (call3b - top) / call3b; }
      else { action = 'fold'; margin = Math.min(1, (top - call3b) / 20); }
    } else if (st.action === 'allin') {
      reasons.push(`상대 올인: 팟 오즈상 필요 승률 ${(req * 100).toFixed(1)}%, 상대 레인지 대비 내 승률 ${(E * 100).toFixed(1)}%.`);
      if (E >= req) { action = 'call'; size = `${st.toCall}BB`; margin = (E - req) * 4; }
      else { action = 'fold'; margin = (req - E) * 4; }
    } else {
      const pub = st.mode === 'pub';
      reasons.push(pub ? '펍에서 4벳 이상은 거의 항상 강한 핸드입니다: QQ+, AKs만 계속합니다.' : '4벳 이상 상대: QQ+, AK 정도만 계속합니다.');
      if (JAM_VS_4BET.has(cls.key) && !(pub && cls.key === 'AKo')) { action = 'allin'; size = `${st.stack}BB`; margin = 0.6; }
      else { action = 'fold'; margin = Math.min(1, top / 10); }
    }

    // 팟 오즈 보정: 레인지 표 기준 폴드라도 승률이 충분하면 콜
    if (action === 'fold' && st.toCall > 0 && E >= req + 0.04 && st.toCall <= st.stack * 0.35) {
      action = 'call'; margin = (E - req) * 2;
      reasons.push(`레인지 표 기준으론 폴드지만, 팟 오즈(필요 승률 ${(req * 100).toFixed(1)}%)보다 추정 승률이 높아 콜이 이득입니다.`);
    }
  } else {
    const made = evaluate(st.hero.concat(st.board)) >> 20;
    const draws = detectDraws(st.hero, st.board);
    reasons.push(`현재 족보: ${HAND_NAMES[made]}.`);
    if (draws.outs) {
      const d = [draws.flush && '플러시 드로우', draws.oesd && '양방 스트레이트 드로우', draws.gutshot && '거셧 드로우'].filter(Boolean).join(' + ');
      reasons.push(`${d} (약 ${draws.outs}아웃).`);
    }
    reasons.push(`상대 ${st.opp}명 레인지 대비 추정 승률 ${(E * 100).toFixed(1)}%.`);

    if (st.toCall > 0) {
      reasons.push(`팟 오즈: ${st.toCall}BB 콜로 ${st.pot}BB 팟 → 필요 승률 ${(req * 100).toFixed(1)}%.`);
      const raiseLine = Math.max(0.65, req + 0.3);
      if (E >= raiseLine) {
        if (spr <= 1.5) { action = 'allin'; size = `${st.stack}BB`; reasons.push(`SPR ${spr.toFixed(1)}로 낮아 바로 올인이 깔끔합니다.`); }
        else { action = 'raise'; size = `베팅의 약 3배 (${(st.toCall * 3).toFixed(1)}BB)`; }
        margin = (E - raiseLine) * 3 + 0.3;
        reasons.push('승률이 높아 밸류를 위해 레이즈합니다.');
      } else if (E >= req) {
        action = 'call'; margin = (E - req) * 3;
      } else if (street !== 'river' && draws.outs >= 8 && E >= req - 0.07 && spr > 3) {
        action = 'call'; margin = 0.1;
        reasons.push('지금 당장은 팟 오즈가 살짝 부족하지만, 스택이 깊어 완성 시 추가 수익(임플라이드 오즈)이 기대됩니다.');
      } else {
        action = 'fold'; margin = Math.min(1, (req - E) * 3);
      }
    } else {
      if (E >= 0.65) {
        action = spr <= 1 ? 'allin' : 'bet';
        size = spr <= 1 ? `${st.stack}BB` : `팟의 66~75% (${(st.pot * 0.7).toFixed(1)}BB)`;
        margin = (E - 0.65) * 3 + 0.3;
        reasons.push('강한 핸드: 상대의 약한 핸드에서 밸류를 뽑습니다.');
      } else if (E >= 0.5 && st.opp === 1) {
        action = 'bet'; size = `팟의 33~50% (${(st.pot * 0.4).toFixed(1)}BB)`; margin = (E - 0.5) * 3;
        reasons.push('근소 우위: 작은 사이즈로 밸류 + 보호(프로텍션) 베팅.');
      } else if (street !== 'river' && draws.outs >= 8 && st.opp <= 2) {
        action = 'bet'; size = `팟의 50% (${(st.pot * 0.5).toFixed(1)}BB)`; margin = 0.2;
        reasons.push('강한 드로우: 상대를 폴드시키거나, 콜 받아도 완성 기회가 있는 세미블러프.');
      } else {
        action = 'check'; margin = E >= 0.5 ? 0.2 : 0.4;
        reasons.push(st.opp > 1 && E >= 0.5 ? '멀티웨이에서는 근소 우위 핸드로 팟을 키우지 않습니다.' : '쇼다운 가치를 지키거나, 무리한 블러프를 피합니다.');
      }
    }
  }

  if (st.toCall > 0) reasons.push(`콜의 즉시 EV ≈ ${evCall >= 0 ? '+' : ''}${evCall.toFixed(2)}BB (이후 스트리트 미반영).`);
  const strength = margin >= 0.5 ? '확실' : margin >= 0.2 ? '보통' : '근소';
  return { action, size, reasons, req, evCall, spr, street, strength };
}

const ACTION_LABEL = { fold: '폴드', check: '체크', call: '콜', bet: '벳', raise: '레이즈', allin: '올인' };

/* =========================================================
 * 프리플랍 승률표 (data/preflop-equity.js 필요) & 내시 푸시/폴드
 * ========================================================= */
const CLASS_IDX = Object.fromEntries(HAND_ORDER.map((k, i) => [k, i]));
const CLASS_W = HAND_ORDER.map(k => CLASSES[k].combos / 1326);
let PF_EQ = null; // Float32Array 169*169, PF_EQ[i*169+j] = i가 j 상대로 이길 확률
function pfEq() {
  if (PF_EQ) return PF_EQ;
  if (typeof PF_EQ_B64 === 'undefined') return null;
  const bin = typeof atob === 'function' ? atob(PF_EQ_B64) : Buffer.from(PF_EQ_B64, 'base64').toString('binary');
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const tri = new Uint16Array(u8.buffer);
  const N = 169;
  PF_EQ = new Float32Array(N * N);
  let k = 0;
  for (let i = 0; i < N; i++) for (let j = i; j < N; j++) {
    const e = tri[k++] / 65535;
    PF_EQ[i * N + j] = e; PF_EQ[j * N + i] = 1 - e;
  }
  return PF_EQ;
}

// 각 핸드 클래스의 레인지(가중치 배열 R) 상대 승률
function eqVsRange(R) {
  const T = pfEq(), N = 169, out = new Float64Array(N);
  let tot = 0;
  for (let k = 0; k < N; k++) tot += CLASS_W[k] * R[k];
  if (tot <= 0) return out.fill(0.5);
  for (let h = 0; h < N; h++) {
    let s = 0;
    for (let k = 0; k < N; k++) s += CLASS_W[k] * R[k] * T[h * N + k];
    out[h] = s / tot;
  }
  return out;
}
const rangePct = R => R.reduce((s, r, k) => s + r * CLASS_W[k], 0) * 100;

const postedBlind = (pos, n) => pos === 'SB' || (n === 2 && pos === 'BTN') ? 0.5 : pos === 'BB' ? 1 : 0;

/* ---------- ICM (Malmuth-Harville) ----------
 * stacks: 모든 남은 플레이어 칩. payouts: 순위별 상금 비율(합 1). 반환: 각자의 상금 기대 비율 */
function icmEquity(stacks, payouts) {
  const M = stacks.length;
  const alive = [];
  for (let k = 0; k < M; k++) if (stacks[k] > 1e-9) alive.push(k);
  const A = alive.length, K = Math.min(payouts.length, A);
  const eq = new Float64Array(M);
  // 이번 핸드에서 탈락한 플레이어 → 남은 인원 다음 순위 상금
  for (let k = 0; k < M; k++) if (stacks[k] <= 1e-9 && A < payouts.length) eq[k] = payouts[A];
  let perms = 1;
  for (let i = 0; i < K; i++) perms *= A - i;
  const st = alive.map(k => stacks[k]);
  const total = st.reduce((x, y) => x + y, 0);
  if (perms <= 3e5) { // 정확 계산
    const used = new Uint8Array(A);
    const rec = (place, prob, rem) => {
      for (let i = 0; i < A; i++) {
        if (used[i]) continue;
        const p = prob * st[i] / rem;
        eq[alive[i]] += p * payouts[place];
        if (place + 1 < K) { used[i] = 1; rec(place + 1, p, rem - st[i]); used[i] = 0; }
      }
    };
    rec(0, 1, total);
  } else { // 몬테카를로 근사 (Harville 순서 샘플링)
    const S = 20000, used = new Uint8Array(A);
    for (let s = 0; s < S; s++) {
      used.fill(0);
      let rem = total;
      for (let place = 0; place < K; place++) {
        let r = Math.random() * rem, pick = -1;
        for (let i = 0; i < A; i++) { if (used[i]) continue; r -= st[i]; pick = i; if (r <= 0) break; }
        used[pick] = 1; rem -= st[pick];
        eq[alive[pick]] += payouts[place] / S;
      }
    }
  }
  return eq;
}

// "50,30,20" → [0.5,0.3,0.2]
function parsePayouts(text) {
  const v = String(text).split(/[,\s/]+/).map(Number).filter(x => x > 0);
  const sum = v.reduce((a, b) => a + b, 0);
  return sum > 0 ? v.map(x => x / sum) : null;
}

/* 푸시/폴드 균형 (오버콜 없음 가정)
 * stacks: positions(n) 순서의 테이블 스택(BB, 블라인드 포함 총 스택)
 * icm: null(칩 EV) 또는 { payouts, others:[테이블 밖 스택] }
 * fixedCallPcts: 콜러 레인지를 고정(펍 가정)하고 푸셔 EV만 계산 */
function solvePushFold({ n, pusherPos, stacks, ante = 0, icm = null, iters = 400, fixedCallPcts = null }) {
  const pos = positions(n);
  const i = pos.indexOf(pusherPos);
  const callerIdx = pos.map((_, k) => k).slice(i + 1);
  const callers = callerIdx.map(k => pos[k]);
  const bbIdx = pos.indexOf('BB');
  const posted = pos.map(p => postedBlind(p, n));
  const base = stacks.map((s, k) => s - (k === bbIdx ? ante : 0)); // 앤티 납부 후 (블라인드는 팟에 있지만 아직 스택에 포함)
  const others = icm ? icm.others : [];
  const util = arr => icm ? icmEquity(arr.concat(others), icm.payouts) : arr;

  // 시나리오별 최종 스택
  const after = fn => base.map((s, k) => fn(s, k));
  const foldOut = after((s, k) => k === i ? s - posted[k] : k === bbIdx ? s + (posted.reduce((a, b) => a + b, 0) - posted[k]) + ante : s - posted[k]);
  const stealOut = after((s, k) => k === i ? s + (posted.reduce((a, b) => a + b, 0) - posted[k]) + ante : s - posted[k]);
  const duel = (j, iWins) => {
    const E = Math.min(base[i], base[j]);
    const dead = posted.reduce((a, b, k) => a + (k === i || k === j ? 0 : b), 0) + ante;
    return after((s, k) => {
      if (k === i) return iWins ? s + E + dead : s - E;
      if (k === j) return iWins ? s - E : s + E + dead;
      return s - posted[k];
    });
  };
  const U = { fold: util(foldOut), steal: util(stealOut) };
  const duels = callerIdx.map(j => ({ win: util(duel(j, true)), lose: util(duel(j, false)) }));

  const N = 169;
  const push = new Float64Array(N).map((_, h) => CLASSES[HAND_ORDER[h]].end <= 30 ? 1 : 0);
  const call = callerIdx.map((_, c) => fixedCallPcts
    ? Float64Array.from(HAND_ORDER, k => CLASSES[k].end <= fixedCallPcts[c] ? 1 : 0)
    : new Float64Array(N).map((_, h) => CLASSES[HAND_ORDER[h]].end <= 15 ? 1 : 0));

  const pusherEV = () => {
    const ev = new Float64Array(N);
    let pReach = 1;
    callerIdx.forEach((j, c) => {
      const pc = rangePct(call[c]) / 100, eqv = eqVsRange(call[c]);
      const w = duels[c].win[i], l = duels[c].lose[i];
      for (let h = 0; h < N; h++) ev[h] += pReach * pc * (eqv[h] * w + (1 - eqv[h]) * l);
      pReach *= 1 - pc;
    });
    for (let h = 0; h < N; h++) ev[h] += pReach * U.steal[i];
    return ev;
  };

  let evPush = pusherEV();
  const T = fixedCallPcts ? 0 : iters;
  for (let t = 1; t <= T; t++) {
    const lr = 1 / (t + 1);
    const eqVsPush = eqVsRange(push);
    callerIdx.forEach((j, c) => {
      const w = duels[c].lose[j], l = duels[c].win[j], f = U.steal[j]; // 콜러 입장: 푸셔가 지면 내가 이김
      for (let h = 0; h < N; h++) {
        const br = eqVsPush[h] * w + (1 - eqVsPush[h]) * l > f ? 1 : 0;
        call[c][h] += (br - call[c][h]) * lr;
      }
    });
    evPush = pusherEV();
    for (let h = 0; h < N; h++) {
      const br = evPush[h] > U.fold[i] ? 1 : 0;
      push[h] += (br - push[h]) * lr;
    }
  }
  if (!fixedCallPcts) evPush = pusherEV();
  const scale = icm ? 100 : 1; // ICM: 상금 풀 %
  return {
    push, call, callers, icm: !!icm,
    pushPct: rangePct(push),
    callPct: call.map(rangePct),
    evPushMinusFold: h => (evPush[h] - U.fold[i]) * scale,
    evCallMinusFold: (c, h) => {
      const e = eqVsRange(push)[h];
      const j = callerIdx[c];
      return (e * duels[c].lose[j] + (1 - e) * duels[c].win[j] - U.steal[j]) * scale;
    },
    // 콜러가 콜할 때 필요한 승률 (ICM이면 리스크 프리미엄 반영)
    callReqEq: c => {
      const j = callerIdx[c], w = duels[c].lose[j], l = duels[c].win[j], f = U.steal[j];
      return (f - l) / (w - l);
    },
    pushReqEqVsCaller: c => {
      const w = duels[c].win[i], l = duels[c].lose[i];
      return (U.steal[i] - l) / (w - l); // 참고용
    },
    heroEquityNow: icm ? icmEquity(base.concat(others), icm.payouts) : null,
  };
}

/* ---------- 레인지 → 콤보 목록 ---------- */
// pct: 상위 %. 경계 클래스는 부분 가중치. dead: 제외할 카드
function rangeCombos(pct, dead) {
  const deadSet = new Set(dead);
  const out = [];
  for (const key of HAND_ORDER) {
    const c = CLASSES[key];
    let w = c.end <= pct ? 1 : c.start >= pct ? 0 : (pct - c.start) / (c.end - c.start);
    if (w <= 0) continue;
    for (const [a, b] of classCombos(key)) {
      if (deadSet.has(a) || deadSet.has(b)) continue;
      out.push({ a, b, w });
    }
  }
  return out;
}

// 포스트플랍 액션 순서 (먼저 액션하는 쪽 = OOP)
const POSTFLOP_ORDER = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN'];
function isOOP(heroPos, villPos, n) {
  if (n === 2) return heroPos === 'BB';
  return POSTFLOP_ORDER.indexOf(heroPos) < POSTFLOP_ORDER.indexOf(villPos);
}

/* ---------- 펍 / GTO 레인지 프로필 ---------- */
// 상대의 프리플랍 액션 → 레인지(상위 %)
const RANGE_PROFILE = {
  gto: { none: 100, limp: 35, raise: 20, '3bet': 7, '4bet': 3, allin: 15 },
  pub: { none: 100, limp: 55, raise: 28, '3bet': 6, '4bet': 2.5, allin: 22 }, // 펍: 림프·콜 넓고, 3벳 이상은 밸류 위주
  tight: { none: 100, limp: 30, raise: 14, '3bet': 4, '4bet': 2, allin: 10 },  // 타이트: 좋은 핸드만
  aggro: { none: 100, limp: 60, raise: 38, '3bet': 14, '4bet': 7, allin: 40 }, // 공격적: 넓게 레이즈·올인
};
RANGE_PROFILE.station = RANGE_PROFILE.pub;

// 상대 성향 (테이블 모드)
const OPP_TYPES = {
  station: { name: '콜링 스테이션', icon: '🐟', short: '잘 안 접음', mode: 'pub',
    tip: '잘 안 접는 상대예요. 블러프는 손해, 강한 핸드는 크게 베팅해서 돈을 받아내세요.' },
  tight: { name: '타이트', icon: '🪨', short: '좋은 핸드만', mode: 'pub',
    tip: '좋은 핸드만 플레이하는 상대예요. 베팅하면 정말 강하니 조심하고, 약해 보이면 블러프가 잘 통해요.' },
  aggro: { name: '공격적', icon: '🔥', short: '베팅·블러프 많음', mode: 'pub',
    tip: '베팅과 블러프가 많은 상대예요. 중간 핸드로도 콜을 넓게 하고, 먼저 블러프하지는 마세요.' },
  gto: { name: '모름 (밸런스)', icon: '❔', short: '정보 없음', mode: 'gto',
    tip: '상대 정보가 없어서 균형 잡힌(GTO) 전략으로 계산했어요.' },
};

// 히어로 자신의 프리플랍 레인지(밸런스 계산용) 추정
function heroRangePct(pos, n, villAction) {
  const T = preflopThresholds(pos, n);
  if (villAction === 'raise') return pos === 'BB' ? T.call : T.call;
  if (villAction === '3bet') return T.call3b;
  if (villAction === '4bet') return 2.5;
  if (villAction === 'limp') return pos === 'BB' ? 100 : T.open;
  return pos === 'BB' ? 100 : T.open || 40;
}
