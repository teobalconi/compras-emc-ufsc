import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import PlanejamentoModule from './components/PlanejamentoModule';
import ExecucaoModule from './components/ExecucaoModule';
import ConfigAutomacoes from './components/ConfigAutomacoes';
import { ClipboardList, PackageCheck, Settings, LogOut, ShieldCheck, AlertTriangle } from 'lucide-react';

const EMAIL_ADMINISTRADOR = 'teo.balconi@ufsc.br';

function urlDeAutenticacao(parametro) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(parametro, '1');
  return url.toString();
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(isSupabaseConfigured);
  const [authStatus, setAuthStatus] = useState('checking'); // 'checking' | 'authorized' | 'unauthorized' | 'error'
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');
  const [fluxoSenha, setFluxoSenha] = useState(() => {
    const parametros = new URLSearchParams(window.location.search);
    if (parametros.get('firstAccess') === '1') return 'first-access';
    if (parametros.get('resetPassword') === '1') return 'reset-password';
    return null;
  });
  const [modulo, setModulo] = useState('planejamento'); // 'planejamento' | 'execucao' | 'config'
  const [msgLogin, setMsgLogin] = useState('');
  const [erroLogin, setErroLogin] = useState(false);
  const [ano, setAno] = useState(() => Number(window.localStorage.getItem('compras-emc-ano')) || 2026);
  const [anoInput, setAnoInput] = useState(String(ano));

  useEffect(() => {
    window.localStorage.setItem('compras-emc-ano', String(ano));
    setAnoInput(String(ano));
  }, [ano]);

  function confirmarAno() {
    const novoAno = Number(anoInput);
    if (Number.isInteger(novoAno) && novoAno >= 2020 && novoAno <= 2100) {
      setAno(novoAno);
    } else {
      setAnoInput(String(ano));
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoadingAuth(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s);
      if (evento === 'PASSWORD_RECOVERY') setFluxoSenha('reset-password');
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.email || !supabase) {
      setAuthStatus('checking');
      setAuthError('');
      return;
    }

    let cancelled = false;
    async function verificarEquipe() {
      setAuthStatus('checking');
      setAuthError('');
      const { data, error } = await supabase
        .from('equipe')
        .select('id, ativo')
        .ilike('email', session.user.email.trim())
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        setAuthStatus('error');
        setAuthError(error.message);
        return;
      }

      if (data?.ativo) {
        setAuthStatus('authorized');
      } else {
        setAuthStatus('unauthorized');
      }
    }

    verificarEquipe();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.email]);

  useEffect(() => {
    if (session?.user?.email?.trim().toLowerCase() !== EMAIL_ADMINISTRADOR) {
      setModulo('planejamento');
    }
  }, [session?.user?.email]);

  async function loginMagicLink(e) {
    e.preventDefault();
    if (!supabase) return;
    setErroLogin(false);
    if (!email.trim()) {
      setErroLogin(true);
      setMsgLogin('Informe seu e-mail para receber o link de primeiro acesso.');
      return;
    }
    setMsgLogin('Enviando link para primeiro acesso...');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: urlDeAutenticacao('firstAccess'),
      },
    });
    if (error) {
      setErroLogin(true);
      setMsgLogin(`Erro ao enviar link: ${error.message}`);
    } else {
      setMsgLogin('Link enviado. Após abrir, você poderá criar sua senha de acesso.');
    }
  }

  async function loginComSenha(e) {
    e.preventDefault();
    if (!supabase) return;
    setErroLogin(false);
    setMsgLogin('Validando acesso...');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    if (error) {
      setErroLogin(true);
      setMsgLogin(`Não foi possível entrar: ${error.message}`);
    } else {
      setMsgLogin('');
    }
  }

  async function enviarLinkRedefinicao() {
    if (!supabase || !email.trim()) {
      setErroLogin(true);
      setMsgLogin('Informe seu e-mail para receber o link de redefinição.');
      return;
    }
    setErroLogin(false);
    setMsgLogin('Enviando link para redefinir a senha...');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: urlDeAutenticacao('resetPassword'),
    });
    if (error) {
      setErroLogin(true);
      setMsgLogin(`Erro ao enviar link: ${error.message}`);
    } else {
      setMsgLogin('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
    }
  }

  async function salvarNovaSenha(e) {
    e.preventDefault();
    if (!supabase) return;
    if (senha.length < 8) {
      setErroLogin(true);
      setMsgLogin('A senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (senha !== confirmacaoSenha) {
      setErroLogin(true);
      setMsgLogin('As senhas não coincidem.');
      return;
    }

    setErroLogin(false);
    setMsgLogin('Atualizando senha...');
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) {
      setErroLogin(true);
      setMsgLogin(`Erro ao atualizar senha: ${error.message}`);
      return;
    }
    window.history.replaceState({}, document.title, window.location.pathname);
    setFluxoSenha(null);
    setSenha('');
    setConfirmacaoSenha('');
    setMsgLogin('');
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white p-7 rounded-2xl shadow-lg border border-amber-200 w-full max-w-lg space-y-3">
          <div className="flex items-center gap-2 text-amber-700">
            <AlertTriangle className="w-6 h-6" />
            <h1 className="text-lg font-bold text-slate-900">Configuração do Supabase pendente</h1>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            As variáveis <code className="bg-slate-100 px-1 py-0.5 rounded">VITE_SUPABASE_URL</code> e{' '}
            <code className="bg-slate-100 px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> não estão configuradas.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Para rodar localmente, copie <code className="bg-slate-100 px-1 py-0.5 rounded">.env.example</code> para{' '}
            <code className="bg-slate-100 px-1 py-0.5 rounded">.env</code> e preencha as chaves do seu projeto Supabase.
            No GitHub Pages, cadastre-as em <strong>Settings &gt; Secrets and variables &gt; Actions</strong> e execute o deploy novamente.
          </p>
        </div>
      </div>
    );
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-600 text-sm">
        Carregando sistema Compras EMC...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <form onSubmit={loginComSenha} className="bg-white p-7 rounded-2xl shadow-lg border border-slate-200 w-full max-w-md space-y-4">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-6 h-6" />
            <h1 className="text-lg font-bold text-slate-900">Compras EMC - UFSC</h1>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Acesse com sua conta de equipe. No primeiro acesso, use o link enviado ao seu e-mail para criar uma senha.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">E-mail institucional</label>
            <input
              type="email"
              placeholder="seu.nome@ufsc.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-slate-300 p-2.5 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Senha</label>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Sua senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="w-full border border-slate-300 p-2.5 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full bg-blue-700 hover:bg-blue-800 text-white py-2.5 rounded-lg font-semibold text-sm transition"
          >
            Entrar
          </button>
          <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={loginMagicLink}
              className="text-left text-xs font-semibold text-blue-700 hover:text-blue-900"
            >
              Primeiro acesso? Receber link por e-mail
            </button>
            <button
              type="button"
              onClick={enviarLinkRedefinicao}
              className="text-left text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Esqueci minha senha
            </button>
          </div>
          {msgLogin && (
            <p className={`text-xs p-2.5 rounded-lg ${erroLogin ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-800'}`}>
              {msgLogin}
            </p>
          )}
        </form>
      </div>
    );
  }

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-600 text-sm">
        Verificando permissão na tabela Equipe...
      </div>
    );
  }

  if (authStatus !== 'authorized') {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white p-7 rounded-2xl shadow-lg border border-red-200 w-full max-w-md space-y-4">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-6 h-6" />
            <h1 className="text-lg font-bold text-slate-900">
              {authStatus === 'error' ? 'Erro ao verificar acesso' : 'Acesso não autorizado'}
            </h1>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {authStatus === 'error'
              ? `Não foi possível consultar a tabela equipe no Supabase: ${authError}`
              : `O e-mail ${session.user.email} não está cadastrado como membro ativo da equipe.`}
          </p>
          <button
            onClick={() => supabase.auth.signOut()}
            className="w-full flex items-center justify-center gap-1.5 bg-red-700 hover:bg-red-800 text-white py-2.5 rounded-lg font-semibold text-sm transition"
          >
            <LogOut className="w-4 h-4" />
            Sair e trocar de conta
          </button>
        </div>
      </div>
    );
  }

  if (fluxoSenha) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={salvarNovaSenha}
          className="bg-white p-7 rounded-2xl shadow-lg border border-slate-200 w-full max-w-md space-y-4"
        >
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-6 h-6" />
            <h1 className="text-lg font-bold text-slate-900">
              {fluxoSenha === 'first-access' ? 'Defina sua senha' : 'Redefina sua senha'}
            </h1>
          </div>
          <p className="text-xs text-slate-600">
            Conta: <strong>{session.user.email}</strong>. Use pelo menos 8 caracteres.
          </p>
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Nova senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="w-full border border-slate-300 p-2.5 rounded-lg text-sm"
            minLength={8}
            required
          />
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Confirme a nova senha"
            value={confirmacaoSenha}
            onChange={(e) => setConfirmacaoSenha(e.target.value)}
            className="w-full border border-slate-300 p-2.5 rounded-lg text-sm"
            minLength={8}
            required
          />
          <button
            type="submit"
            className="w-full bg-blue-700 hover:bg-blue-800 text-white py-2.5 rounded-lg font-semibold text-sm"
          >
            Salvar senha
          </button>
          {msgLogin && (
            <p className={`text-xs p-2.5 rounded-lg ${erroLogin ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-800'}`}>
              {msgLogin}
            </p>
          )}
        </form>
      </div>
    );
  }

  const isAdmin = session.user.email?.trim().toLowerCase() === EMAIL_ADMINISTRADOR;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-slate-900 text-white px-6 py-4 shadow">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="font-bold text-base tracking-tight">Compras EMC | Planejamento & Execução</h1>
            <p className="text-xs text-slate-400">
              Usuário: {session.user.email} · {isAdmin ? 'Administrador' : 'Consulta e filtros'}
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-slate-200">
              Ano
              <input
                type="number"
                min="2020"
                max="2100"
                value={anoInput}
                onChange={(e) => setAnoInput(e.target.value)}
                onBlur={confirmarAno}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="w-20 rounded bg-white px-2 py-1 text-slate-900"
                aria-label="Ano do ciclo de compras"
              />
            </label>
            <button
              onClick={() => setModulo('planejamento')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium transition ${
                modulo === 'planejamento' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              Planejamento (5 Etapas)
            </button>
            <button
              onClick={() => setModulo('execucao')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium transition ${
                modulo === 'execucao' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <PackageCheck className="w-4 h-4" />
              Execução & Saldos
            </button>
            {isAdmin && (
              <button
                onClick={() => setModulo('config')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium transition ${
                  modulo === 'config' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Settings className="w-4 h-4" />
                Equipe, Grupos & E-mails
              </button>
            )}
            <button
              onClick={() => supabase.auth.signOut()}
              className="flex items-center gap-1 px-3 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white font-medium transition"
              title="Encerrar sessão"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto p-6 flex-1">
        {modulo === 'planejamento' && <PlanejamentoModule ano={ano} onYearCreated={setAno} isAdmin={isAdmin} />}
        {modulo === 'execucao' && <ExecucaoModule ano={ano} isAdmin={isAdmin} />}
        {modulo === 'config' && isAdmin && <ConfigAutomacoes isAdmin={isAdmin} />}
      </main>
    </div>
  );
}
