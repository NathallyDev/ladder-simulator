// Testes do motor: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/engine.js');
const { EXAMPLES } = require('../js/examples.js');

const example = (id) => L.normalize(EXAMPLES.find((e) => e.id === id).program);
const run = (prog, st, n = 1, dt = 50) => { for (let i = 0; i < n; i++) L.scan(prog, st, dt); };

test('selo: liga com pulso em I0, mantém e desliga com I1', () => {
  const p = example('selo');
  const s = L.createState();
  run(p, s);
  assert.equal(s.bits.Q0, false);
  assert.equal(s.bits.Q1, true, 'lâmpada de parado acesa');

  s.bits.I0 = true; run(p, s);
  assert.equal(s.bits.Q0, true);
  s.bits.I0 = false; run(p, s, 3);
  assert.equal(s.bits.Q0, true, 'selo mantém o motor ligado');
  assert.equal(s.bits.Q1, false);

  s.bits.I1 = true; run(p, s);
  assert.equal(s.bits.Q0, false);
  s.bits.I1 = false; run(p, s);
  assert.equal(s.bits.Q0, false, 'continua desligado depois de soltar I1');
});

test('ramo em paralelo só conduz pela ligação vertical', () => {
  const p = L.newProgram();
  const rung = L.newRung(2);
  rung.rows[0][0] = { t: 'no', tag: 'I0' };
  for (let c = 1; c < 7; c++) rung.rows[0][c] = { t: 'wire' };
  rung.rows[0][7] = { t: 'coil', tag: 'Q0' };
  rung.rows[1][0] = { t: 'no', tag: 'I1' };
  p.rungs = [rung];
  const s = L.createState();

  s.bits.I1 = true; run(p, s);
  assert.equal(s.bits.Q0, false, 'sem a ligação, o ramo de baixo fica isolado');

  rung.links[0][1] = true; run(p, s);
  assert.equal(s.bits.Q0, true, 'com a ligação, I1 em paralelo com I0 liga Q0');
  assert.equal(s.power[0][0][1], true);
});

test('TON conclui depois do tempo e zera quando perde energia', () => {
  const p = L.newProgram();
  p.rungs[0].rows[0][0] = { t: 'no', tag: 'I0' };
  p.rungs[0].rows[0][7] = { t: 'ton', tag: 'T0', pre: 1000 };
  for (let c = 1; c < 7; c++) p.rungs[0].rows[0][c] = { t: 'wire' };
  const s = L.createState();
  s.bits.I0 = true;
  run(p, s, 19, 50);
  assert.equal(L.read(s, 'T0'), false);
  run(p, s, 1, 50);
  assert.equal(L.read(s, 'T0'), true);
  assert.equal(s.timers.T0.acc, 1000);
  s.bits.I0 = false; run(p, s);
  assert.equal(L.read(s, 'T0'), false);
  assert.equal(s.timers.T0.acc, 0);
});

test('TOF mantém ligado pelo tempo depois que a entrada cai', () => {
  const p = L.newProgram();
  p.rungs[0].rows[0][0] = { t: 'no', tag: 'I0' };
  for (let c = 1; c < 7; c++) p.rungs[0].rows[0][c] = { t: 'wire' };
  p.rungs[0].rows[0][7] = { t: 'tof', tag: 'T1', pre: 500 };
  const s = L.createState();
  s.bits.I0 = true; run(p, s);
  assert.equal(L.read(s, 'T1'), true);
  s.bits.I0 = false; run(p, s, 9, 50);
  assert.equal(L.read(s, 'T1'), true);
  run(p, s, 1, 50);
  assert.equal(L.read(s, 'T1'), false);
});

test('contador conta bordas, conclui no preset e zera com RES', () => {
  const p = example('contador');
  const s = L.createState();
  for (let i = 0; i < 5; i++) {
    s.bits.I0 = true; run(p, s, 2);
    s.bits.I0 = false; run(p, s, 2);
  }
  assert.equal(s.counters.C0.acc, 5);
  assert.equal(s.bits.Q0, true, 'caixa cheia');
  assert.equal(s.bits.Q1, false, 'esteira parada');
  s.bits.I1 = true; run(p, s);
  assert.equal(s.counters.C0.acc, 0);
  run(p, s);
  assert.equal(s.bits.Q0, false);
});

test('set e reset travam e destravam a saída', () => {
  const p = example('setreset');
  const s = L.createState();
  s.bits.I0 = true; run(p, s); s.bits.I0 = false; run(p, s);
  assert.equal(s.bits.Q0, true);
  s.bits.I1 = true; run(p, s); s.bits.I1 = false; run(p, s);
  assert.equal(s.bits.Q0, false);
});

test('contato de borda conduz só na varredura da subida', () => {
  const p = L.newProgram();
  p.rungs[0].rows[0][0] = { t: 'rise', tag: 'I0' };
  for (let c = 1; c < 7; c++) p.rungs[0].rows[0][c] = { t: 'wire' };
  p.rungs[0].rows[0][7] = { t: 'coil', tag: 'M0' };
  const s = L.createState();
  s.bits.I0 = true; run(p, s);
  assert.equal(s.bits.M0, true);
  run(p, s);
  assert.equal(s.bits.M0, false);
});

test('pisca-pisca alterna a saída', () => {
  const p = example('pisca');
  const s = L.createState();
  s.bits.I0 = true;
  const seen = new Set();
  for (let i = 0; i < 60; i++) { run(p, s, 1, 50); seen.add(!!s.bits.Q0); }
  assert.deepEqual([...seen].sort(), [false, true]);
});

test('semáforo passa por verde, amarelo e vermelho', () => {
  const p = example('semaforo');
  const s = L.createState();
  s.bits.I0 = true;
  const order = [];
  for (let i = 0; i < 160; i++) {
    run(p, s, 1, 50);
    const lit = ['Q0', 'Q1', 'Q2'].filter((q) => s.bits[q]);
    assert.ok(lit.length <= 1, 'nunca duas cores juntas');
    if (lit[0] && order[order.length - 1] !== lit[0]) order.push(lit[0]);
  }
  assert.deepEqual(order.slice(0, 4), ['Q0', 'Q1', 'Q2', 'Q0']);
});

test('normalize recusa tag incompatível', () => {
  assert.throws(() => L.normalize({ rungs: [{ rows: [[{ t: 'coil', tag: 'I0' }]] }] }), /não serve/);
  assert.throws(() => L.normalize({}), /inválido/);
});

test('todos os exemplos são válidos', () => {
  for (const e of EXAMPLES) assert.doesNotThrow(() => L.normalize(e.program), e.id);
});
