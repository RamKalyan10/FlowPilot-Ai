import { useContext } from 'react';
import { CopilotContext } from '@/features/copilot/CopilotContextProvider';

export function useCopilotContext() {
  return useContext(CopilotContext);
}
