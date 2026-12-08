alter table public.fontes_planilha
  drop constraint if exists fontes_planilha_source_key_check;

alter table public.fontes_planilha
  add constraint fontes_planilha_source_key_check
  check (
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
  );

insert into public.fontes_planilha (source_key, spreadsheet_id, gid, intervalo)
values (
  'atas_vigentes',
  '1X2pixUw_Bk1dDryFujYHFHzD8v1JRrAX-xjwr_J_mxw',
  '1682132196',
  'A2:G'
)
on conflict (source_key) do nothing;

create table if not exists public.atas_vigentes_importacao (
  id smallint primary key default 1 check (id = 1),
  registros jsonb not null default '[]'::jsonb,
  importado_em timestamptz not null default now()
);

alter table public.atas_vigentes_importacao enable row level security;

drop policy if exists "members_read_imported_atas" on public.atas_vigentes_importacao;
drop policy if exists "owner_manage_imported_atas" on public.atas_vigentes_importacao;
create policy "members_read_imported_atas" on public.atas_vigentes_importacao
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_imported_atas" on public.atas_vigentes_importacao
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());
