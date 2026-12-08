# Compras EMC - Planejamento e Execução

Aplicação React/Vite que unifica Planejamento e Execução em um único sistema. Mantém cinco etapas independentes, cronograma por ano, saldos/pedidos e avisos. Os dados ficam no Supabase; o site e as automações são publicados/executados pelo GitHub.

## O que está implementado

- Planejamento das etapas 1 a 5, cada uma com cadastro, edição, busca geral, filtros por coluna e importação/exportação CSV. As colunas da tabela podem ser ocultadas; itens e acompanhamento de processos são armazenados separadamente. EMC/CTC pode ser sincronizado separadamente por etapa a partir da coluna BQ, e os dados importados podem ser limpos por etapa e ano.
- Dados isolados por ano. O cronograma pode ser copiado para o ano seguinte e todas as suas datas, atividades, responsáveis e duração podem ser atualizadas.
- Fontes Google Sheets independentes e configuráveis para cada etapa do Planejamento, além da fonte de Execução. Cada etapa aceita seu próprio link, gid ou nome da aba e intervalo A1.
- Saldo anual, atas vigentes e pedidos/empenhos com recálculo de saldo no banco.
- Acesso por e-mail e senha, com link de primeiro acesso e recuperação de senha por e-mail. A equipe ativa pode consultar e filtrar os dados; somente `teo.balconi@ufsc.br` é administrador e proprietário.
- E-mails automáticos por GitHub Actions: alerta diário de início, alerta de término em 7 dias, resumo mensal das atividades que começam no mês, resumo mensal de atas com saldo que vencem no mês e alerta de vencimento em exatamente 30 dias.
- Integração com Google Agenda: cria um evento de período e um evento de término por atividade, evitando duplicatas. A prévia de remoção de eventos com "CRONOGRAMA" não apaga nada; a exclusão de todos os eventos do ano atual exige confirmação no app e a palavra `APAGAR` em disparos manuais do GitHub Actions.
- Acionamento manual seguro via Supabase Edge Function. O token do GitHub fica no Supabase e não é incluído no JavaScript público.

## Configuração inicial

### 1. Configure o banco e a autenticação no Supabase

1. Crie um projeto no [Supabase](https://supabase.com).
2. Em um banco novo, execute `supabase/schema.sql` e depois `supabase/seed.sql` no **SQL Editor**.
3. Para atualizar um banco já existente, faça backup e execute as migrações em `supabase/migrations/` na ordem dos nomes. `20261130_annual_sources_access.sql` cria os campos anuais; `20261204_per_stage_planning_sources.sql` habilita uma fonte por etapa; `20261205_emc_ctc_interval.sql` adiciona o intervalo EMC/CTC; `20261205_owner_managed_team_access.sql` habilita a equipe gerenciável e restringe todas as alterações à conta proprietária; `20261207_atas_vigentes_import.sql` cria a importação independente de Atas Vigentes; `20261207_team_email_preferences.sql` adiciona a preferência individual de recebimento de e-mails. Se as migrações anteriores já foram aplicadas, execute somente as que ainda faltam.
4. Em **Authentication > Providers**, habilite o provedor de e-mail.
5. Em **Authentication > URL Configuration**, configure:
   - Site URL: `https://teobalconi.github.io/compras-emc-ufsc/`
   - Redirect URLs: `https://teobalconi.github.io/compras-emc-ufsc/**` e `http://localhost:5173/**` (os links de convite e redefinição acrescentam parâmetros à URL).

O acesso é concedido aos endereços ativos em `equipe`. A conta `teo.balconi@ufsc.br` é proprietária e não pode ser desativada ou removida. Outros membros podem consultar e aplicar filtros; as políticas RLS também bloqueiam alterações no banco para qualquer conta que não seja a proprietária. Na configuração da equipe, o proprietário pode ativar/desativar o acesso e controlar separadamente o recebimento de e-mails de cada membro ativo.

Na aba **Atas Vigentes**, o proprietário pode importar a planilha DCOM configurada em **Equipe, Grupos & E-mails**. Cada importação substitui a lista anterior pelo novo conteúdo; o Saldo Anual continua separado.

Na tela de acesso, membros existentes podem entrar com senha, pedir o link de primeiro acesso ou redefinir a senha. Para um novo membro: adicione-o em **Equipe, Grupos & E-mails**, depois use **Enviar link de primeiro acesso** na linha correspondente. O link recebido permite definir a senha. Ao editar o e-mail de um membro, envie um novo link para o endereço atualizado.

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

Os botões de automação e convite chamam Edge Functions que verificam a sessão e a conta proprietária. O token do GitHub precisa ficar como secret **do Supabase**, não no navegador.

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
   npx.cmd supabase functions deploy invite-team-member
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

1. Em **Equipe, Grupos & E-mails > Fontes das planilhas**, configure separadamente o link e o `gid` (ou nome da aba) de cada etapa. A planilha de exemplo usa `A5:P` para os itens e `BQ5:BQ` para EMC/CTC; ambos os intervalos vêm como padrão nas cinco etapas e podem ser alterados. O importador trata a linha 5 como cabeçalho.
2. Configure também a fonte de Execução. Use o nome `Saldo Anual` para a aba de saldo; a primeira aba do arquivo de Execução contém a lista de equipe, não o saldo. Para importar o acompanhamento de processos, configure a fonte da etapa para a aba correspondente e o intervalo com as colunas `Processo`, `Pesquisa de Preço`, `Grupo` e `SD`.
3. Antes de importar, selecione o ano e a etapa de destino. Use **Importar planilha da Etapa [n]** ou **Importar EMC/CTC da Etapa [n]**; itens são acrescentados, enquanto processos com a mesma chave são atualizados. O botão EMC/CTC sincroniza os itens existentes usando as mesmas linhas da planilha; valores vazios na coluna configurada são definidos como zero. **Limpar dados da Etapa [n]** apaga somente itens e processos já importados no app para a etapa e o ano selecionados; exige confirmação e não altera a planilha Google. A pesquisa geral continua disponível, e cada coluna da tabela também tem seu próprio filtro. Use **Mostrar/ocultar colunas** para personalizar a tabela.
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
