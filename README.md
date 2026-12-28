# Molde Lab

[![CI](https://github.com/gustavofks/molde-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/gustavofks/molde-lab/actions/workflows/ci.yml)

Transforma um logo em molde vazado (estêncil) pronto para cortar a laser.

Num estêncil, o miolo de letras como A, O e R cairia junto com o corte. O Molde Lab acha essas peças,
põe sozinho os **filetes** (as pontes que seguram cada uma) e exporta em SVG ou em G-code para
máquinas GRBL. Foi feito para placas de PVC e roda no navegador do computador.

![Mesa de trabalho com o logo de exemplo e os filetes em amarelo](docs/app.png)

## Como rodar

1. Instale o [Node.js](https://nodejs.org) 22.12 ou mais novo.
2. Baixe o projeto: botão **Code › Download ZIP** nesta página, ou `git clone https://github.com/gustavofks/molde-lab.git`.
3. Na pasta do projeto, rode:

   ```bash
   npm install
   npm run dev
   ```

4. Abra http://localhost:5173 no navegador.

## Como usar

1. **Abra** o logo em PDF, AI, SVG, PNG ou JPG. Arquivo todo em curvas é cortado pelas curvas originais.
2. **Escolha um estilo** de filete: Estêncil, Faixas, Faixas finas, Por letra ou Mínimo.
3. **Ajuste**, se quiser: arraste linhas, crie filetes e ligue ou desligue pedaços.
4. **Confira** o resumo embaixo: ele avisa se alguma peça vai cair ou se há partes finas demais.
5. **Exporte** em SVG ou G-code, ou monte uma **chapa** com várias placas. **Salvar** guarda o projeto para continuar depois.

## Antes de cortar

- Os arquivos ainda não foram validados em máquina real. Confira as medidas no programa do laser, simule
  com o laser desligado e teste numa sobra, sempre ao lado da máquina.
- **PVC solta cloro ao queimar:** faz mal à saúde e enferruja a máquina. Use exaustão forte e siga as
  normas do seu laser.

## Licença

[MIT](LICENSE)
