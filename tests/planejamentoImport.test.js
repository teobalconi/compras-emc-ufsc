import test from 'node:test';
import assert from 'node:assert/strict';
import {
  associarEmcCtcAosItens,
  extrairEmcCtcDaPlanilha,
  planejarImportacaoItens,
} from '../src/lib/planejamentoImport.js';

function csvComEmcCtc(linhasEmc) {
  return [
    'titulo',
    'linha 2',
    'linha 3',
    'linha 4',
    ['"Nº Item"', '"Código do item"', 'Processo', '"Descrição Resumida"', '"EMC/CTC"'].join(','),
    ...linhasEmc.map(
      ([numItem, codigo, processo, descricao, emc], indice) =>
        `${numItem},${codigo},${processo},${descricao},${emc},,linha${indice}`
    ),
  ].join('\n');
}

test('lê a coluna EMC/CTC a partir do cabeçalho do intervalo configurado', () => {
  const csv = csvComEmcCtc([
    ['1', '001', '23080', 'Parafuso', '10'],
    ['2', '002', '23080', 'Porca', ''],
  ]);

  const emc = extrairEmcCtcDaPlanilha(csv, 'E5:E');

  assert.equal(emc.inicioDados, 6);
  assert.equal(emc.fim, null);
  assert.equal(emc.valoresPorLinha.get(6), '10');
  assert.equal(emc.valoresPorLinha.get(7), '');
});

test('rejeita intervalo EMC/CTC sem o cabeçalho EMC/CTC', () => {
  const csv = csvComEmcCtc([['1', '001', '23080', 'Parafuso', '10']]);

  assert.throws(() => extrairEmcCtcDaPlanilha(csv, 'D5:D'), /cabeçalho/);
});

test('associa o EMC/CTC pela linha da planilha, com célula vazia valendo 0', () => {
  const csv = csvComEmcCtc([
    ['1', '001', '23080', 'Parafuso', '10'],
    ['2', '002', '23080', 'Porca', ''],
  ]);
  const emc = extrairEmcCtcDaPlanilha(csv, 'E5:E');

  const { itens, erros } = associarEmcCtcAosItens(
    [
      { __source_row: 6, num_item: '1' },
      { __source_row: 7, num_item: '2' },
    ],
    emc
  );

  assert.deepEqual(erros, []);
  assert.deepEqual(
    itens.map((item) => item.emc_ctc),
    [10, 0]
  );
});

test('informa linhas fora do intervalo ou com valor não numérico no EMC/CTC', () => {
  const csv = csvComEmcCtc([['1', '001', '23080', 'Parafuso', 'abc']]);
  const emc = extrairEmcCtcDaPlanilha(csv, 'E5:E');

  const { erros } = associarEmcCtcAosItens(
    [
      { __source_row: 5, num_item: '0' },
      { __source_row: 6, num_item: '1' },
    ],
    emc
  );

  assert.equal(erros.length, 2);
  assert.match(erros[0].motivo, /anterior ao início/);
  assert.match(erros[1].motivo, /não é numérico/);
});

test('pareia itens duplicados por posição e atualiza EMC/CTC sem criar novos itens', () => {
  const item = {
    num_item: '2',
    qtd_total: 4,
    processo: '23080',
    responsavel_pesquisa: 'EMC',
    item_comp: 'Não',
    item_excl: '',
    dem_excl: '',
    pecul: '',
    cod_siasg: '',
    codigo_item: '077.42.292161',
    unidade_medida: 'UN',
    descricao_resumida: 'Bancada',
    especificacao: 'Bancada para laboratório',
    detalhamento: '',
    valor_unitario: 15308.66,
    sd: '',
  };
  const itensExistentes = [
    { id: 'item-1', ...item, emc_ctc: 0, created_at: '2026-01-01' },
    { id: 'item-2', ...item, emc_ctc: 0, created_at: '2026-01-02' },
  ];
  const itensPlanilha = [
    { ...item, __source_row: 36, emc_ctc: 3 },
    { ...item, __source_row: 37, emc_ctc: 5 },
  ];

  const plano = planejarImportacaoItens({ itensPlanilha, itensExistentes });

  assert.deepEqual(plano.insercoes, []);
  assert.deepEqual(plano.atualizacoes, [
    { id: 'item-1', emc_ctc: 3 },
    { id: 'item-2', emc_ctc: 5 },
  ]);
});

test('inclui novos itens já com EMC/CTC e atualiza apenas os existentes', () => {
  const existente = {
    id: 'item-1',
    num_item: '1',
    qtd_total: 2,
    processo: '23080',
    responsavel_pesquisa: 'EMC',
    item_comp: 'Não',
    item_excl: '',
    dem_excl: '',
    pecul: '',
    cod_siasg: '',
    codigo_item: '001',
    unidade_medida: 'UN',
    descricao_resumida: 'Parafuso',
    especificacao: '',
    detalhamento: '',
    valor_unitario: 10,
    sd: '',
    emc_ctc: 0,
  };
  const { id: _id, ...dadosItem } = existente;
  const itensExistentes = [existente];
  const itensPlanilha = [
    { ...dadosItem, __source_row: 6, emc_ctc: 7 },
    {
      ...dadosItem,
      num_item: '2',
      codigo_item: '002',
      descricao_resumida: 'Porca',
      __source_row: 7,
      emc_ctc: 1,
    },
  ];

  const plano = planejarImportacaoItens({ itensPlanilha, itensExistentes });

  assert.deepEqual(plano.atualizacoes, [{ id: 'item-1', emc_ctc: 7 }]);
  assert.equal(plano.insercoes.length, 1);
  assert.equal(plano.insercoes[0].descricao_resumida, 'Porca');
  assert.equal(plano.insercoes[0].emc_ctc, 1);
  assert.equal('__source_row' in plano.insercoes[0], false);
});

test('não altera EMC/CTC quando a coluna não foi configurada', () => {
  const existente = {
    id: 'item-1',
    num_item: '1',
    qtd_total: 2,
    processo: '23080',
    descricao_resumida: 'Parafuso',
    valor_unitario: 10,
    emc_ctc: 9,
  };

  const { id: _id, ...dadosItem } = existente;
  const plano = planejarImportacaoItens({
    itensPlanilha: [{ ...dadosItem, __source_row: 6 }],
    itensExistentes: [existente],
  });

  assert.deepEqual(plano.atualizacoes, []);
  assert.deepEqual(plano.insercoes, []);
});

test('atualiza item existente mesmo quando o número do item diverge na planilha', () => {
  const existente = {
    id: 'item-1',
    num_item: '2',
    qtd_total: 4,
    processo: '23080',
    responsavel_pesquisa: 'EMC',
    item_comp: 'Não',
    item_excl: '',
    dem_excl: '',
    pecul: '',
    cod_siasg: '',
    codigo_item: '077.42.292161',
    unidade_medida: 'UN',
    descricao_resumida: 'Bancada',
    especificacao: 'Bancada para laboratório',
    detalhamento: '',
    valor_unitario: 15308.66,
    sd: '',
    emc_ctc: 0,
  };

  const { id: _id, ...dadosItem } = existente;
  const plano = planejarImportacaoItens({
    itensPlanilha: [{ ...dadosItem, num_item: 'ERRO!', __source_row: 36, emc_ctc: 4 }],
    itensExistentes: [existente],
  });

  assert.deepEqual(plano.atualizacoes, [{ id: 'item-1', emc_ctc: 4 }]);
  assert.deepEqual(plano.insercoes, []);
});
