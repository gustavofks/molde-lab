# Como contribuir

1. Crie uma branch a partir da `main`: `feat/nome-curto`, `fix/nome-curto` ou `docs/nome-curto`.
2. Faça uma mudança por vez. Mudança no núcleo ganha teste em `tests/core/`; na interface, em `tests/e2e/`.
3. Antes de abrir a PR, rode:

   ```bash
   npm run typecheck
   npm test
   npm run build
   npm run test:e2e   # precisa do Microsoft Edge instalado
   ```

4. Escreva commits no formato `tipo: descrição` (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`).

## Regras do código

- `src/core` não importa nada de DOM. `src/config` tem só dados.
- Mudança em filete ou linha precisa funcionar nos dois caminhos: imagem e vetor.
- Cores da interface só por variáveis de `src/styles.css`, nos temas claro e escuro.
- Textos da interface em português do Brasil.

## Logos

Não envie logos de clientes nem marcas de terceiros, em arquivos, testes ou capturas de tela.
Use os exemplos do projeto. Arquivos particulares podem ficar em `refs/`, que o Git ignora; os PDFs
dessa pasta entram nos testes de interface da sua máquina.
