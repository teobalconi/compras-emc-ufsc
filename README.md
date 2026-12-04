# Compras EMC - Planejamento e Execução

Aplicação React/Vite que unifica Planejamento e Execução em um único sistema. Mantém cinco etapas independentes, cronograma por ano, saldos/pedidos e avisos. Os dados ficam no Supabase; o site e as automações são publicados/executados pelo GitHub.

## O que está implementado

- Planejamento das etapas 1 a 5, cada uma com cadastro, edição, busca e importação/exportação CSV. Itens e acompanhamento de processos são armazenados separadamente e podem ser importados para qualquer etapa.
- Dados isolados por ano. O cronograma pode ser copiado para o ano seguinte e todas as suas datas, atividades, responsáveis e duração podem ser atualizadas.
- Fontes Google Sheets configuráveis por link, gid ou nome da aba e intervalo A1; importação direta do CSV publicado ou importação de arquivo CSV.
- Saldo anual, atas vigentes e pedidos/empenhos com recálculo de saldo no banco.
- Acesso por link mágico de e-mail e autorização baseada na tabela `equipe`.
- E-mails automáticos por GitHub Actions: alerta diário de início, alerta de término em 7 dias, resumo mensal das atividades que começam no mês, resumo mensal de atas com saldo que vencem no mês e alerta de vencimento em exatamente 30 dias.
- Integração com Google Agenda: cria um evento de período e um evento de término por atividade, evitando duplicatas. A prévia de remoção de eventos com "CRONOGRAMA" não apaga nada; a exclusão de todos os eventos do ano atual exige confirmação no app e a palavra `APAGAR` em disparos manuais do GitHub Actions.
- Acionamento manual seguro via Supabase Edge Function. O token do GitHub fica no Supabase e não é incluído no JavaScript público.

## Configuração inicial

### 1. Configure o banco e a autenticação no Supabase

1. Crie um projeto no [Supabase](https://supabase.com).
2. Em um banco novo, execute `supabase/schema.sql` e depois `supabase/seed.sql` no **SQL Editor**.
3. Para atualizar um banco já existente, faça backup e execute `supabase/migrations/20261130_annual_sources_access.sql`. Essa migração cria os campos anuais, as fontes de importação e remove da tabela `equipe` e-mails fora da lista autorizada.
4. Em **Authentication > Providers**, habilite o provedor de e-mail.
5. Em **Authentication > URL Configuration**, configure:
   - Site URL: `https://teobalconi.github.io/compras-emc-ufsc/`
   - Redirect URLs: `https://teobalconi.github.io/compras-emc-ufsc/` e `http://localhost:5173/`

O acesso é validado no frontend e por políticas RLS no banco. A lista fixa é `teo.balconi@ufsc.br`, `chefia.emc@contato.ufsc.br` e `compras.emc@contato.ufsc.br`; adicionar outra pessoa pela interface não é permitido.

### 2. Cadastre os secrets do GitHub Actions

No repositório, abra **Settings > Secrets and variables > Actions > New repository secret** e cadastre:

| Secret | Valor/uso |
| --- | --- |
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Chave pública `anon`/publishable do Supabase |
| `SUPABASE_URL` | A mesma URL do projeto |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave `service_role`; usada apenas pelo job de automações |
| `SMTP_HOST` | Host SMTP, por exemplo `smtp.gmail.com` |
| `SMTP_PORT` | Porta SMTP SSL, normalmente `465` |
| `SMTP_USER` | Endereço de e-mail remetente |
| `SMTP_PASS` | Senha de app do provedor de e-mail |

Para usar os comandos de Google Agenda, cadastre também:

| Secret | Valor/uso |
| --- | --- |
| `GOOGLE_CALENDAR_ID` | ID da agenda compartilhada |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | JSON da Service Account com acesso de edição à agenda |

Nunca use a chave `service_role`, a senha SMTP ou a chave privada Google como variável `VITE_*`: variáveis desse tipo são incorporadas ao site público.

### 3. Configure as funções protegidas do Supabase

O botão de automação chama uma Edge Function que verifica a sessão e a participação ativa na equipe antes de despachar um workflow. O token do GitHub precisa ficar como secret **do Supabase**, não no navegador.

1. Crie um Fine-grained Personal Access Token no GitHub para `teobalconi/compras-emc-ufsc`, com permissão **Actions: Read and write**.
2. Na raiz do projeto, crie localmente o arquivo `.env.functions` com:

   ```dotenv
   GITHUB_ACTIONS_TOKEN=cole_o_token_aqui
   GITHUB_REPOSITORY=teobalconi/compras-emc-ufsc
   ```

3. No terminal, execute:

   ```powershell
   npx.cmd supabase login
   npx.cmd supabase link --project-ref SEU_PROJECT_REF
   npx.cmd supabase secrets set --env-file .env.functions
   npx.cmd supabase functions deploy trigger-automation
   npx.cmd supabase functions deploy import-google-sheet
   ```

   O `SEU_PROJECT_REF` aparece na URL do projeto ou em **Project Settings > General**.
4. Apague o arquivo `.env.functions` depois do envio. Ele está excluído pelo `.gitignore`; nunca o envie ao GitHub ou compartilhe. O Supabase fornece `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` às Edge Functions em runtime. A função de importação lê somente links do Google Sheets e exige que a planilha esteja liberada para leitura por link. Se os dados não puderem ser públicos para quem tiver o link, use a importação manual por CSV.

### 4. Publique o site

1. No GitHub, abra **Settings > Pages** e selecione **GitHub Actions** como fonte de publicação.
2. Confirme que os secrets `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão cadastrados.
3. Faça commit e push do projeto para a branch `main`.
4. O workflow `Deploy GitHub Pages` compila e publica o site após o push. Consulte o resultado em **Actions**.

O endereço deste repositório é `https://teobalconi.github.io/compras-emc-ufsc/`.

### 5. Configure as fontes e carregue os dados das planilhas

1. Em **Equipe, Grupos & E-mails > Fontes das planilhas**, revise o link e o `gid` ou nome da aba. Planejamento vem pré-configurado com o `gid` da aba de itens; Execução aponta para `Saldo Anual`. A primeira aba do arquivo de Execução é a lista de equipe, não o saldo.
2. Revise o intervalo A1. Planejamento usa `A1:R`; Execução usa `A1:M`, cobrindo todos os campos do saldo. Para importar o acompanhamento de processos da aba `Etapa 3`, altere temporariamente o identificador da fonte Planejamento para `Etapa 3`, use `A1:D` e salve. O importador reconhece `Processo`, `Pesquisa de Preço`, `Grupo` e `SD` e grava esses dados separadamente dos itens.
3. Antes de importar, selecione o ano e a etapa de destino. Use **Importar planilha configurada** ou **Importar CSV**; itens são acrescentados, enquanto processos com a mesma chave são atualizados. A aba `Etapa 1` do arquivo fornecido contém a equipe: somente os três endereços autorizados são cadastrados, e os demais não recebem acesso.
4. Importe os dados para cada uma das cinco etapas escolhendo a etapa de destino. As etapas 2, 4 e 5 usam os mesmos campos; os grupos são carregados pelo `seed.sql`.
5. Na aba **Cronograma Anual & Agenda**, use **Criar cronograma de [ano seguinte]**, revise as datas copiadas e ajuste duração, atividade e responsáveis. O seletor de ano no cabeçalho alterna os registros do ciclo.

As abas e cabeçalhos usados pelos scripts foram verificados: Execução lê a aba `Saldo Anual`, e o planejamento mantém o cronograma e os cinco destinos de etapa. A lista da aba `Etapa 1` é representada pela equipe autorizada; os campos da aba `Etapa 3` são armazenados no acompanhamento de processos.

### 6. Ative e teste os avisos

O workflow `Automações Compras EMC` executa alertas às 07h e 08h (horário de Brasília); no primeiro dia do mês, também envia os resumos mensais. O GitHub pode iniciar execuções agendadas com atraso.

Antes de depender dos avisos, confira os secrets de SMTP e execute um teste em **Equipe, Grupos & E-mails**. Os testes de e-mail são enviados somente ao primeiro membro ativo da equipe. Compartilhe a agenda com a Service Account e revise cuidadosamente os dados antes de sincronizar ou apagar eventos.

## Desenvolvimento local

1. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
2. Instale e execute:

   ```powershell
   npm.cmd ci
   npm.cmd run dev
   ```

3. Para validar a compilação:

   ```powershell
   npm.cmd run build
   ```
