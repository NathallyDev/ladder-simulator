# Ladder Sim

[![Testes](https://github.com/NathallyDev/ladder-sim/actions/workflows/test.yml/badge.svg)](https://github.com/NathallyDev/ladder-sim/actions/workflows/test.yml)

**Simulador de CLP em linguagem Ladder, direto no navegador.** Monte degraus com contatos, bobinas, set/reset, temporizadores e contadores, clique em **Executar** e veja a energia percorrer o diagrama enquanto você aciona as entradas.

🔗 **Demo:** https://nathallydev.github.io/ladder-sim/

![Ladder Sim rodando o exemplo do semáforo](assets/screenshot.png)

## Por que fiz este projeto

Trabalho com automação industrial e programo CLPs em Ladder no dia a dia. Queria uma forma rápida de testar lógica e explicar Ladder para quem está começando, sem instalar software de fabricante. O resultado é um simulador leve, sem dependências e sem etapa de build: é só abrir o `index.html`.

## Funcionalidades

- **Editor visual em grade**, com 8 colunas por degrau e até 8 ramos em paralelo
- **Elementos:** fio, contato NA, contato NF, contato de borda de subida, bobina, Set, Reset, temporizadores **TON** e **TOF**, contador **CTU** e zerar T/C (**RES**)
- **Ciclo de varredura** de 50 ms, como num CLP de verdade: os degraus são avaliados de cima para baixo e da esquerda para a direita
- **Energia na tela:** fios energizados em cobre e contatos fechados em verde
- **Painel de E/S** com 8 entradas (chave ou botão de pulso), 8 saídas, memórias e barras de progresso dos temporizadores e contadores
- **Nomes simbólicos:** dê nome às tags (`I0 = Botão liga`), e o nome aparece no diagrama
- **5 exemplos prontos:** partida e parada com selo, pisca-pisca, semáforo, contador de peças e Set/Reset
- **Importar e exportar** programas em JSON, com salvamento automático no navegador
- **Tema claro e escuro**, atalhos de teclado e layout responsivo

## Como usar

1. Escolha um exemplo em **Exemplos…** ou comece um degrau do zero.
2. Selecione uma ferramenta à esquerda (ou aperte `1`–`0`) e clique nas células.
3. Clique num elemento para trocar a tag, dar um nome ou ajustar o tempo e o preset.
4. Para um **ramo em paralelo**, clique em **+ ramo** no degrau e use a **Ligação vertical** (`L`) na célula da linha de baixo onde o ramo se une.
5. Clique em **Executar** (`F5`) e acione as entradas no painel da direita.

| Tecla | Ação | Tecla | Ação |
|---|---|---|---|
| `1` | Fio | `7` | Reset |
| `2` | Contato NA | `8` | TON |
| `3` | Contato NF | `9` | TOF |
| `4` | Borda de subida | `0` | CTU |
| `5` | Bobina | `-` | Zerar T/C |
| `6` | Set | `L` / `E` | Ligação / Apagar |
| `Esc` | Selecionar | `Del` | Remover elemento |

## Como funciona

O motor (`js/engine.js`) não depende da interface e roda tanto no navegador quanto no Node.

- Cada degrau é uma grade de **linhas × 8 colunas**. Existe um nó elétrico em cada fronteira entre colunas.
- O trilho esquerdo energiza a fronteira 0 de todas as linhas. Cada célula decide se passa energia da sua fronteira esquerda para a direita.
- Depois de cada coluna, as **ligações verticais** unem as linhas ligadas naquela fronteira: se uma tem energia, todas têm. É assim que os ramos em paralelo (OU lógico) funcionam.
- As saídas escrevem na tabela de bits na hora, então os degraus de baixo já enxergam o valor novo na mesma varredura.
- Contatos de `T` e `C` leem o bit **DN** (concluído) do temporizador ou contador.

```
js/
├── engine.js     motor de simulação (varredura, ramos, temporizadores, contadores)
├── examples.js   programas de exemplo
└── ui.js         editor, painel de E/S e ciclo de execução
tests/
└── engine.test.js
```

### Formato do programa (JSON)

```json
{
  "name": "Partida e parada de motor",
  "symbols": { "I0": "Botão liga", "Q0": "Motor" },
  "rungs": [{
    "comment": "Selo",
    "rows": [
      [{ "t": "no", "tag": "I0" }, { "t": "nc", "tag": "I1" }, { "t": "wire" }, "…", { "t": "coil", "tag": "Q0" }],
      [{ "t": "no", "tag": "Q0" }, null, "…"]
    ],
    "links": [[false, true, false, false, false, false, false, false, false]]
  }]
}
```

## Rodando localmente

Não precisa instalar nada. Abra o `index.html` no navegador ou sirva a pasta:

```bash
npx serve .          # ou: python3 -m http.server
```

### Testes

Os testes usam o executor nativo do Node (versão 18 ou mais nova):

```bash
npm test
```

Eles cobrem o selo, os ramos em paralelo, TON, TOF, CTU com RES, Set/Reset, a borda de subida e os exemplos de pisca-pisca e semáforo. O GitHub Actions roda os testes a cada push.

## Próximos passos

- [ ] Contador decrescente (CTD) e comparadores (`=`, `>`, `<`)
- [ ] Desfazer e refazer
- [ ] Simulação de planta (tanque, esteira) ligada às E/S
- [ ] Interface em inglês

## Tecnologias

HTML, CSS e JavaScript puros, sem frameworks e sem build. Testes com `node:test`. Fontes Hanken Grotesk e Schibsted Grotesk (SIL Open Font License), hospedadas no próprio repositório.

---

### English

**Ladder Sim** is a browser-based PLC simulator for Ladder logic. Build rungs with contacts, coils, set/reset, TON/TOF timers and CTU counters, press **Run**, and watch power flow through the diagram as you toggle the inputs. It has no dependencies and no build step: open `index.html` or visit the demo above. Run the engine tests with `npm test`.

---

Feito por **Náthally Lima Arruda** · [Portfólio](https://nathallydev.github.io/Portfolio/) · [GitHub](https://github.com/NathallyDev)

Licença [MIT](LICENSE).
