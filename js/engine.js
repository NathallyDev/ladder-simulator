/*
 * Ladder Sim — motor de simulação
 * Sem dependências: roda no navegador (window.Ladder) e no Node (require).
 *
 * Modelo de varredura (scan), como num CLP:
 *   1. as entradas (I) já estão na tabela de bits;
 *   2. cada degrau é avaliado de cima para baixo, da esquerda para a direita;
 *   3. as saídas escrevem na tabela na hora, então degraus seguintes já veem o valor novo.
 *
 * Um degrau é uma grade de linhas (ramos) × COLS colunas. O trilho esquerdo
 * alimenta a coluna 0 de todas as linhas; ligações verticais unem duas linhas
 * vizinhas numa fronteira entre colunas (fronteira c = borda esquerda da coluna c).
 */
(function (root) {
  'use strict';

  const COLS = 8;
  const CONTACTS = ['no', 'nc', 'rise'];
  const OUTPUTS = ['coil', 'set', 'rst', 'ton', 'tof', 'ctu', 'res'];
  const TYPES = ['wire'].concat(CONTACTS, OUTPUTS);

  const range = (p, n) => Array.from({ length: n }, (_, i) => p + i);
  const TAGS = {
    I: range('I', 8),
    Q: range('Q', 8),
    M: range('M', 16),
    T: range('T', 8),
    C: range('C', 8),
  };

  /** Quais áreas de memória cada elemento aceita. */
  const TAG_AREAS = {
    no: ['I', 'Q', 'M', 'T', 'C'],
    nc: ['I', 'Q', 'M', 'T', 'C'],
    rise: ['I', 'Q', 'M', 'T', 'C'],
    coil: ['Q', 'M'],
    set: ['Q', 'M'],
    rst: ['Q', 'M'],
    ton: ['T'],
    tof: ['T'],
    ctu: ['C'],
    res: ['T', 'C'],
  };

  function newRung(rows) {
    rows = rows || 1;
    return {
      comment: '',
      rows: Array.from({ length: rows }, () => Array(COLS).fill(null)),
      links: Array.from({ length: rows - 1 }, () => Array(COLS + 1).fill(false)),
    };
  }

  function newProgram() {
    return { version: 1, name: 'Novo programa', symbols: {}, rungs: [newRung(1)] };
  }

  function createState() {
    return { bits: {}, timers: {}, counters: {}, edges: {}, power: [], scans: 0 };
  }

  /** Lê um bit: I/Q/M direto; T e C devolvem o bit "done" (DN). */
  function read(state, tag) {
    if (!tag) return false;
    const area = tag[0];
    if (area === 'T') return !!(state.timers[tag] && state.timers[tag].done);
    if (area === 'C') return !!(state.counters[tag] && state.counters[tag].done);
    return !!state.bits[tag];
  }

  function timer(state, tag, pre) {
    let t = state.timers[tag];
    if (!t) t = state.timers[tag] = { acc: 0, pre: pre, done: false, en: false };
    t.pre = pre;
    return t;
  }

  function counter(state, tag, pre) {
    let k = state.counters[tag];
    if (!k) k = state.counters[tag] = { acc: 0, pre: pre, done: false, prev: false };
    k.pre = pre;
    return k;
  }

  function evalCell(cell, inP, state, dt, key) {
    if (!cell) return false;
    switch (cell.t) {
      case 'wire':
        return inP;
      case 'no':
        return inP && read(state, cell.tag);
      case 'nc':
        return inP && !read(state, cell.tag);
      case 'rise': {
        // a memória da borda é atualizada em toda varredura, com ou sem energia
        const v = read(state, cell.tag);
        const prev = !!state.edges[key];
        state.edges[key] = v;
        return inP && v && !prev;
      }
      case 'coil':
        state.bits[cell.tag] = inP;
        return inP;
      case 'set':
        if (inP) state.bits[cell.tag] = true;
        return inP;
      case 'rst':
        if (inP) state.bits[cell.tag] = false;
        return inP;
      case 'ton': {
        const t = timer(state, cell.tag, cell.pre);
        t.en = inP;
        if (inP) {
          t.acc = Math.min(t.pre, t.acc + dt);
          t.done = t.acc >= t.pre;
        } else {
          t.acc = 0;
          t.done = false;
        }
        return inP;
      }
      case 'tof': {
        const t = timer(state, cell.tag, cell.pre);
        t.en = inP;
        if (inP) {
          t.acc = 0;
          t.done = true;
        } else if (t.done) {
          t.acc = Math.min(t.pre, t.acc + dt);
          if (t.acc >= t.pre) t.done = false;
        }
        return inP;
      }
      case 'ctu': {
        const k = counter(state, cell.tag, cell.pre);
        if (inP && !k.prev) k.acc++;
        k.prev = inP;
        k.done = k.acc >= k.pre;
        return inP;
      }
      case 'res': {
        if (inP) {
          const t = state.timers[cell.tag];
          if (t) { t.acc = 0; t.done = false; }
          const k = state.counters[cell.tag];
          if (k) { k.acc = 0; k.done = false; }
        }
        return inP;
      }
    }
    return false;
  }

  /** Une linhas ligadas por verticais numa fronteira: se uma tem energia, todas têm. */
  function merge(node, links, b) {
    const R = node.length;
    let r = 0;
    while (r < R) {
      let end = r;
      while (end < R - 1 && links[end] && links[end][b]) end++;
      if (end > r) {
        let any = false;
        for (let i = r; i <= end; i++) any = any || node[i][b];
        for (let i = r; i <= end; i++) node[i][b] = any;
      }
      r = end + 1;
    }
  }

  /**
   * Executa uma varredura completa.
   * Retorna o mapa de energia: power[degrau][linha][fronteira] (fronteiras 0..COLS).
   */
  function scan(program, state, dt) {
    const power = [];
    program.rungs.forEach((rung, ri) => {
      const R = rung.rows.length;
      const node = rung.rows.map(() => Array(COLS + 1).fill(false));
      for (let r = 0; r < R; r++) node[r][0] = true; // trilho esquerdo
      for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < R; r++) {
          node[r][c + 1] = evalCell(rung.rows[r][c], node[r][c], state, dt, ri + ':' + r + ':' + c);
        }
        merge(node, rung.links, c + 1);
      }
      power.push(node);
    });
    state.power = power;
    state.scans++;
    return power;
  }

  /** Confere e normaliza um programa importado. Lança erro com mensagem amigável. */
  function normalize(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.rungs)) {
      throw new Error('Arquivo inválido: não encontrei a lista de degraus (rungs).');
    }
    const out = {
      version: 1,
      name: typeof p.name === 'string' ? p.name : 'Programa importado',
      symbols: {},
      rungs: [],
    };
    const allTags = new Set([].concat(TAGS.I, TAGS.Q, TAGS.M, TAGS.T, TAGS.C));
    if (p.symbols && typeof p.symbols === 'object') {
      for (const k of Object.keys(p.symbols)) {
        if (allTags.has(k) && typeof p.symbols[k] === 'string') out.symbols[k] = p.symbols[k].slice(0, 40);
      }
    }
    p.rungs.forEach((rg, i) => {
      if (!rg || !Array.isArray(rg.rows) || !rg.rows.length) {
        throw new Error('Degrau ' + i + ' inválido.');
      }
      const R = Math.min(rg.rows.length, 8);
      const rung = newRung(R);
      rung.comment = typeof rg.comment === 'string' ? rg.comment.slice(0, 120) : '';
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = rg.rows[r] && rg.rows[r][c];
          if (!cell || TYPES.indexOf(cell.t) < 0) continue;
          const clean = { t: cell.t };
          if (cell.t !== 'wire') {
            const areas = TAG_AREAS[cell.t];
            if (!allTags.has(cell.tag) || areas.indexOf(cell.tag[0]) < 0) {
              throw new Error('Degrau ' + i + ': tag "' + cell.tag + '" não serve para ' + cell.t + '.');
            }
            clean.tag = cell.tag;
          }
          if (cell.t === 'ton' || cell.t === 'tof') clean.pre = Math.max(0, Math.round(+cell.pre || 1000));
          if (cell.t === 'ctu') clean.pre = Math.max(1, Math.round(+cell.pre || 1));
          rung.rows[r][c] = clean;
        }
      }
      for (let r = 0; r < R - 1; r++) {
        for (let b = 1; b < COLS; b++) {
          rung.links[r][b] = !!(rg.links && rg.links[r] && rg.links[r][b]);
        }
      }
      out.rungs.push(rung);
    });
    if (!out.rungs.length) out.rungs.push(newRung(1));
    return out;
  }

  const api = {
    COLS, CONTACTS, OUTPUTS, TYPES, TAGS, TAG_AREAS,
    newRung, newProgram, createState, read, scan, normalize,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ladder = api;
})(typeof window !== 'undefined' ? window : globalThis);
