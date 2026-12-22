# FitCore — plataforma de gestão de academias

Monorepo do SaaS descrito em `ultra-prompt-app-academia.md`.

```
supabase/
  migrations/   # ordem importa; nunca altere schema pelo dashboard
  tests/        # roda no CI, falha o build
apps/
  panel/        # painel da academia (React + Vite + Tailwind)
  mobile/       # app do aluno e do treinador (Expo + React Native)
  agent/        # agente da catraca (Node + SQLite embutido)
  desktop/      # FitCore para PC — painel + agente num instalador só
packages/
  core/         # regras de negócio puras, testadas — dinheiro e acesso
scripts/db.sh   # Postgres local descartável, sem Docker
```

## FitCore para PC (`apps/desktop`)

```bash
npm --prefix apps/panel run dev     # o painel precisa estar no ar em dev
npm --prefix apps/desktop run dev
```

O produto que o dono instala. **Não precisa de mini-PC**: o programa roda na
máquina que já está na recepção e fala direto com a catraca.

Um instalador, duas peças:

- **O agente** roda no processo principal do Electron, sempre — decide o acesso,
  fala com a catraca, sincroniza com a nuvem.
- **O painel** é a janela que o dono abre para gerenciar.

Fechar a janela **não** derruba nada: o ícone na bandeja segura o serviço. Essa
separação é a razão de o arquivo existir — se o controle de acesso dependesse da
janela estar aberta, a academia abriria às 6h com a catraca morta porque alguém
clicou no X ontem à noite. E o item "Encerrar" no menu diz, com todas as letras,
que a catraca deixa de funcionar.

Detalhes que só aparecem em campo: os bancos ficam em `userData`, não junto do
executável — em Windows, "Program Files" é somente leitura para usuário comum, e
o SQLite falharia com um erro que ninguém na recepção sabe interpretar. E há
trava de instância única: duas cópias disputando a mesma catraca produzem giros
duplicados.

O painel é a **mesma** base de código do navegador. `contextIsolation` fica
ligado e o Node não é exposto ao renderer: código de navegador não ganha acesso
ao disco só porque hoje está dentro do Electron.

A aba **Catraca** do painel é a única que muda de comportamento entre os dois
mundos. No programa ela mostra lotação, fila de eventos, estado da nuvem, o feed
de giros ao vivo e a liberação manual. No navegador ela **explica** que isso vive
no programa instalado — tela vazia sem explicação faz o usuário achar que
quebrou. E a razão é honesta: a catraca está na rede local da academia, e o
navegador não alcança equipamento de rede interna, nem deveria.

## Edge Functions do agente (`supabase/functions`)

O outro lado da catraca: `agent-sync` (delta de autorizados), `agent-events`
(ingestão da fila) e `agent-heartbeat`.

São finas de propósito. A idempotência, a permanência e a pontuação moram em
`app.ingest_access_event`, no banco — onde estão o índice único e a transação.
A fila do agente é at-least-once por desenho, então o mesmo giro **chega** duas
vezes; garantir que não duplique numa função que pode ter duas instâncias em
paralelo seria ilusão. E um giro escreve em três tabelas: metade escrita gera
lotação errada e ranking injusto, com a causa impossível de achar depois.

Efeito colateral bom: a lógica roda no `psql` do CI, sem subir Deno.

Em todas elas a unidade vem do **token**, nunca do corpo da requisição — aceitar
`unitId` do cliente entregaria a base de alunos de qualquer academia a quem
copiasse um binário do mini-PC de uma recepção.

## Agente da catraca (`apps/agent`)

```bash
npm --prefix apps/agent test        # 32 testes
npm --prefix apps/agent run rehearsal  # ensaio ponta a ponta
```

O ensaio sobe uma nuvem falsa, o agente e uma catraca virtual, e roda o ciclo
inteiro: sincroniza a lista, espelha no equipamento, gira com credencial
conhecida e desconhecida, registra a saída, sobe os eventos e desliga de forma
ordenada. É como verificar isso sem hardware — e como demonstrar o sistema numa
reunião sem levar catraca.

Em modo virtual, cada linha na entrada padrão é uma credencial apresentada:

```bash
echo "cartao-123" | npm --prefix apps/agent run dev
```

A peça que a maioria erra (§2.3). A catraca fica na LAN da academia, o backend
na nuvem, e elas não se falam. O agente é a ponte — e, principalmente, a
**autoridade que decide sozinha quando a ponte cai**.

Se o acesso dependesse da nuvem, uma queda de internet fecharia a academia.
Inaceitável. Aqui o pior caso é "alguém que acabou de vencer entrou uma vez", em
vez de "ninguém entra". Não é escolha difícil.

21 testes cobrindo o que quebra na prática: decisão local com a nuvem fora, fila
que não perde evento quando o envio falha, deduplicação do mesmo giro (leitor
facial repete), lotação que não fica negativa quando alguém sai sem ter entrado,
os três modos de contingência escolhidos pelo dono, e a saída que **nunca** é
barrada — trancar alguém dentro da academia é problema de segurança, não de
cobrança.

O driver de hardware fica atrás de uma interface (`TurnstileDriver`): a
`VirtualDriver` permite construir e validar tudo isso antes de a Control iD
chegar na mesa, e vira o modo de demonstração comercial — o sistema inteiro roda
num notebook, sem levar catraca para a reunião.

Persistência em `node:sqlite`, embutido no Node 22+. Sem dependência nativa para
compilar, que é o que permite empacotar com `pkg` e instalar em 500 academias
sem enviar técnico.

## Núcleo de regras (`packages/core`)

```bash
npm --prefix packages/core test
```

Funções puras, sem React, sem banco, sem rede — consumidas pelo painel, pelo app
e (em breve) pelo agente da catraca. É o "pacote comum" do §12 do briefing, e o
lugar onde dinheiro e liberação de acesso são decididos **uma vez só**.

O briefing avisa duas vezes que essas duas áreas não vão para produção sem teste
automatizado. São 58 testes cobrindo os casos que quebram no balcão:

**Dinheiro** — centavos como tipo nominal (`preco + quantidade` não compila),
rateio que preserva o total (R$ 100 em 3 dá 33,34 + 33,33 + 33,33, nunca 99,99),
fim de mês preservado (31/01 + 1 mês = 28/02), contrato que termina no último dia
de vigência e não no primeiro dia sem acesso, proporcional pelos dias reais do
mês, multa uma vez e juros por dia, congelamento que estende a data final com
limite anual, e competência mês a mês.

**Acesso** — `decideAccess` é a função que o agente da catraca vai executar
dentro da academia, sem internet, em menos de 200ms. A ordem das checagens é
deliberada: vai da causa estrutural para a circunstancial, para que a auditoria
registre o motivo **real**. Um aluno cancelado que tenta entrar fora do horário
com a academia cheia é registrado como "cancelado" — que é o que a recepção
precisa saber para resolver.

O app já consome esse núcleo: a catraca não tem mais `if` improvisado, e a tela
mostra o motivo da negativa **antes** do giro, para a recepção resolver a
pendência sem o aluno passar vergonha na frente da fila.

**Estado:** camada de dados completa e testada; painel web e app mobile
navegáveis, ambos sobre adaptadores de dados mockados.

## App (aluno, treinador e dono)

```bash
npm --prefix apps/mobile install
npm --prefix apps/mobile run web     # abre no navegador
npm --prefix apps/mobile run ios     # simulador iOS
npm --prefix apps/mobile run android
```

Um binário só, com a navegação trocada pelo papel (§6). A tela inicial oferece
os dois caminhos reais — entrar com código/QR e criar academia — mais atalhos de
demonstração, rotulados como tal.

### Cada academia com a própria cara

O dono cria a academia escolhendo nome, logo (imagem ou símbolo) e uma das seis
combinações de cor. A paleta é aplicada em tempo real na prévia, e passa a valer
para o app de todos os alunos daquela academia. Todas as combinações são sobre
preto fosco: fundo claro com neon fica ilegível numa academia, que é escura por
natureza — a liberdade fica na cor de marca, o contraste é garantido.

Tecnicamente, `src/theme.ts` expõe um objeto de cores **vivo**: `applyPalette`
sobrescreve as chaves e avisa os assinantes. Por isso nenhum estilo usa
`StyleSheet.create` com cor congelada — todos são avaliados no render.

### Entrada do aluno

O aluno não cria conta. O vínculo já existe, criado pela academia no cadastro; o
que ele faz é reivindicá-lo. Ao cadastrar, sai um código curto (`VOLT-K7M2P`,
sem caracteres ambíguos) e um QR que a recepção vira para o celular dele — mais
login e senha para quem prefere. Antes de entrar, o app mostra a marca e o nome
da academia encontrada, para confirmar: entrar na academia errada por código
trocado é caro de desfazer.

### Check-in pela catraca

Girou, entrou, contou — o aluno não marca presença nenhuma. Mais de uma entrada
por dia é normal e cada uma contabiliza: a primeira vale 10 pontos e as
seguintes 5. A saída vem do giro de saída, do botão "finalizar treino" no app,
ou do fechamento automático após 4 horas (a regra dos 5% da §3.3 — sem ele o
contador de lotação sobe para sempre e ninguém confia mais nele).

A aba **Catraca** no app do staff é essa mesma coisa vista de dentro: cada toque
equivale a um giro. Serve para operar manualmente e para demonstrar o fluxo
antes de o hardware chegar.

### Score e ranking

Mede **comportamento**: check-ins, sequência de dias e regularidade semanal.
Nunca peso, medida ou composição corporal — ranking corporal empurra para
restrição e vergonha, e vergonha reduz adesão a exercício (§7.2, §8.2). A janela
é de 30 dias, para que quem entrou este mês possa competir. É opt-in: quem não
quer participar não aparece e não é penalizado.

**Aluno** — início com marca da academia, sessão de treino em andamento, plano,
lotação ao vivo e previsão de horário vazio; treino com registro de séries,
carga pré-preenchida, motivo do exercício pulado e recorde pessoal celebrado na
hora; ranking; evolução por carga e tendência de peso; PIX copia-e-cola; perfil
com foto, bio, tempo de treino, LGPD e o modo "ocultar números".

**Treinador e dono** — carteira ordenada por urgência, quem está na academia
agora, catraca, ficha do aluno com restrições visíveis antes da prescrição,
montagem de treino com aviso de conflito com lesão, cadastro de máquinas e troca
de estado, cadastro de aluno em uma tela com código e QR de acesso. O dono ainda
edita marca e cores da academia em Conta.

### O que o aluno alcança

`apps/mobile/src/store.ts` reproduz no cliente o mesmo recorte da RLS: o aluno vê
só os próprios dados mais os agregados da unidade (lotação e horários); o
treinador vê apenas os alunos **atribuídos a ele**; o dono vê a unidade inteira.
A duplicação é deliberada e tem limite claro — serve para a UI não pedir o que
não pode ver e para explicar o bloqueio antes de o usuário bater nele. Quem
impede de verdade é a política no banco.

### Movimento e neon

`src/anim.tsx` e os helpers `glow`/`textGlow` em `src/theme.ts`. A regra: brilho
e animação só onde carregam informação — o que está ao vivo, o que está ativo, o
que a pessoa acabou de conquistar. Entrada escalonada mostra hierarquia, barra
que cresce mostra progresso, pulso mostra tempo real. Nada acima de ~350ms:
quem usa está com fila na recepção ou com o halter na mão.

## Painel

```bash
npm --prefix apps/panel install
npm --prefix apps/panel run dev
```

Telas: painel operacional, lista de alunos, ficha 360°, financeiro,
equipamentos e controle de acesso. Busca global em `/` ou `⌘K`.

Todo dado passa por `apps/panel/src/lib/data/index.ts`. Hoje o adaptador é um
mock com uma academia plausível — inadimplência real, catraca caída, aluno
sumido, máquina quebrada. Quando o Supabase subir, troca-se **esse arquivo** por
chamadas ao client e nenhum componente muda. É o mesmo princípio do driver de
catraca (§2.3): o que varia fica isolado num lugar só.

Decisões de UI que vieram direto do briefing:

- **Ordenação por urgência, nunca alfabética** (§6.1). A lista de alunos coloca
  vencido e sumido no topo.
- **Sumiço é relativo à pessoa** (§8.1). Quem treina 4×/semana e some por 7 dias
  é sinal forte; quem treina 1×/semana, não. O limiar é 2,5× o intervalo típico
  daquele aluno, não uma média da academia.
- **Restrição de saúde visível na lista de quem está na academia** (§11.2). Se
  algo acontecer, a informação não pode estar a três cliques.
- **Aba Saúde segue a §7 inteira.** Menor de 18 não tem composição corporal nem
  meta de peso. O modo "ocultar números" some com o peso absoluto e mostra só
  tendência. O bloco de IMC diz o limite da própria medida, não nomeia doença,
  não usa vermelho e termina num próximo passo pequeno.
- **Gráfico de peso mostra tendência, não pontos crus** (§5.3). A pesagem diária
  fica pontilhada ao fundo; a linha grossa é a média móvel.

## Como rodar

Sem Supabase CLI e sem Docker, usando o Postgres da própria máquina. O cluster
fica em `.db/` (ignorado pelo git) e não encosta em nenhum outro Postgres:

```bash
./scripts/db.sh reset   # cria o cluster, recria o banco e aplica as migrations
./scripts/db.sh test    # roda os dois testes
./scripts/db.sh shell   # psql no banco
./scripts/db.sh down    # derruba o cluster
```

Com a CLI do Supabase:

```bash
supabase db reset
```

Contra qualquer Postgres 15+ (as migrations trazem um shim que cria `auth.users`,
`auth.uid()` e os papéis `anon`/`authenticated`/`service_role` quando não
existem, então rodam em Postgres puro para teste):

```bash
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

Os três testes que precisam passar no CI a cada PR:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_coverage.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tenant_isolation.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/agent_ingestion.sql
```

`rls_coverage` falha se: alguma tabela com `tenant_id` estiver sem RLS; alguma
tabela tiver RLS habilitada e nenhuma política (nega tudo em silêncio, e você só
descobre em produção); alguma função `SECURITY DEFINER` estiver sem `search_path`
fixo; ou o `payment_ledger` perder a proteção de append-only.

`agent_ingestion` cobre o lado servidor da catraca — o reenvio do mesmo giro
que não pode abrir segunda permanência nem pagar pontos de novo, a segunda
entrada do dia valendo metade, a negativa que vira histórico sem pontuar, o giro
de saída perdido, e o delta de autorizados lendo a data do contrato ativo.

`tenant_isolation` prova que as políticas fazem a coisa certa: monta duas
academias concorrentes e tenta, de dentro de uma, ler o dinheiro da outra. Cobre
o recorte do treinador (só os alunos atribuídos a ele), a recepcionista sem
`finance.report`, o aluno sem sessão válida, o ledger recusando `UPDATE`, os
guardrails de saúde e a FK composta recusando mistura entre tenants. Roda em
transação com `rollback` — não suja o banco.

## O modelo em uma tela

```
tenants ──< units ──< memberships >── profiles          (profile = a PESSOA, global)
                        │
        ┌───────────────┼────────────────┬──────────────┬─────────────┐
     contracts       credentials    workout_programs  body_measurements
        │               │                │                │
     invoices      access_events    workout_days     health_screenings
        │               │                │
   payment_ledger  attendance_      workout_exercises
   revenue_          sessions            │
   recognitions                     workout_logs ──< workout_log_sets
```

## Decisões que divergem do briefing

**`profiles` não é `auth.users`.** No briefing, `profiles.id` referencia
`auth.users(id)`. Isso quebra o cadastro de 90 segundos (§4.3): a recepcionista
cria o aluno no balcão, e essa pessoa ainda não tem conta de login — talvez nunca
tenha. Aqui o profile tem id próprio e `auth_user_id` opcional, preenchido quando
a pessoa ativa o app.

**FKs compostas em toda relação.** Toda tabela filha referencia `(id, tenant_id)`
ou `(id, unit_id)` do pai, não apenas `id`. O efeito: misturar dados de dois
tenants numa mesma linha é rejeitado pelo banco antes de qualquer política de
RLS. O briefing trata RLS como rede de segurança (§1) — isto é o que está por
baixo dela.

**`unit_id` denormalizado nas tabelas filhas.** Contratos, faturas, treinos e
medidas carregam `unit_id`. Sem isso, cada política de RLS precisaria de um JOIN
até `memberships` — a cada linha avaliada. Com a FK composta, a denormalização
não pode divergir.

**Competência já no schema.** `revenue_recognitions` existe desde a primeira
migration, como manda a §11.1. Plano anual de R$ 1.200 = uma entrada de caixa e
doze linhas de competência.

**Guardrails de saúde como trigger, não como validação de tela.** As regras da
§7.3 (menor de 18 sem meta de peso e sem composição corporal, gestante sem meta
de perda, meta abaixo de IMC 18,5 bloqueada) estão em
`app.enforce_health_goal_guardrails` e `app.enforce_minor_measurement_limits`.
Regra de saúde implementada só na UI é regra que some no primeiro script de
importação, no primeiro app desatualizado, no primeiro cliente de API.

**Consentimento biométrico como constraint.** `credentials` só aceita uma
credencial facial ou digital ativa com `consent_granted_at` preenchido. A LGPD
exige consentimento específico e destacado para dado sensível (§9); aqui o banco
recusa a alternativa.

**`payment_ledger` e `audit_log` são append-only por trigger.** Correção no
ledger se faz com um lançamento `adjustment`, nunca editando a história.

## Modelo de permissões

Papéis vivem no `membership`, não no usuário — a mesma pessoa pode ser aluna na
unidade A e treinadora na B. As permissões finas estão em `role_permissions`, com
`min_plan_tier`: liberar um módulo num plano do SaaS é `INSERT`/`UPDATE` nessa
tabela, nunca deploy.

Duas famílias de política, aplicadas por geradores em `20260811120800_rls.sql`:

- **unit-scoped** — "tenho a permissão X nesta unidade?"
- **member-scoped** — "tenho a permissão X nesta unidade **e** posso ver **este**
  aluno?" O treinador tem `member.read` na unidade, mas só enxerga os alunos
  atribuídos a ele. É `app.can_access_membership` que faz esse recorte.

Sobre elas, políticas explícitas de *self*: o aluno lê a própria fatura sem ter
`finance.read`, porque é dono dela.

A distinção que mais importa na prática: o recepcionista tem `finance.read`
(precisa ver a fatura do aluno na frente dele) mas **não** tem `finance.report`
(o faturamento consolidado da unidade não é assunto dele).

## Pontos abertos para a revisão

1. **Custo das funções de RLS.** `has_permission` e `can_access_membership` são
   `STABLE` e reavaliadas por linha em varreduras grandes. Nos volumes da Fase 1
   (milhares de linhas por unidade) é irrelevante; em relatório de rede com
   centenas de milhares, vira gargalo. A saída natural é ler as unidades e
   permissões do JWT em vez do banco. Vale decidir agora se o token vai carregar
   isso, porque muda o fluxo de login.
2. **`payment_ledger` não tem política de INSERT.** Escrita só via service role
   (Edge Functions). Foi deliberado: nenhum cliente escreve no razão direto.
   Confirmar que o fluxo de conciliação vai passar por Edge Function.
3. **Um programa de treino ativo por aluno** (índice único parcial). Se a
   academia quiser prescrever musculação e corrida como programas paralelos, essa
   restrição precisa cair.
4. **`platform_admin` ignora RLS via `app.is_platform_admin()`.** A auditoria de
   impersonation depende de a Edge Function setar `app.impersonated_by` na
   sessão. Isso ainda não existe — é a próxima peça a construir.

## Próximo passo

Conforme a ordem do §12: tipos TypeScript gerados (`supabase gen types`) num
pacote compartilhado entre web, mobile e agente, e em seguida a camada de
serviços financeira **com testes antes do código** — vencimento, proporcional,
multa e juros.
