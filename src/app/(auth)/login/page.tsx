'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Mail, Lock, CalendarClock, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { loginSchema, LoginInput } from '@/lib/validations';
import { supabase } from '@/lib/supabase';
import { generateSessionToken, useAuthStore } from '@/store/useAuthStore';
import { LogoIcon } from '@/components/logo';
import {
  completeTryoutAutoEnroll,
  fetchTryoutInviteContext,
  type TryoutInviteContext,
} from '@/lib/tryout-auto-enroll';

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tryoutId = searchParams.get('tryout');
  const sessionParam = searchParams.get('session');
  const redirectParam = searchParams.get('redirect');
  const safeRedirectPath =
    redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
      ? redirectParam
      : null;

  const setProfile = useAuthStore((state) => state.setProfile);
  const setSessionToken = useAuthStore((state) => state.setSessionToken);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tryoutCtx, setTryoutCtx] = useState<TryoutInviteContext | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessionParam || '');

  useEffect(() => {
    if (!tryoutId) return;
    let active = true;
    fetchTryoutInviteContext(tryoutId).then((ctx) => {
      if (!active || !ctx) return;
      setTryoutCtx(ctx);
      if (sessionParam && ctx.sessions.some((s) => s.id === sessionParam)) {
        setSelectedSessionId(sessionParam);
      } else if (ctx.sessions.length > 0 && !selectedSessionId) {
        setSelectedSessionId(ctx.sessions[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, [tryoutId, sessionParam, selectedSessionId]);

  const registerHref = tryoutId
    ? `/register?tryout=${encodeURIComponent(tryoutId)}${selectedSessionId ? `&session=${encodeURIComponent(selectedSessionId)}` : ''}`
    : '/register';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginInput) => {
    setIsSubmitting(true);
    try {
      // 1. Authenticate with Supabase
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      });

      if (authError) {
        throw new Error(authError.message);
      }

      if (!authData.user) {
        throw new Error('Gagal mendapatkan informasi user');
      }

      // 2. Sync expiry status (safe if migration not yet applied), register single active session, and fetch User Profile from DB
      const newSessionToken = generateSessionToken();
      try {
        await supabase.rpc('sync_user_membership_status', { p_user_id: authData.user.id });
      } catch {
        // Fallback silently if RPC does not exist yet
      }

      try {
        await supabase
          .from('profiles')
          .update({
            active_session_token: newSessionToken,
            last_login_at: new Date().toISOString(),
          })
          .eq('id', authData.user.id);
      } catch {
        // Fallback silently if migration column does not exist yet
      }

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authData.user.id)
        .single();

      if (profileError) {
        console.error('Login profile query database error:', profileError);
        toast.warning('Gagal memuat profil database: ' + profileError.message);
      }

      const mergedProfile = {
        id: authData.user.id,
        email: authData.user.email || '',
        full_name: profileData?.full_name || authData.user.user_metadata?.full_name || authData.user.email || '',
        role: (profileData?.role || 'user') as 'user' | 'admin',
        subscription_status: (profileData?.subscription_status || 'EXPIRED') as 'TRIAL' | 'PRO' | 'EXPIRED' | 'FREE' | 'PREMIUM',
        trial_ends_at: profileData?.trial_ends_at ?? null,
        created_at: profileData?.created_at || new Date().toISOString(),
        whatsapp: authData.user.user_metadata?.whatsapp || '',
      };

      setSessionToken(newSessionToken);
      setProfile(mergedProfile);

      if (tryoutCtx?.pkg) {
        const autoResult = await completeTryoutAutoEnroll({
          pkg: tryoutCtx.pkg,
          sessionId: selectedSessionId || sessionParam || undefined,
          accessToken: authData.session?.access_token,
        });
        toast.success(autoResult.message || 'Login berhasil! Selamat datang kembali.');
        router.push(autoResult.redirectTo);
        return;
      }

      toast.success('Login berhasil! Selamat datang kembali.');
      router.push(safeRedirectPath || '/dashboard');
    } catch (err) {
      const error = err as Error;
      toast.error(error.message || 'Email atau password salah');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-gray-50 dark:bg-[#0B1324] dark:bg-gradient-to-tr dark:from-[#0B1324] dark:via-[#101B33] dark:to-[#182645] flex flex-col justify-center items-center p-4 transition-colors duration-300 overflow-hidden">
      {/* Decorative ambient background blobs */}
      <div className="absolute top-1/4 left-1/4 w-[400px] h-[400px] bg-indigo-500/5 dark:bg-indigo-600/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-purple-500/5 dark:bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      {/* Back Button */}
      <Link
        href="/"
        className="absolute top-6 left-6 text-xs font-bold text-gray-500 dark:text-white/60 hover:text-gray-900 dark:hover:text-white transition-all flex items-center gap-2 border border-gray-300 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 rounded-xl px-4.5 py-2 shadow-sm"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali ke Beranda
      </Link>
 
      <Card className="w-full max-w-md border-gray-200 dark:border-white/[0.12] bg-white dark:bg-[#1E293B] shadow-xl dark:shadow-2xl rounded-3xl overflow-hidden relative">
        <CardHeader className="space-y-4 text-center p-6 sm:p-8">
          <LogoIcon size={56} disableDarkInvert={true} className="mx-auto" />
          <div className="space-y-1">
            <CardTitle className="text-2xl font-black tracking-tight text-gray-900 dark:text-white">Masuk KelasKuy</CardTitle>
            <CardDescription className="text-gray-500 dark:text-slate-400 text-sm">Akses modul pembelajaran dan Tryout CAT Anda</CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={handleSubmit(onSubmit)}>
          <CardContent className="space-y-5 px-6 sm:px-8 pb-8 pt-0">
            {tryoutCtx?.pkg && (
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                      Masuk & Langsung Terdaftar Tryout
                    </p>
                    <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                      {tryoutCtx.pkg.title}
                    </p>
                  </div>
                </div>
                {tryoutCtx.sessions.length > 0 && (
                  <div className="space-y-1">
                    <Label
                      htmlFor="login-tryout-session"
                      className="text-[11px] font-semibold text-gray-600 dark:text-slate-300 flex items-center gap-1"
                    >
                      <CalendarClock className="h-3.5 w-3.5" /> Pilih Sesi Ujian
                    </Label>
                    <select
                      id="login-tryout-session"
                      value={selectedSessionId}
                      onChange={(e) => setSelectedSessionId(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {tryoutCtx.sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-bold text-gray-500 dark:text-slate-300 uppercase tracking-wider">
                Email
              </Label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-slate-400" />
                <Input
                  id="email"
                  type="email"
                  placeholder="nama@email.com"
                  className="pl-10.5 h-11 bg-gray-50 dark:bg-slate-800/80 border-gray-300 dark:border-slate-600/50 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 rounded-xl focus-visible:ring-indigo-500"
                  {...register('email')}
                />
              </div>
              {errors.email && <p className="text-xs text-rose-500 font-medium">{errors.email.message}</p>}
            </div>
 
            {/* Password Field */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <Label htmlFor="password" className="text-xs font-bold text-gray-500 dark:text-slate-300 uppercase tracking-wider">
                  Password
                </Label>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-slate-400" />
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••"
                  className="pl-10.5 h-11 bg-gray-50 dark:bg-slate-800/80 border-gray-300 dark:border-slate-600/50 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 rounded-xl focus-visible:ring-indigo-500"
                  {...register('password')}
                />
              </div>
              {errors.password && <p className="text-xs text-rose-500 font-medium">{errors.password.message}</p>}
            </div>
          </CardContent>
          <CardFooter className="flex flex-col space-y-4 px-6 sm:px-8 pb-8">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white font-extrabold h-11 rounded-xl shadow-lg shadow-indigo-500/15 transition-all duration-300 hover:scale-[1.01]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4.5 w-4.5 animate-spin" /> Sedang Masuk...
                </>
              ) : (
                'Masuk Sekarang'
              )}
            </Button>
            <p className="text-sm text-center text-gray-500 dark:text-slate-400">
              Belum punya akun?{' '}
              <Link href={registerHref} className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold">
                Daftar Gratis
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A]">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
        </div>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
