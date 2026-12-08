const CAMPOS_DE_ASSOCIACAO = [
  ['num_item', 'codigo_item', 'processo', 'descricao_resumida'],
  ['codigo_item', 'processo', 'descricao_resumida'],
  ['num_item', 'codigo_item', 'processo'],
  ['num_item', 'codigo_item', 'descricao_resumida'],
  ['num_item', 'processo', 'descricao_resumida'],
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
  const indices = CAMPOS_DE_ASSOCIACAO.map((campos, indice) => {
    const porChave = new Map();
    for (const item of itens) {
      const chave = criarChave(item, campos, indice === 0);
      if (chave === null) continue;
      porChave.set(chave, [...(porChave.get(chave) || []), item]);
    }
    return { campos, porChave, permitirVazios: indice === 0 };
  });

  return {
    buscar(item, idsUsados) {
      for (const { campos, porChave, permitirVazios } of indices) {
        const chave = criarChave(item, campos, permitirVazios);
        if (chave === null) continue;
        const candidatos = porChave.get(chave) || [];
        if (!candidatos.length) continue;
        if (candidatos.length !== 1) return { status: 'ambiguo' };
        if (idsUsados.has(candidatos[0].id)) return { status: 'ja_associado' };
        return { status: 'encontrado', item: candidatos[0] };
      }
      return { status: 'nao_encontrado' };
    },
  };
}
