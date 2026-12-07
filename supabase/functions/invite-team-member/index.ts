// deno-lint-ignore no-import-prefix -- Supabase Edge Functions resolve npm: specifiers.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const adminEmail = 'teo.balconi@ufsc.br';
const firstAccessUrl = 'https://teobalconi.github.io/compras-emc-ufsc/?firstAccess=1';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Configuração obrigatória ausente para invite-team-member.');
    return jsonResponse({ error: 'O envio de convites não está configurado.' }, 500);
  }

  const accessToken = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) {
    return jsonResponse({ error: 'Autenticação obrigatória.' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await adminClient.auth.getUser(accessToken);
  const callerEmail = userData.user?.email?.trim().toLowerCase();
  if (userError || !callerEmail) {
    return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
  }
  if (callerEmail !== adminEmail) {
    return jsonResponse({ error: 'Somente a conta proprietária pode enviar convites.' }, 403);
  }

  let input: { email?: unknown };
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }
  if (typeof input.email !== 'string') {
    return jsonResponse({ error: 'Informe um endereço de e-mail válido.' }, 400);
  }

  const email = input.email.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email === adminEmail
  ) {
    return jsonResponse({ error: 'O endereço de e-mail é inválido.' }, 400);
  }

  const { data: member, error: memberError } = await adminClient
    .from('equipe')
    .select('id')
    .eq('email', email)
    .eq('ativo', true)
    .maybeSingle();
  if (memberError) {
    console.error('Falha ao verificar membro antes do convite:', memberError.message);
    return jsonResponse({ error: 'Não foi possível verificar o membro da equipe.' }, 500);
  }
  if (!member) {
    return jsonResponse({ error: 'Adicione o e-mail à equipe e deixe-o ativo antes de enviar o convite.' }, 404);
  }

  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: firstAccessUrl,
  });
  if (inviteError) {
    console.error(`Falha ao convidar membro (${email}):`, inviteError.message);
    return jsonResponse(
      { error: 'O convite não foi enviado. A conta pode já existir; nesse caso, solicite o link de primeiro acesso ou redefinição na tela de login.' },
      409,
    );
  }

  return jsonResponse({ message: 'Convite de primeiro acesso enviado.' });
});
