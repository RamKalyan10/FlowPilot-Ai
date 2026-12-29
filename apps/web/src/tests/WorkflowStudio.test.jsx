import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkflowEditorPage } from '../pages/WorkflowEditorPage';
import { NodeReplaceModal } from '../components/workflow/NodeReplaceModal';
import { WorkflowSettingsModal } from '../components/workflow/WorkflowSettingsModal';
import { VersionHistoryDrawer } from '../components/workflow/VersionHistoryDrawer';
import {
  autoLayoutNodes,
  computeUpstreamNodes,
  isValidWorkflowConnection,
} from '../components/workflow/canvasUtils';
import { useAppStore } from '../stores/useAppStore';

describe('FlowPilot Workflow Studio', () => {
  it('autoLayoutNodes, computeUpstreamNodes, and isValidWorkflowConnection work deterministically', () => {
    const nodes = [
      { id: 't1', type: 'flowpilot', position: { x: 0, y: 0 }, data: { nodeType: 'trigger.manual' } },
      { id: 'a1', type: 'flowpilot', position: { x: 0, y: 0 }, data: { nodeType: 'github.get_file' } },
      { id: 'a2', type: 'flowpilot', position: { x: 0, y: 0 }, data: { nodeType: 'gmail.send_email' } },
    ];
    const edges = [
      { id: 'e1', source: 't1', sourceHandle: 'output', target: 'a1', targetHandle: 'input' },
      { id: 'e2', source: 'a1', sourceHandle: 'output', target: 'a2', targetHandle: 'input' },
    ];

    const laidOut = autoLayoutNodes(nodes, edges);
    expect(laidOut[0].position.x).toBeLessThan(laidOut[1].position.x);
    expect(laidOut[1].position.x).toBeLessThan(laidOut[2].position.x);

    const upstream = computeUpstreamNodes('a2', nodes, edges);
    expect(upstream.map((n) => n.id)).toEqual(['t1', 'a1']);

    expect(isValidWorkflowConnection({ source: 'a1', sourceHandle: 'output', target: 'a2', targetHandle: 'input' }, nodes)).toBe(true);
    expect(isValidWorkflowConnection({ source: 'a1', target: 'a1' }, nodes)).toBe(false);
    expect(isValidWorkflowConnection({ source: 'a1', target: 't1' }, nodes)).toBe(false);
  });

  it('NodeReplaceModal shows compatibility warnings when switching operations', () => {
    const def = {
      nodes: [
        { id: 't1', type: 'trigger.manual', label: 'Start', config: {} },
        { id: 's1', type: 'sheets.read_values', label: 'Read Sheet', config: { spreadsheetId: 's-1', range: 'A1:B10' } },
      ],
      edges: [{ id: 'e1', source: 't1', sourcePort: 'output', target: 's1', targetPort: 'input' }],
    };
    const onApply = vi.fn();
    render(
      <NodeReplaceModal
        open
        onClose={() => {}}
        workflowId="new"
        definition={def}
        selectedNode={{ id: 's1', data: { nodeType: 'sheets.read_values', label: 'Read Sheet', config: { spreadsheetId: 's-1' } } }}
        integrations={[]}
        onApply={onApply}
      />
    );

    expect(screen.getByText(/Change Application or Operation/i)).toBeInTheDocument();
    expect(screen.getByText(/Compatibility Preview/i)).toBeInTheDocument();
  });

  it('WorkflowSettingsModal defaults timezone to Asia/Kolkata and builds cron expressions cleanly', () => {
    const onApplied = vi.fn();
    render(
      <WorkflowSettingsModal
        open
        onClose={() => {}}
        workflowId="new"
        workflowName="Daily Digest"
        description="Summarize activity"
        folder="Ops"
        tags={['daily']}
        settings={{}}
        workflows={[]}
        onApplied={onApplied}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Schedule$/i }));
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(screen.getByText(/Runs every day at 09:00 \(Asia\/Kolkata\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));
    expect(onApplied).toHaveBeenCalledTimes(1);
    const saved = onApplied.mock.calls[0][0].localPayload;
    expect(saved.settings.timezone).toBe('Asia/Kolkata');
    expect(saved.schedule.enabled).toBe(true);
    expect(saved.schedule.cron).toBe('0 9 * * *');
  });

  it('VersionHistoryDrawer shows empty save notice on unsaved workflow', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <VersionHistoryDrawer
          open
          onClose={() => {}}
          workflowId="new"
          currentVersion={1}
          publishedVersion={null}
        />
      </QueryClientProvider>
    );
    expect(screen.getByText(/Version History & Diff/i)).toBeInTheDocument();
    expect(screen.getByText(/Save this workflow first/i)).toBeInTheDocument();
  });

  it('WorkflowEditorPage supports sticky notes, Settings tab, and Test Step controls', () => {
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

    // Add node and switch to Settings tab
    fireEvent.click(screen.getByRole('button', { name: /Add Sticky Note/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Settings$/i }));
    expect(screen.getByText(/Retry on Failure/i)).toBeInTheDocument();
    expect(screen.getByText(/Continue workflow if this node errors/i)).toBeInTheDocument();

    // Switch to Test & Logs tab
    fireEvent.click(screen.getByRole('button', { name: /Test & Logs/i }));
    expect(screen.getByRole('button', { name: /Test Step/i })).toBeInTheDocument();

    // Open Workflow Settings modal from toolbar
    fireEvent.click(screen.getByRole('button', { name: /Workflow Settings/i }));
    expect(screen.getByText(/Configure metadata, execution policies, schedules/i)).toBeInTheDocument();
  });
});
