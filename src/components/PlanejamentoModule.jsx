import { useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import { supabase, dispararAutomacaoGitHub } from '../lib/supabase';
import { parseNumeroBR, formatBRL } from '../lib/utils';
import { fetchGoogleSheetCsv, parseGoogleSheetCsv } from '../lib/googleSheets';
import { indexarItensPlanejamento } from '../lib/planejamentoItemMatching';
import {
  Calendar,
  Trash2,
  Upload,
  Plus,
  Search,
  RefreshCw,
  Download,
  Pencil,
  X,
  Columns3,
  ChevronDown,
} from 'lucide-react';

const CAMPOS_INICIAIS = {
  num_item: '',
  qtd_total: '',
  processo: '',
  responsavel_pesquisa: 'EMC',
  item_comp: 'Não',
  item_excl: '',
  dem_excl: '',
  pecul: '',
  cod_siasg: '',
  codigo_item: '',
  unidade_medida: 'UN',
  descricao_resumida: '',
  especificacao: '',
  detalhamento: '',
  valor_unitario: '',
  emc_ctc: '',
  sd: '',
};

const COLUNAS_PLANEJAMENTO = [
  { key: 'num_item', label: 'Nº Item', cellClassName: 'font-mono' },
  { key: 'qtd_total', label: 'Qtd. Total', align: 'right' },
  { key: 'processo', label: 'Processo', cellClassName: 'whitespace-nowrap' },
  { key: 'responsavel_pesquisa', label: 'Resp. Pesq.' },
  { key: 'item_comp', label: 'Comp.', align: 'center' },
  { key: 'item_excl', label: 'Excl.', align: 'center' },
  { key: 'dem_excl', label: 'Dem. Excl.', align: 'center' },
  { key: 'pecul', label: 'Pecul.', align: 'center' },
  { key: 'cod_siasg', label: 'SIASG', align: 'center' },
  { key: 'codigo_item', label: 'Cód. Item', cellClassName: 'font-mono whitespace-nowrap' },
  { key: 'unidade_medida', label: 'Unid.', align: 'center' },
  { key: 'descricao_resumida', label: 'Descrição Resumida', cellClassName: 'font-medium' },
  { key: 'especificacao', label: 'Especificação', cellClassName: 'max-w-xs truncate' },
  { key: 'detalhamento', label: 'Detalhamento', cellClassName: 'align-top' },
  {
    key: 'valor_unitario',
    label: 'Vlr. Unit.',
    align: 'right',
    render: (item) => formatBRL(item.valor_unitario),
    filterValue: (item) => formatBRL(item.valor_unitario),
  },
  {
    key: 'valor_total',
    label: 'Vlr. Total',
    align: 'right',
    cellClassName: 'font-semibold',
    render: (item) => formatBRL(item.valor_total),
    filterValue: (item) => formatBRL(item.valor_total),
  },
  { key: 'emc_ctc', label: 'EMC/CTC', align: 'right' },
  { key: 'sd', label: 'SD' },
];

function parseValorEmcCtc(valor) {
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

export default function PlanejamentoModule({ ano, onYearCreated, isAdmin = false }) {
  const [aba, setAba] = useState('etapa-1'); // 'etapa-1'..'etapa-5' | 'cronograma'
  const [itens, setItens] = useState([]);
  const [processos, setProcessos] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [cronograma, setCronograma] = useState([]);
  const [secoesAbertas, setSecoesAbertas] = useState({
    grupos: true,
    formulario: true,
    itens: true,
    processos: true,
  });
  const [editandoGrupos, setEditandoGrupos] = useState(false);
  const [rascunhosGrupos, setRascunhosGrupos] = useState({});
  const [novoItem, setNovoItem] = useState(CAMPOS_INICIAIS);
  const [editandoId, setEditandoId] = useState(null);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [somenteComEmcCtc, setSomenteComEmcCtc] = useState(false);
  const [filtrosColunas, setFiltrosColunas] = useState({});
  const [colunasOcultas, setColunasOcultas] = useState([]);
  const [mostrarColunas, setMostrarColunas] = useState(false);
  const [importandoEmcCtc, setImportandoEmcCtc] = useState(false);
  const [limpandoEtapa, setLimpandoEtapa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const barraSuperiorRef = useRef(null);
  const tabelaScrollRef = useRef(null);
  const tabelaItensRef = useRef(null);
  const [larguraTabelaItens, setLarguraTabelaItens] = useState(0);

  const etapaAtual = aba.startsWith('etapa-') ? Number(aba.split('-')[1]) : null;

  useEffect(() => {
    setEditandoId(null);
    setEditandoGrupos(false);
    setRascunhosGrupos({});
    setNovoItem(CAMPOS_INICIAIS);
    setFiltroTexto('');
    setFiltrosColunas({});
    carregarDados();
  }, [aba, ano]);

  async function carregarDados() {
    setLoading(true);
    if (etapaAtual) {
      const [
        { data: dItens, error: errItens },
        { data: dGrupos, error: errGrupos },
        { data: dProcessos, error: errProcessos },
      ] = await Promise.all([
        supabase.from('planejamento_itens').select('*').eq('etapa', etapaAtual).eq('ano', ano),
        supabase.from('grupos_etapa').select('*').eq('etapa', etapaAtual).order('grupo'),
        supabase
          .from('planejamento_processos')
          .select('*')
          .eq('etapa', etapaAtual)
          .eq('ano', ano)
          .order('processo'),
      ]);
      if (errItens || errGrupos || errProcessos) {
        setFeedback(`❌ Erro ao carregar dados: ${(errItens || errGrupos || errProcessos).message}`);
      } else {
        const ordenados = [...(dItens || [])].sort((a, b) =>
          String(a.num_item || '').localeCompare(String(b.num_item || ''), 'pt-BR', { numeric: true })
        );
        setItens(ordenados);
        setGrupos(dGrupos || []);
        setProcessos(dProcessos || []);
      }
    } else {
      const { data, error } = await supabase
        .from('cronograma_anual')
        .select('*')
        .eq('ano', ano)
        .order('etapa_num')
        .order('tipo', { ascending: false });
      if (error) {
        setFeedback(`❌ Erro ao carregar cronograma: ${error.message}`);
      } else {
        setCronograma(data || []);
      }
    }
    setLoading(false);
  }

  async function salvarItem(e) {
    e.preventDefault();
    if (!isAdmin) return;
    const payload = {
      ...novoItem,
      ano,
      etapa: etapaAtual,
      qtd_total: Number(novoItem.qtd_total || 0),
      valor_unitario: Number(novoItem.valor_unitario || 0),
      emc_ctc: Number(novoItem.emc_ctc || 0),
    };

    const { error } = editandoId
      ? await supabase.from('planejamento_itens').update(payload).eq('id', editandoId)
      : await supabase.from('planejamento_itens').insert([payload]);

    if (error) {
      alert('Erro ao salvar item: ' + error.message);
      return;
    }

    setFeedback(editandoId ? '✅ Item atualizado com sucesso!' : `✅ Item adicionado na Etapa ${etapaAtual}!`);
    setEditandoId(null);
    setNovoItem(CAMPOS_INICIAIS);
    carregarDados();
  }

  async function criarCronogramaProximoAno() {
    if (!isAdmin) return;
    const novoAno = Number(ano) + 1;
    const { data: existente, error: erroBusca } = await supabase
      .from('cronograma_anual')
      .select('id')
      .eq('ano', novoAno)
      .limit(1);

    if (erroBusca) {
      setFeedback(`❌ Erro ao verificar o cronograma de ${novoAno}: ${erroBusca.message}`);
      return;
    }
    if (existente?.length) {
      setFeedback(`O cronograma de ${novoAno} já existe; selecione esse ano no cabeçalho.`);
      onYearCreated(novoAno);
      return;
    }

    const modelos = cronograma.length
      ? cronograma
      : [1, 2, 3, 4, 5].flatMap((etapa) => [
          {
            etapa_nome: `CRONOGRAMA ${etapa}ª ETAPA`,
            etapa_num: etapa,
            tipo: 'Inserção',
            atividade: 'Inserção das demandas',
            responsavel: 'Unidades',
            dias_uteis: 5,
          },
          {
            etapa_nome: `CRONOGRAMA ${etapa}ª ETAPA`,
            etapa_num: etapa,
            tipo: 'Execução',
            atividade: 'Execução das tarefas conforme divisão',
            responsavel: 'Unidades',
            dias_uteis: 15,
          },
        ]);
    const deslocarData = (data) => {
      if (!data) return null;
      const [, mes, dia] = data.split('-').map(Number);
      return new Date(Date.UTC(novoAno, mes - 1, dia)).toISOString().slice(0, 10);
    };
    const registros = modelos.map((linha) => ({
      ano: novoAno,
      etapa_nome: linha.etapa_nome,
      etapa_num: linha.etapa_num,
      tipo: linha.tipo,
      atividade: linha.atividade,
      responsavel: linha.responsavel || 'Unidades',
      dias_uteis: linha.dias_uteis,
      data_inicio: deslocarData(linha.data_inicio),
      data_fim: deslocarData(linha.data_fim),
    }));
    const { error } = await supabase.from('cronograma_anual').insert(registros);
    if (error) {
      setFeedback(`❌ Erro ao criar o cronograma de ${novoAno}: ${error.message}`);
      return;
    }
    setFeedback(`✅ Cronograma de ${novoAno} criado; revise as datas antes de sincronizar a agenda.`);
    onYearCreated(novoAno);
  }

  function iniciarEdicao(item) {
    setSecoesAbertas((atuais) => ({ ...atuais, formulario: true }));
    setEditandoId(item.id);
    setNovoItem({
      num_item: item.num_item ?? '',
      qtd_total: item.qtd_total ?? '',
      processo: item.processo ?? '',
      responsavel_pesquisa: item.responsavel_pesquisa ?? '',
      item_comp: item.item_comp ?? 'Não',
      item_excl: item.item_excl ?? '',
      dem_excl: item.dem_excl ?? '',
      pecul: item.pecul ?? '',
      cod_siasg: item.cod_siasg ?? '',
      codigo_item: item.codigo_item ?? '',
      unidade_medida: item.unidade_medida ?? 'UN',
      descricao_resumida: item.descricao_resumida ?? '',
      especificacao: item.especificacao ?? '',
      detalhamento: item.detalhamento ?? '',
      valor_unitario: item.valor_unitario ?? '',
      emc_ctc: item.emc_ctc ?? '',
      sd: item.sd ?? '',
    });
  }

  function cancelarEdicao() {
    setEditandoId(null);
    setNovoItem(CAMPOS_INICIAIS);
  }

  function alternarSecao(secao) {
    setSecoesAbertas((atuais) => ({ ...atuais, [secao]: !atuais[secao] }));
  }

  function iniciarEdicaoGrupos() {
    setRascunhosGrupos(
      grupos.reduce((rascunhos, grupo) => {
        rascunhos[grupo.id] = { grupo: grupo.grupo, descricao: grupo.descricao || '' };
        return rascunhos;
      }, {})
    );
    setEditandoGrupos(true);
    setSecoesAbertas((atuais) => ({ ...atuais, grupos: true }));
  }

  function cancelarEdicaoGrupos() {
    setEditandoGrupos(false);
    setRascunhosGrupos({});
  }

  function cancelarEdicaoGrupo(grupo) {
    setRascunhosGrupos((atuais) => ({
      ...atuais,
      [grupo.id]: { grupo: grupo.grupo, descricao: grupo.descricao || '' },
    }));
  }

  function atualizarRascunhoGrupo(grupo, campo, valor) {
    setRascunhosGrupos((atuais) => {
      const rascunhoAtual = atuais[grupo.id] || {
        grupo: grupo.grupo,
        descricao: grupo.descricao || '',
      };
      return {
        ...atuais,
        [grupo.id]: { ...rascunhoAtual, [campo]: valor },
      };
    });
  }

  async function salvarGrupoEtapa(e, grupo) {
    e.preventDefault();
    if (!isAdmin) return;
    const rascunho = rascunhosGrupos[grupo.id] || {
      grupo: grupo.grupo,
      descricao: grupo.descricao || '',
    };
    const codigo = rascunho.grupo.trim();
    if (!codigo) {
      setFeedback('❌ Informe o código do grupo.');
      return;
    }

    const { data, error } = await supabase
      .from('grupos_etapa')
      .update({ grupo: codigo, descricao: rascunho.descricao.trim() })
      .eq('id', grupo.id)
      .eq('etapa', etapaAtual)
      .select('id')
      .maybeSingle();
    if (error) {
      setFeedback(`❌ Erro ao atualizar grupo: ${error.message}`);
      return;
    }
    if (!data) {
      setFeedback('❌ O grupo não foi encontrado ou não pode ser atualizado nesta etapa.');
      return;
    }

    setFeedback(`✅ Grupo atualizado na Etapa ${etapaAtual}.`);
    await carregarDados();
  }

  function sincronizarRolagem(evento, destinoRef) {
    const destino = destinoRef.current;
    if (destino && destino.scrollLeft !== evento.currentTarget.scrollLeft) {
      destino.scrollLeft = evento.currentTarget.scrollLeft;
    }
  }

  async function excluirItem(id) {
    if (!isAdmin) return;
    if (!confirm('Remover este item do planejamento?')) return;
    const { error } = await supabase.from('planejamento_itens').delete().eq('id', id);
    if (error) {
      alert('Erro ao excluir item: ' + error.message);
      return;
    }
    if (editandoId === id) cancelarEdicao();
    carregarDados();
  }

  async function atualizarCampoCronograma(id, campo, valor) {
    if (!isAdmin) return;
    const valorAtualizado = campo.startsWith('data_') ? valor || null : valor;
    const { error } = await supabase
      .from('cronograma_anual')
      .update({ [campo]: valorAtualizado })
      .eq('id', id);
    if (error) {
      setFeedback(`❌ Erro ao atualizar data: ${error.message}`);
      return;
    }
    carregarDados();
  }

  function mapearItensImportados(csv, intervalo = '', incluirLinhaOrigem = false) {
    const linhas = parseGoogleSheetCsv(csv, intervalo, { includeRowNumbers: incluirLinhaOrigem });
    if (linhas.some((r) => 'Pesquisa de Preço' in r || 'Grupo' in r)) {
      return {
        tipo: 'processos',
        registros: linhas
          .filter((r) => r['Processo'] || r.processo)
          .map((r) => ({
            ano,
            etapa: etapaAtual,
            processo: String(r['Processo'] || r.processo).trim(),
            pesquisa_preco: r['Pesquisa de Preço'] || r.pesquisa_preco || '',
            grupo: r['Grupo'] || r.grupo || '',
            sd: r.SD || r.sd || '',
            ...(incluirLinhaOrigem ? { __source_row: r.__source_row } : {}),
          })),
      };
    }

    return {
      tipo: 'itens',
      registros: linhas
        .filter((r) => r['Descrição Resumida'] || r['descricao_resumida'])
        .map((r) => ({
          ano,
          etapa: etapaAtual,
          num_item: r['Nº Item'] || r['num_item'] || '',
          qtd_total: parseNumeroBR(r['Qtd. Total'] || r['qtd_total']),
          processo: r['Processo'] || r['processo'] || '',
          responsavel_pesquisa: r['Responsável pela Pesquisa'] || r['responsavel_pesquisa'] || '',
          item_comp: r['Item comp.'] || r['item_comp'] || 'Não',
          item_excl: r['Item excl.'] || r['item_excl'] || '',
          dem_excl: r['Dem. excl.'] || r['dem_excl'] || '',
          pecul: r['Pecul.'] || r['pecul'] || '',
          cod_siasg: r['Cód. SIASG'] || r['cod_siasg'] || '',
          codigo_item: r['Código do item'] || r['codigo_item'] || '',
          unidade_medida: r['Unidade de Medida'] || r['unidade_medida'] || 'UN',
          descricao_resumida: r['Descrição Resumida'] || r['descricao_resumida'] || '',
          especificacao: r['Especificação'] || r['especificacao'] || '',
          detalhamento: r['Detalhamento (especificação complementar)'] || r['detalhamento'] || '',
          valor_unitario: parseNumeroBR(r['Valor unitário'] || r['valor_unitario']),
          emc_ctc: parseNumeroBR(r['EMC/CTC'] || r['emc_ctc']),
          sd: r['SD'] || r['sd'] || '',
          ...(incluirLinhaOrigem ? { __source_row: r.__source_row } : {}),
        })),
    };
  }

  async function importarRegistros(importacao, origem) {
    if (!isAdmin) return;
    const { tipo, registros } = importacao;
    if (!registros.length) {
      setFeedback('❌ Nenhuma linha válida encontrada no intervalo configurado.');
      return;
    }
    const descricao = tipo === 'processos' ? 'processos' : 'itens';
    const confirmado =
      tipo === 'processos'
        ? `${registros.length} processos serão atualizados na Etapa ${etapaAtual} de ${ano}. Continuar?`
        : `${registros.length} itens serão acrescentados à Etapa ${etapaAtual} de ${ano}. Nenhum dado existente será substituído. Continuar?`;
    if (!confirm(confirmado)) {
      setFeedback('Importação cancelada.');
      return;
    }

    const { error } =
      tipo === 'processos'
        ? await supabase
            .from('planejamento_processos')
            .upsert(registros, { onConflict: 'ano,etapa,processo,grupo,sd' })
        : await supabase.from('planejamento_itens').insert(registros);
    if (error) {
      setFeedback(`❌ Erro ao importar ${origem}: ${error.message}`);
      return;
    }

    setFeedback(`✅ ${registros.length} ${descricao} importados para a Etapa ${etapaAtual} (${ano})!`);
    carregarDados();
  }

  async function excluirProcesso(id) {
    if (!isAdmin) return;
    if (!confirm('Excluir este processo do acompanhamento da etapa?')) return;
    const { error } = await supabase.from('planejamento_processos').delete().eq('id', id);
    if (error) {
      setFeedback(`❌ Erro ao excluir processo: ${error.message}`);
      return;
    }
    carregarDados();
  }

  async function importarCSV(e) {
    if (!isAdmin) return;
    const file = e.target.files?.[0];
    if (!file || !etapaAtual) return;

    try {
      await importarRegistros(mapearItensImportados(await file.text()), 'CSV');
    } catch (error) {
      setFeedback(`❌ ${error.message}`);
    } finally {
      e.target.value = '';
    }
  }

  async function importarFontePlanilha() {
    if (!isAdmin) return;
    if (!etapaAtual) return;
    setFeedback('Lendo a planilha configurada...');
    const { data: fonte, error } = await supabase
      .from('fontes_planilha')
      .select('spreadsheet_id, gid, intervalo')
      .eq('source_key', `planejamento_etapa_${etapaAtual}`)
      .maybeSingle();

    if (error) {
      setFeedback(`❌ Erro ao carregar a fonte da Etapa ${etapaAtual}: ${error.message}`);
      return;
    }
    if (!fonte?.spreadsheet_id || !fonte?.gid) {
      setFeedback(`❌ Configure o link e o gid da planilha da Etapa ${etapaAtual} em Equipe, Grupos & E-mails.`);
      return;
    }

    try {
      const csv = await fetchGoogleSheetCsv(supabase, {
        spreadsheetId: fonte.spreadsheet_id,
        gid: fonte.gid,
      });
      await importarRegistros(mapearItensImportados(csv, fonte.intervalo), 'planilha');
    } catch (error) {
      setFeedback(`❌ ${error.message}`);
    }
  }

  async function importarEmcCtcFonte() {
    if (!isAdmin) return;
    if (!etapaAtual || importandoEmcCtc) return;
    setImportandoEmcCtc(true);
    setFeedback(`Lendo os dados EMC/CTC da Etapa ${etapaAtual}...`);

    try {
      const { data: fonte, error: erroFonte } = await supabase
        .from('fontes_planilha')
        .select('spreadsheet_id, gid, intervalo, intervalo_emc_ctc')
        .eq('source_key', `planejamento_etapa_${etapaAtual}`)
        .maybeSingle();
      if (erroFonte) throw new Error(`Erro ao carregar a fonte da etapa: ${erroFonte.message}`);
      if (!fonte?.spreadsheet_id || !fonte?.gid || !fonte?.intervalo || !fonte?.intervalo_emc_ctc) {
        throw new Error(`Configure os dois intervalos da planilha da Etapa ${etapaAtual} em Equipe, Grupos & E-mails.`);
      }

      const csv = await fetchGoogleSheetCsv(supabase, {
        spreadsheetId: fonte.spreadsheet_id,
        gid: fonte.gid,
      });
      const itensDaPlanilha = mapearItensImportados(csv, fonte.intervalo, true);
      if (itensDaPlanilha.tipo !== 'itens' || !itensDaPlanilha.registros.length) {
        throw new Error('O intervalo principal não contém itens para associar aos valores EMC/CTC.');
      }

      const linhasEmcCtc = parseGoogleSheetCsv(csv, fonte.intervalo_emc_ctc, {
        includeRowNumbers: true,
        includeEmptyRows: true,
      });
      const cabecalhoEmcCtc = Object.keys(linhasEmcCtc[0] || {}).find((chave) => chave !== '__source_row');
      if (cabecalhoEmcCtc?.trim().toLocaleLowerCase('pt-BR') !== 'emc/ctc') {
        throw new Error('O intervalo EMC/CTC precisa começar na célula do cabeçalho, por exemplo BQ5:BQ.');
      }
      const emcCtcPorLinha = new Map(
        linhasEmcCtc.map((linha) => [linha.__source_row, linha[cabecalhoEmcCtc]])
      );

      const { data: itensExistentes, error: erroItens } = await supabase
        .from('planejamento_itens')
        .select(
          'id, num_item, codigo_item, processo, descricao_resumida, qtd_total, valor_unitario, especificacao, unidade_medida, cod_siasg, responsavel_pesquisa, item_comp, item_excl, dem_excl, pecul, emc_ctc'
        )
        .eq('ano', ano)
        .eq('etapa', etapaAtual);
      if (erroItens) throw new Error(`Erro ao carregar os itens da etapa: ${erroItens.message}`);

      const indiceItens = indexarItensPlanejamento(itensExistentes || []);
      const atualizacoes = [];
      const linhasSemCorrespondencia = [];
      const idsUsados = new Set();
      for (const itemPlanilha of itensDaPlanilha.registros) {
        if (!emcCtcPorLinha.has(itemPlanilha.__source_row)) {
          linhasSemCorrespondencia.push({
            linha: itemPlanilha.__source_row,
            motivo: 'valor EMC/CTC ausente no intervalo configurado',
          });
          continue;
        }
        const correspondencia = indiceItens.buscar(itemPlanilha, idsUsados);
        if (correspondencia.status !== 'encontrado') {
          const motivo = {
            ambiguo: 'identificação duplicada nos itens importados',
            ja_associado: 'item já associado a outra linha',
            nao_encontrado: 'item não localizado no ano/etapa selecionado',
          }[correspondencia.status];
          linhasSemCorrespondencia.push({ linha: itemPlanilha.__source_row, motivo });
          continue;
        }
        const itemExistente = correspondencia.item;
        idsUsados.add(itemExistente.id);
        const valor = parseValorEmcCtc(emcCtcPorLinha.get(itemPlanilha.__source_row));
        if (Number(itemExistente.emc_ctc || 0) !== valor) {
          atualizacoes.push({ id: itemExistente.id, valor });
        }
      }

      if (linhasSemCorrespondencia.length) {
        const amostra = linhasSemCorrespondencia
          .slice(0, 5)
          .map(({ linha, motivo }) => `${linha} (${motivo})`)
          .join(', ');
        setFeedback(
          `❌ Não foi possível associar ${linhasSemCorrespondencia.length} linha(s) da planilha aos itens da Etapa ${etapaAtual}. Verifique se os itens estão importados no ano ${ano} e se não há itens duplicados. Linhas e motivo: ${amostra}.`
        );
        return;
      }

      if (
        !window.confirm(
          `Sincronizar os valores EMC/CTC de ${itensDaPlanilha.registros.length} itens para a Etapa ${etapaAtual} de ${ano}? Células vazias na coluna BQ serão definidas como 0.`
        )
      ) {
        setFeedback('Importação EMC/CTC cancelada.');
        return;
      }

      let totalAtualizado = 0;
      for (let inicio = 0; inicio < atualizacoes.length; inicio += 20) {
        const lote = atualizacoes.slice(inicio, inicio + 20);
        const resultados = await Promise.all(
          lote.map(({ id, valor }) =>
            supabase
              .from('planejamento_itens')
              .update({ emc_ctc: valor })
              .eq('id', id)
              .eq('ano', ano)
              .eq('etapa', etapaAtual)
              .select('id')
          )
        );
        totalAtualizado += resultados.filter(
          (resultado) => !resultado.error && resultado.data?.length === 1
        ).length;
        const falha = resultados.find((resultado) => resultado.error || resultado.data?.length !== 1);
        if (falha) {
          setFeedback(
            `❌ Falha ao atualizar EMC/CTC após ${totalAtualizado} item(ns). ${falha.error?.message || 'Um item não foi atualizado.'}`
          );
          return;
        }
      }

      setFeedback(
        totalAtualizado
          ? `✅ EMC/CTC atualizado em ${totalAtualizado} item(ns) da Etapa ${etapaAtual} (${ano}).`
          : `✅ Os valores EMC/CTC da Etapa ${etapaAtual} já estavam atualizados.`
      );
      carregarDados();
    } catch (error) {
      setFeedback(`❌ ${error.message}`);
    } finally {
      setImportandoEmcCtc(false);
    }
  }

  async function limparEtapaAtual() {
    if (!isAdmin) return;
    if (!etapaAtual || limpandoEtapa) return;
    setLimpandoEtapa(true);

    try {
      const [{ count: totalItens, error: erroContagemItens }, { count: totalProcessos, error: erroContagemProcessos }] =
        await Promise.all([
          supabase
            .from('planejamento_itens')
            .select('id', { count: 'exact', head: true })
            .eq('ano', ano)
            .eq('etapa', etapaAtual),
          supabase
            .from('planejamento_processos')
            .select('id', { count: 'exact', head: true })
            .eq('ano', ano)
            .eq('etapa', etapaAtual),
        ]);
      if (erroContagemItens || erroContagemProcessos) {
        throw new Error((erroContagemItens || erroContagemProcessos).message);
      }

      const quantidadeItens = totalItens || 0;
      const quantidadeProcessos = totalProcessos || 0;
      if (!quantidadeItens && !quantidadeProcessos) {
        setFeedback(`A Etapa ${etapaAtual} de ${ano} já está vazia.`);
        return;
      }
      if (
        !window.confirm(
          `Apagar permanentemente ${quantidadeItens} item(ns) e ${quantidadeProcessos} processo(s) do Planejamento — Etapa ${etapaAtual}, ano ${ano}? Isso não apaga nem altera a planilha Google.`
        )
      ) {
        setFeedback('Limpeza cancelada.');
        return;
      }

      const { data: processosRemovidos, error: erroProcessos } = await supabase
        .from('planejamento_processos')
        .delete()
        .eq('ano', ano)
        .eq('etapa', etapaAtual)
        .select('id');
      if (erroProcessos) {
        throw new Error(`Não foi possível apagar os processos: ${erroProcessos.message}`);
      }
      if ((processosRemovidos || []).length !== quantidadeProcessos) {
        throw new Error(
          `Foram apagados ${processosRemovidos?.length || 0} de ${quantidadeProcessos} processos; os itens não foram alterados.`
        );
      }

      const { data: itensRemovidos, error: erroItens } = await supabase
        .from('planejamento_itens')
        .delete()
        .eq('ano', ano)
        .eq('etapa', etapaAtual)
        .select('id');
      if (erroItens || (itensRemovidos || []).length !== quantidadeItens) {
        setFeedback(
          `❌ Os processos foram apagados, mas os itens não foram totalmente removidos: ${
            erroItens?.message || `foram removidos ${itensRemovidos?.length || 0} de ${quantidadeItens}`
          }. Você pode tentar limpar novamente.`
        );
        await carregarDados();
        return;
      }

      setEditandoId(null);
      setNovoItem(CAMPOS_INICIAIS);
      setFeedback(`✅ Etapa ${etapaAtual} de ${ano} limpa no app. A planilha Google não foi alterada.`);
      await carregarDados();
    } catch (error) {
      setFeedback(`❌ Erro ao limpar a Etapa ${etapaAtual}: ${error.message}`);
    } finally {
      setLimpandoEtapa(false);
    }
  }

  function exportarCSV() {
    const csv = Papa.unparse(
      itensFiltrados.map((i) => ({
        'Nº Item': i.num_item,
        'Qtd. Total': i.qtd_total,
        Processo: i.processo,
        'Responsável pela Pesquisa': i.responsavel_pesquisa,
        'Item comp.': i.item_comp,
        'Item excl.': i.item_excl,
        'Dem. excl.': i.dem_excl,
        'Pecul.': i.pecul,
        'Cód. SIASG': i.cod_siasg,
        'Código do item': i.codigo_item,
        'Unidade de Medida': i.unidade_medida,
        'Descrição Resumida': i.descricao_resumida,
        Especificação: i.especificacao,
        'Detalhamento (especificação complementar)': i.detalhamento,
        'Valor unitário': i.valor_unitario,
        'Valor total': i.valor_total,
        'EMC/CTC': i.emc_ctc,
        SD: i.sd,
      }))
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planejamento_etapa_${etapaAtual}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function acionarAgenda(comando) {
    if (!isAdmin) return;
    if (
      comando === 'agenda-limpar-ano' &&
      !window.confirm(
        `Esta ação excluirá todos os eventos da agenda no ano atual (${new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
        }).format(new Date())}), não apenas os do cronograma. Deseja continuar?`
      )
    ) {
      return;
    }

    setFeedback('Acionando integração com Google Agenda...');
    try {
      await dispararAutomacaoGitHub(comando, false, comando === 'agenda-limpar-ano');
      setFeedback(
        comando === 'agenda-limpar-cronograma'
          ? '✅ Prévia solicitada. Nada será apagado; consulte os logs da execução no GitHub Actions.'
          : `✅ Comando "${comando}" enviado ao GitHub Actions! A agenda será atualizada em instantes.`
      );
    } catch (err) {
      setFeedback(`❌ ${err.message}`);
    }
  }

  const colunasVisiveis = COLUNAS_PLANEJAMENTO.filter((coluna) => !colunasOcultas.includes(coluna.key));
  const filtrosAtivos = Object.entries(filtrosColunas).filter(([, valor]) => valor.trim());
  const itensFiltrados = itens.filter((i) => {
    const correspondeBuscaGeral = `${i.num_item} ${i.codigo_item} ${i.descricao_resumida} ${i.especificacao} ${i.processo} ${i.detalhamento}`
      .toLowerCase()
      .includes(filtroTexto.toLowerCase());
    const correspondeFiltrosColuna = filtrosAtivos.every(([campo, valor]) => {
      const coluna = COLUNAS_PLANEJAMENTO.find((item) => item.key === campo);
      const valorCampo = coluna?.filterValue ? coluna.filterValue(i) : i[campo];
      return String(valorCampo ?? '').toLocaleLowerCase('pt-BR').includes(valor.toLocaleLowerCase('pt-BR'));
    });
    const correspondeEmcCtc = !somenteComEmcCtc || Number(i.emc_ctc || 0) > 0;
    return correspondeBuscaGeral && correspondeFiltrosColuna && correspondeEmcCtc;
  });

  const totalEtapa = itensFiltrados.reduce((acc, i) => acc + Number(i.valor_total || 0), 0);

  useEffect(() => {
    const tabela = tabelaItensRef.current;
    if (!etapaAtual || !secoesAbertas.itens || !tabela) {
      setLarguraTabelaItens(0);
      return undefined;
    }

    const medirTabela = () => {
      const largura = tabela.scrollWidth;
      setLarguraTabelaItens((atual) => (atual === largura ? atual : largura));
    };
    medirTabela();
    const observador = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medirTabela) : null;
    observador?.observe(tabela);
    window.addEventListener('resize', medirTabela);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medirTabela);
    };
  }, [etapaAtual, secoesAbertas.itens, colunasVisiveis.length, itensFiltrados.length]);

  return (
    <div className="space-y-5">
      {/* Navegação interna das 5 Etapas + Cronograma */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[1, 2, 3, 4, 5].map((num) => (
          <button
            key={num}
            onClick={() => {
              setAba(`etapa-${num}`);
              setFeedback('');
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              aba === `etapa-${num}`
                ? 'bg-blue-700 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            Planejamento (Etapa {num})
          </button>
        ))}
        <button
          onClick={() => {
            setAba('cronograma');
            setFeedback('');
          }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            aba === 'cronograma'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          Cronograma Anual & Agenda
        </button>
      </div>

      {feedback && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-2.5 rounded-lg text-xs font-medium">
          {feedback}
        </div>
      )}

      {etapaAtual ? (
        <>
          {/* Grupos habilitados na Etapa */}
          <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950">
            <div className="flex items-center justify-between gap-3">
              <strong className="uppercase tracking-wide">
                Grupos habilitados na Etapa {etapaAtual}:
              </strong>
              <div className="flex shrink-0 items-center gap-2">
                {editandoGrupos && isAdmin ? (
                  <button
                    type="button"
                    onClick={cancelarEdicaoGrupos}
                    className="rounded px-2 py-1 font-semibold text-blue-800 hover:bg-blue-100"
                  >
                    Cancelar edição
                  </button>
                ) : (
                  isAdmin &&
                  secoesAbertas.grupos &&
                  grupos.length > 0 && (
                    <button
                      type="button"
                      onClick={iniciarEdicaoGrupos}
                      title="Editar grupos habilitados"
                      aria-label="Editar grupos habilitados"
                      className="rounded p-1 text-blue-700 hover:bg-blue-100 hover:text-blue-900"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => alternarSecao('grupos')}
                  aria-expanded={secoesAbertas.grupos}
                  aria-label={
                    secoesAbertas.grupos ? 'Recolher grupos habilitados' : 'Expandir grupos habilitados'
                  }
                  className="rounded p-1 hover:bg-blue-100"
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${secoesAbertas.grupos ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            </div>
            {secoesAbertas.grupos &&
              (editandoGrupos && isAdmin ? (
                <div className="mt-3 space-y-2">
                  {grupos.map((grupo) => {
                    const rascunho = rascunhosGrupos[grupo.id] || {
                      grupo: grupo.grupo,
                      descricao: grupo.descricao || '',
                    };
                    return (
                      <form
                        key={grupo.id}
                        onSubmit={(evento) => salvarGrupoEtapa(evento, grupo)}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-white/70 px-3 py-2"
                      >
                        <input
                          aria-label={`Código do grupo ${grupo.grupo}`}
                          value={rascunho.grupo}
                          onChange={(e) => atualizarRascunhoGrupo(grupo, 'grupo', e.target.value)}
                          placeholder="Código"
                          className="min-w-24 flex-1 rounded-lg border border-slate-300 px-2 py-1.5"
                          required
                        />
                        <input
                          aria-label={`Descrição do grupo ${grupo.grupo}`}
                          value={rascunho.descricao}
                          onChange={(e) => atualizarRascunhoGrupo(grupo, 'descricao', e.target.value)}
                          placeholder="Descrição"
                          className="min-w-40 flex-[2] rounded-lg border border-slate-300 px-2 py-1.5"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => cancelarEdicaoGrupo(grupo)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Restaurar
                        </button>
                      </form>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2">
                  {grupos.length
                    ? grupos
                        .map((grupo) => `${grupo.grupo}${grupo.descricao ? ` (${grupo.descricao})` : ''}`)
                        .join(' • ')
                    : 'Nenhum grupo cadastrado para esta etapa.'}
                </p>
              ))}
          </div>

          {/* Formulário completo com todos os 18 campos padronizados */}
          {isAdmin && (
          <div>
            <button
              type="button"
              onClick={() => alternarSecao('formulario')}
              aria-expanded={secoesAbertas.formulario}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
            >
              <span>{editandoId ? 'Editar item manualmente' : 'Adicionar item manualmente'}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform ${secoesAbertas.formulario ? 'rotate-180' : ''}`}
              />
            </button>
            {secoesAbertas.formulario && (
              <form
                onSubmit={salvarItem}
                className={`mt-2 bg-white p-4 rounded-xl border shadow-sm grid grid-cols-2 md:grid-cols-6 gap-3 text-xs ${
                  editandoId ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200'
                }`}
          >
            {editandoId && (
              <div className="col-span-2 md:col-span-6 flex items-center justify-between bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-lg">
                <span className="font-semibold">
                  Editando item {novoItem.num_item || '(sem nº)'} — {novoItem.descricao_resumida}
                </span>
                <button
                  type="button"
                  onClick={cancelarEdicao}
                  className="flex items-center gap-1 text-amber-800 hover:text-amber-950 font-semibold"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              </div>
              )}
            <input
              placeholder="Nº Item (ex: 0010)"
              value={novoItem.num_item}
              onChange={(e) => setNovoItem({ ...novoItem, num_item: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Qtd. Total *"
              value={novoItem.qtd_total}
              onChange={(e) => setNovoItem({ ...novoItem, qtd_total: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
              required
            />
            <input
              placeholder="Processo (23080...)"
              value={novoItem.processo}
              onChange={(e) => setNovoItem({ ...novoItem, processo: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Resp. Pesquisa"
              value={novoItem.responsavel_pesquisa}
              onChange={(e) => setNovoItem({ ...novoItem, responsavel_pesquisa: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <select
              value={novoItem.item_comp}
              onChange={(e) => setNovoItem({ ...novoItem, item_comp: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            >
              <option value="Não">Item comp.: Não</option>
              <option value="Sim">Item comp.: Sim</option>
            </select>
            <input
              placeholder="Item excl."
              value={novoItem.item_excl}
              onChange={(e) => setNovoItem({ ...novoItem, item_excl: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Dem. excl."
              value={novoItem.dem_excl}
              onChange={(e) => setNovoItem({ ...novoItem, dem_excl: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Pecul."
              value={novoItem.pecul}
              onChange={(e) => setNovoItem({ ...novoItem, pecul: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Cód. SIASG"
              value={novoItem.cod_siasg}
              onChange={(e) => setNovoItem({ ...novoItem, cod_siasg: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Código do item (077.42...)"
              value={novoItem.codigo_item}
              onChange={(e) => setNovoItem({ ...novoItem, codigo_item: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Unid. Medida (UN)"
              value={novoItem.unidade_medida}
              onChange={(e) => setNovoItem({ ...novoItem, unidade_medida: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Valor Unitário (R$) *"
              value={novoItem.valor_unitario}
              onChange={(e) => setNovoItem({ ...novoItem, valor_unitario: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
              required
            />
            <input
              placeholder="Descrição Resumida *"
              value={novoItem.descricao_resumida}
              onChange={(e) => setNovoItem({ ...novoItem, descricao_resumida: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg col-span-2"
              required
            />
            <input
              placeholder="Especificação"
              value={novoItem.especificacao}
              onChange={(e) => setNovoItem({ ...novoItem, especificacao: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg col-span-2"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Qtd. EMC/CTC"
              value={novoItem.emc_ctc}
              onChange={(e) => setNovoItem({ ...novoItem, emc_ctc: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <input
              placeholder="Nº SD"
              value={novoItem.sd}
              onChange={(e) => setNovoItem({ ...novoItem, sd: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg"
            />
            <textarea
              placeholder="Detalhamento (especificação complementar)"
              value={novoItem.detalhamento}
              onChange={(e) => setNovoItem({ ...novoItem, detalhamento: e.target.value })}
              className="border border-slate-300 p-2 rounded-lg col-span-2 md:col-span-5"
              rows={2}
            />
            <button
              type="submit"
              className={`${
                editandoId ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-700 hover:bg-blue-800'
              } text-white font-semibold rounded-lg p-2 flex items-center justify-center gap-1.5 transition`}
            >
              {editandoId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editandoId ? 'Salvar Alterações' : `Adicionar Etapa ${etapaAtual}`}
            </button>
              </form>
            )}
          </div>
          )}

          {/* Barra de busca, importação/exportação CSV e totalizador */}
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  placeholder="Filtrar por nº item, código, descrição, especificação ou processo..."
                  value={filtroTexto}
                  onChange={(e) => setFiltroTexto(e.target.value)}
                  className="border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs w-full bg-white"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={somenteComEmcCtc}
                  onChange={(e) => setSomenteComEmcCtc(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                Somente itens com EMC/CTC maior que zero
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isAdmin && (
                <>
              <label className="cursor-pointer bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                Importar CSV
                <input type="file" accept=".csv" onChange={importarCSV} className="hidden" />
              </label>
              <button
                onClick={importarFontePlanilha}
                className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Importar planilha da Etapa {etapaAtual}
              </button>
              <button
                onClick={importarEmcCtcFonte}
                disabled={importandoEmcCtc}
                className="bg-white border border-slate-300 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-60 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importandoEmcCtc ? 'animate-spin' : ''}`} />
                {importandoEmcCtc ? 'Importando EMC/CTC...' : `Importar EMC/CTC da Etapa ${etapaAtual}`}
              </button>
              <button
                onClick={exportarCSV}
                className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
              <button
                onClick={limparEtapaAtual}
                disabled={limpandoEtapa}
                title="Apaga apenas dados importados no app para a etapa e o ano selecionados; não altera a planilha Google."
                className="bg-red-50 border border-red-200 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60 text-red-700 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5"
              >
                <Trash2 className={`w-3.5 h-3.5 ${limpandoEtapa ? 'animate-pulse' : ''}`} />
                {limpandoEtapa ? 'Limpando etapa...' : `Limpar dados da Etapa ${etapaAtual}`}
              </button>
                </>
              )}
              <div className="bg-slate-900 text-white px-3.5 py-2 rounded-lg text-xs font-semibold">
                Total Etapa {etapaAtual} ({itensFiltrados.length} itens): {formatBRL(totalEtapa)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMostrarColunas((aberto) => !aberto)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              aria-expanded={mostrarColunas}
            >
              <Columns3 className="h-3.5 w-3.5" />
              Mostrar/ocultar colunas
            </button>
            {Object.values(filtrosColunas).some(Boolean) && (
              <button
                type="button"
                onClick={() => setFiltrosColunas({})}
                className="text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                Limpar filtros por coluna
              </button>
            )}
          </div>

          {mostrarColunas && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Colunas visíveis</span>
                <button
                  type="button"
                  onClick={() => setColunasOcultas([])}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900"
                >
                  Mostrar todas
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                {COLUNAS_PLANEJAMENTO.map((coluna) => (
                  <label key={coluna.key} className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={!colunasOcultas.includes(coluna.key)}
                      onChange={(e) => {
                        const colunaVisivel = e.target.checked;
                        setColunasOcultas((atuais) =>
                          colunaVisivel
                            ? atuais.filter((chave) => chave !== coluna.key)
                            : [...atuais, coluna.key]
                        );
                        if (!colunaVisivel) {
                          setFiltrosColunas((atuais) => {
                            const novos = { ...atuais };
                            delete novos[coluna.key];
                            return novos;
                          });
                        }
                      }}
                    />
                    {coluna.label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Tabela da Etapa com filtros e colunas configuráveis */}
          <button
            type="button"
            onClick={() => alternarSecao('itens')}
            aria-expanded={secoesAbertas.itens}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
          >
            <span>
              Itens da Etapa {etapaAtual}
              <span className="ml-2 text-xs font-normal text-slate-500">
                ({itensFiltrados.length} de {itens.length} itens)
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 transition-transform ${secoesAbertas.itens ? 'rotate-180' : ''}`}
            />
          </button>
          {secoesAbertas.itens && (
            <div className="space-y-1">
              <div
                ref={barraSuperiorRef}
                onScroll={(evento) => sincronizarRolagem(evento, tabelaScrollRef)}
                role="region"
                aria-label="Rolagem horizontal no topo da tabela de itens"
                className="h-5 overflow-x-auto overflow-y-hidden rounded-t-lg"
              >
                <div style={{ width: larguraTabelaItens, minWidth: '100%', height: 1 }} />
              </div>
              <div
                ref={tabelaScrollRef}
                onScroll={(evento) => sincronizarRolagem(evento, barraSuperiorRef)}
                className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"
              >
                <table ref={tabelaItensRef} className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-800 text-white">
                <tr>
                  {colunasVisiveis.map((coluna) => (
                    <th
                      key={coluna.key}
                      className={`p-2.5 ${coluna.align === 'right' ? 'text-right' : coluna.align === 'center' ? 'text-center' : 'text-left'}`}
                    >
                      {coluna.label}
                    </th>
                  ))}
                  {isAdmin && <th className="p-2.5">Ação</th>}
                </tr>
                <tr className="bg-slate-700">
                  {colunasVisiveis.map((coluna) => (
                    <th key={coluna.key} className="p-1.5">
                      <input
                        type="search"
                        aria-label={`Filtrar coluna ${coluna.label}`}
                        placeholder={`Filtrar ${coluna.label}`}
                        value={filtrosColunas[coluna.key] || ''}
                        onChange={(e) =>
                          setFiltrosColunas((atuais) => ({ ...atuais, [coluna.key]: e.target.value }))
                        }
                        className="w-full min-w-20 rounded border border-slate-500 bg-white px-1.5 py-1 font-normal text-slate-900 placeholder:text-slate-500"
                      />
                    </th>
                  ))}
                  {isAdmin && <th className="p-1.5" aria-label="Ação" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={colunasVisiveis.length + (isAdmin ? 1 : 0)} className="p-6 text-center text-slate-500">Carregando itens...</td>
                  </tr>
                ) : itensFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={colunasVisiveis.length + (isAdmin ? 1 : 0)} className="p-6 text-center text-slate-500">
                      {itens.length
                        ? 'Nenhum item corresponde aos filtros aplicados.'
                        : 'Nenhum item cadastrado nesta etapa. Use o formulário acima ou importe um CSV ou planilha.'}
                    </td>
                  </tr>
                ) : (
                  itensFiltrados.map((i) => (
                    <tr key={i.id} className={`hover:bg-slate-50 ${editandoId === i.id ? 'bg-amber-50/70' : ''}`}>
                      {colunasVisiveis.map((coluna) => (
                        <td
                          key={coluna.key}
                          className={`p-2 ${coluna.align === 'right' ? 'text-right' : coluna.align === 'center' ? 'text-center' : ''} ${coluna.cellClassName || ''}`}
                          title={coluna.key === 'especificacao' || coluna.key === 'detalhamento' ? i[coluna.key] : undefined}
                        >
                          {coluna.key === 'detalhamento' ? (
                            <div className="max-w-[36rem] whitespace-pre-wrap break-words">
                              {i.detalhamento || '-'}
                            </div>
                          ) : coluna.render ? (
                            coluna.render(i)
                          ) : (
                            i[coluna.key] ?? '-'
                          )}
                        </td>
                      ))}
                      {isAdmin && (
                        <td className="p-2 text-center whitespace-nowrap">
                          <button
                            onClick={() => iniciarEdicao(i)}
                            className="text-blue-600 hover:text-blue-800 p-1"
                            title="Editar item"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => excluirItem(i.id)}
                            className="text-red-600 hover:text-red-800 p-1"
                            title="Excluir item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl shadow-sm">
            <button
              type="button"
              onClick={() => alternarSecao('processos')}
              aria-expanded={secoesAbertas.processos}
              className="flex w-full items-center justify-between gap-3 border-b border-slate-200 p-3 text-left hover:bg-slate-50"
            >
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Acompanhamento de processos — Etapa {etapaAtual}
                </span>
                <span className="mt-1 block text-xs font-normal text-slate-600">
                  Importado das abas com as colunas Processo, Pesquisa de Preço, Grupo e SD.
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform ${secoesAbertas.processos ? 'rotate-180' : ''}`}
              />
            </button>
            {secoesAbertas.processos && (
              <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="p-2.5 text-left">Processo</th>
                  <th className="p-2.5 text-left">Pesquisa de Preço</th>
                  <th className="p-2.5 text-left">Grupo</th>
                  <th className="p-2.5 text-left">SD</th>
                  {isAdmin && <th className="p-2.5">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {processos.length ? (
                  processos.map((processo) => (
                    <tr key={processo.id}>
                      <td className="p-2 font-mono">{processo.processo}</td>
                      <td className="p-2">{processo.pesquisa_preco || '-'}</td>
                      <td className="p-2">{processo.grupo || '-'}</td>
                      <td className="p-2">{processo.sd || '-'}</td>
                      {isAdmin && (
                        <td className="p-2 text-center">
                          <button
                            onClick={() => excluirProcesso(processo.id)}
                            className="text-red-600 hover:text-red-800 p-1"
                            title="Excluir processo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={isAdmin ? 5 : 4} className="p-4 text-center text-slate-500">
                      Nenhum processo importado para esta etapa.
                    </td>
                  </tr>
                )}
              </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        /* Sub-aba Cronograma Anual + Botões Google Agenda */
        <div className="space-y-4">
          {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={criarCronogramaProximoAno}
              className="bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Criar cronograma de {Number(ano) + 1}
            </button>
            <button
              onClick={() => acionarAgenda('agenda-sync')}
              className="bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Calendar className="w-4 h-4" />
              Sincronizar Cronograma no Google Agenda
            </button>
            <button
              onClick={() => acionarAgenda('agenda-limpar-cronograma')}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" />
              Simular remoção de eventos "CRONOGRAMA"
            </button>
            <button
              onClick={() => acionarAgenda('agenda-limpar-ano')}
              className="bg-red-700 hover:bg-red-800 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              Apagar Todos Eventos do Ano Atual
            </button>
          </div>
          )}

          <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl shadow-sm">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-800 text-white">
                <tr>
                  <th className="p-2.5 text-left">Etapa</th>
                  <th className="p-2.5 text-left">Atividade</th>
                  <th className="p-2.5">Responsável</th>
                  <th className="p-2.5">Dias Úteis</th>
                  <th className="p-2.5">Início (Editável)</th>
                  <th className="p-2.5">Fim (Editável)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cronograma.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-semibold">{c.etapa_nome}</td>
                    <td className="p-2.5">
                      <input
                        defaultValue={c.atividade}
                        readOnly={!isAdmin}
                        onBlur={(e) => {
                          if (e.target.value !== c.atividade) atualizarCampoCronograma(c.id, 'atividade', e.target.value);
                        }}
                        className="w-full min-w-48 border border-slate-300 rounded px-2 py-1"
                        aria-label={`Atividade da etapa ${c.etapa_num}`}
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        defaultValue={c.responsavel}
                        readOnly={!isAdmin}
                        onBlur={(e) => {
                          if (e.target.value !== c.responsavel) atualizarCampoCronograma(c.id, 'responsavel', e.target.value);
                        }}
                        className="w-32 border border-slate-300 rounded px-2 py-1"
                        aria-label={`Responsável da etapa ${c.etapa_num}`}
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        defaultValue={c.dias_uteis}
                        readOnly={!isAdmin}
                        onBlur={(e) => {
                          if (Number(e.target.value) !== c.dias_uteis) atualizarCampoCronograma(c.id, 'dias_uteis', Number(e.target.value));
                        }}
                        className="w-20 border border-slate-300 rounded px-2 py-1"
                        aria-label={`Dias úteis da etapa ${c.etapa_num}`}
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="date"
                        value={c.data_inicio || ''}
                        disabled={!isAdmin}
                        onChange={(e) => atualizarCampoCronograma(c.id, 'data_inicio', e.target.value)}
                        className="border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="date"
                        value={c.data_fim || ''}
                        disabled={!isAdmin}
                        onChange={(e) => atualizarCampoCronograma(c.id, 'data_fim', e.target.value)}
                        className="border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
