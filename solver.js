'use strict';
/* =========================================================
 * 실전 홀덤 랩 - 포스트플랍 헤즈업 CFR 솔버 (Web Worker)
 *
 *  - 알고리즘: 벡터형 CFR+ (선형 평균 전략)
 *  - 리버 시작: 정확한 풀 트리
 *  - 턴 시작:   리버 카드를 매 반복 샘플링, 리버 정보집합은 카드별로 정확히 구분
 *  - 플랍 시작: 턴/리버 카드를 매 반복 샘플링, 턴·리버 정보집합은 핸드 강도 버킷으로 추상화
 *  - 펍 모드:   상대 전략을 "펍 플레이어 성향"으로 고정(노드 락) → 내 최선 대응(익스플로잇) 계산
 *
 *  좌석: 0 = OOP(먼저 액션), 1 = IP
 * ========================================================= */
importScripts('engine.js');

const BUCKETS = 40;

let G = null; // 현재 풀이 상태

self.onmessage = e => {
  const m = e.data;
  if (m.type === 'solve') {
    try { solve(m.cfg); } catch (err) { postMessage({ type: 'error', message: String(err && err.stack || err) }); }
  }
};

/* ---------- 설정 ---------- */
function sizesFor(root, street) {
  if (root === 5) return { bet: [0.33, 0.75], cap: 3, raiseAllinOnly: false };
  if (root === 4) return street === 4 ? { bet: [0.33, 0.75], cap: 2, raiseAllinOnly: false } : { bet: [0.5, 1.0], cap: 2, raiseAllinOnly: false };
  return street === 3 ? { bet: [0.33, 0.75], cap: 2, raiseAllinOnly: false } : { bet: [0.66], cap: 2, raiseAllinOnly: true };
}

/* ---------- 트리 ---------- */
function buildTree(cfg) {
  const { P0, stack, rootStreet, forced } = cfg;
  const nodes = [];
  const fmt = x => (Math.round(x * 10) / 10).toString();

  function endStreet(street, c) {
    if (street === 5) return { t: 'S', c: c.slice() };
    const allIn = c[0] >= stack - 1e-9 || c[1] >= stack - 1e-9;
    return { t: 'C', street: street + 1, child: allIn ? endStreet(street + 1, c) : actionNode(street + 1, c, [0, 0], 0, 0) };
  }

  function actionNode(street, c, s, p, bets) {
    const q = 1 - p;
    const potNow = P0 + c[0] + c[1];
    const facing = s[q] - s[p];
    const left = stack - c[p];
    const cfgS = sizesFor(rootStreet, street);
    const node = { t: 'P', pl: p, street, acts: [], ch: [], facing, potNow, bets, c: c.slice(), id: nodes.length };
    nodes.push(node);

    const add = (label, kind, to) => node.acts.push({ label, kind, to });
    const isForced = forced && street === rootStreet && p === forced.seat && bets === 0 && facing === 0;

    if (facing === 0) {
      add('체크', 'x');
      if (isForced) {
        const amt = Math.min(forced.amount, left);
        add(amt >= left - 1e-9 ? `올인 ${fmt(amt)}BB` : `벳 ${fmt(amt)}BB`, amt >= left - 1e-9 ? 'a' : 'b', s[p] + amt);
      } else if (left > 0) {
        const amts = [];
        for (const f of cfgS.bet) {
          let a = f * potNow;
          if (a >= left * 0.67) a = left;
          if (!amts.some(x => Math.abs(x - a) < 1e-6)) amts.push(a);
        }
        if (left <= potNow * 2.5 && !amts.some(x => Math.abs(x - left) < 1e-6)) amts.push(left);
        for (const a of amts) {
          const pctTxt = Math.round(a / potNow * 100);
          add(a >= left - 1e-9 ? `올인 ${fmt(a)}BB` : `벳 ${fmt(a)}BB (${pctTxt}%)`, a >= left - 1e-9 ? 'a' : 'b', s[p] + a);
        }
      }
    } else {
      add('폴드', 'f');
      add(`콜 ${fmt(Math.min(facing, left))}BB`, 'c');
      if (bets < cfgS.cap && left > facing + 1e-9) {
        const tos = [];
        if (!cfgS.raiseAllinOnly) {
          let to = s[q] + 0.6 * (potNow + facing);
          if (to - s[p] >= left * 0.67) to = s[p] + left;
          tos.push(to);
        }
        const allTo = s[p] + left;
        if ((cfgS.raiseAllinOnly || left <= (potNow + facing) * 4) && !tos.some(x => Math.abs(x - allTo) < 1e-6)) tos.push(allTo);
        for (const to of tos) {
          const isAll = Math.abs(to - allTo) < 1e-6;
          add(isAll ? `올인 ${fmt(left)}BB` : `레이즈 ${fmt(to)}BB`, isAll ? 'a' : 'r', to);
        }
      }
    }

    for (const a of node.acts) {
      if (a.kind === 'f') node.ch.push({ t: 'F', folder: p, c: c.slice() });
      else if (a.kind === 'x') node.ch.push(p === 1 ? endStreet(street, c) : actionNode(street, c, s, 1, bets));
      else if (a.kind === 'c') {
        const c2 = c.slice(); c2[p] += facing;
        node.ch.push(endStreet(street, c2));
      } else {
        const c2 = c.slice(), s2 = s.slice();
        c2[p] += a.to - s[p]; s2[p] = a.to;
        node.ch.push(actionNode(street, c2, s2, q, bets + 1));
      }
    }
    return node;
  }

  const root = actionNode(rootStreet, [0, 0], [0, 0], 0, 0);
  return { root, nodes };
}

/* ---------- 런아웃 정보 (랭크/정렬/핸드강도) ---------- */
function runoutInfo(extra) {
  const key = extra.length ? extra.join(',') : 'root';
  let info = G.riverCache.get(key);
  if (info) return info;
  const board = G.board.concat(extra);
  const dead = new Set(board);
  info = { rank: [], ord: [], hs: [] };
  const seven = new Array(7);
  for (let i = 0; i < 5; i++) seven[2 + i] = board[i];
  for (let p = 0; p < 2; p++) {
    const n = G.n[p], rank = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const a = G.A[p][i], b = G.B[p][i];
      if (dead.has(a) || dead.has(b)) { rank[i] = -1; continue; }
      seven[0] = a; seven[1] = b;
      rank[i] = evaluate(seven);
    }
    const ord = Int32Array.from({ length: n }, (_, i) => i).sort((x, y) => rank[x] - rank[y]);
    info.rank.push(rank); info.ord.push(ord);
  }
  for (let p = 0; p < 2; p++) {
    const q = 1 - p;
    const reachO = Float64Array.from(G.W[q], (w, o) => info.rank[q][o] < 0 ? 0 : w);
    const { win, lose } = sweep(p, info.rank[p], info.ord[p], info.rank[q], info.ord[q], reachO);
    const tot = blockedTotals(p, reachO);
    const hs = new Float32Array(G.n[p]);
    for (let i = 0; i < G.n[p]; i++) {
      if (info.rank[p][i] < 0 || tot[i] <= 0) { hs[i] = -1; continue; }
      const tie = tot[i] - win[i] - lose[i];
      hs[i] = (win[i] + tie / 2) / tot[i];
    }
    info.hs.push(hs);
  }
  G.riverCache.set(key, info);
  return info;
}

// 턴 카드 t가 깔린 상태의 핸드 강도 = 모든 리버 평균
function turnInfo(t) {
  let info = G.turnCache.get(t);
  if (info) return info;
  const hs = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  const cnt = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  for (let r = 0; r < 52; r++) {
    if (r === t || G.boardSet.has(r)) continue;
    const ri = runoutInfo([t, r]);
    for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) {
      if (ri.hs[p][i] >= 0) { hs[p][i] += ri.hs[p][i]; cnt[p][i]++; }
    }
  }
  for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) hs[p][i] = cnt[p][i] ? hs[p][i] / cnt[p][i] : -1;
  info = { hs };
  G.turnCache.set(t, info);
  return info;
}

// 플랍 핸드 강도 (샘플링 근사)
function flopStrength(samples) {
  const hs = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  const cnt = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  for (let k = 0; k < samples; k++) {
    const [t, r] = sampleRunout();
    const ri = runoutInfo([t, r]);
    for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) {
      if (ri.hs[p][i] >= 0) { hs[p][i] += ri.hs[p][i]; cnt[p][i]++; }
    }
  }
  for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) hs[p][i] = cnt[p][i] ? hs[p][i] / cnt[p][i] : 0.5;
  return hs;
}

function sampleRunout() {
  const d = G.deck;
  const i = (Math.random() * d.length) | 0;
  let j = (Math.random() * (d.length - 1)) | 0;
  if (j >= i) j++;
  return [d[i], d[j]];
}

/* ---------- 쇼다운 스윕 (카드 제거 반영) ---------- */
function sweep(p, rankT, ordT, rankO, ordO, reachO) {
  const q = 1 - p, nT = rankT.length, nO = rankO.length;
  const AT = G.A[p], BT = G.B[p], AO = G.A[q], BO = G.B[q];
  const win = new Float64Array(nT), lose = new Float64Array(nT);
  const card = new Float64Array(52);
  let sum = 0, j = 0;
  for (let k = 0; k < nT; k++) {
    const i = ordT[k], r = rankT[i];
    while (j < nO && rankO[ordO[j]] < r) {
      const o = ordO[j], x = reachO[o];
      if (x) { sum += x; card[AO[o]] += x; card[BO[o]] += x; }
      j++;
    }
    win[i] = sum - card[AT[i]] - card[BT[i]];
  }
  card.fill(0); sum = 0; j = nO - 1;
  for (let k = nT - 1; k >= 0; k--) {
    const i = ordT[k], r = rankT[i];
    while (j >= 0 && rankO[ordO[j]] > r) {
      const o = ordO[j], x = reachO[o];
      if (x) { sum += x; card[AO[o]] += x; card[BO[o]] += x; }
      j--;
    }
    lose[i] = sum - card[AT[i]] - card[BT[i]];
  }
  return { win, lose };
}

// 내 콤보와 겹치지 않는 상대 레인지 총합
function blockedTotals(p, reachO) {
  const q = 1 - p;
  const card = new Float64Array(52);
  let tot = 0;
  for (let o = 0; o < G.n[q]; o++) {
    const x = reachO[o];
    if (x) { tot += x; card[G.A[q][o]] += x; card[G.B[q][o]] += x; }
  }
  const out = new Float64Array(G.n[p]);
  for (let i = 0; i < G.n[p]; i++) {
    const s = G.same[p][i];
    out[i] = tot - card[G.A[p][i]] - card[G.B[p][i]] + (s >= 0 ? reachO[s] : 0);
  }
  return out;
}

/* ---------- 정보집합 저장소 ---------- */
function store(node, ctx) {
  const key = node.keyed ? ctx.river : 0;
  let st = node.store.get(key);
  if (!st) {
    const size = node.slots * node.acts.length;
    st = { R: new Float64Array(size), S: new Float64Array(size) };
    node.store.set(key, st);
  }
  return st;
}

function slotMap(node, ctx) {
  if (!node.bucketed) return null;
  return node.street === 4 ? ctx.bucketT[node.pl] : ctx.bucketR[node.pl];
}

// 콤보별 전략 (n × nA)
function strategy(node, ctx, useAvg) {
  const p = node.pl, n = G.n[p], nA = node.acts.length;
  if (G.locked === p) return pubProfile(node, ctx);
  const st = store(node, ctx);
  const src = useAvg ? st.S : st.R;
  const slotStrat = new Float64Array(node.slots * nA);
  for (let s = 0; s < node.slots; s++) {
    let sum = 0;
    for (let a = 0; a < nA; a++) { const v = src[s * nA + a]; if (v > 0) sum += v; }
    for (let a = 0; a < nA; a++) {
      const v = src[s * nA + a];
      slotStrat[s * nA + a] = sum > 0 ? (v > 0 ? v / sum : 0) : 1 / nA;
    }
  }
  const map = slotMap(node, ctx);
  if (!map) return slotStrat;
  const out = new Float64Array(n * nA);
  for (let i = 0; i < n; i++) {
    const s = map[i];
    if (s < 0) continue;
    for (let a = 0; a < nA; a++) out[i * nA + a] = slotStrat[s * nA + a];
  }
  return out;
}

/* ---------- 펍 플레이어 성향 (노드 락) ----------
 * 콜 많이 함(스테이션), 블러프 적음, 강한 핸드만 레이즈 */
function strengthAt(node, ctx) {
  if (node.street === G.rootStreet) return G.rootHS[node.pl];
  if (node.street === 4) return turnInfo(ctx.turn).hs[node.pl];
  return runoutInfo(G.rootStreet === 5 ? [] : G.rootStreet === 4 ? [ctx.river] : [ctx.turn, ctx.river]).hs[node.pl];
}

// 핸드 강도를 "내 레인지 안에서 몇 % 위치인지"로 변환 (0 = 가장 약함, 1 = 가장 강함)
const PCT_CACHE = new WeakMap();
function rangePercentile(hs, p) {
  let pr = PCT_CACHE.get(hs);
  if (pr) return pr;
  const n = G.n[p], W = G.W[p];
  const ord = Array.from({ length: n }, (_, i) => i).filter(i => hs[i] >= 0).sort((x, y) => hs[x] - hs[y]);
  let tot = 0;
  for (const i of ord) tot += W[i] || 1e-6;
  pr = new Float32Array(n).fill(-1);
  let cum = 0;
  for (const i of ord) { const w = W[i] || 1e-6; pr[i] = (cum + w / 2) / tot; cum += w; }
  PCT_CACHE.set(hs, pr);
  return pr;
}

/* 펍 플레이어 프로필
 *  - 베팅을 맞으면: GTO보다 훨씬 덜 폴드 (GTO 폴드 비율의 55%만 폴드) → 블러프가 잘 안 통함
 *  - 레이즈는 레인지 상위 4%(넛츠급)만
 *  - 먼저 베팅: 상위 25%만 밸류 베팅, 블러프는 거의 안 함 (하위 10%에서 20%) */
/* 상대 성향 프로필
 *  fold:   GTO 폴드 비율 대비 배수 (1보다 작으면 덜 접음)
 *  value:  먼저 베팅하는 강도 기준 (레인지 상위 %), big: 큰 사이즈로 베팅하는 기준
 *  bluffZone/bluffFreq: 하위 몇 %에서 얼마나 자주 블러프하는지
 *  raise:  베팅을 맞고 레이즈하는 강도 기준, bluffRaise: 하위 몇 %로 블러프 레이즈 */
const PROFILES = {
  station: { fold: 0.55, value: 0.75, big: 0.90, bluffZone: 0.10, bluffFreq: 0.20, raise: 0.96, bluffRaise: 0 },
  tight:   { fold: 1.30, value: 0.82, big: 0.92, bluffZone: 0.05, bluffFreq: 0.10, raise: 0.97, bluffRaise: 0 },
  aggro:   { fold: 0.80, value: 0.60, big: 0.80, bluffZone: 0.30, bluffFreq: 0.60, raise: 0.88, bluffRaise: 0.06 },
};

function pubProfile(node, ctx) {
  const P = G.prof;
  const p = node.pl, n = G.n[p], nA = node.acts.length;
  const pr = rangePercentile(strengthAt(node, ctx), p);
  const out = new Float64Array(n * nA);
  const idx = k => node.acts.findIndex(a => a.kind === k);
  const betIdx = node.acts.map((a, i) => (a.kind === 'b' || a.kind === 'a' || a.kind === 'r') ? i : -1).filter(i => i >= 0);
  const potBefore = node.potNow - node.facing;
  const gtoFold = node.facing > 0 ? node.facing / (potBefore + node.facing) : 0; // MDF 기준 폴드 비율
  const ratio = node.facing / Math.max(potBefore, 1e-9); // 팟 대비 베팅 크기
  const mult = P.fold + 0.35 * Math.max(0, ratio - 1); // 팟보다 큰 베팅엔 콜이 급격히 줄어듦
  const foldPct = Math.min(0.9, gtoFold * mult + (node.bets >= 2 ? 0.25 : 0));
  for (let i = 0; i < n; i++) {
    const h = pr[i];
    const o = i * nA;
    if (h < 0) continue;
    if (node.facing === 0) {
      const x = idx('x');
      if (!betIdx.length) { out[o + x] = 1; continue; }
      const small = betIdx[0], big = betIdx[betIdx.length > 1 ? 1 : 0];
      if (h >= P.big) out[o + big] = 1;
      else if (h >= P.value) { out[o + small] = 0.7; out[o + x] = 0.3; }
      else if (h < P.bluffZone) { out[o + small] = P.bluffFreq; out[o + x] = 1 - P.bluffFreq; }
      else out[o + x] = 1;
    } else {
      const f = idx('f'), c = idx('c');
      if ((h >= P.raise || h < P.bluffRaise) && betIdx.length) out[o + betIdx[0]] = 1;
      else if (h >= foldPct) out[o + c] = 1;
      else out[o + f] = 1;
    }
  }
  return out;
}

/* ---------- CFR 순회 ---------- */
function cfr(node, p, reachP, reachO, ctx, it, train) {
  const q = 1 - p;
  const nP = G.n[p];
  if (node.t === 'P' || node.t === 'C') { // 상대가 도달하지 않는 서브트리는 생략
    let any = false;
    for (let o = 0; o < reachO.length; o++) if (reachO[o]) { any = true; break; }
    if (!any) return new Float64Array(nP);
  }
  switch (node.t) {
    case 'F': {
      const payoff = node.folder === p ? -node.c[p] : G.P0 + node.c[q];
      const tot = blockedTotals(p, reachO);
      for (let i = 0; i < nP; i++) tot[i] *= payoff;
      return tot;
    }
    case 'S': {
      const info = ctx.info;
      const { win, lose } = sweep(p, info.rank[p], info.ord[p], info.rank[q], info.ord[q], reachO);
      const tot = blockedTotals(p, reachO);
      const c = node.c[p], out = new Float64Array(nP);
      for (let i = 0; i < nP; i++) {
        if (info.rank[p][i] < 0) continue;
        const tie = tot[i] - win[i] - lose[i];
        out[i] = win[i] * (G.P0 + c) - lose[i] * c + tie * G.P0 / 2;
      }
      return out;
    }
    case 'C': {
      // 샘플된 턴/리버 카드 사용 (Public Chance Sampling)
      const card = node.street === 4 ? ctx.turn : ctx.river;
      const rp = mask(reachP, p, card), ro = mask(reachO, q, card);
      const ctx2 = node.street === 4
        ? Object.assign({}, ctx, { bucketT: ctx.bucketsTurn })
        : Object.assign({}, ctx, { info: ctx.infoRiver, bucketR: ctx.bucketsRiver });
      const v = cfr(node.child, p, rp, ro, ctx2, it, train);
      for (const i of G.has[p][card]) v[i] = 0;
      return v;
    }
    case 'P': {
      const nA = node.acts.length, pl = node.pl;
      const strat = strategy(node, ctx, !train);
      if (pl === p) {
        const v = new Float64Array(nP);
        const va = [];
        for (let a = 0; a < nA; a++) {
          const rp = new Float64Array(nP);
          let any = false;
          for (let i = 0; i < nP; i++) { rp[i] = reachP[i] * strat[i * nA + a]; if (rp[i]) any = true; }
          // 내 도달확률이 0이어도 반사실적 가치는 필요하므로 그대로 순회
          const vA = cfr(node.ch[a], p, rp, reachO, ctx, it, train);
          va.push(vA);
          for (let i = 0; i < nP; i++) v[i] += strat[i * nA + a] * vA[i];
        }
        if (train && G.locked !== p) {
          const st = store(node, ctx);
          const map = slotMap(node, ctx);
          for (let i = 0; i < nP; i++) {
            const s = map ? map[i] : i;
            if (s < 0) continue;
            for (let a = 0; a < nA; a++) {
              st.R[s * nA + a] += va[a][i] - v[i];
              st.S[s * nA + a] += it * reachP[i] * strat[i * nA + a];
            }
          }
          for (let k = 0; k < st.R.length; k++) if (st.R[k] < 0) st.R[k] = 0; // CFR+
        }
        if (!train && node === G.heroNode) G.rec.push({ va, reachP: reachP.slice(), reachO: reachO.slice(), strat });
        return v;
      } else {
        const v = new Float64Array(nP);
        for (let a = 0; a < nA; a++) {
          const ro = new Float64Array(G.n[q]);
          let any = false;
          for (let o = 0; o < G.n[q]; o++) { ro[o] = reachO[o] * strat[o * nA + a]; if (ro[o]) any = true; }
          if (!any && node !== G.heroPath[node.id]) continue;
          const vA = cfr(node.ch[a], p, reachP, ro, ctx, it, train);
          for (let i = 0; i < nP; i++) v[i] += vA[i];
        }
        return v;
      }
    }
  }
}

function mask(reach, p, card) {
  const out = reach.slice();
  for (const i of G.has[p][card]) out[i] = 0;
  return out;
}

function makeCtx() {
  if (G.rootStreet === 5) return { info: runoutInfo([]) };
  if (G.rootStreet === 4) {
    const r = G.deck[(Math.random() * G.deck.length) | 0];
    return { turn: G.board[3], river: r, infoRiver: runoutInfo([r]) };
  }
  const [t, r] = sampleRunout();
  const ti = turnInfo(t), ri = runoutInfo([t, r]);
  const toB = hs => Int16Array.from(hs, h => h < 0 ? -1 : Math.min(BUCKETS - 1, Math.floor(h * BUCKETS)));
  return {
    turn: t, river: r, infoRiver: ri,
    bucketsTurn: [toB(ti.hs[0]), toB(ti.hs[1])],
    bucketsRiver: [toB(ri.hs[0]), toB(ri.hs[1])],
  };
}

/* ---------- 메인 ---------- */
function solve(cfg) {
  const board = cfg.board;
  G = {
    board, boardSet: new Set(board), rootStreet: board.length,
    P0: cfg.P0, stack: cfg.stack,
    riverCache: new Map(), turnCache: new Map(),
    locked: cfg.mode === 'pub' ? 1 - cfg.heroSeat : -1,
    prof: PROFILES[cfg.profile] || PROFILES.station,
  };
  G.deck = [];
  for (let c = 0; c < 52; c++) if (!G.boardSet.has(c)) G.deck.push(c);

  // 레인지
  G.A = []; G.B = []; G.W = []; G.n = [];
  for (let p = 0; p < 2; p++) {
    const list = cfg.ranges[p].slice();
    if (p === cfg.heroSeat) {
      const [ha, hb] = cfg.heroCombo;
      let hi = list.findIndex(c => (c.a === ha && c.b === hb) || (c.a === hb && c.b === ha));
      if (hi < 0) { list.push({ a: ha, b: hb, w: 0.02 }); }
    }
    G.A.push(Int8Array.from(list, c => c.a));
    G.B.push(Int8Array.from(list, c => c.b));
    G.W.push(Float64Array.from(list, c => c.w));
    G.n.push(list.length);
  }
  // 히어로 콤보에 상대 카드 블로커 반영 (히어로 카드를 가진 상대 콤보 제거)
  const [ha, hb] = cfg.heroCombo;
  const vs = 1 - cfg.heroSeat;
  for (let o = 0; o < G.n[vs]; o++) {
    if (G.A[vs][o] === ha || G.A[vs][o] === hb || G.B[vs][o] === ha || G.B[vs][o] === hb) G.W[vs][o] = 0;
  }
  G.heroIdx = (() => {
    const p = cfg.heroSeat;
    for (let i = 0; i < G.n[p]; i++) if ((G.A[p][i] === ha && G.B[p][i] === hb) || (G.A[p][i] === hb && G.B[p][i] === ha)) return i;
    return -1;
  })();

  // 같은 콤보 인덱스, 카드별 콤보 목록
  G.same = [new Int32Array(G.n[0]).fill(-1), new Int32Array(G.n[1]).fill(-1)];
  const keyOf = (a, b) => a < b ? a * 52 + b : b * 52 + a;
  const maps = [0, 1].map(p => new Map(Array.from({ length: G.n[p] }, (_, i) => [keyOf(G.A[p][i], G.B[p][i]), i])));
  for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) {
    const j = maps[1 - p].get(keyOf(G.A[p][i], G.B[p][i]));
    if (j !== undefined) G.same[p][i] = j;
  }
  G.has = [0, 1].map(p => {
    const h = Array.from({ length: 52 }, () => []);
    for (let i = 0; i < G.n[p]; i++) { h[G.A[p][i]].push(i); h[G.B[p][i]].push(i); }
    return h;
  });

  // 트리
  const { root, nodes } = buildTree({ P0: cfg.P0, stack: cfg.stack, rootStreet: G.rootStreet, forced: cfg.forced });
  for (const nd of nodes) {
    nd.store = new Map();
    nd.bucketed = G.rootStreet === 3 && nd.street > 3;
    nd.keyed = G.rootStreet === 4 && nd.street === 5;
    nd.slots = nd.bucketed ? BUCKETS : G.n[nd.pl];
  }
  G.root = root;

  // 히어로 결정 노드 찾기
  const heroSeat = cfg.heroSeat;
  let heroNode = root;
  G.heroPath = {};
  const goTo = (nd, kind) => { const k = nd.acts.findIndex(a => kind.includes(a.kind)); G.heroPath[nd.id] = nd; return nd.ch[k]; };
  if (cfg.toCall > 0) {
    if (heroSeat === 0) heroNode = goTo(goTo(root, ['x']), ['b', 'a']);
    else heroNode = goTo(root, ['b', 'a']);
  } else if (heroSeat === 1) heroNode = goTo(root, ['x']);
  G.heroNode = heroNode;

  // 루트 스트리트 핸드 강도 (펍 프로필용)
  if (G.rootStreet === 5) G.rootHS = runoutInfo([]).hs;
  else if (G.rootStreet === 4) G.rootHS = turnStrengthFromBoard();
  else G.rootHS = flopStrength(150);

  // 반복
  const t0 = Date.now();
  let it = 0, lastPost = 0;
  const seats = G.locked >= 0 ? [heroSeat] : [0, 1];
  while (Date.now() - t0 < cfg.timeMs && it < cfg.maxIters) {
    it++;
    for (const p of seats) {
      cfr(root, p, G.W[p].slice(), G.W[1 - p].slice(), makeCtx(), it, true);
    }
    if (Date.now() - lastPost > 250) {
      lastPost = Date.now();
      postMessage({ type: 'progress', iters: it, elapsed: Date.now() - t0, strat: heroAvgStrategy(), acts: heroNode.acts.map(x => ({ label: x.label, kind: x.kind })) });
    }
  }

  // 평균 전략으로 EV 측정
  G.rec = [];
  const evalRuns = G.rootStreet === 5 ? 1 : 400;
  for (let k = 0; k < evalRuns; k++) cfr(root, heroSeat, G.W[heroSeat].slice(), G.W[1 - heroSeat].slice(), makeCtx(), it, false);
  const nA = heroNode.acts.length;
  const evs = new Array(nA).fill(0);
  let denom = 0, rangeFreq = new Array(nA).fill(0), rangeTot = 0;
  for (const r of G.rec) {
    const tot = blockedTotals(heroSeat, r.reachO)[G.heroIdx];
    denom += tot;
    for (let a = 0; a < nA; a++) evs[a] += r.va[a][G.heroIdx];
    for (let i = 0; i < G.n[heroSeat]; i++) {
      const w = r.reachP[i];
      if (!w) continue;
      rangeTot += w;
      for (let a = 0; a < nA; a++) rangeFreq[a] += w * r.strat[i * nA + a];
    }
  }
  const strat = heroAvgStrategy();
  postMessage({
    type: 'done', iters: it, elapsed: Date.now() - t0,
    actions: heroNode.acts.map((a, k) => ({
      label: a.label, kind: a.kind,
      freq: strat[k],
      ev: denom > 0 ? evs[k] / denom : null,
      rangeFreq: rangeTot > 0 ? rangeFreq[k] / rangeTot : null,
    })),
    villainReach: denom,
    combos: G.n,
    nodes: nodes.length,
  });
}

// 턴 시작일 때 루트 강도 = 보드(4장) 기준 모든 리버 평균
function turnStrengthFromBoard() {
  const hs = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  const cnt = [new Float32Array(G.n[0]), new Float32Array(G.n[1])];
  for (const r of G.deck) {
    const ri = runoutInfo([r]);
    for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) {
      if (ri.hs[p][i] >= 0) { hs[p][i] += ri.hs[p][i]; cnt[p][i]++; }
    }
  }
  for (let p = 0; p < 2; p++) for (let i = 0; i < G.n[p]; i++) hs[p][i] = cnt[p][i] ? hs[p][i] / cnt[p][i] : 0.5;
  return hs;
}

function heroAvgStrategy() {
  const nd = G.heroNode, nA = nd.acts.length;
  const st = nd.store.get(0);
  const out = new Array(nA).fill(1 / nA);
  if (!st || G.heroIdx < 0) return out;
  let sum = 0;
  for (let a = 0; a < nA; a++) sum += st.S[G.heroIdx * nA + a];
  if (sum <= 0) return out;
  for (let a = 0; a < nA; a++) out[a] = st.S[G.heroIdx * nA + a] / sum;
  return out;
}
