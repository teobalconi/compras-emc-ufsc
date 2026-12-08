import test from 'node:test';
import assert from 'node:assert/strict';
import { indexarItensPlanejamento } from '../src/lib/planejamentoItemMatching.js';

test('associa por código, processo e descrição quando o número do item diverge', () => {
  const existente = {
    id: 'item-1',
    num_item: '2',
    codigo_item: '077.42.292161',
    processo: '23080.016349/2026-63',
    descricao_resumida: 'BANCADA PARA LABORATÓRIO',
  };
  const indice = indexarItensPlanejamento([existente]);

  const resultado = indice.buscar(
    { ...existente, num_item: 'ERRO!' },
    new Set()
  );

  assert.equal(resultado.status, 'encontrado');
  assert.equal(resultado.item.id, 'item-1');
});

test('não associa se a chave alternativa também identificar vários itens', () => {
  const itens = [
    { id: 'item-1', num_item: '2', codigo_item: '077.42.292161', processo: '23080', descricao_resumida: 'Bancada' },
    { id: 'item-2', num_item: '3', codigo_item: '077.42.292161', processo: '23080', descricao_resumida: 'Bancada' },
  ];
  const indice = indexarItensPlanejamento(itens);

  const resultado = indice.buscar(
    { num_item: 'ERRO!', codigo_item: '077.42.292161', processo: '23080', descricao_resumida: 'Bancada' },
    new Set()
  );

  assert.deepEqual(resultado, { status: 'ambiguo' });
});

test('desambigua itens repetidos com quantidade, preço e especificação', () => {
  const itens = [
    {
      id: 'item-1',
      num_item: '2',
      codigo_item: '077.42.292161',
      processo: '23080',
      descricao_resumida: 'Bancada',
      qtd_total: 2,
      valor_unitario: 15308.66,
      especificacao: 'Bancada para laboratório',
      unidade_medida: 'UN',
      cod_siasg: '',
    },
    {
      id: 'item-2',
      num_item: '3',
      codigo_item: '077.42.292161',
      processo: '23080',
      descricao_resumida: 'Bancada',
      qtd_total: 4,
      valor_unitario: 15308.66,
      especificacao: 'Bancada para laboratório',
      unidade_medida: 'UN',
      cod_siasg: '',
    },
  ];
  const indice = indexarItensPlanejamento(itens);

  const resultado = indice.buscar(
    {
      ...itens[0],
      num_item: 'ERRO!',
      item_comp: '',
      item_excl: '',
      dem_excl: '',
      pecul: '',
      responsavel_pesquisa: '',
    },
    new Set()
  );

  assert.equal(resultado.status, 'encontrado');
  assert.equal(resultado.item.id, 'item-1');
});

test('preserva a associação por número quando ele identifica um item único', () => {
  const existente = { id: 'item-1', num_item: '2', codigo_item: '', processo: '', descricao_resumida: '' };
  const indice = indexarItensPlanejamento([existente]);

  const resultado = indice.buscar(
    {
      num_item: '2',
      codigo_item: 'codigo alterado',
      processo: 'processo alterado',
      descricao_resumida: 'Descrição alterada',
    },
    new Set()
  );

  assert.equal(resultado.status, 'encontrado');
  assert.equal(resultado.item.id, 'item-1');
});
