import Papa from 'papaparse';

export function parseGoogleSheetReference(reference) {
  let url;
  try {
    url = new URL(reference);
  } catch {
    throw new Error('Informe um link válido do Google Sheets.');
  }

  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') {
    throw new Error('A origem precisa ser uma URL HTTPS de docs.google.com.');
  }

  const spreadsheetId = url.pathname.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)?.[1];
  if (!spreadsheetId) {
    throw new Error('Não foi possível encontrar o ID da planilha no link.');
  }

  const hashParameters = new URLSearchParams(url.hash.replace(/^#/, ''));
  return {
    spreadsheetId,
    gid: url.searchParams.get('gid') || hashParameters.get('gid') || '',
  };
}

export function parseGoogleSheetCsv(csv, range = '', options = {}) {
  const { includeRowNumbers = false, includeEmptyRows = false } = options;
  const parsed = Papa.parse(csv, { header: false, skipEmptyLines: false });
  if (parsed.errors.length) {
    throw new Error(`Não foi possível ler o CSV: ${parsed.errors[0].message}`);
  }

  let startColumn = 1;
  let startRow = 1;
  let endColumn = null;
  let endRow = null;
  const normalizedRange = range.trim().split('!').pop().replace(/\$/g, '');

  if (normalizedRange) {
    const match = normalizedRange.match(/^([A-Z]+)(\d*)(?::([A-Z]+)?(\d*))?$/i);
    if (!match) {
      throw new Error('Use um intervalo A1 válido, por exemplo A1:R ou A2:R500.');
    }

    startColumn = columnNumber(match[1]);
    startRow = match[2] ? Number(match[2]) : 1;
    endColumn = match[3] ? columnNumber(match[3]) : null;
    endRow = match[4] ? Number(match[4]) : null;
    if (
      startRow < 1 ||
      (endRow !== null && endRow < startRow) ||
      (endColumn !== null && endColumn < startColumn)
    ) {
      throw new Error('O intervalo A1 informado está invertido ou fora dos limites.');
    }
  }

  const selectedRows = parsed.data
    .slice(startRow - 1, endRow || undefined)
    .map((row) => row.slice(startColumn - 1, endColumn || undefined));
  const headers = (selectedRows.shift() || []).map((header) => String(header).trim());

  if (!headers.some(Boolean)) {
    throw new Error('O intervalo configurado não contém uma linha de cabeçalho.');
  }

  return selectedRows
    .map((row, index) => {
      const values = Object.fromEntries(headers.map((header, columnIndex) => [header, row[columnIndex] ?? '']));
      if (includeRowNumbers) values.__source_row = startRow + index + 1;
      return values;
    })
    .filter((row) => includeEmptyRows || headers.some((header) => String(row[header] || '').trim()));
}

export async function fetchGoogleSheetCsv(supabase, { spreadsheetId, gid }) {
  const { data, error } = await supabase.functions.invoke('import-google-sheet', {
    body: { spreadsheetId, gid },
  });

  if (error) {
    let message = error.message;
    if (error.context instanceof Response) {
      const details = await error.context.clone().json().catch(() => null);
      if (typeof details?.error === 'string') message = details.error;
    }
    throw new Error(`Falha ao importar a planilha: ${message}`);
  }

  if (typeof data?.csv !== 'string') {
    throw new Error('A integração não retornou o conteúdo CSV esperado.');
  }
  return data.csv;
}

function columnNumber(column) {
  return column
    .toUpperCase()
    .split('')
    .reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
}
