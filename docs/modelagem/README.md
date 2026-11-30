# Modelagem do Tamba (LaTeX)

Fontes do documento da disciplina Análise Orientada a Objetos (BRAAOOB), no
template da Profa. Dra. Ana Paula Müller Giancoli (abnTeX2). O PDF entregue é
gerado a partir desta pasta.

## Como compilar (Overleaf)

1. Gere um ZIP com o **conteúdo** desta pasta (o `.tex` mestre na raiz do ZIP).
   Da raiz do repositório, com tudo commitado:

   ```bash
   git archive --format=zip -o modelagem.zip HEAD:docs/modelagem
   ```

2. No Overleaf: *New Project* → *Upload Project* → escolha o ZIP.
3. Em *Menu*: *Compiler* = **pdfLaTeX** e *Main document* =
   `ProjetoSemestral_BRAAOOB.tex`.
4. Clique em *Recompile* **duas vezes**: a primeira gera as citações (BibTeX) e o
   sumário, a segunda resolve as referências cruzadas.
5. Confira antes de baixar o PDF:
   - em *Logs*, nenhum `undefined reference`, `undefined citation` ou
     `Float too large`;
   - no PDF, nenhuma ocorrência de `??` (Ctrl+F).

Se aparecer `Float too large` em um quadro de especificação, mova as últimas
linhas dele para o quadro seguinte do mesmo caso de uso.

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| `ProjetoSemestral_BRAAOOB.tex` | Mestre: pacotes, dados da capa e ordem dos capítulos |
| `pre01Capa.tex` | Capa (do template, sem alteração) |
| `capitulo01Introducao.tex` | Introdução |
| `capitulo02Desenvolvimento.tex` | Arquitetura, requisitos, casos de uso, especificações e diagramas |
| `capitulo04Conclusao.tex` | Conclusão |
| `referencias.bib`, `url6023.sty` | Referências e estilo de URL da ABNT |
| `imagens/` | Logo da capa, diagramas (`fig_*`) e telas (`prot_*`) |

Não há `capitulo03Codificacao.tex`: o motivo está no
[DIVERGENCIAS.md](../../DIVERGENCIAS.md).
