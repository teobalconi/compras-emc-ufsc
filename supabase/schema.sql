-- ============================================================================
-- SCHEMA COMPLETO: [Compras EMC] PLANEJAMENTO & EXECUÇÃO (2025-26)
-- Execute este script no SQL Editor do Supabase antes de rodar o seed.sql
-- ============================================================================

-- 1. EQUIPE (compartilhada entre Planejamento, Execução e destinatários de e-mail)
create table if not exists equipe (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null unique,
  etapas text,
  responsavel text,
  ativo boolean default true,
  recebe_emails boolean not null default true,
  created_at timestamptz default now()
);
create unique index if not exists equipe_email_lower_unique
  on equipe (lower(email));

-- 2. GRUPOS POR ETAPA (Etapas 1 a 5)
create table if not exists grupos_etapa (
  id uuid primary key default gen_random_uuid(),
  etapa int not null check (etapa between 1 and 5),
  grupo text not null,
  descricao text
);

-- 3. CRONOGRAMA ANUAL (Planejamento)
create table if not exists cronograma_anual (
  id uuid primary key default gen_random_uuid(),
  ano int not null default 2026,
  etapa_nome text not null,
  etapa_num int not null check (etapa_num between 1 and 5),
  tipo text not null check (tipo in ('Inserção', 'Execução')),
  atividade text not null,
  responsavel text default 'Unidades',
  dias_uteis int not null,
  data_inicio date,
  data_fim date
);

-- 4. PLANEJAMENTO - ITENS DAS 5 ETAPAS (18 colunas padronizadas)
create table if not exists planejamento_itens (
  id uuid primary key default gen_random_uuid(),
  ano int not null default 2026,
  etapa int not null check (etapa between 1 and 5),
  num_item text,
  qtd_total numeric(12,2) default 0,
  processo text,
  responsavel_pesquisa text,
  item_comp text,
  item_excl text,
  dem_excl text,
  pecul text,
  cod_siasg text,
  codigo_item text,
  unidade_medida text default 'UN',
  descricao_resumida text not null,
  especificacao text,
  detalhamento text,
  valor_unitario numeric(14,2) default 0,
  valor_total numeric(14,2) generated always as (coalesce(qtd_total, 0) * coalesce(valor_unitario, 0)) stored,
  emc_ctc numeric(12,2) default 0,
  sd text,
  created_at timestamptz default now()
);

-- Acompanhamento por processo (aba de status da Etapa 3)
create table if not exists planejamento_processos (
  id uuid primary key default gen_random_uuid(),
  ano int not null default 2026,
  etapa int not null check (etapa between 1 and 5),
  processo text not null,
  pesquisa_preco text,
  grupo text,
  sd text,
  created_at timestamptz default now(),
  unique (ano, etapa, processo, grupo, sd)
);

-- 5. EXECUÇÃO - SALDO ANUAL
create table if not exists saldo_anual (
  id uuid primary key default gen_random_uuid(),
  ano int not null default 2026,
  setor text not null default 'EMC/CTC',
  edital_oficio text not null,
  item text not null,
  codigo text,
  unidade text default 'UN',
  descricao text not null,
  licitado numeric(12,2) default 0,
  saldo_total numeric(12,2) default 0,
  qt_def_setor numeric(12,2) default 0,
  saldo_setor numeric(12,2) default 0,
  valor_unitario numeric(14,2) default 0,
  fim_vigencia date not null,
  detalhamento text,
  created_at timestamptz default now()
);

-- 6. EXECUÇÃO - REGISTRO DE PEDIDOS / EMPENHOS (abate automaticamente do saldo_setor)
create table if not exists execucao_pedidos (
  id uuid primary key default gen_random_uuid(),
  ano int not null default 2026,
  saldo_item_id uuid references saldo_anual(id) on delete restrict,
  data_pedido date not null default current_date,
  solicitante text not null,
  laboratorio_setor text,
  quantidade numeric(12,2) not null check (quantidade > 0),
  numero_sd_empenho text,
  status text default 'Solicitado' check (status in ('Solicitado', 'Empenhado', 'Entregue', 'Cancelado')),
  observacao text,
  created_at timestamptz default now()
);

-- 7. FONTES CONFIGURÁVEIS PARA IMPORTAÇÃO DE PLANILHAS
create table if not exists fontes_planilha (
  source_key text primary key check (
    source_key in (
      'planejamento',
      'planejamento_etapa_1',
      'planejamento_etapa_2',
      'planejamento_etapa_3',
      'planejamento_etapa_4',
      'planejamento_etapa_5',
      'atas_vigentes',
      'execucao'
    )
  ),
  spreadsheet_id text not null,
  gid text not null default '',
  intervalo text not null default '',
  intervalo_emc_ctc text not null default 'BQ5:BQ',
  updated_at timestamptz not null default now()
);

-- Snapshot da planilha de Atas Vigentes, substituído por completo a cada importação.
create table if not exists atas_vigentes_importacao (
  id smallint primary key default 1 check (id = 1),
  registros jsonb not null default '[]'::jsonb,
  importado_em timestamptz not null default now()
);

-- Trigger: Recalcula saldo_setor automaticamente a partir de qt_def_setor menos pedidos ativos
create or replace function recalcular_saldo_item(p_saldo_id uuid) returns void as $$
begin
  if p_saldo_id is null then
    return;
  end if;

  update saldo_anual
  set saldo_setor = qt_def_setor - coalesce((
    select sum(quantidade)
    from execucao_pedidos
    where saldo_item_id = p_saldo_id
      and status <> 'Cancelado'
  ), 0)
  where id = p_saldo_id;
end;
$$ language plpgsql;

create or replace function recalcular_saldo_setor() returns trigger as $$
begin
  if tg_op = 'UPDATE' and old.saldo_item_id is distinct from new.saldo_item_id then
    perform recalcular_saldo_item(old.saldo_item_id);
  end if;
  perform recalcular_saldo_item(coalesce(new.saldo_item_id, old.saldo_item_id));
  return null;
end;
$$ language plpgsql;

drop trigger if exists trg_atualiza_saldo_setor on execucao_pedidos;
create trigger trg_atualiza_saldo_setor
after insert or update or delete on execucao_pedidos
for each row execute function recalcular_saldo_setor();

-- 8. VIEW: ATAS VIGENTES (consolida os pregões ativos a partir do Saldo Anual)
drop view if exists atas_vigentes;
create view atas_vigentes
with (security_invoker = true) as
select
  ano,
  edital_oficio,
  setor,
  min(fim_vigencia) as fim_vigencia,
  (min(fim_vigencia) - current_date) as dias_restantes,
  count(*) as total_itens,
  sum(saldo_setor) as soma_saldo_unidades,
  sum(saldo_setor * valor_unitario) as valor_saldo_disponivel,
  case
    when min(fim_vigencia) < current_date then 'Vencida'
    when (min(fim_vigencia) - current_date) <= 30 then 'Vence em 30 dias'
    else 'Vigente'
  end as status_ata
from saldo_anual
group by ano, edital_oficio, setor
order by fim_vigencia asc;

-- Função SECURITY DEFINER para checar autorização sem causar recursão infinita na tabela equipe
create or replace function is_equipe_admin()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'teo.balconi@ufsc.br';
$$;

create or replace function is_equipe_autorizada()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select is_equipe_admin() or exists (
    select 1
    from public.equipe e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and e.ativo = true
  );
$$;

create or replace function proteger_proprietario_equipe()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if lower(old.email) = 'teo.balconi@ufsc.br' then
      raise exception 'A conta proprietária não pode ser removida.';
    end if;
    return old;
  end if;

  if lower(old.email) = 'teo.balconi@ufsc.br'
    and (lower(new.email) <> 'teo.balconi@ufsc.br' or new.ativo is distinct from true) then
    raise exception 'O e-mail e o acesso da conta proprietária não podem ser alterados.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_proprietario_equipe on equipe;
create trigger trg_proteger_proprietario_equipe
before update or delete on equipe
for each row execute function proteger_proprietario_equipe();

-- A equipe ativa pode consultar; somente a conta proprietária pode alterar dados.
alter table equipe enable row level security;
alter table grupos_etapa enable row level security;
alter table cronograma_anual enable row level security;
alter table planejamento_itens enable row level security;
alter table planejamento_processos enable row level security;
alter table saldo_anual enable row level security;
alter table execucao_pedidos enable row level security;
alter table fontes_planilha enable row level security;
alter table atas_vigentes_importacao enable row level security;

drop policy if exists "Acesso equipe autorizada" on equipe;
drop policy if exists "Equipe: leitura autorizada" on equipe;
drop policy if exists "Equipe: insercao allowlist" on equipe;
drop policy if exists "Equipe: atualizacao allowlist" on equipe;
drop policy if exists "Equipe: exclusao allowlist" on equipe;
drop policy if exists "equipe_read_active_members" on equipe;
drop policy if exists "equipe_owner_manage" on equipe;
create policy "Equipe: leitura autorizada" on equipe
  for select using (
    is_equipe_admin()
    or (
      lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and ativo = true
    )
  );
create policy "equipe_owner_manage" on equipe
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso grupos" on grupos_etapa;
drop policy if exists "members_read_groups" on grupos_etapa;
drop policy if exists "owner_manage_groups" on grupos_etapa;
create policy "Acesso grupos" on grupos_etapa
  for select using (is_equipe_autorizada());
create policy "owner_manage_groups" on grupos_etapa
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso cronograma" on cronograma_anual;
drop policy if exists "members_read_schedule" on cronograma_anual;
drop policy if exists "owner_manage_schedule" on cronograma_anual;
create policy "Acesso cronograma" on cronograma_anual
  for select using (is_equipe_autorizada());
create policy "owner_manage_schedule" on cronograma_anual
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso planejamento" on planejamento_itens;
drop policy if exists "members_read_planning" on planejamento_itens;
drop policy if exists "owner_manage_planning" on planejamento_itens;
create policy "Acesso planejamento" on planejamento_itens
  for select using (is_equipe_autorizada());
create policy "owner_manage_planning" on planejamento_itens
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso processos planejamento" on planejamento_processos;
drop policy if exists "members_read_planning_processes" on planejamento_processos;
drop policy if exists "owner_manage_planning_processes" on planejamento_processos;
create policy "Acesso processos planejamento" on planejamento_processos
  for select using (is_equipe_autorizada());
create policy "owner_manage_planning_processes" on planejamento_processos
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso saldo" on saldo_anual;
drop policy if exists "members_read_balance" on saldo_anual;
drop policy if exists "owner_manage_balance" on saldo_anual;
create policy "Acesso saldo" on saldo_anual
  for select using (is_equipe_autorizada());
create policy "owner_manage_balance" on saldo_anual
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso execucao" on execucao_pedidos;
drop policy if exists "members_read_orders" on execucao_pedidos;
drop policy if exists "owner_manage_orders" on execucao_pedidos;
create policy "Acesso execucao" on execucao_pedidos
  for select using (is_equipe_autorizada());
create policy "owner_manage_orders" on execucao_pedidos
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "Acesso fontes planilha" on fontes_planilha;
drop policy if exists "members_read_sheet_sources" on fontes_planilha;
drop policy if exists "owner_manage_sheet_sources" on fontes_planilha;
create policy "Acesso fontes planilha" on fontes_planilha
  for select using (is_equipe_autorizada());
create policy "owner_manage_sheet_sources" on fontes_planilha
  for all using (is_equipe_admin()) with check (is_equipe_admin());

drop policy if exists "members_read_imported_atas" on atas_vigentes_importacao;
drop policy if exists "owner_manage_imported_atas" on atas_vigentes_importacao;
create policy "members_read_imported_atas" on atas_vigentes_importacao
  for select using (is_equipe_autorizada());
create policy "owner_manage_imported_atas" on atas_vigentes_importacao
  for all using (is_equipe_admin()) with check (is_equipe_admin());
