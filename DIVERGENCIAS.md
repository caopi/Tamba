# Divergências entre a implementação e o documento de requisitos

Lista viva dos pontos em que o Tamba, **de propósito**, faz diferente do que o
documento de requisitos descreve. Serve para corrigir o documento na entrega
final. Cada item tem o motivo em uma linha; o detalhe técnico está na
[ARQUITETURA.md](ARQUITETURA.md).

Ao mudar algo que se afaste do documento, acrescente uma linha aqui.

## Divergências

| Requisito | Implementação | Motivo |
| --- | --- | --- |
| RNF-08 — aplicativo móvel nativo | Aplicação web responsiva (React + Vite), sem app nativo; instala no celular como PWA (ícone e tela cheia, sem modo offline) | Um semestre, sem tempo para manter duas bases de código; a web cobre celular e computador |
| REQ-25, RNF-10 — modo offline | Não há modo offline: toda ação precisa de conexão | Sincronização offline (fila local, conflitos) não cabe no escopo do semestre |
| Área administrativa | Não há área de admin separada: as ações de admin (UC002, UC010, UC011, UC012) aparecem dentro das telas normais, só para admin | Menos telas para construir e testar, e o admin modera onde o conteúdo está |
| Banimento de usuário | Desativação simples (ativar/desativar), sem motivo, prazo nem histórico | Cobre o efeito necessário (a pessoa sai do app) sem um sistema de moderação completo |
| Armazenamento das fotos | Em disco local do servidor durante o desenvolvimento | Ninguém do grupo precisa de conta em serviço externo; produção exigiria armazenamento de objetos (S3, Cloudinary) |
| RGN-01 — conta só ativa após confirmar o e-mail | A confirmação existe, mas fica desligada por padrão (`REQUIRE_EMAIL_VERIFICATION`); o e-mail sai no terminal da API, sem SMTP | Tira o atrito do desenvolvimento; liga-se com uma variável para a demonstração |
| REQ-32 — "puxar para atualizar" | Não há gesto nem botão: o feed busca de novo cada vez que a tela é aberta ou a aba muda | O botão "Atualizar" saiu para limpar o topo do feed; o gesto de puxar é próprio de app móvel |
| UC012 — manter pesqueiro (**acréscimo**: o documento vai do UC001 ao UC011) | O admin cadastra, edita e desativa/reativa pesqueiros no próprio Registrar Captura, como o UC010 faz com as espécies; pesqueiro com captura só é desativado | Pesqueiro fecha e surge o tempo todo: a lista não pode depender de um commit no repositório. Ao corrigir o documento, entra como "Manter pesqueiro", ao lado do UC010 "Manter espécie" |
| REQ-35 — escolher a ordem do feed | A escolha (engajamento ou mais recentes) fica nas Configurações, como preferência da conta, e não no próprio feed; o padrão é engajamento (curtidas + comentários) | Tira um controle do topo do feed; quem prefere a ordem cronológica escolhe uma vez |

## Interpretações

Pontos em que o documento admite mais de uma leitura e o projeto escolheu uma.

| Requisito | Leitura adotada | Motivo |
| --- | --- | --- |
| Unidade de medida (kg/lb) | "lb" vale como sistema imperial inteiro: libras **e polegadas** | Quem pesa em libras mede em polegadas; misturar libras com centímetros seria estranho |
| RGN-13 — localização exata | Protege só a coordenada; o nome do local digitado pelo autor continua visível | O nome é um rótulo que o autor escreveu de propósito no post (ver o comentário em `catch.service.js`) |

## Estrutura do documento de modelagem

Pontos em que [docs/modelagem/](docs/modelagem/README.md) se afasta do template da
disciplina.

| Template | Documento | Motivo |
| --- | --- | --- |
| Capítulo 3 — Codificação (`capitulo03Codificacao.tex`, `fontes/`) | Removido; a Conclusão passa a ser o capítulo 3 | A entrega já inclui o código no repositório e no .zip; repetir trechos no PDF seria redundante |
| Protótipos em seção própria, com as figuras | Seção curta, sem figuras; as telas ficam junto das especificações que as citam | A figura aparece ao lado do texto que a usa, e são telas reais, não protótipos |
| Sem diagrama de sequência | Seção "Diagrama de sequência" depois do diagrama de classes de domínio | O diagrama de Registrar Captura mostra a validação da faixa plausível (RGN-08) |
| Especificações em um ou dois quadros, sem legenda | Tantos quadros quantos o caso de uso pedir, com legenda e fonte | O UC 0004 não cabe em dois, e todo quadro precisa de legenda e fonte |
