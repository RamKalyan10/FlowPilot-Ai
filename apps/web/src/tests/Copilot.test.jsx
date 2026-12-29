import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { resolveNavigationAction } from '../features/copilot/copilotRoutes';
import { renderSafeMarkdown, sanitizeLinkHref } from '../features/copilot/copilotFormatters';
import { CopilotLauncher } from '../components/copilot/CopilotLauncher';
import { CopilotPanel } from '../components/copilot/CopilotPanel';
import { useCopilotStore } from '../stores/useCopilotStore';

function renderWithProviders(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('FlowPilot Copilot Frontend', () => {
  beforeEach(() => {
    useCopilotStore.setState({
      isOpen: false,
      isFullscreen: false,
      showHistory: false,
      showSettings: false,
      activeSessionId: null,
      mode: 'auto',
      messages: [],
      isStreaming: false,
      error: '',
      unreadCount: 0,
    });
  });

  it('validates navigation route allowlist and blocks arbitrary URLs', () => {
    expect(resolveNavigationAction({ routeKey: 'integrations' })).toBe('/integrations');
    expect(resolveNavigationAction({ routeKey: 'editor', params: { workflowId: 'wf-123' } })).toBe('/editor/wf-123');
    expect(resolveNavigationAction({ routeKey: 'executions', query: { status: 'failed' } })).toBe('/executions?status=failed');
    expect(resolveNavigationAction({ routeKey: 'https://evil.com' })).toBeNull();
    expect(resolveNavigationAction({ routeKey: 'javascript:alert(1)' })).toBeNull();
  });

  it('sanitizes markdown links safely', () => {
    expect(sanitizeLinkHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkHref('/integrations')).toBe('/integrations');
    expect(sanitizeLinkHref('https://flowpilot.ai')).toBe('https://flowpilot.ai');

    const { container } = render(<div>{renderSafeMarkdown('**Hello** `code` [bad](javascript:alert(1))')}</div>);
    expect(container.querySelector('strong')?.textContent).toBe('Hello');
    expect(container.querySelector('code')?.textContent).toBe('code');
    expect(container.querySelector('a')).toBeNull();
  });

  it('opens and closes Copilot panel via launcher and Ctrl+K shortcut', () => {
    renderWithProviders(
      <>
        <CopilotPanel />
        <CopilotLauncher />
      </>
    );

    const launcher = screen.getByTestId('copilot-launcher');
    expect(screen.queryByTestId('copilot-panel')).not.toBeInTheDocument();
    expect(launcher.textContent).toBe('');
    expect(launcher.querySelector('img')).toHaveAttribute('src', '/kernel-logo.png');

    fireEvent.click(launcher);
    expect(screen.getByTestId('copilot-panel')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kernel' })).toBeInTheDocument();
    expect(screen.getAllByAltText('Kernel')[0]).toHaveAttribute('src', '/kernel-logo.png');

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.queryByTestId('copilot-panel')).not.toBeInTheDocument();
  });

  it('renders starter prompts in auto mode without manual mode tabs and shows voice fallback', () => {
    useCopilotStore.setState({ isOpen: true });
    renderWithProviders(<CopilotPanel />);

    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(useCopilotStore.getState().mode).toBe('auto');
    expect(screen.getByText(/Create my first automation/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Voice unsupported in this browser/i)).toBeInTheDocument();
  });

  it('uses MediaRecorder + Whisper transcription fallback cleanly when getUserMedia & MediaRecorder exist', async () => {
    const mockTrack = { stop: () => {} };
    const origMediaDevices = navigator.mediaDevices;
    const origRecorder = globalThis.MediaRecorder;
    const origFileReader = globalThis.FileReader;
    const origFetch = globalThis.fetch;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [mockTrack] }) },
    });

    globalThis.MediaRecorder = class MockRecorder {
      static isTypeSupported() {
        return true;
      }
      constructor(_stream, opts) {
        this.mimeType = opts?.mimeType || 'audio/webm';
        this.state = 'inactive';
      }
      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob(['a'.repeat(256)], { type: 'audio/webm' }) });
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    };

    globalThis.FileReader = class MockFileReader {
      readAsDataURL() {
        this.result = 'data:audio/webm;base64,' + btoa('a'.repeat(256));
        this.onloadend?.();
      }
    };

    globalThis.fetch = async (url) => {
      if (String(url).includes('/copilot/transcribe')) {
        return new Response(JSON.stringify({ text: 'Build a Slack standup workflow', provider: 'whisper-large-v3-turbo' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    try {
      useCopilotStore.setState({ isOpen: true });
      renderWithProviders(<CopilotPanel />);
      const micBtn = screen.getByRole('button', { name: /Start voice input/i });
      expect(micBtn).not.toBeDisabled();
      fireEvent.click(micBtn);

      const stopBtn = await screen.findByRole('button', { name: /Stop voice recording/i });
      fireEvent.click(stopBtn);

      const textarea = screen.getByLabelText(/Kernel message input/i);
      await vi.waitFor(() => {
        expect(textarea.value).toBe('Build a Slack standup workflow');
      });
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
      globalThis.MediaRecorder = origRecorder;
      globalThis.FileReader = origFileReader;
      globalThis.fetch = origFetch;
    }
  });
});
