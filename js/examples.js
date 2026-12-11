/*
 * Programas de exemplo. Cada um é um programa completo, no mesmo formato
 * que o botão "Exportar" gera.
 */
(function (root) {
  'use strict';

  const W = { t: 'wire' };
  const no = (tag) => ({ t: 'no', tag });
  const nc = (tag) => ({ t: 'nc', tag });
  const coil = (tag) => ({ t: 'coil', tag });
  const set = (tag) => ({ t: 'set', tag });
  const rst = (tag) => ({ t: 'rst', tag });
  const ton = (tag, pre) => ({ t: 'ton', tag, pre });
  const ctu = (tag, pre) => ({ t: 'ctu', tag, pre });
  const res = (tag) => ({ t: 'res', tag });

  /** Completa a linha com fio até a última coluna, onde fica a saída. */
  function line(inputs, output) {
    const row = inputs.slice();
    while (row.length < 7) row.push(W);
    row.push(output);
    return row;
  }
  const blank = (cells) => {
    const row = (cells || []).slice();
    while (row.length < 8) row.push(null);
    return row;
  };
  const noLinks = () => Array(9).fill(false);
  const linkAt = (...b) => { const l = noLinks(); b.forEach((i) => (l[i] = true)); return l; };

  const EXAMPLES = [
    {
      id: 'selo',
      title: 'Partida e parada de motor (selo)',
      program: {
        version: 1,
        name: 'Partida e parada de motor',
        symbols: { I0: 'Botão liga', I1: 'Botão desliga', I2: 'Relé térmico', Q0: 'Motor', Q1: 'Lâmpada parado' },
        rungs: [
          {
            comment: 'Liga o motor com I0 e mantém ligado pelo contato de selo Q0. I1 ou o relé térmico desligam.',
            rows: [line([no('I0'), nc('I1'), nc('I2')], coil('Q0')), blank([no('Q0')])],
            links: [linkAt(1)],
          },
          {
            comment: 'Sinaliza quando o motor está parado.',
            rows: [line([nc('Q0')], coil('Q1'))],
            links: [],
          },
        ],
      },
    },
    {
      id: 'pisca',
      title: 'Pisca-pisca com dois temporizadores',
      program: {
        version: 1,
        name: 'Pisca-pisca',
        symbols: { I0: 'Habilita', Q0: 'Sinaleiro' },
        rungs: [
          { comment: 'T0 conta o tempo apagado. T1 reinicia o ciclo.', rows: [line([no('I0'), nc('T1')], ton('T0', 500))], links: [] },
          { comment: 'T1 conta o tempo aceso.', rows: [line([no('T0')], ton('T1', 500))], links: [] },
          { comment: 'O sinaleiro acende enquanto T0 está concluído.', rows: [line([no('T0')], coil('Q0'))], links: [] },
        ],
      },
    },
    {
      id: 'semaforo',
      title: 'Semáforo',
      program: {
        version: 1,
        name: 'Semáforo',
        symbols: { I0: 'Liga semáforo', Q0: 'Verde', Q1: 'Amarelo', Q2: 'Vermelho' },
        rungs: [
          { comment: 'Tempo do verde (3 s). T2 concluído reinicia o ciclo.', rows: [line([no('I0'), nc('T2')], ton('T0', 3000))], links: [] },
          { comment: 'Tempo do amarelo (1 s).', rows: [line([no('T0')], ton('T1', 1000))], links: [] },
          { comment: 'Tempo do vermelho (3 s).', rows: [line([no('T1')], ton('T2', 3000))], links: [] },
          { comment: 'Verde: ligado e T0 ainda contando.', rows: [line([no('I0'), nc('T0')], coil('Q0'))], links: [] },
          { comment: 'Amarelo: depois do verde, antes do vermelho.', rows: [line([no('T0'), nc('T1')], coil('Q1'))], links: [] },
          { comment: 'Vermelho.', rows: [line([no('T1')], coil('Q2'))], links: [] },
        ],
      },
    },
    {
      id: 'contador',
      title: 'Contador de peças',
      program: {
        version: 1,
        name: 'Contador de peças',
        symbols: { I0: 'Sensor de peça', I1: 'Zerar contagem', Q0: 'Caixa cheia', Q1: 'Esteira' },
        rungs: [
          { comment: 'Conta cada peça que passa no sensor. A caixa enche com 5.', rows: [line([no('I0')], ctu('C0', 5))], links: [] },
          { comment: 'Avisa quando a caixa está cheia.', rows: [line([no('C0')], coil('Q0'))], links: [] },
          { comment: 'A esteira para quando a caixa enche.', rows: [line([nc('C0')], coil('Q1'))], links: [] },
          { comment: 'Zera a contagem para a próxima caixa.', rows: [line([no('I1')], res('C0'))], links: [] },
        ],
      },
    },
    {
      id: 'setreset',
      title: 'Liga e desliga com Set/Reset',
      program: {
        version: 1,
        name: 'Set e Reset',
        symbols: { I0: 'Liga', I1: 'Desliga', Q0: 'Bomba' },
        rungs: [
          { comment: 'Set: um toque em I0 liga a bomba e ela fica ligada.', rows: [line([no('I0')], set('Q0'))], links: [] },
          { comment: 'Reset: um toque em I1 desliga.', rows: [line([no('I1')], rst('Q0'))], links: [] },
        ],
      },
    },
  ];

  const api = { EXAMPLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LadderExamples = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
