/*
 * Ladder Sim — interface do editor.
 * Desenha os degraus, trata cliques e ferramentas e roda o ciclo de varredura.
 */
(function () {
  'use strict';

  const L = window.Ladder;
  const EXAMPLES = window.LadderExamples || [];
  const COLS = L.COLS;
  const SCAN_MS = 50;
  const STORE = 'ladder-sim:v1';
  const $ = (id) => document.getElementById(id);

  const TOOLS = [
    { id: 'select', label: 'Selecionar', key: 'Esc' },
    { id: 'wire', label: 'Fio', key: '1' },
    { id: 'no', label: 'Contato NA', key: '2' },
    { id: 'nc', label: 'Contato NF', key: '3' },
    { id: 'rise', label: 'Borda de subida', key: '4' },
    { id: 'coil', label: 'Bobina', key: '5' },
    { id: 'set', label: 'Set (trava)', key: '6' },
    { id: 'rst', label: 'Reset (destrava)', key: '7' },
    { id: 'ton', label: 'Temporizador TON', key: '8' },
    { id: 'tof', label: 'Temporizador TOF', key: '9' },
    { id: 'ctu', label: 'Contador CTU', key: '0' },
    { id: 'res', label: 'Zerar T/C', key: '-' },
    { id: 'link', label: 'Ligação vertical', key: 'L' },
    { id: 'erase', label: 'Apagar', key: 'E' },
  ];
  const NAMES = {
    wire: 'Fio', no: 'Contato normalmente aberto (NA)', nc: 'Contato normalmente fechado (NF)',
    rise: 'Contato de borda de subida', coil: 'Bobina', set: 'Bobina Set (liga e trava)',
    rst: 'Bobina Reset (desliga)', ton: 'Temporizador na energização (TON)',
    tof: 'Temporizador na desenergização (TOF)', ctu: 'Contador crescente (CTU)', res: 'Zerar temporizador/contador',
  };
  const AREA_NAMES = { I: 'Entradas', Q: 'Saídas', M: 'Memórias', T: 'Temporizadores', C: 'Contadores' };

  const S = {
    program: null,
    plc: L.createState(),
    running: false,
    tool: 'select',
    sel: null, // { ri, r, c }
    timer: null,
    last: 0,
    cells: [], // cells[ri][r][c] -> elemento DOM
  };

  /* ---------- utilidades ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const alias = (tag) => (S.program.symbols && S.program.symbols[tag]) || '';
  const fmtTime = (ms) => (ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + ' s';

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* armazenamento indisponível */ } }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function save() { store(STORE, JSON.stringify(S.program)); }

  let toastT = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 3200);
  }

  /** Confirmação dentro da página (funciona também onde confirm() é bloqueado). */
  function ask(msg, okLabel) {
    return new Promise((resolve) => {
      const d = $('dlg');
      $('dlgMsg').textContent = msg;
      $('dlgOk').textContent = okLabel || 'Confirmar';
      const done = (v) => { d.close(); resolve(v); };
      $('dlgOk').onclick = () => done(true);
      $('dlgCancel').onclick = () => done(false);
      d.oncancel = (e) => { e.preventDefault(); done(false); };
      d.showModal();
    });
  }

  function usedTags() {
    const used = new Set();
    S.program.rungs.forEach((rg) => rg.rows.forEach((row) => row.forEach((cell) => cell && cell.tag && used.add(cell.tag))));
    return used;
  }

  /** Tag padrão ao inserir um elemento novo. */
  function defaultTag(t) {
    const outputsUsed = new Set();
    S.program.rungs.forEach((rg) => rg.rows.forEach((row) => row.forEach((cell) => {
      if (cell && ['coil', 'ton', 'tof', 'ctu'].includes(cell.t)) outputsUsed.add(cell.tag);
    })));
    const firstFree = (area) => L.TAGS[area].find((x) => !outputsUsed.has(x)) || L.TAGS[area][0];
    switch (t) {
      case 'no': case 'nc': case 'rise': return 'I0';
      case 'coil': return firstFree('Q');
      case 'set': case 'rst': return 'Q0';
      case 'ton': case 'tof': return firstFree('T');
      case 'ctu': return firstFree('C');
      case 'res': return [...usedTags()].find((x) => x[0] === 'C' || x[0] === 'T') || 'C0';
    }
    return undefined;
  }

  /* ---------- desenho dos símbolos ---------- */
  function symbol(t, cell) {
    switch (t) {
      case 'wire':
        return '<path class="l" d="M0 40H50"/><path class="r" d="M50 40H100"/>';
      case 'no': case 'nc': case 'rise':
        return '<path class="l" d="M0 40H40"/><path class="r" d="M60 40H100"/><path class="sym" d="M40 26V54M60 26V54"/>' +
          (t === 'nc' ? '<path class="sym" d="M36 56L64 24"/>' : '') +
          (t === 'rise' ? '<text class="sym-t" x="50" y="45">P</text>' : '');
      case 'coil': case 'set': case 'rst':
        return '<path class="l" d="M0 40H38"/><path class="r" d="M62 40H100"/><path class="sym" d="M43 26Q33 40 43 54M57 26Q67 40 57 54"/>' +
          (t !== 'coil' ? '<text class="sym-t" x="50" y="45">' + (t === 'set' ? 'S' : 'R') + '</text>' : '');
      case 'ton': case 'tof': case 'ctu': case 'res':
        return '<path class="l" d="M0 40H20"/><path class="r" d="M80 40H100"/><rect class="sym box" x="20" y="27" width="60" height="26" rx="3"/>' +
          '<text class="box-t" x="50" y="44.5">' + (t === 'res' ? 'RES' : t.toUpperCase()) + '</text>';
    }
    return '';
  }

  function cellHTML(rung, ri, r, c) {
    const cell = rung.rows[r][c];
    let svg = '';
    if (c > 0 && r > 0 && rung.links[r - 1][c]) svg += '<path class="vl" d="M1.5 0V40"/>';
    if (c > 0 && r < rung.rows.length - 1 && rung.links[r][c]) svg += '<path class="vl" d="M1.5 40V72"/>';
    if (cell) {
      svg += symbol(cell.t, cell);
      if (cell.tag) {
        svg += '<text class="tag" x="50" y="15">' + esc(cell.tag) + '</text>';
        let bottom = alias(cell.tag);
        if (cell.t === 'ton' || cell.t === 'tof') bottom = fmtTime(cell.pre);
        if (cell.t === 'ctu') bottom = 'PV ' + cell.pre;
        if (bottom) {
          if (bottom.length > 16) bottom = bottom.slice(0, 15) + '…';
          svg += '<text class="alias" x="50" y="67">' + esc(bottom) + '</text>';
        }
      }
    }
    const sel = S.sel && S.sel.ri === ri && S.sel.r === r && S.sel.c === c;
    const label = cell ? (NAMES[cell.t] + (cell.tag ? ' ' + cell.tag : '')) : 'Célula vazia';
    return '<div class="cell' + (cell ? ' has ' + cell.t : '') + (sel ? ' sel' : '') +
      '" role="gridcell" tabindex="-1" aria-label="' + esc(label) + '" data-ri="' + ri + '" data-r="' + r + '" data-c="' + c + '">' +
      '<svg viewBox="0 0 100 72" preserveAspectRatio="none" aria-hidden="true">' + svg + '</svg></div>';
  }

  const ICON = {
    up: '<path d="M8 3l5 6H3z"/>',
    down: '<path d="M8 13L3 7h10z"/>',
    del: '<path d="M5 2h6v1.5h3V5H2V3.5h3zM3.5 6h9l-.8 8h-7.4z"/>',
  };
  const icon = (n) => '<svg viewBox="0 0 16 16" aria-hidden="true">' + ICON[n] + '</svg>';

  function render() {
    const wrap = $('rungs');
    const n = S.program.rungs.length;
    wrap.innerHTML = S.program.rungs.map((rung, ri) => {
      const rows = rung.rows.map((row, r) => {
        let h = '<div class="row"><div class="rail l"></div>';
        for (let c = 0; c < COLS; c++) h += cellHTML(rung, ri, r, c);
        return h + '<div class="rail r"></div></div>';
      }).join('');
      return '<article class="rung" data-ri="' + ri + '">' +
        '<div class="rung-head">' +
          '<span class="num">' + String(ri).padStart(3, '0') + '</span>' +
          '<input class="comment" data-ri="' + ri + '" value="' + esc(rung.comment) + '" placeholder="Comentário do degrau" aria-label="Comentário do degrau ' + ri + '">' +
          '<div class="rung-btns">' +
            '<button class="mini" data-act="addrow" data-ri="' + ri + '" title="Adicionar ramo em paralelo">+ ramo</button>' +
            (rung.rows.length > 1 ? '<button class="mini" data-act="delrow" data-ri="' + ri + '" title="Remover o último ramo">− ramo</button>' : '') +
            '<button class="mini ic" data-act="up" data-ri="' + ri + '" title="Subir degrau"' + (ri === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
            '<button class="mini ic" data-act="down" data-ri="' + ri + '" title="Descer degrau"' + (ri === n - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
            '<button class="mini ic danger" data-act="delrung" data-ri="' + ri + '" title="Excluir degrau">' + icon('del') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid" role="grid" aria-label="Degrau ' + ri + '">' + rows + '</div>' +
      '</article>';
    }).join('');

    S.cells = S.program.rungs.map((rung, ri) => rung.rows.map((row, r) =>
      row.map((_, c) => wrap.querySelector('.cell[data-ri="' + ri + '"][data-r="' + r + '"][data-c="' + c + '"]'))));
    $('progName').value = S.program.name || '';
    renderProps();
    renderIO();
    paint();
  }

  /* ---------- energia na tela ---------- */
  function cellActive(cell) {
    if (!cell) return false;
    const st = S.plc;
    switch (cell.t) {
      case 'no': case 'rise': return L.read(st, cell.tag);
      case 'nc': return !L.read(st, cell.tag);
      case 'coil': case 'set': case 'rst': return !!st.bits[cell.tag];
      case 'ton': case 'tof': case 'ctu': return L.read(st, cell.tag);
    }
    return false;
  }

  function paint() {
    const on = S.running;
    const power = S.plc.power || [];
    document.body.classList.toggle('running', on);
    S.program.rungs.forEach((rung, ri) => {
      const node = power[ri];
      rung.rows.forEach((row, r) => {
        row.forEach((cell, c) => {
          const el = S.cells[ri] && S.cells[ri][r] && S.cells[ri][r][c];
          if (!el) return;
          const n = node && node[r];
          el.classList.toggle('pl', !!(on && n && n[c]));
          el.classList.toggle('pr', !!(on && n && n[c + 1]));
          el.classList.toggle('act', !!(on && cellActive(cell)));
        });
      });
    });
    paintIO();
    $('mode').textContent = on ? 'RUN' : 'STOP';
    $('scaninfo').textContent = S.plc.scans.toLocaleString('pt-BR') + ' varreduras · ' + SCAN_MS + ' ms';
    const run = $('btnRun');
    run.classList.toggle('stop', on);
    run.querySelector('span').textContent = on ? 'Parar' : 'Executar';
    run.querySelector('path').setAttribute('d', on ? 'M3.5 3.5h9v9h-9z' : 'M4 2.5v11l9-5.5z');
  }

  /* ---------- ciclo de varredura ---------- */
  function tick() {
    const now = performance.now();
    const dt = Math.min(250, now - S.last);
    S.last = now;
    L.scan(S.program, S.plc, dt);
    paint();
  }
  function start() {
    if (S.running) return;
    S.running = true;
    S.last = performance.now();
    L.scan(S.program, S.plc, 0);
    S.timer = setInterval(tick, SCAN_MS);
    paint();
  }
  function stop() {
    S.running = false;
    clearInterval(S.timer);
    paint();
  }
  function resetPLC() {
    const inputs = {};
    L.TAGS.I.forEach((t) => (inputs[t] = !!S.plc.bits[t]));
    S.plc = L.createState();
    Object.assign(S.plc.bits, inputs);
    if (S.running) L.scan(S.program, S.plc, 0);
    renderIO();
    paint();
    toast('CLP reiniciado: saídas, memórias, temporizadores e contadores zerados.');
  }

  /* ---------- painel de propriedades ---------- */
  function tagOptions(t, current) {
    return L.TAG_AREAS[t].map((area) =>
      '<optgroup label="' + AREA_NAMES[area] + '">' +
      L.TAGS[area].map((tag) => {
        const a = alias(tag);
        return '<option value="' + tag + '"' + (tag === current ? ' selected' : '') + '>' + tag + (a ? ' · ' + esc(a) : '') + '</option>';
      }).join('') + '</optgroup>').join('');
  }

  function renderProps() {
    const box = $('props');
    const s = S.sel;
    const cell = s && S.program.rungs[s.ri] && S.program.rungs[s.ri].rows[s.r] && S.program.rungs[s.ri].rows[s.r][s.c];
    if (!s || !S.program.rungs[s.ri] || !S.program.rungs[s.ri].rows[s.r]) {
      box.innerHTML = '<h2>Propriedades</h2><p class="muted">Clique num elemento do diagrama para editar a tag, o nome e o tempo.</p>';
      return;
    }
    let h = '<h2>Propriedades</h2><p class="where">Degrau ' + s.ri + ' · ramo ' + s.r + ' · coluna ' + s.c + '</p>';
    if (!cell) {
      box.innerHTML = h + '<p class="muted">Célula vazia. Escolha uma ferramenta à esquerda e clique aqui para inserir.</p>';
      return;
    }
    h += '<p class="kind">' + NAMES[cell.t] + '</p>';
    if (cell.tag) {
      h += '<label class="field"><span>Tag</span><select id="pTag">' + tagOptions(cell.t, cell.tag) + '</select></label>';
      h += '<label class="field"><span>Nome de ' + cell.tag + '</span><input id="pAlias" maxlength="40" value="' + esc(alias(cell.tag)) + '" placeholder="Ex.: Botão liga"></label>';
    }
    if (cell.t === 'ton' || cell.t === 'tof') {
      h += '<label class="field"><span>Tempo (segundos)</span><input id="pPre" type="number" min="0" step="0.1" value="' + cell.pre / 1000 + '"></label>';
    }
    if (cell.t === 'ctu') {
      h += '<label class="field"><span>Valor de preset</span><input id="pPre" type="number" min="1" step="1" value="' + cell.pre + '"></label>';
    }
    h += '<button class="btn ghost small danger" id="pDel">Remover elemento</button>';
    box.innerHTML = h;

    const tagEl = $('pTag');
    if (tagEl) tagEl.addEventListener('change', () => { cell.tag = tagEl.value; changed(); });
    const al = $('pAlias');
    if (al) al.addEventListener('change', () => {
      const v = al.value.trim();
      if (v) S.program.symbols[cell.tag] = v; else delete S.program.symbols[cell.tag];
      changed();
    });
    const pre = $('pPre');
    if (pre) pre.addEventListener('change', () => {
      const v = parseFloat(String(pre.value).replace(',', '.'));
      if (cell.t === 'ctu') cell.pre = Math.max(1, Math.round(v || 1));
      else cell.pre = Math.max(0, Math.round((v || 0) * 1000));
      changed();
    });
    $('pDel').addEventListener('click', () => { S.program.rungs[s.ri].rows[s.r][s.c] = null; changed(); });
  }

  /* ---------- entradas e saídas ---------- */
  function renderIO() {
    $('inputs').innerHTML = L.TAGS.I.map((tag) =>
      '<button class="sw" data-tag="' + tag + '" aria-pressed="false"><span class="knob"></span><b>' + tag + '</b><em>' + esc(alias(tag) || '—') + '</em></button>').join('');
    $('outputs').innerHTML = L.TAGS.Q.map((tag) =>
      '<div class="lamp" data-tag="' + tag + '"><span class="bulb"></span><b>' + tag + '</b><em>' + esc(alias(tag) || '—') + '</em></div>').join('');
    const used = usedTags();
    const mem = L.TAGS.M.filter((t, i) => i < 8 || used.has(t));
    $('memory').innerHTML = mem.map((tag) => '<span class="bit" data-tag="' + tag + '" title="' + esc(alias(tag) || tag) + '">' + tag + '</span>').join('');
    const tc = [];
    S.program.rungs.forEach((rg) => rg.rows.forEach((row) => row.forEach((cell) => {
      if (cell && ['ton', 'tof', 'ctu'].includes(cell.t) && !tc.some((x) => x.tag === cell.tag)) tc.push(cell);
    })));
    $('tcWrap').hidden = !tc.length;
    $('tc').innerHTML = tc.map((cell) =>
      '<div class="tcrow" data-tag="' + cell.tag + '" data-kind="' + cell.t + '">' +
        '<b>' + cell.tag + '</b><span class="tk">' + cell.t.toUpperCase() + '</span>' +
        '<div class="bar"><i></i></div><span class="val"></span><span class="dn">DN</span>' +
      '</div>').join('');
  }

  function paintIO() {
    const st = S.plc;
    document.querySelectorAll('#inputs .sw').forEach((el) => {
      const v = !!st.bits[el.dataset.tag];
      el.classList.toggle('on', v);
      el.setAttribute('aria-pressed', String(v));
    });
    document.querySelectorAll('#outputs .lamp').forEach((el) => el.classList.toggle('on', !!st.bits[el.dataset.tag]));
    document.querySelectorAll('#memory .bit').forEach((el) => el.classList.toggle('on', !!st.bits[el.dataset.tag]));
    document.querySelectorAll('#tc .tcrow').forEach((el) => {
      const tag = el.dataset.tag;
      const isC = el.dataset.kind === 'ctu';
      const o = isC ? st.counters[tag] : st.timers[tag];
      const cell = findCell(tag);
      const pre = o ? o.pre : (cell ? cell.pre : 0);
      const acc = o ? o.acc : 0;
      el.querySelector('i').style.width = (pre ? Math.min(100, (acc / pre) * 100) : 0) + '%';
      el.querySelector('.val').textContent = isC ? acc + ' / ' + pre : fmtTime(acc) + ' / ' + fmtTime(pre);
      el.classList.toggle('done', !!(o && o.done));
    });
  }

  function findCell(tag) {
    for (const rg of S.program.rungs) for (const row of rg.rows) for (const cell of row) {
      if (cell && cell.tag === tag && cell.pre !== undefined) return cell;
    }
    return null;
  }

  function setInput(tag, v) {
    S.plc.bits[tag] = v;
    paintIO();
  }

  /* ---------- edição ---------- */
  function changed(structural) {
    save();
    if (structural === false) { renderProps(); renderIO(); paint(); return; }
    render();
  }

  function clickCell(ri, r, c) {
    const rung = S.program.rungs[ri];
    const tool = S.tool;
    if (tool === 'select') {
      S.sel = { ri, r, c };
      render();
      return;
    }
    if (tool === 'erase') {
      rung.rows[r][c] = null;
      if (c > 0 && r > 0) rung.links[r - 1][c] = false;
      S.sel = { ri, r, c };
      changed();
      return;
    }
    if (tool === 'link') {
      if (c === 0) return toast('A coluna 0 já está ligada ao trilho esquerdo.');
      if (r === 0) {
        return toast('A ligação desce de um ramo acima. Use "+ ramo" e clique na célula da linha de baixo.');
      }
      rung.links[r - 1][c] = !rung.links[r - 1][c];
      S.sel = { ri, r, c };
      changed();
      return;
    }
    const old = rung.rows[r][c];
    const cell = { t: tool };
    if (tool !== 'wire') {
      const keep = old && old.tag && L.TAG_AREAS[tool].includes(old.tag[0]);
      cell.tag = keep ? old.tag : defaultTag(tool);
    }
    if (tool === 'ton' || tool === 'tof') cell.pre = old && old.pre !== undefined && old.t !== 'ctu' ? old.pre : 1000;
    if (tool === 'ctu') cell.pre = old && old.t === 'ctu' ? old.pre : 5;
    rung.rows[r][c] = cell;
    S.sel = { ri, r, c };
    changed();
  }

  function rungAction(act, ri) {
    const rungs = S.program.rungs;
    const rung = rungs[ri];
    if (act === 'addrow') {
      if (rung.rows.length >= 8) return toast('Limite de 8 ramos por degrau.');
      rung.rows.push(Array(COLS).fill(null));
      rung.links.push(Array(COLS + 1).fill(false));
    } else if (act === 'delrow') {
      rung.rows.pop();
      rung.links.pop();
      if (S.sel && S.sel.ri === ri && S.sel.r >= rung.rows.length) S.sel = null;
    } else if (act === 'up' && ri > 0) {
      [rungs[ri - 1], rungs[ri]] = [rungs[ri], rungs[ri - 1]];
      S.sel = null;
    } else if (act === 'down' && ri < rungs.length - 1) {
      [rungs[ri + 1], rungs[ri]] = [rungs[ri], rungs[ri + 1]];
      S.sel = null;
    } else if (act === 'delrung') {
      const empty = rung.rows.every((row) => row.every((x) => !x));
      const remove = () => {
        rungs.splice(ri, 1);
        if (!rungs.length) rungs.push(L.newRung(1));
        S.sel = null;
        S.plc.power = [];
        changed();
      };
      if (empty) return remove();
      ask('Excluir o degrau ' + ri + '? Os elementos dele serão apagados.', 'Excluir').then((ok) => ok && remove());
      return;
    }
    S.plc.power = [];
    changed();
  }

  function setTool(id) {
    S.tool = id;
    document.querySelectorAll('#tools .tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === id)));
    document.body.dataset.tool = id;
  }

  function loadProgram(p, msg) {
    S.program = L.normalize(clone(p));
    S.sel = null;
    const wasRunning = S.running;
    S.plc = L.createState();
    if (wasRunning) L.scan(S.program, S.plc, 0);
    save();
    render();
    if (msg) toast(msg);
  }

  /* ---------- ferramentas (botões com o mesmo desenho das células) ---------- */
  function renderTools() {
    const extra = {
      select: '<path class="ic" d="M34 14L34 58L46 47L54 64L61 61L53 44L68 44Z"/>',
      link: '<path class="l" d="M10 20H50V52H90"/><circle class="ic" cx="50" cy="20" r="4"/><circle class="ic" cx="50" cy="52" r="4"/>',
      erase: '<path class="ic" d="M28 52L52 22H74L50 52Z"/><path class="l" d="M22 58H78"/>',
    };
    $('tools').innerHTML = TOOLS.map((t) =>
      '<button class="tool" data-tool="' + t.id + '" aria-pressed="false" title="' + t.label + ' (' + t.key + ')">' +
        '<svg viewBox="0 0 100 72" aria-hidden="true">' + (extra[t.id] || symbol(t.id)) + '</svg>' +
        '<span>' + t.label + '</span><kbd>' + t.key + '</kbd>' +
      '</button>').join('');
  }

  /* ---------- eventos ---------- */
  function bind() {
    $('tools').addEventListener('click', (e) => {
      const b = e.target.closest('.tool');
      if (b) setTool(b.dataset.tool);
    });

    $('rungs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (btn) return rungAction(btn.dataset.act, +btn.dataset.ri);
      const cell = e.target.closest('.cell');
      if (cell) clickCell(+cell.dataset.ri, +cell.dataset.r, +cell.dataset.c);
    });
    $('rungs').addEventListener('change', (e) => {
      if (e.target.classList.contains('comment')) {
        S.program.rungs[+e.target.dataset.ri].comment = e.target.value.slice(0, 120);
        save();
      }
    });
    $('progName').addEventListener('change', (e) => { S.program.name = e.target.value.trim() || 'Sem nome'; save(); });

    $('btnAddRung').addEventListener('click', () => {
      S.program.rungs.push(L.newRung(1));
      changed();
      const last = $('rungs').lastElementChild;
      if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    // entradas: alterna com clique, ou funciona como botão de pulso
    const inputs = $('inputs');
    inputs.addEventListener('click', (e) => {
      const b = e.target.closest('.sw');
      if (!b || $('momentary').checked) return;
      setInput(b.dataset.tag, !S.plc.bits[b.dataset.tag]);
    });
    inputs.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.sw');
      if (!b || !$('momentary').checked) return;
      b.setPointerCapture(e.pointerId);
      setInput(b.dataset.tag, true);
    });
    const release = (e) => {
      const b = e.target.closest('.sw');
      if (!b || !$('momentary').checked) return;
      setInput(b.dataset.tag, false);
    };
    inputs.addEventListener('pointerup', release);
    inputs.addEventListener('pointercancel', release);
    $('momentary').addEventListener('change', (e) => store(STORE + ':pulse', e.target.checked ? '1' : '0'));

    $('btnRun').addEventListener('click', () => (S.running ? stop() : start()));
    $('btnReset').addEventListener('click', resetPLC);
    $('btnNew').addEventListener('click', async () => {
      const ok = await ask('Começar um programa novo? O atual será substituído. Exporte antes se quiser guardar.', 'Começar do zero');
      if (ok) loadProgram(L.newProgram(), 'Programa novo criado.');
    });

    const exSel = $('examples');
    exSel.innerHTML += EXAMPLES.map((ex) => '<option value="' + ex.id + '">' + esc(ex.title) + '</option>').join('');
    exSel.addEventListener('change', () => {
      const ex = EXAMPLES.find((x) => x.id === exSel.value);
      exSel.value = '';
      if (!ex) return;
      loadProgram(ex.program, 'Exemplo carregado: ' + ex.title + '. Clique em Executar e use as entradas.');
    });

    $('btnExport').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(S.program, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (S.program.name || 'programa').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase() + '.ladder.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $('btnImport').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        loadProgram(JSON.parse(await f.text()), 'Programa importado: ' + f.name);
      } catch (err) {
        toast('Não consegui importar: ' + err.message);
      }
    });

    $('btnTheme').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme ||
        (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      store(STORE + ':theme', next);
    });

    document.addEventListener('keydown', (e) => {
      const tag = e.target.tagName;
      if ($('dlg').open) return;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'F5') { e.preventDefault(); return S.running ? stop() : start(); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') return setTool('select');
      if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) {
        const rung = S.program.rungs[S.sel.ri];
        if (rung && rung.rows[S.sel.r]) { rung.rows[S.sel.r][S.sel.c] = null; changed(); }
        return;
      }
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (t) setTool(t.id);
    });
  }

  /* ---------- início ---------- */
  function init() {
    const theme = load(STORE + ':theme');
    if (theme) document.documentElement.dataset.theme = theme;
    $('momentary').checked = load(STORE + ':pulse') === '1';
    renderTools();
    bind();
    setTool('select');
    let prog = null;
    const saved = load(STORE);
    if (saved) {
      try { prog = L.normalize(JSON.parse(saved)); } catch (e) { prog = null; }
    }
    S.program = prog || L.normalize(clone(EXAMPLES[0].program));
    render();
  }

  init();
})();
