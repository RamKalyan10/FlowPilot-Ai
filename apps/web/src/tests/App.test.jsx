import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LandingPage } from '../pages/LandingPage';
import { AuthPage } from '../pages/AuthPage';
import { WorkflowEditorPage } from '../pages/WorkflowEditorPage';
import { useAppStore } from '../stores/useAppStore';

describe('FlowPilot Frontend', () => {
  it('renders LandingPage with core value proposition', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Deterministic AI Workflow Automation/i)).toBeInTheDocument();
    expect(screen.getByText(/Start Building/i)).toBeInTheDocument();
  });

  it('renders AuthPage login form', () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Sign in to FlowPilot AI/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
  });

  it('renders redesigned WorkflowEditorPage with Node Library, Canvas, and Properties/Logs inspector', () => {
    useAppStore.setState({ activeWorkspaceId: 'ws-test-1' });
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/editor/new']}>
          <Routes>
            <Route path="/editor/:workflowId" element={<WorkflowEditorPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Untitled Workflow')).toBeInTheDocument();
    expect(screen.getByText('Node Library')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Run Live/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Draft/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publish/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Parameters/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Test & Logs/i })).toBeInTheDocument();
    expect(screen.getByText(/Use a Manual Trigger to test and build your workflow step-by-step/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test & Logs/i }));
    expect(screen.getByText(/Activity Logs/i)).toBeInTheDocument();
  });

  it('keeps signed-in users authenticated on LandingPage hero and shows Open Dashboard instead of Sign In', () => {
    useAppStore.setState({
      user: { uid: 'u-1', email: 'ram@flowpilot.ai', displayName: 'Ram' },
      authLoading: false,
    });

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: /^Sign In$/i })).not.toBeInTheDocument();
    const dashboardLinks = screen.getAllByRole('link', { name: /Open Dashboard/i });
    expect(dashboardLinks.length).toBeGreaterThanOrEqual(1);
    expect(dashboardLinks[0]).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Start Building/i })).toHaveAttribute('href', '/dashboard');
    useAppStore.setState({ user: null, authLoading: true });
  });
});
