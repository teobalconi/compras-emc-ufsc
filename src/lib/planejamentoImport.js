import { parseGoogleSheetCsv } from './googleSheets.js';
import { indexarItensPlanejamento } from './planejamentoItemMatching.js';

const CAMPOS_IDENTIDADE = [
  'num_item',
  'qtd_total',
  'processo',
  'responsavel_pesquisa',
  'item_comp',
  'item_excl',
  'dem_excl',
  'pecul',
  'cod_siasg',
  'codigo_item',
  'unidade_medida',
  'descricao_resumida',
  'especificacao',
  'detalhamento',
  'valor_unitario',
  'sd',
];

const CAMPOS_NUMERICOS = new Set(['qtd_total', 'valor_unitario']);

export function parseValorEmcCtc(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) return 0;
  const normalizado = texto.replace(/[R$\s]/g, '');
  const numero = Number(
    normalizado.includes(',')
      ? normalizado.replace(/\./g, '').replace(',', '.')
      : normalizado
  );
  if (!Number.isFinite(numero)) {
    throw new Error(`O valor "${texto}" na coluna EMC/CTC não é numérico.`);
  }
  return numero;
}

function limitesIntervalo(range) {
  const normalizado = String(range || '').trim().split('!').pop().replace(/\$/g, '');
  const match = normalizado.match(/^([A-Z]+)(\d*)(?::([A-Z]+)?(\d*))?$/i);
  if (!match) {
    throw new Error('Informe um intervalo A1 válido para EMC/CTC, por exemplo BQ5:BQ.');
  }
  const inicio = match[2] ? Number(match[2]) : 1;
  const fim = match[4] ? Number(match[4]) : null;
  if (fim !== null && fim < inicio) {
    throw new Error('O intervalo EMC/CTC configurado está invertido.');
  }
  return { inicioCabecalho: inicio, inicioDados: inicio + 1, fim };
}

export function extrairEmcCtcDaPlanilha(csv, intervaloEmcCtc) {
  const { inicioDados, fim } = limitesIntervalo(intervaloEmcCtc);
  const linhas = parseGoogleSheetCsv(csv, intervaloEmcCtc, {
    includeRowNumbers: true,
    includeEmptyRows: true,
  });
  const cabecalho = Object.keys(linhas[0] || {}).find((chave) => chave !== '__source_row');
  if (String(cabecalho || '').trim().toLocaleLowerCase('pt-BR') !== 'emc/ctc') {
    throw new Error('O intervalo EMC/CTC precisa começar na célula do cabeçalho, por exemplo BQ5:BQ.');
  }
  const valoresPorLinha = new Map(
    linhas.map((linha) => [linha.__source_row, linha[cabecalho]])
  );
  return { valoresPorLinha, inicioDados, fim };
}

export function associarEmcCtcAosItens(itens, emcPlanilha) {
  const erros = [];
  const itensComEmc = itens.map((item) => {
    const linha = item.__source_row;
    if (linha < emcPlanilha.inicioDados) {
      erros.push({ linha, motivo: 'linha anterior ao início da coluna EMC/CTC' });
      return item;
    }
    if (emcPlanilha.fim !== null && linha > emcPlanilha.fim) {
      erros.push({ linha, motivo: 'linha fora do intervalo EMC/CTC configurado' });
      return item;
    }
    try {
      const valor = parseValorEmcCtc(emcPlanilha.valoresPorLinha.get(linha) ?? '');
      return { ...item, emc_ctc: valor };
    } catch (error) {
      erros.push({ linha, motivo: error.message });
      return item;
    }
  });
  return { itens: itensComEmc, erros };
}

function normalizarCampo(campo, valor) {
  if (CAMPOS_NUMERICOS.has(campo)) {
    const numero = Number(valor ?? 0);
    return (Number.isFinite(numero) ? numero : 0).toFixed(2);
  }
  return String(valor ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

function assinaturaItem(item) {
  return JSON.stringify(CAMPOS_IDENTIDADE.map((campo) => normalizarCampo(campo, item[campo])));
}

/**
 * Compara os itens lidos da planilha com os itens já gravados na etapa.
 * Itens idênticos são pareados por posição (resolve duplicatas da planilha sem ambiguidade);
 * itens ausentes são inseridos e os existentes têm apenas o EMC/CTC atualizado.
 */
export function planejarImportacaoItens({ itensPlanilha, itensExistentes }) {
  const existentes = itensExistentes || [];
  const porAssinatura = new Map();
  for (const item of existentes) {
    const assinatura = assinaturaItem(item);
    const lista = porAssinatura.get(assinatura) || [];
    lista.push(item);
    porAssinatura.set(assinatura, lista);
  }

  const indice = indexarItensPlanejamento(existentes);
  const idsReservados = new Set();
  const atualizacoes = [];
  const insercoes = [];

  function associar(itemExistente, itemPlanilha) {
    idsReservados.add(itemExistente.id);
    const emcCtc = itemPlanilha.emc_ctc;
    if (typeof emcCtc === 'number' && Number(itemExistente.emc_ctc || 0) !== emcCtc) {
      atualizacoes.push({ id: itemExistente.id, emc_ctc: emcCtc });
    }
  }

  for (const itemPlanilha of itensPlanilha) {
    const candidatosExatos = porAssinatura.get(assinaturaItem(itemPlanilha)) || [];
    const candidatoExato = candidatosExatos.find((item) => !idsReservados.has(item.id));
    if (candidatoExato) {
      associar(candidatoExato, itemPlanilha);
      continue;
    }

    const correspondencia = indice.buscar(itemPlanilha, idsReservados);
    if (correspondencia.status === 'encontrado') {
      associar(correspondencia.item, itemPlanilha);
      continue;
    }

    const dados = { ...itemPlanilha };
    delete dados.__source_row;
    insercoes.push(dados);
  }

  return {
    atualizacoes,
    insercoes,
    existentesSemCorrespondencia: existentes.length - idsReservados.size,
  };
}
