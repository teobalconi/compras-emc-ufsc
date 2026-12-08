const CAMPOS_DE_ASSOCIACAO = [
  [
    'num_item',
    'codigo_item',
    'processo',
    'descricao_resumida',
    'qtd_total',
    'valor_unitario',
    'especificacao',
    'unidade_medida',
    'cod_siasg',
    'responsavel_pesquisa',
    'item_comp',
    'item_excl',
    'dem_excl',
    'pecul',
  ],
  [
    'codigo_item',
    'processo',
    'descricao_resumida',
    'qtd_total',
    'valor_unitario',
    'especificacao',
    'unidade_medida',
    'cod_siasg',
  ],
  ['num_item', 'codigo_item', 'processo', 'descricao_resumida', 'qtd_total', 'valor_unitario'],
  ['codigo_item', 'processo', 'descricao_resumida', 'qtd_total', 'valor_unitario'],
  ['num_item', 'codigo_item', 'processo', 'descricao_resumida'],
  ['codigo_item', 'processo', 'descricao_resumida', 'especificacao'],
  ['codigo_item', 'processo', 'descricao_resumida'],
  ['codigo_item', 'processo'],
  ['num_item', 'codigo_item'],
  ['num_item', 'processo'],
  ['codigo_item', 'descricao_resumida'],
  ['num_item', 'descricao_resumida'],
  ['num_item'],
];

function normalizarValor(valor) {
  return String(valor ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

function criarChave(item, campos, permitirVazios = false) {
  const valores = campos.map((campo) => normalizarValor(item[campo]));
  if (!permitirVazios && valores.some((valor) => !valor)) return null;
  return JSON.stringify(valores);
}

export function indexarItensPlanejamento(itens) {
  const indices = CAMPOS_DE_ASSOCIACAO.map((campos) => {
    const porChave = new Map();
    for (const item of itens) {
      const chave = criarChave(item, campos);
      if (chave === null) continue;
      porChave.set(chave, [...(porChave.get(chave) || []), item]);
    }
    return { campos, porChave };
  });

  return {
    buscar(item, idsUsados) {
      const correspondenciasUnicas = new Set();
      const candidatosAmbiguos = new Set();
      const itensPorId = new Map();
      for (const { campos, porChave } of indices) {
        const chave = criarChave(item, campos);
        if (chave === null) continue;
        const candidatos = porChave.get(chave) || [];
        if (!candidatos.length) continue;
        candidatos.forEach((candidato) => itensPorId.set(candidato.id, candidato));
        if (candidatos.length === 1) {
          correspondenciasUnicas.add(candidatos[0].id);
        } else {
          candidatos.forEach((candidato) => candidatosAmbiguos.add(candidato.id));
        }
      }
      if (correspondenciasUnicas.size === 1) {
        const id = [...correspondenciasUnicas][0];
        if (candidatosAmbiguos.size && !candidatosAmbiguos.has(id)) {
          return { status: 'ambiguo' };
        }
        if (idsUsados.has(id)) return { status: 'ja_associado' };
        return { status: 'encontrado', item: itensPorId.get(id) };
      }
      if (correspondenciasUnicas.size > 1 || candidatosAmbiguos.size) {
        return { status: 'ambiguo' };
      }
      return { status: 'nao_encontrado' };
    },
  };
}
