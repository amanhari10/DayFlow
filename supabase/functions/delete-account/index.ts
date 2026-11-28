import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

Deno.serve(async (request: Request) => {
  const allowedOrigin = Deno.env.get('APP_ORIGIN');
  const requestOrigin = request.headers.get('origin');
  if (!allowedOrigin || requestOrigin !== allowedOrigin) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: corsHeaders,
    });
  }
  const responseHeaders = { ...corsHeaders, 'Access-Control-Allow-Origin': allowedOrigin, Vary: 'Origin' };

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: responseHeaders });
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: responseHeaders,
    });
  }

  const authorization = request.headers.get('authorization');
  const projectUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authorization || !projectUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Deletion service is not configured' }), {
      status: 503,
      headers: responseHeaders,
    });
  }

  const adminClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const token = authorization.replace(/^Bearer\s+/i, '');
  const { data: userResult, error: userError } = await adminClient.auth.getUser(token);
  if (userError || !userResult.user) {
    return new Response(JSON.stringify({ error: 'A valid signed-in session is required' }), {
      status: 401,
      headers: responseHeaders,
    });
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userResult.user.id);
  if (deleteError) {
    return new Response(JSON.stringify({ error: 'Account deletion failed' }), {
      status: 500,
      headers: responseHeaders,
    });
  }
  return new Response(JSON.stringify({ deleted: true }), { status: 200, headers: responseHeaders });
});
