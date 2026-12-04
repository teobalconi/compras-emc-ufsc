// deno-lint-ignore no-import-prefix -- Supabase Edge Functions resolve npm: specifiers.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const allowedEmails = new Set([
  'teo.balconi@ufsc.br',
  'chefia.emc@contato.ufsc.br',
  'compras.emc@contato.ufsc.br',
]);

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
    console.error('Configuração obrigatória ausente para import-google-sheet.');
    return jsonResponse({ error: 'A integração de importação não está configurada.' }, 500);
  }

  const accessToken = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) {
    return jsonResponse({ error: 'Autenticação obrigatória.' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await adminClient.auth.getUser(accessToken);
  const email = userData.user?.email?.trim().toLowerCase();
  if (userError || !email) {
    return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
  }
  if (!allowedEmails.has(email)) {
    return jsonResponse({ error: 'Usuário sem autorização para importar planilhas.' }, 403);
  }
  const { data: member, error: memberError } = await adminClient
    .from('equipe')
    .select('id')
    .ilike('email', email)
    .eq('ativo', true)
    .maybeSingle();
  if (memberError) {
    console.error('Falha ao verificar a equipe autorizada:', memberError.message);
    return jsonResponse({ error: 'Não foi possível verificar sua autorização.' }, 500);
  }
  if (!member) {
    return jsonResponse({ error: 'Usuário sem autorização para importar planilhas.' }, 403);
  }

  let input: { spreadsheetId?: unknown; gid?: unknown };
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (
    typeof input.spreadsheetId !== 'string' ||
    !/^[A-Za-z0-9_-]+$/.test(input.spreadsheetId) ||
    typeof input.gid !== 'string' ||
    !input.gid.trim() ||
    input.gid.length > 100 ||
    [...input.gid].some((character) => character.charCodeAt(0) <= 31)
  ) {
    return jsonResponse({ error: 'ID da planilha ou identificador da aba inválido.' }, 400);
  }

  const sheetReference = input.gid.trim();
  const isGid = /^\d+$/.test(sheetReference);
  const sheetUrl = new URL(
    isGid
      ? `https://docs.google.com/spreadsheets/d/${input.spreadsheetId}/export`
      : `https://docs.google.com/spreadsheets/d/${input.spreadsheetId}/gviz/tq`
  );
  if (isGid) {
    sheetUrl.searchParams.set('format', 'csv');
    sheetUrl.searchParams.set('gid', sheetReference);
  } else {
    sheetUrl.searchParams.set('tqx', 'out:csv');
    sheetUrl.searchParams.set('sheet', sheetReference);
  }

  let sheetResponse: Response;
  try {
    sheetResponse = await fetch(sheetUrl);
  } catch (error) {
    console.error('Falha de rede ao buscar exportação do Google Sheets:', error);
    return jsonResponse({ error: 'Não foi possível conectar à exportação do Google Sheets.' }, 502);
  }
  if (!sheetResponse.ok) {
    console.error(`Exportação Google Sheets falhou: HTTP ${sheetResponse.status}.`);
    return jsonResponse(
      { error: `Não foi possível ler a planilha (HTTP ${sheetResponse.status}).` },
      502,
    );
  }

  const contentLength = Number(sheetResponse.headers.get('content-length') || 0);
  if (contentLength > 10 * 1024 * 1024) {
    return jsonResponse({ error: 'A planilha excede o limite de importação de 10 MB.' }, 413);
  }

  const csv = await sheetResponse.text();
  if (csv.length > 10 * 1024 * 1024) {
    return jsonResponse({ error: 'A planilha excede o limite de importação de 10 MB.' }, 413);
  }
  const preview = csv.trimStart().slice(0, 32).toLowerCase();
  if (preview.startsWith('<!doctype html') || preview.startsWith('<html')) {
    return jsonResponse({
      error: 'A planilha não está publicada para leitura. Verifique o compartilhamento do Google Sheets.',
    }, 403);
  }

  return jsonResponse({ csv });
});
