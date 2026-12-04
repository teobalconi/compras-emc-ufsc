alter table fontes_planilha
  add column if not exists intervalo_emc_ctc text not null default 'BQ5:BQ';
