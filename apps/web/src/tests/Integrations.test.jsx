import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  PROVIDER_CATALOG,
  listProviderNodeTypes,
  getProviderAccessOptions,
  getProviderSetupGuide,
} from '@flowpilot/contracts';
import { IntegrationsPage } from '../pages/IntegrationsPage';
import { NodeSchemaInspector } from '../components/workflow/NodeSchemaInspector';
import { useAppStore } from '../stores/useAppStore';

const mockApiRequest = vi.fn();

vi.mock('@/services/apiClient', () => ({
  apiRequest: (...args) => mockApiRequest(...args),
}));

function renderWithQuery(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const CATALOG_RESPONSE = {
  providers: PROVIDER_CATALOG.map((p) => ({
    ...p,
    actions: listProviderNodeTypes(p.provider),
    accessOptions: getProviderAccessOptions(p.provider),
    oauthConfigured: false,
    configured: p.credentialFields.length > 0 || p.authType !== 'oauth2',
    supportsDirectCredentials: p.credentialFields.length > 0,
    setupInstructions: 'Test setup',
    setupGuide: getProviderSetupGuide(p.provider),
  })),
  categories: [...new Set(PROVIDER_CATALOG.map((p) => p.category))],
};

describe('Integrations Hub & Schema Node Inspector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ activeWorkspaceId: 'ws-test-1' });
    mockApiRequest.mockImplementation((path) => {
      if (path === '/integrations/catalog') return Promise.resolve(CATALOG_RESPONSE);
      if (path === '/integrations') {
        return Promise.resolve({
          integrations: [
            {
              id: 'int-pg-1',
              provider: 'postgresql',
              provider_account_id: 'pg-prod',
              account_label: 'analytics-readonly',
              connection_status: 'connected',
              access_mode: 'read_only',
              last_synced_at: '2026-12-24T00:00:00Z',
            },
          ],
        });
      }
      return Promise.resolve({});
    });
  });

  it('renders all 34 integrations, KPI counts, filters, and toggles Eye visibility on secret credential fields', async () => {
    renderWithQuery(<IntegrationsPage />);

    await waitFor(() => {
      expect(screen.getByText('Telegram')).toBeInTheDocument();
    });

    expect(screen.getByText('34')).toBeInTheDocument();
    expect(screen.getByText('Vercel')).toBeInTheDocument();
    expect(screen.getAllByText('Non-Commercial Tier').length).toBe(2);

    // Filter by search text
    const search = screen.getByLabelText('Search integrations');
    fireEvent.change(search, { target: { value: 'Tally' } });
    expect(screen.getByText('Tally')).toBeInTheDocument();
    expect(screen.queryByText('Telegram')).not.toBeInTheDocument();

    // Open Connect modal for Tally, verify secret eye toggle, and expand inline setup steps
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByText('Connect Tally')).toBeInTheDocument();
    const apiKeyInput = screen.getByLabelText(/Tally API Key/i);
    expect(apiKeyInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getAllByRole('button', { name: 'Show entered text' })[0]);
    expect(apiKeyInput).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide entered text' }));
    expect(apiKeyInput).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: /How to connect Tally/i }));
    expect(screen.getByText(/Copy the tly-... token/i)).toBeInTheDocument();
    expect(screen.getByText(/What You Need/i)).toBeInTheDocument();
  });

  it('shows pure Info modal (how to connect + actions) for all integrations and restricts Manage to connected ones', async () => {
    renderWithQuery(<IntegrationsPage />);

    await waitFor(() => {
      expect(screen.getByText('Zoom')).toBeInTheDocument();
    });

    // Only PostgreSQL is connected in the mock, so exactly one Manage button is rendered
    expect(screen.getAllByRole('button', { name: 'Manage' })).toHaveLength(1);

    // Info button on disconnected Zoom shows end-user setup steps + actions with no management/dev clutter
    fireEvent.click(screen.getByRole('button', { name: /Connection info for Zoom/i }));
    expect(screen.getByText(/01 · How to Connect/i)).toBeInTheDocument();
    expect(screen.getByText(/02 · Features & Benefits/i)).toBeInTheDocument();
    expect(screen.getByText(/How to connect Zoom/i)).toBeInTheDocument();
    expect(screen.getByText(/Actions Provided After Connecting/i)).toBeInTheDocument();
    expect(screen.getByText(/Log in to your Zoom account/i)).toBeInTheDocument();
    expect(screen.queryByText(/OAUTH REDIRECT \/ CALLBACK URL/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close info dialog' }));

    // Info button on connected PostgreSQL also shows only info, not management actions
    fireEvent.click(screen.getByRole('button', { name: /Connection info for PostgreSQL/i }));
    expect(screen.getByText(/How to connect PostgreSQL/i)).toBeInTheDocument();
    expect(screen.getByText(/Actions Provided After Connecting/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Access Permissions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
  });

  it('opens Manage dialog with per-integration multi-select permissions and saves changes', async () => {
    renderWithQuery(<IntegrationsPage />);

    await waitFor(() => {
      expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(screen.getByText('SQL: Read Queries & Schemas')).toBeInTheDocument();
    expect(screen.getByText('SQL: Insert & Update')).toBeInTheDocument();
    expect(screen.getByText('SQL: Delete Rows')).toBeInTheDocument();

    const writeCheckbox = screen.getByLabelText(/SQL: Insert & Update/i);
    fireEvent.click(writeCheckbox);
    fireEvent.click(screen.getByRole('button', { name: /Save Access Permissions/i }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/integrations/int-pg-1/restrictions',
        expect.objectContaining({
          method: 'PATCH',
          body: { allowedPermissions: ['db:read', 'db:write'] },
        })
      );
    });
  });

  it('renders dynamic JSON-Schema controls and workspace connections in NodeSchemaInspector', () => {
    const onLabel = vi.fn();
    const onConfig = vi.fn();
    const selectedNode = {
      id: 'pg-node-1',
      data: {
        nodeType: 'postgresql.execute_query',
        label: 'Run Query',
        config: { sql: 'SELECT 1' },
      },
    };

    renderWithQuery(
      <NodeSchemaInspector
        selectedNode={selectedNode}
        integrations={[
          {
            id: 'int-pg-1',
            provider: 'postgresql',
            account_label: 'analytics-readonly',
            connection_status: 'connected',
          },
        ]}
        onChangeLabel={onLabel}
        onChangeConfig={onConfig}
      />
    );

    expect(screen.getByText('postgresql.execute_query')).toBeInTheDocument();
    expect(screen.getByText(/analytics-readonly/)).toBeInTheDocument();
    const sqlInput = screen.getByDisplayValue('SELECT 1');
    fireEvent.change(sqlInput, { target: { value: 'SELECT id FROM users LIMIT 5' } });
    expect(onConfig).toHaveBeenCalledWith({ sql: 'SELECT id FROM users LIMIT 5' });
  });
});
