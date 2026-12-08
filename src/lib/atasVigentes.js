import { parseGoogleSheetCsv } from './googleSheets.js';
import { parseDataBRtoISO } from './utils.js';

function normalizarCabecalhoAta(valor) {
  return String(valor ?? '')
    .split(/\r?\n/)[0]
    .replace(/\([^)]*\)/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseDataAtaISO(valor) {
  const iso = parseDataBRtoISO(valor);
  if (!iso) return null;
  const [ano, mes, dia] = iso.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia
    ? iso
    : null;
}

export function mapearAtasImportadas(csv, intervalo) {
  const linhas = parseGoogleSheetCsv(csv, intervalo, { includeRowNumbers: true });
  if (!linhas.length) throw new Error('A planilha não contém atas para importar.');

  const cabecalhos = new Set(
    Object.keys(linhas[0])
      .filter((cabecalho) => cabecalho !== '__source_row')
      .map(normalizarCabecalhoAta)
  );
  const obrigatorios = ['processo', 'objeto', 'pregao', 'inicio vigencia', 'final vigencia'];
  const ausentes = obrigatorios.filter((cabecalho) => !cabecalhos.has(cabecalho));
  if (ausentes.length) {
    throw new Error(`Cabeçalhos ausentes na planilha de Atas Vigentes: ${ausentes.join(', ')}.`);
  }

  return linhas.flatMap((linha) => {
    const campos = Object.fromEntries(
      Object.entries(linha)
        .filter(([cabecalho]) => cabecalho !== '__source_row')
        .map(([cabecalho, valor]) => [
          normalizarCabecalhoAta(cabecalho),
          String(valor ?? '').trim(),
        ])
    );
    if (!campos.processo && !campos.objeto && !campos.pregao) return [];

    const inicioRaw = campos['inicio vigencia'] === '-' ? '' : campos['inicio vigencia'];
    const fimRaw = campos['final vigencia'] === '-' ? '' : campos['final vigencia'];
    const inicioVigencia = inicioRaw ? parseDataAtaISO(inicioRaw) : null;
    const fimVigencia = fimRaw ? parseDataAtaISO(fimRaw) : null;
    const numeroLinha = linha.__source_row;
    if ((inicioRaw && !inicioVigencia) || (fimRaw && !fimVigencia)) {
      throw new Error(`Data de vigência inválida na linha ${numeroLinha}; revise as colunas de início e fim.`);
    }

    return [{
      processo: campos.processo,
      objeto: campos.objeto,
      pregao: campos.pregao,
      inicio_vigencia: inicioVigencia,
      fim_vigencia: fimVigencia,
      etapa_calendario: campos['etapa do calendario'] || '',
      observacoes: campos['itens compartilhados e ou observacoes'] || '',
    }];
  });
}
