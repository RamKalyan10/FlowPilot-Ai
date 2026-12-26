import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
} from 'firebase/auth';
import { getFirebaseClientAuth, isFirebaseConfigured, markOneDaySessionStarted } from '@/lib/firebase';
import { createBackendOneDaySession } from '@/services/apiClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BrandMark } from '@/components/ui/brand-mark';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

export function AuthPage() {
  const { user, authLoading } = useAppStore();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();

  if (!authLoading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleGoogleAuth() {
    setError('');
    setInfo('');
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setError('Firebase client environment variables (VITE_FIREBASE_*) are not configured.');
      return;
    }

    setGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      markOneDaySessionStarted(true);
      const idToken = await result.user.getIdToken().catch(() => null);
      if (idToken) await createBackendOneDaySession(idToken).catch(() => {});
      const isNewUser = getAdditionalUserInfo(result)?.isNewUser;
      navigate(isNewUser ? '/onboarding' : '/dashboard');
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        setError('Google sign-in was cancelled.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else {
        setError(err?.message || 'Google sign-in failed.');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setError('Firebase client environment variables (VITE_FIREBASE_*) are not configured.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        markOneDaySessionStarted(true);
        const idToken = await cred.user.getIdToken().catch(() => null);
        if (idToken) await createBackendOneDaySession(idToken).catch(() => {});
        navigate('/dashboard');
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        markOneDaySessionStarted(true);
        const idToken = await cred.user.getIdToken().catch(() => null);
        if (idToken) await createBackendOneDaySession(idToken).catch(() => {});
        navigate('/onboarding');
      } else {
        await sendPasswordResetEmail(auth, email);
        setInfo('Password reset email sent. Check your inbox.');
      }
    } catch (err) {
      const invalidAuthCodes = new Set([
        'auth/invalid-credential',
        'auth/wrong-password',
        'auth/user-not-found',
        'auth/invalid-email',
      ]);
      if (mode === 'login' && invalidAuthCodes.has(err?.code)) {
        setError('entered wrong id or pass');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#080a0c] px-4 py-12">
      <AmbientGradientBackdrop variant="auth" fixed />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
            <BrandMark />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>

        <div className="verity-card relative z-10 rounded-2xl border border-white/[0.1] bg-[#0d0f12]/90 p-6 text-white backdrop-blur-xl sm:p-8">
          <div className="verity-eyebrow text-accent">
            {mode === 'login' ? 'Workspace Access' : mode === 'register' ? 'Get Started' : 'Account Recovery'}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-foreground">
            {mode === 'login' ? 'Sign in to FlowPilot AI' : mode === 'register' ? 'Create your account' : 'Reset password'}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {!isFirebaseConfigured
              ? 'Configure VITE_FIREBASE_* in .env to enable authentication.'
              : mode === 'reset'
                ? 'Enter your email and we will send a password reset link.'
                : 'Enter your email and password to continue to your workspace.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-foreground-secondary">
                Email
              </label>
              <Input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-foreground-secondary">
                  Password
                </label>
                <Input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}
            {info && (
              <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                {info}
              </p>
            )}

            <Button type="submit" size="lg" pill className="w-full gap-2" disabled={loading || googleLoading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Email'}
            </Button>
          </form>

          {mode !== 'reset' && (
            <>
              <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                <span className="h-px flex-1 bg-white/[0.1]" />
                <span>or</span>
                <span className="h-px flex-1 bg-white/[0.1]" />
              </div>

              <Button
                type="button"
                variant="outline"
                size="lg"
                pill
                className="w-full gap-2.5 border-white/[0.14] bg-white/[0.03] text-white hover:bg-white/[0.08]"
                onClick={handleGoogleAuth}
                disabled={loading || googleLoading}
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
              </Button>
            </>
          )}

          <div className="mt-6 flex items-center justify-between border-t pt-4 text-xs text-muted-foreground">
            {mode === 'login' ? (
              <>
                <button type="button" onClick={() => setMode('register')} className="transition-colors hover:text-foreground">
                  Create an account
                </button>
                <button type="button" onClick={() => setMode('reset')} className="transition-colors hover:text-foreground">
                  Forgot password?
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setMode('login')} className="transition-colors hover:text-foreground">
                Back to sign in
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" />
          Protected by Firebase Auth & Workspace RBAC
        </div>
      </div>
    </div>
  );
}
