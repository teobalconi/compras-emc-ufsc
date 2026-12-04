-- Upgrade existing installations to annual datasets, configurable sheet sources,
-- and the fixed three-address allowlist.
alter table cronograma_anual add column if not exists ano int not null default 2026;
alter table planejamento_itens add column if not exists ano int not null default 2026;
alter table saldo_anual add column if not exists ano int not null default 2026;
alter table execucao_pedidos add column if not exists ano int not null default 2026;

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
alter table planejamento_processos enable row level security;

create table if not exists fontes_planilha (
  source_key text primary key check (
    source_key in (
      'planejamento',
      'planejamento_etapa_1',
      'planejamento_etapa_2',
      'planejamento_etapa_3',
      'planejamento_etapa_4',
      'planejamento_etapa_5',
      'execucao'
    )
  ),
  spreadsheet_id text not null,
  gid text not null default '',
  intervalo text not null default '',
  intervalo_emc_ctc text not null default 'BQ5:BQ',
  updated_at timestamptz not null default now()
);
alter table fontes_planilha enable row level security;

delete from equipe
where lower(email) not in (
  'teo.balconi@ufsc.br',
  'chefia.emc@contato.ufsc.br',
  'compras.emc@contato.ufsc.br'
);

insert into equipe (nome, email, etapas, responsavel) values
  ('Téo Balconi', 'teo.balconi@ufsc.br', 'execução / planejamento', 'Téo Balconi'),
  ('Chefia EMC', 'chefia.emc@contato.ufsc.br', 'recebimento', 'Tadeu Butze'),
  ('Compras EMC', 'compras.emc@contato.ufsc.br', null, null)
on conflict (email) do update set
  nome = excluded.nome,
  etapas = excluded.etapas,
  responsavel = excluded.responsavel,
  ativo = true;

insert into fontes_planilha (source_key, spreadsheet_id, gid, intervalo) values
  ('planejamento', '1A3nMXjihKmZ8GNbTrX4t_BQuTQpGv-AkkUiouEJyDv0', '1415263767', 'A1:R'),
  ('execucao', '1b4nIlo6qI07kmDiC3QW5H_IsXZLfQGlLEtKO4_H8rzA', 'Saldo Anual', 'A1:M')
on conflict (source_key) do nothing;

create or replace function is_equipe_autorizada()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.equipe e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and lower(e.email) in (
        'teo.balconi@ufsc.br',
        'chefia.emc@contato.ufsc.br',
        'compras.emc@contato.ufsc.br'
      )
      and e.ativo = true
  );
$$;

drop policy if exists "Acesso equipe autorizada" on equipe;
drop policy if exists "Equipe: leitura autorizada" on equipe;
drop policy if exists "Equipe: insercao allowlist" on equipe;
drop policy if exists "Equipe: atualizacao allowlist" on equipe;
drop policy if exists "Equipe: exclusao allowlist" on equipe;
create policy "Equipe: leitura autorizada" on equipe
  for select using (is_equipe_autorizada());
create policy "Equipe: insercao allowlist" on equipe
  for insert with check (
    is_equipe_autorizada()
    and lower(email) in (
      'teo.balconi@ufsc.br',
      'chefia.emc@contato.ufsc.br',
      'compras.emc@contato.ufsc.br'
    )
  );
create policy "Equipe: atualizacao allowlist" on equipe
  for update using (
    is_equipe_autorizada()
    and lower(email) in (
      'teo.balconi@ufsc.br',
      'chefia.emc@contato.ufsc.br',
      'compras.emc@contato.ufsc.br'
    )
  ) with check (
    is_equipe_autorizada()
    and lower(email) in (
      'teo.balconi@ufsc.br',
      'chefia.emc@contato.ufsc.br',
      'compras.emc@contato.ufsc.br'
    )
  );
create policy "Equipe: exclusao allowlist" on equipe
  for delete using (
    is_equipe_autorizada()
    and lower(email) in (
      'teo.balconi@ufsc.br',
      'chefia.emc@contato.ufsc.br',
      'compras.emc@contato.ufsc.br'
    )
  );

drop policy if exists "Acesso fontes planilha" on fontes_planilha;
create policy "Acesso fontes planilha" on fontes_planilha
  for all using (is_equipe_autorizada()) with check (is_equipe_autorizada());

drop policy if exists "Acesso processos planejamento" on planejamento_processos;
create policy "Acesso processos planejamento" on planejamento_processos
  for all using (is_equipe_autorizada()) with check (is_equipe_autorizada());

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
