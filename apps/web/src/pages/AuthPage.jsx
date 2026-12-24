import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { getFirebaseClientAuth, isFirebaseConfigured } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BrandMark } from '@/components/ui/brand-mark';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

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
        await signInWithEmailAndPassword(auth, email, password);
        navigate('/dashboard');
      } else if (mode === 'register') {
        await createUserWithEmailAndPassword(auth, email, password);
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

            <Button type="submit" size="lg" pill className="w-full gap-2" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Email'}
            </Button>
          </form>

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
