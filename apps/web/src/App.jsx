import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  getFirebaseClientAuth,
  isOneDaySessionExpired,
  markOneDaySessionStarted,
  getStoredSessionToken,
  clearStoredSession,
} from '@/lib/firebase';
import { createBackendOneDaySession } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';

import { LandingPage } from '@/pages/LandingPage';
import { AuthPage } from '@/pages/AuthPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AIGeneratorPage } from '@/pages/AIGeneratorPage';
import { WorkflowsPage } from '@/pages/WorkflowsPage';
import { WorkflowEditorPage } from '@/pages/WorkflowEditorPage';
import { IntegrationsPage } from '@/pages/IntegrationsPage';
import { ExecutionsPage } from '@/pages/ExecutionsPage';
import { ApprovalsPage } from '@/pages/ApprovalsPage';
import { TemplatesPage } from '@/pages/TemplatesPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  const setUser = useAppStore((s) => s.setUser);
  const setAuthLoading = useAppStore((s) => s.setAuthLoading);

  useEffect(() => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setAuthLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        if (isOneDaySessionExpired()) {
          clearStoredSession();
          await signOut(auth).catch(() => {});
          setUser(null);
          return;
        }
        markOneDaySessionStarted(false);
        if (!getStoredSessionToken()) {
          const idToken = await fbUser.getIdToken().catch(() => null);
          if (idToken) await createBackendOneDaySession(idToken).catch(() => {});
        }
      }
      setUser(fbUser ? { uid: fbUser.uid, email: fbUser.email, displayName: fbUser.displayName } : null);
    });
    return () => unsub();
  }, [setUser, setAuthLoading]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route element={<AppLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/generate" element={<AIGeneratorPage defaultTab="generator" />} />
                <Route path="/workflows" element={<WorkflowsPage />} />
                <Route path="/editor/:workflowId" element={<WorkflowEditorPage />} />
                <Route path="/integrations" element={<IntegrationsPage />} />
                <Route path="/executions" element={<ExecutionsPage defaultTab="runs" />} />
                <Route path="/approvals" element={<ExecutionsPage defaultTab="approvals" />} />
                <Route path="/templates" element={<AIGeneratorPage defaultTab="templates" />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
