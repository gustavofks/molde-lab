# Molde Lab

![Mesa de trabalho com o logo de exemplo e os filetes em amarelo](docs/app.png)

Editor simples para montar a placa de PVC vazada (estêncil) a partir do logo do cliente.
O programa acha as peças que cairiam no corte (miolo do A, do O, do R…), põe os filetes
sozinho e exporta o arquivo para o laser (SVG ou G-code GRBL). Feito para computador.

## Como usar

1. **Abrir**: PDF ou AI exportado do Corel, SVG, PNG, JPG ou um projeto salvo (`.corta.json`).
   Também dá para arrastar ou colar.
   - PDF/AI/SVG com tudo em curvas abre como **vetor** (selo verde ao lado do nome): o corte sai com as
     curvas originais do arquivo. Se tiver texto, imagem ou contorno só de traço, abre como
     imagem e avisa (no Corel: converter em curvas, Ctrl+Q).
   - Imagem já entra com o limite preto/branco automático (e inverte sozinha se o fundo for escuro).
   - **Recortar parte do arquivo** (em Logo e placa) usa só um pedaço: outra versão do logo, sem textos
     e marcas. PDF com várias páginas mostra a escolha de página.
   - Se o programa fechar sem salvar, ao abrir de novo ele oferece **continuar de onde parou**.
2. **Escolher um estilo**: Estêncil, Faixas, Faixas finas, **Por letra** (filetes curtos em cada letra,
   como o estêncil feito à mão) ou Mínimo. Ajustar faixas, filetes por letra e espessura no painel.
3. **Ajustar à mão** (opcional):
   - **Mover (V)**: arrastar linhas e filetes;
   - **Linha (L)**: criar uma linha de alça;
   - **Filete livre (B)**: clicar num traço do desenho para pôr um filete ali, ou arrastar para desenhá-lo;
   - **Liga/desliga (F)**: tirar ou devolver um pedaço de linha, ou apagar um filete livre.
4. **Conferir**: o resumo embaixo mostra se alguma peça cai e se há **pontos finos** (PVC ou corte
   estreito demais, em rosa na mesa; clicar no aviso leva até cada um).
5. **Salvar** (Ctrl+S) guarda o projeto para continuar depois.
6. **Exportar** uma placa (SVG ou G-code; a prévia mostra e simula a ordem do corte) ou **Chapa**:
   repetir o logo ou juntar vários projetos numa chapa do tamanho da mesa do laser e baixar tudo junto.

Em **Máquina GRBL**: potência, velocidade, passadas, largura do corte (**kerf**, para letras e placa saírem
na medida exata) e ar (M8).

**Meu padrão** (no fim do painel) guarda estilo, espessuras, margens, máquina e chapa para o programa
já abrir assim. O botão de sol/lua troca entre modo claro e escuro.

Atalhos: `Ctrl+Z` desfazer, `Ctrl+S` salvar projeto, `Ctrl+D` duplicar, `Del` apagar,
setas movem 0,5 mm (`Shift`: 5 mm), `0` ajusta o zoom.

> **Segurança:** PVC solta cloro ao queimar. Faz mal à saúde e enferruja a máquina. Use exaustão forte,
> siga as normas do seu laser e teste cada arquivo numa sobra antes de cortar.

## Personalizar

O que muda de uma oficina para outra fica em [`src/config/`](src/config), separado do programa:

| Arquivo | O que tem |
|---|---|
| `styles.ts` | estilos prontos (botões do painel) |
| `machines.ts` | perfis de laser: S máximo, M3/M4, tamanho da mesa |
| `materials.ts` | perfis de material: potência, velocidade, passadas, limites de traço fino |
| `defaults.ts` | medidas de fábrica (logo, margens, bolinhas, chapa) |
| `examples.ts` | logos de exemplo |

O primeiro item de cada lista é o de fábrica. Por exemplo, para acrescentar uma máquina com mesa de 600 × 400 mm:

```ts
// src/config/machines.ts
oficina: { name: 'Laser da oficina', machine: { smax: 1000, m4: true }, bed: { w: 600, h: 400 } },
```

As cores da interface são variáveis CSS no começo de [`src/styles.css`](src/styles.css).

## Desenvolvimento

```bash
npm install
npm run dev        # abre em http://localhost:5173
npm test           # testes do núcleo (vitest)
npm run test:e2e   # testes da interface (Playwright no Edge instalado)
npm run build      # gera dist/ (abrir com: npx vite preview)
npm run example    # gera de novo o logo de exemplo
node scripts/pdf-vetor.mjs entrada.pdf saida.json   # extrai os vetores de um PDF (como o app faz)
```

Requer Node 20 ou mais novo. O Rollup roda na versão WebAssembly (`overrides` no
`package.json`) porque há instalações do Windows que bloqueiam o binário nativo.

## Estrutura

```
src/config/ estilos, máquinas, materiais, medidas de fábrica e exemplos (só dados)
src/core/   geometria pura, sem DOM (testada em tests/core/)
  grid.ts      logo → grade de trabalho (imagem: recorte, reamostragem, limiar; vetor: rasteriza a forma)
  vector.ts    PDF/AI vetorial: operações do pdf.js → curvas → forma; corte final com Clipper2
  svgpath.ts   SVG vetorial: atributo d e formas básicas → curvas
  lines.ts     distribuição automática das linhas (nº de faixas ou espaçamento)
  letter.ts    filetes "por letra"
  bridges.ts   linhas + filetes + liga/desliga + lascas + fiapos → placa final
  thin.ts      traço fino (abertura morfológica com distância euclidiana)
  dots.ts      fundo de bolinhas
  trace.ts     contorno de logo em imagem (marching squares + Chaikin + RDP)
  sheet.ts     chapa: arranjo das placas (MaxRects com giro)
  export.ts    SVG em mm e G-code GRBL (placa ou chapa)
  project.ts   arquivo de projeto e padrões
  doc.ts       doc inicial e campos que refazem a grade
src/app/    interface
  view/        mesa: desenho, zoom, seleção e edição, ponteiro, teclado
  files/       abrir arquivos, projeto, salvamento automático, exemplos
  export/      janela Exportar, prévia e simulação do corte
  panel.ts     painel de propriedades
  sheet.ts     janela da chapa
  crop.ts      recorte de parte do arquivo
  state.ts     estado único, desfazer e recálculo
src/examples/ logo de exemplo (o nome do projeto)
tests/core/  testes do núcleo (Vitest)
tests/e2e/   testes da interface (Playwright)
tests/fixtures/ arquivos usados pelos testes
scripts/     geração do logo de exemplo e extração de vetores de PDF
```

Para contribuir: [CONTRIBUTING.md](.github/CONTRIBUTING.md).

## Licença

[MIT](LICENSE). O logo de exemplo é o nome do projeto; "Padaria Boa Praça" é uma marca fictícia.
