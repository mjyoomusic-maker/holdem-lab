// 169x169 프리플랍 핸드 클래스 대 클래스 승률표 생성 → data/preflop-equity.js
// 실행: node tools/gen-preflop.js [반복수]
const fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') + ';global.X={evaluate,HAND_ORDER,classCombos}');
const { evaluate, HAND_ORDER, classCombos } = X;
const ITERS = +process.argv[2] || 4000;
const N = HAND_ORDER.length;
const combos = HAND_ORDER.map(classCombos);
const out = new Uint16Array(N * (N + 1) / 2);
const seven = new Array(7), seven2 = new Array(7);
let k = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) for (let j = i; j < N; j++) {
  let eq = 0, n = 0;
  for (let it = 0; it < ITERS; it++) {
    const a = combos[i][(Math.random() * combos[i].length) | 0];
    const b = combos[j][(Math.random() * combos[j].length) | 0];
    if (a[0] === b[0] || a[0] === b[1] || a[1] === b[0] || a[1] === b[1]) continue;
    const used = new Set([a[0], a[1], b[0], b[1]]);
    for (let m = 0; m < 5;) { const c = (Math.random() * 52) | 0; if (!used.has(c)) { used.add(c); seven[2 + m] = seven2[2 + m] = c; m++; } }
    seven[0] = a[0]; seven[1] = a[1]; seven2[0] = b[0]; seven2[1] = b[1];
    const s1 = evaluate(seven), s2 = evaluate(seven2);
    eq += s1 > s2 ? 1 : s1 === s2 ? 0.5 : 0; n++;
  }
  out[k++] = Math.round(eq / n * 65535);
}
const b64 = Buffer.from(out.buffer).toString('base64');
fs.writeFileSync(path.join(__dirname, '..', 'data', 'preflop-equity.js'),
  `// 자동 생성: tools/gen-preflop.js (${ITERS}회/쌍). HAND_ORDER 기준 상삼각 Uint16 (승률×65535)\nconst PF_EQ_B64 = "${b64}";\n`);
console.log('done', ((Date.now() - t0) / 1000).toFixed(1) + 's');
