import { NextRequest } from 'next/server';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;

/**
 * Creates a Supabase client using the service role key (bypasses RLS on server API routes).
 */
export function createSupabaseAdminClient(): SupabaseClient {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Authenticates the caller from the Authorization Bearer token and fetches their profile role.
 */
export async function authenticateRequestUser(req: NextRequest): Promise<{
  user: User | null;
  role: string | null;
  supabaseAdmin: SupabaseClient;
  supabaseUserClient: SupabaseClient | null;
  error: string | null;
  status: number;
}> {
  const supabaseAdmin = createSupabaseAdminClient();
  const authHeader = req.headers.get('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      user: null,
      role: null,
      supabaseAdmin,
      supabaseUserClient: null,
      error: 'Unauthorized: Missing authorization header',
      status: 401,
    };
  }

  const token = authHeader.split(' ')[1];
  const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseUserClient.auth.getUser(token);

  if (authError || !user) {
    return {
      user: null,
      role: null,
      supabaseAdmin,
      supabaseUserClient: null,
      error: 'Unauthorized: Invalid token',
      status: 401,
    };
  }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  return {
    user,
    role: profile?.role || 'user',
    supabaseAdmin,
    supabaseUserClient,
    error: null,
    status: 200,
  };
}
