update public.equipe
set email = lower(trim(email))
where email <> lower(trim(email));

create unique index if not exists equipe_email_lower_unique
  on public.equipe (lower(email));

insert into public.equipe (nome, email, ativo)
values ('Téo Balconi', 'teo.balconi@ufsc.br', true)
on conflict (email) do update set ativo = true;

create or replace function public.is_equipe_admin()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'teo.balconi@ufsc.br';
$$;

create or replace function public.is_equipe_autorizada()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select public.is_equipe_admin() or exists (
    select 1
    from public.equipe e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and e.ativo = true
  );
$$;

create or replace function public.proteger_proprietario_equipe()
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

drop trigger if exists trg_proteger_proprietario_equipe on public.equipe;
create trigger trg_proteger_proprietario_equipe
before update or delete on public.equipe
for each row execute function public.proteger_proprietario_equipe();

alter table public.equipe enable row level security;
alter table public.grupos_etapa enable row level security;
alter table public.cronograma_anual enable row level security;
alter table public.planejamento_itens enable row level security;
alter table public.planejamento_processos enable row level security;
alter table public.saldo_anual enable row level security;
alter table public.execucao_pedidos enable row level security;
alter table public.fontes_planilha enable row level security;

drop policy if exists "Acesso equipe autorizada" on public.equipe;
drop policy if exists "Equipe: leitura autorizada" on public.equipe;
drop policy if exists "Equipe: insercao allowlist" on public.equipe;
drop policy if exists "Equipe: atualizacao allowlist" on public.equipe;
drop policy if exists "Equipe: exclusao allowlist" on public.equipe;
drop policy if exists "equipe_read_active_members" on public.equipe;
drop policy if exists "equipe_owner_manage" on public.equipe;
create policy "equipe_read_active_members" on public.equipe
  for select using (
    public.is_equipe_admin()
    or (
      lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and ativo = true
    )
  );
create policy "equipe_owner_manage" on public.equipe
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso grupos" on public.grupos_etapa;
drop policy if exists "members_read_groups" on public.grupos_etapa;
drop policy if exists "owner_manage_groups" on public.grupos_etapa;
create policy "members_read_groups" on public.grupos_etapa
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_groups" on public.grupos_etapa
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso cronograma" on public.cronograma_anual;
drop policy if exists "members_read_schedule" on public.cronograma_anual;
drop policy if exists "owner_manage_schedule" on public.cronograma_anual;
create policy "members_read_schedule" on public.cronograma_anual
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_schedule" on public.cronograma_anual
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso planejamento" on public.planejamento_itens;
drop policy if exists "members_read_planning" on public.planejamento_itens;
drop policy if exists "owner_manage_planning" on public.planejamento_itens;
create policy "members_read_planning" on public.planejamento_itens
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_planning" on public.planejamento_itens
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso processos planejamento" on public.planejamento_processos;
drop policy if exists "members_read_planning_processes" on public.planejamento_processos;
drop policy if exists "owner_manage_planning_processes" on public.planejamento_processos;
create policy "members_read_planning_processes" on public.planejamento_processos
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_planning_processes" on public.planejamento_processos
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso saldo" on public.saldo_anual;
drop policy if exists "members_read_balance" on public.saldo_anual;
drop policy if exists "owner_manage_balance" on public.saldo_anual;
create policy "members_read_balance" on public.saldo_anual
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_balance" on public.saldo_anual
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso execucao" on public.execucao_pedidos;
drop policy if exists "members_read_orders" on public.execucao_pedidos;
drop policy if exists "owner_manage_orders" on public.execucao_pedidos;
create policy "members_read_orders" on public.execucao_pedidos
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_orders" on public.execucao_pedidos
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());

drop policy if exists "Acesso fontes planilha" on public.fontes_planilha;
drop policy if exists "members_read_sheet_sources" on public.fontes_planilha;
drop policy if exists "owner_manage_sheet_sources" on public.fontes_planilha;
create policy "members_read_sheet_sources" on public.fontes_planilha
  for select using (public.is_equipe_autorizada());
create policy "owner_manage_sheet_sources" on public.fontes_planilha
  for all using (public.is_equipe_admin())
  with check (public.is_equipe_admin());
