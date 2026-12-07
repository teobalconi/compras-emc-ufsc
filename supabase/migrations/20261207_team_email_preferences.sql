alter table public.equipe
  add column if not exists recebe_emails boolean not null default true;
