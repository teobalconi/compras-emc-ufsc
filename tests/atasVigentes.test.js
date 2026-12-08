import test from 'node:test';
import assert from 'node:assert/strict';
import { mapearAtasImportadas } from '../src/lib/atasVigentes.js';

const cabecalho = [
  '"Processo\n(clique para acessar documentos e despachos)"',
  'Objeto',
  '"Pregão\n(clique para verificar itens e fornecedores)"',
  'Início Vigência',
  'Final Vigência',
  'Etapa do Calendário',
  'Itens compartilhados e/ou observações',
].join(',');

test('importa registros sem datas de vigência e mantém as datas vazias', () => {
  const csv = [
    'Título,,,,,,',
    cabecalho,
    '23080.013190/2021-11,Permanente - Aquisição de Pianos de Cauda,140/2021,,,Sem etapa,',
    '23080.026747/2022-64,Móveis sob medida,251/2022,-,-,3/2022,',
  ].join('\n');

  assert.deepEqual(mapearAtasImportadas(csv, 'A2:G'), [{
    processo: '23080.013190/2021-11',
    objeto: 'Permanente - Aquisição de Pianos de Cauda',
    pregao: '140/2021',
    inicio_vigencia: null,
    fim_vigencia: null,
    etapa_calendario: 'Sem etapa',
    observacoes: '',
  }, {
    processo: '23080.026747/2022-64',
    objeto: 'Móveis sob medida',
    pregao: '251/2022',
    inicio_vigencia: null,
    fim_vigencia: null,
    etapa_calendario: '3/2022',
    observacoes: '',
  }]);
});

test('rejeita datas preenchidas inválidas e informa a linha da planilha', () => {
  const csv = [
    'Título,,,,,,',
    cabecalho,
    '23080.013190/2021-11,Pianos,140/2021,31/02/2021,01/01/2022,Sem etapa,',
  ].join('\n');

  assert.throws(() => mapearAtasImportadas(csv, 'A2:G'), /linha 3/);
});
