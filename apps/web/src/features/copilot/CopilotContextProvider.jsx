import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';
import { inferPageFromPathname } from './copilotRoutes';

export const CopilotContext = createContext({
  context: {
    currentPage: 'dashboard',
    currentRoute: '/dashboard',
    workspaceId: null,
    workflowId: null,
    selectedNodeId: null,
    currentRunId: null,
    selectedIntegration: null,
  },
  setResourceContext: () => {},
});

export function CopilotContextProvider({ children }) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);

  const [resourceState, setResourceState] = useState({
    workflowId: null,
    selectedNodeId: null,
    currentRunId: null,
    selectedIntegration: null,
  });

  // Clear obsolete resource pointers when route changes
  useEffect(() => {
    const page = inferPageFromPathname(location.pathname);
    const editorMatch = location.pathname.match(/^\/editor\/([^/]+)/);
    const urlWfId = editorMatch ? editorMatch[1] : null;
    const urlRunId = searchParams.get('runId');
    const urlProvider = searchParams.get('provider');

    setResourceState((prev) => ({
      workflowId: page === 'editor' ? urlWfId || prev.workflowId : null,
      selectedNodeId: page === 'editor' ? prev.selectedNodeId : null,
      currentRunId: page === 'executions' ? urlRunId || prev.currentRunId : null,
      selectedIntegration: page === 'integrations' ? urlProvider || prev.selectedIntegration : null,
    }));
  }, [location.pathname, searchParams]);

  const setResourceContext = useCallback((patch) => {
    setResourceState((prev) => ({ ...prev, ...patch }));
  }, []);

  const context = useMemo(() => {
    const currentPage = inferPageFromPathname(location.pathname);
    return {
      currentPage,
      currentRoute: `${location.pathname}${location.search}`,
      workspaceId,
      workflowId: resourceState.workflowId,
      selectedNodeId: resourceState.selectedNodeId,
      currentRunId: resourceState.currentRunId,
      selectedIntegration: resourceState.selectedIntegration,
    };
  }, [location.pathname, location.search, workspaceId, resourceState]);

  const value = useMemo(() => ({ context, setResourceContext }), [context, setResourceContext]);
  return <CopilotContext.Provider value={value}>{children}</CopilotContext.Provider>;
}
