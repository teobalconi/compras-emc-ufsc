-- Allow a distinct spreadsheet source for each planning stage.
alter table fontes_planilha
  drop constraint if exists fontes_planilha_source_key_check;

alter table fontes_planilha
  add constraint fontes_planilha_source_key_check
  check (
    source_key in (
      'planejamento',
      'planejamento_etapa_1',
      'planejamento_etapa_2',
      'planejamento_etapa_3',
      'planejamento_etapa_4',
      'planejamento_etapa_5',
      'execucao'
    )
  );

insert into fontes_planilha (source_key, spreadsheet_id, gid, intervalo) values
  ('planejamento_etapa_1', '', '', 'A5:P'),
  ('planejamento_etapa_2', '', '', 'A5:P'),
  ('planejamento_etapa_3', '', '', 'A5:P'),
  ('planejamento_etapa_4', '', '', 'A5:P'),
  ('planejamento_etapa_5', '', '', 'A5:P')
on conflict (source_key) do nothing;
