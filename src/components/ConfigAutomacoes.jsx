import { useEffect, useState } from 'react';
import { supabase, dispararAutomacaoGitHub } from '../lib/supabase';
import { parseGoogleSheetReference } from '../lib/googleSheets';
import { Mail, Plus, Trash2, Pencil, X, Send } from 'lucide-react';

const FONTES_PADRAO = [
  ...[1, 2, 3, 4, 5].map((etapa) => ({
    source_key: `planejamento_etapa_${etapa}`,
    spreadsheet_id: '',
    gid: '',
    intervalo: 'A5:P',
    intervalo_emc_ctc: 'BQ5:BQ',
  })),
  {
    source_key: 'atas_vigentes',
    spreadsheet_id: '1X2pixUw_Bk1dDryFujYHFHzD8v1JRrAX-xjwr_J_mxw',
    gid: '1682132196',
    intervalo: 'A2:G',
    intervalo_emc_ctc: '',
  },
  { source_key: 'execucao', spreadsheet_id: '', gid: '', intervalo: 'A1:M', intervalo_emc_ctc: '' },
];
const NOVO_MEMBRO = { nome: '', email: '', etapas: '', responsavel: '', ativo: true, recebe_emails: true };
const EMAIL_ADMINISTRADOR = 'teo.balconi@ufsc.br';

function nomeFonte(sourceKey) {
  const etapa = sourceKey.match(/^planejamento_etapa_(\d)$/)?.[1];
  if (sourceKey === 'atas_vigentes') return 'Atas Vigentes — DCOM';
  return etapa ? `Planejamento — Etapa ${etapa}` : 'Execução / Saldo Anual';
}

export default function ConfigAutomacoes({ isAdmin = false }) {
  const [equipe, setEquipe] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [fontes, setFontes] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [novoGrupo, setNovoGrupo] = useState({ etapa: 1, grupo: '', descricao: '' });
  const [novoMembro, setNovoMembro] = useState(NOVO_MEMBRO);
  const [membroEditandoId, setMembroEditandoId] = useState(null);
  const [membroAtualizandoId, setMembroAtualizandoId] = useState(null);
  const [rascunhoMembro, setRascunhoMembro] = useState(NOVO_MEMBRO);

  useEffect(() => {
    carregar();
  }, []);

  async function carregar() {
    const [
      { data: eq, error: errEq },
      { data: gr, error: errGr },
      { data: src, error: errSrc },
    ] = await Promise.all([
      supabase.from('equipe').select('*').order('nome'),
      supabase.from('grupos_etapa').select('*').order('etapa').order('grupo'),
      supabase.from('fontes_planilha').select('*').order('source_key'),
    ]);
    if (errEq || errGr || errSrc) {
      setStatusMsg(`❌ Erro ao carregar configurações: ${(errEq || errGr || errSrc).message}`);
      return;
    }
    setEquipe(eq || []);
    setGrupos(gr || []);
    const fontesPorChave = new Map((src || []).map((fonte) => [fonte.source_key, fonte]));
    setFontes(
      FONTES_PADRAO.map((padrao) => {
        const fonte = fontesPorChave.get(padrao.source_key);
        return {
          ...padrao,
          ...fonte,
          gid: fonte?.gid ?? padrao.gid,
          intervalo: fonte?.intervalo || padrao.intervalo,
          intervalo_emc_ctc: fonte?.intervalo_emc_ctc || padrao.intervalo_emc_ctc,
          url: fonte?.spreadsheet_id
            ? `https://docs.google.com/spreadsheets/d/${fonte.spreadsheet_id}/edit`
            : '',
        };
      })
    );
  }

  async function executar(comando, teste = false) {
    if (!isAdmin) return;
    setStatusMsg('Disparando automação no GitHub Actions...');
    try {
      await dispararAutomacaoGitHub(comando, teste);
      setStatusMsg(`✅ Comando "${comando}" (modo teste: ${teste ? 'Sim' : 'Não'}) enviado com sucesso!`);
    } catch (err) {
      setStatusMsg(`❌ ${err.message}`);
    }
  }

  async function adicionarMembro(e) {
    e.preventDefault();
    if (!isAdmin) return;
    const membro = { ...novoMembro, email: novoMembro.email.trim().toLowerCase() };
    if (!membro.nome.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(membro.email)) {
      setStatusMsg('❌ Informe nome e um e-mail válido.');
      return;
    }
    const { error } = await supabase.from('equipe').insert([membro]);
    if (error) {
      setStatusMsg(`❌ Erro ao adicionar membro: ${error.message}`);
      return;
    }
    setNovoMembro(NOVO_MEMBRO);
    setStatusMsg('✅ Membro adicionado. Envie o link de primeiro acesso para liberar o cadastro de senha.');
    await carregar();
  }

  function iniciarEdicaoMembro(membro) {
    setMembroEditandoId(membro.id);
    setRascunhoMembro({
      nome: membro.nome || '',
      email: membro.email || '',
      etapas: membro.etapas || '',
      responsavel: membro.responsavel || '',
      ativo: membro.ativo,
    });
  }

  function cancelarEdicaoMembro() {
    setMembroEditandoId(null);
    setRascunhoMembro(NOVO_MEMBRO);
  }

  async function salvarMembro(e, membro) {
    e.preventDefault();
    if (!isAdmin) return;
    const payload = {
      ...rascunhoMembro,
      email: rascunhoMembro.email.trim().toLowerCase(),
      nome: rascunhoMembro.nome.trim(),
      etapas: rascunhoMembro.etapas.trim(),
      responsavel: rascunhoMembro.responsavel.trim(),
    };
    if (!payload.nome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      setStatusMsg('❌ Informe nome e um e-mail válido.');
      return;
    }
    const { data, error } = await supabase
      .from('equipe')
      .update(payload)
      .eq('id', membro.id)
      .select('id')
      .maybeSingle();
    if (error || !data) {
      setStatusMsg(`❌ Erro ao salvar membro: ${error?.message || 'registro não encontrado ou sem permissão.'}`);
      return;
    }
    cancelarEdicaoMembro();
    setStatusMsg(
      payload.email !== membro.email.toLowerCase()
        ? '✅ Membro atualizado. Envie um novo link de primeiro acesso para o endereço atualizado.'
        : '✅ Membro atualizado.'
    );
    await carregar();
  }

  async function alternarPreferenciaMembro(membro, campo) {
    if (!isAdmin || membroAtualizandoId) return;
    const proprietario = membro.email.trim().toLowerCase() === EMAIL_ADMINISTRADOR;
    if (campo === 'ativo' && proprietario) return;

    const atual = campo === 'ativo' ? Boolean(membro.ativo) : membro.recebe_emails !== false;
    const novoValor = !atual;
    if (campo === 'ativo' && !novoValor &&
      !window.confirm(`Desativar o acesso de ${membro.nome || membro.email}? A pessoa deixará de entrar no sistema.`)) {
      return;
    }

    setMembroAtualizandoId(membro.id);
    setStatusMsg('Atualizando preferências do membro...');
    try {
      const { data, error } = await supabase
        .from('equipe')
        .update({ [campo]: novoValor })
        .eq('id', membro.id)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        setStatusMsg(`❌ Não foi possível atualizar: ${error?.message || 'membro não encontrado ou sem permissão.'}`);
        return;
      }

      const nome = membro.nome || membro.email;
      if (campo === 'ativo') {
        setStatusMsg(`✅ Acesso de ${nome} ${novoValor ? 'ativado' : 'desativado'}.`);
      } else {
        setStatusMsg(`✅ Envio de e-mails para ${nome} ${novoValor ? 'ativado' : 'desativado'}.`);
      }
      await carregar();
    } catch (error) {
      setStatusMsg(`❌ Erro ao atualizar membro: ${error.message}`);
    } finally {
      setMembroAtualizandoId(null);
    }
  }

  async function excluirMembro(membro) {
    if (!isAdmin) return;
    if (membro.email.toLowerCase() === EMAIL_ADMINISTRADOR) {
      setStatusMsg('❌ A conta proprietária não pode ser removida.');
      return;
    }
    if (!window.confirm(`Remover ${membro.nome || membro.email} da equipe? O acesso será bloqueado.`)) return;
    const { error } = await supabase.from('equipe').delete().eq('id', membro.id);
    if (error) {
      setStatusMsg(`❌ Erro ao remover membro: ${error.message}`);
      return;
    }
    setStatusMsg(`✅ ${membro.nome || membro.email} removido da equipe.`);
    await carregar();
  }

  async function enviarConvite(email) {
    if (!isAdmin) return;
    setStatusMsg(`Enviando link de primeiro acesso para ${email}...`);
    const { error } = await supabase.functions.invoke('invite-team-member', {
      body: { email: email.trim().toLowerCase() },
    });
    if (error) {
      let mensagem = error.message;
      if (error.context instanceof Response) {
        const detalhe = await error.context.clone().json().catch(() => null);
        if (typeof detalhe?.error === 'string') mensagem = detalhe.error;
      }
      setStatusMsg(`❌ Não foi possível enviar o link: ${mensagem}`);
      return;
    }
    setStatusMsg(`✅ Link de primeiro acesso enviado para ${email}.`);
  }

  async function adicionarGrupo(e) {
    if (!isAdmin) return;
    e.preventDefault();
    const { error } = await supabase
      .from('grupos_etapa')
      .insert([{ ...novoGrupo, etapa: Number(novoGrupo.etapa) }]);
    if (error) return alert(error.message);
    setNovoGrupo({ etapa: 1, grupo: '', descricao: '' });
    carregar();
  }

  function editarFonte(sourceKey, field, value) {
    setFontes((current) => current.map((fonte) => {
      if (fonte.source_key !== sourceKey) return fonte;
      const updated = { ...fonte, [field]: value };
      if (field === 'url') {
        try {
          const reference = parseGoogleSheetReference(value);
          if (reference.gid) updated.gid = reference.gid;
        } catch {
          // Keep the text editable; validation is shown when the source is saved.
        }
      }
      return updated;
    }));
  }

  async function salvarFonte(sourceKey) {
    if (!isAdmin) return;
    const fonte = fontes.find((item) => item.source_key === sourceKey);
    if (!fonte) return;

    try {
      const { spreadsheetId } = parseGoogleSheetReference(fonte.url);
      if (!fonte.gid?.trim()) {
        throw new Error('Informe o gid ou o nome da aba.');
      }
      if (fonte.gid.trim().length > 100 || /[\u0000-\u001f]/.test(fonte.gid)) {
        throw new Error('O identificador da aba é inválido.');
      }
      const { error } = await supabase.from('fontes_planilha').upsert({
        source_key: sourceKey,
        spreadsheet_id: spreadsheetId,
        gid: fonte.gid.trim(),
        intervalo: fonte.intervalo.trim(),
        intervalo_emc_ctc: sourceKey.startsWith('planejamento_etapa_')
          ? fonte.intervalo_emc_ctc?.trim() || 'BQ5:BQ'
          : fonte.intervalo_emc_ctc?.trim() || '',
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setStatusMsg(`✅ Fonte ${nomeFonte(sourceKey)} salva. Importe a aba quando estiver pronta.`);
      await carregar();
    } catch (error) {
      setStatusMsg(`❌ Erro ao salvar fonte: ${error.message}`);
    }
  }

  if (!isAdmin) {
    return <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">Acesso restrito à conta proprietária.</p>;
  }

  function botaoRecebimentoEmail(membro) {
    const recebeEmails = membro.recebe_emails !== false;
    return (
      <div className="flex flex-col items-center gap-1">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
          recebeEmails ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
        }`}>
          {recebeEmails ? 'Recebe e-mails' : 'Sem e-mails'}
        </span>
        <button
          type="button"
          onClick={() => alternarPreferenciaMembro(membro, 'recebe_emails')}
          disabled={membroAtualizandoId !== null}
          className="rounded px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          aria-label={`${recebeEmails ? 'Desativar' : 'Ativar'} envio de e-mails para ${membro.email}`}
        >
          {recebeEmails ? 'Desativar' : 'Ativar'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Painel de Disparos Manuais e Testes */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-slate-900">
          <Mail className="w-4 h-4 text-blue-700" />
          <h3 className="font-bold text-sm">Central de E-mails Automáticos e Testes (Gatilhos Migrados)</h3>
        </div>
        <p className="text-xs text-slate-600">
          Os envios ocorrem automaticamente via <strong>GitHub Actions</strong> (todos os dias às 7h e 8h, e dia 1º de cada mês) para membros ativos com envio de e-mail habilitado.
          Use os botões abaixo para disparo imediato ou teste (envia apenas ao primeiro destinatário habilitado):
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <button onClick={() => executar('alerta-inicio', false)} className="bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 rounded-lg font-medium">
            Disparar Alerta Início Hoje
          </button>
          <button onClick={() => executar('alerta-inicio', true)} className="bg-emerald-100 hover:bg-emerald-200 text-emerald-900 px-3 py-2 rounded-lg font-medium">
            Testar Alerta Início
          </button>
          <button onClick={() => executar('alerta-fim', false)} className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 rounded-lg font-medium">
            Disparar Alerta Fim (7d)
          </button>
          <button onClick={() => executar('alerta-fim', true)} className="bg-amber-100 hover:bg-amber-200 text-amber-900 px-3 py-2 rounded-lg font-medium">
            Testar Alerta Fim
          </button>
          <button onClick={() => executar('resumo-cronograma', false)} className="bg-blue-700 hover:bg-blue-800 text-white px-3 py-2 rounded-lg font-medium">
            Resumo Mensal Cronograma
          </button>
          <button onClick={() => executar('resumo-pregoes', false)} className="bg-indigo-700 hover:bg-indigo-800 text-white px-3 py-2 rounded-lg font-medium">
            Resumo Mensal Pregões
          </button>
          <button onClick={() => executar('resumo-pregoes', true)} className="bg-indigo-100 hover:bg-indigo-200 text-indigo-900 px-3 py-2 rounded-lg font-medium">
            Testar Resumo Pregões
          </button>
          <button onClick={() => executar('alerta-30dias', false)} className="bg-red-700 hover:bg-red-800 text-white px-3 py-2 rounded-lg font-medium">
            Alerta Pregões 30 Dias
          </button>
          <button onClick={() => executar('alerta-30dias', true)} className="bg-red-100 hover:bg-red-200 text-red-900 px-3 py-2 rounded-lg font-medium">
            Testar Alerta 30 Dias
          </button>
        </div>
        {statusMsg && <p className="text-xs font-medium text-blue-800 bg-blue-50 p-2.5 rounded-lg">{statusMsg}</p>}
      </div>

      {/* Gestão da equipe */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">Equipe e destinatários de e-mail</h3>
          <p className="mt-1 text-xs text-slate-600">
            Somente a conta proprietária pode gerenciar os membros. Contas ativas podem consultar os dados e aplicar filtros.
          </p>
        </div>

        <form onSubmit={adicionarMembro} className="grid grid-cols-1 gap-2 border-b border-slate-100 pb-4 text-xs md:grid-cols-6">
          <input
            placeholder="Nome *"
            value={novoMembro.nome}
            onChange={(e) => setNovoMembro({ ...novoMembro, nome: e.target.value })}
            className="rounded-lg border border-slate-300 p-2 md:col-span-2"
            required
          />
          <input
            type="email"
            placeholder="E-mail *"
            value={novoMembro.email}
            onChange={(e) => setNovoMembro({ ...novoMembro, email: e.target.value })}
            className="rounded-lg border border-slate-300 p-2 md:col-span-2"
            required
          />
          <input
            placeholder="Etapas"
            value={novoMembro.etapas}
            onChange={(e) => setNovoMembro({ ...novoMembro, etapas: e.target.value })}
            className="rounded-lg border border-slate-300 p-2"
          />
          <input
            placeholder="Responsável"
            value={novoMembro.responsavel}
            onChange={(e) => setNovoMembro({ ...novoMembro, responsavel: e.target.value })}
            className="rounded-lg border border-slate-300 p-2"
          />
          <button type="submit" className="flex items-center justify-center gap-1 rounded-lg bg-blue-700 p-2 font-semibold text-white hover:bg-blue-800 md:col-span-6 md:justify-self-end">
            <Plus className="h-4 w-4" /> Adicionar membro
          </button>
        </form>

        <table className="min-w-full text-xs divide-y divide-slate-200">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-2 text-left">Nome</th>
              <th className="p-2 text-left">E-mail</th>
              <th className="p-2 text-left">Etapas</th>
              <th className="p-2 text-left">Responsável</th>
              <th className="p-2">Acesso</th>
              <th className="p-2">E-mails</th>
              <th className="p-2 text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {equipe.map((membro) => {
              const editando = membroEditandoId === membro.id;
              const proprietario = membro.email.trim().toLowerCase() === EMAIL_ADMINISTRADOR;
              return (
                <tr key={membro.id}>
                  {editando ? (
                    <>
                      <td className="p-2">
                        <input
                          aria-label={`Nome de ${membro.email}`}
                          value={rascunhoMembro.nome}
                          onChange={(e) => setRascunhoMembro({ ...rascunhoMembro, nome: e.target.value })}
                          className="w-full rounded border border-slate-300 p-1.5"
                          required
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="email"
                          aria-label={`E-mail de ${membro.nome}`}
                          value={rascunhoMembro.email}
                          onChange={(e) => setRascunhoMembro({ ...rascunhoMembro, email: e.target.value })}
                          className="w-full rounded border border-slate-300 p-1.5"
                          disabled={proprietario}
                          required
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Etapas de ${membro.nome}`}
                          value={rascunhoMembro.etapas}
                          onChange={(e) => setRascunhoMembro({ ...rascunhoMembro, etapas: e.target.value })}
                          className="w-full rounded border border-slate-300 p-1.5"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Responsabilidade de ${membro.nome}`}
                          value={rascunhoMembro.responsavel}
                          onChange={(e) => setRascunhoMembro({ ...rascunhoMembro, responsavel: e.target.value })}
                          className="w-full rounded border border-slate-300 p-1.5"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(rascunhoMembro.ativo)}
                            onChange={(e) => setRascunhoMembro({ ...rascunhoMembro, ativo: e.target.checked })}
                            disabled={proprietario}
                          />
                          {rascunhoMembro.ativo ? 'Ativo' : 'Inativo'}
                        </label>
                      </td>
                      <td className="p-2 text-center">{botaoRecebimentoEmail(membro)}</td>
                      <td className="p-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => salvarMembro(e, membro)}
                          className="rounded px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={cancelarEdicaoMembro}
                          className="rounded p-1 text-slate-600 hover:bg-slate-100"
                          title="Cancelar edição"
                        >
                          <X className="inline h-4 w-4" />
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="p-2 font-medium">{membro.nome}</td>
                      <td className="p-2">{membro.email}</td>
                      <td className="p-2">{membro.etapas || '-'}</td>
                      <td className="p-2">{membro.responsavel || '-'}</td>
                      <td className="p-2 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            membro.ativo ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}>
                            {membro.ativo ? 'Ativo' : 'Inativo'}
                          </span>
                          {proprietario ? (
                            <span className="text-slate-500">Obrigatório</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => alternarPreferenciaMembro(membro, 'ativo')}
                              disabled={membroAtualizandoId !== null}
                              className="rounded px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                              aria-label={`${membro.ativo ? 'Desativar' : 'Ativar'} acesso de ${membro.email}`}
                            >
                              {membro.ativo ? 'Desativar' : 'Ativar'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-2 text-center">{botaoRecebimentoEmail(membro)}</td>
                      <td className="p-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => iniciarEdicaoMembro(membro)}
                          className="p-1 text-blue-700 hover:text-blue-900"
                          title="Editar membro"
                          aria-label={`Editar ${membro.nome}`}
                        >
                          <Pencil className="inline h-3.5 w-3.5" />
                        </button>
                        {!proprietario && (
                          <>
                            <button
                              type="button"
                              onClick={() => enviarConvite(membro.email)}
                              className="p-1 text-emerald-700 hover:text-emerald-900"
                              title="Enviar link de primeiro acesso"
                              aria-label={`Enviar link de primeiro acesso para ${membro.email}`}
                            >
                              <Send className="inline h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => excluirMembro(membro)}
                              className="p-1 text-red-600 hover:text-red-800"
                              title="Remover membro"
                              aria-label={`Remover ${membro.nome}`}
                            >
                              <Trash2 className="inline h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">Fontes das planilhas / intervalos importados</h3>
          <p className="mt-1 text-xs text-slate-600">
            Configure uma planilha independente para cada etapa. Os intervalos padrão são A5:P para itens e BQ5:BQ para EMC/CTC; a planilha precisa permitir leitura por link e usar os cabeçalhos esperados.
          </p>
        </div>
        {fontes.map((fonte) => (
          <form
            key={fonte.source_key}
            onSubmit={(e) => {
              e.preventDefault();
              salvarFonte(fonte.source_key);
            }}
            className="grid grid-cols-1 md:grid-cols-7 gap-2 border-t border-slate-100 pt-4 text-xs"
          >
            <label className="md:col-span-2 flex flex-col gap-1 font-semibold text-slate-700">
              Origem
              <span className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                {nomeFonte(fonte.source_key)}
              </span>
            </label>
            <label className="md:col-span-2 flex flex-col gap-1 font-semibold text-slate-700">
              Link da planilha
              <input
                type="url"
                value={fonte.url}
                onChange={(e) => editarFonte(fonte.source_key, 'url', e.target.value)}
                className="border border-slate-300 p-2 rounded-lg font-normal"
                required
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-slate-700">
              gid ou nome da aba
              <input
                value={fonte.gid}
                onChange={(e) => editarFonte(fonte.source_key, 'gid', e.target.value)}
                placeholder="Ex.: 1415263767 ou Saldo Anual"
                className="border border-slate-300 p-2 rounded-lg font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-slate-700">
              Intervalo A1
              <input
                value={fonte.intervalo}
                onChange={(e) => editarFonte(fonte.source_key, 'intervalo', e.target.value)}
                placeholder="Ex.: A5:P ou A1:M"
                className="border border-slate-300 p-2 rounded-lg font-normal"
              />
            </label>
            {fonte.source_key.startsWith('planejamento_etapa_') && (
              <label className="flex flex-col gap-1 font-semibold text-slate-700">
                Intervalo EMC/CTC
                <input
                  value={fonte.intervalo_emc_ctc}
                  onChange={(e) => editarFonte(fonte.source_key, 'intervalo_emc_ctc', e.target.value)}
                  placeholder="Ex.: BQ5:BQ"
                  className="border border-slate-300 p-2 rounded-lg font-normal"
                />
                <span className="font-normal text-[11px] text-slate-500">
                  Lido junto com os itens na importação da planilha da etapa.
                </span>
              </label>
            )}
            <div className="md:col-span-7 flex justify-end">
              <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800">
                Salvar fonte
              </button>
            </div>
          </form>
        ))}
      </div>

      {/* Tabela Grupos */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <h3 className="font-bold text-slate-900 text-sm">Grupos SIASG por Etapa (Etapas 1 a 5)</h3>

        <form onSubmit={adicionarGrupo} className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <select value={novoGrupo.etapa} onChange={(e) => setNovoGrupo({ ...novoGrupo, etapa: e.target.value })} className="border p-2 rounded-lg">
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>Etapa {n}</option>
            ))}
          </select>
          <input placeholder="Código Grupo (ex: 077.42) *" value={novoGrupo.grupo} onChange={(e) => setNovoGrupo({ ...novoGrupo, grupo: e.target.value })} className="border p-2 rounded-lg" required />
          <input placeholder="Descrição do Grupo" value={novoGrupo.descricao} onChange={(e) => setNovoGrupo({ ...novoGrupo, descricao: e.target.value })} className="border p-2 rounded-lg" />
          <button type="submit" className="bg-blue-700 text-white rounded-lg p-2 font-semibold flex items-center justify-center gap-1">
            <Plus className="w-4 h-4" /> Adicionar Grupo
          </button>
        </form>

        <div className="max-h-80 overflow-y-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-100 sticky top-0">
              <tr>
                <th className="p-2">Etapa</th>
                <th className="p-2 text-left">Grupo</th>
                <th className="p-2 text-left">Descrição</th>
                <th className="p-2">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grupos.map((g) => (
                <tr key={g.id}>
                  <td className="p-2 text-center font-semibold">Etapa {g.etapa}</td>
                  <td className="p-2 font-mono">{g.grupo}</td>
                  <td className="p-2">{g.descricao || '-'}</td>
                  <td className="p-2 text-center">
                    <button
                      onClick={async () => {
                        await supabase.from('grupos_etapa').delete().eq('id', g.id);
                        carregar();
                      }}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
