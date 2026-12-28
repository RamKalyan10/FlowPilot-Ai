import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { config } from '../config/env.js';
import { injectTraceContext, withApiSpan } from '../observability/tracing.js';
import { setDependencyHealth } from '../observability/metrics.js';

async function callAiService(path, body, correlationId) {
  const url = `${config.aiServiceUrl}${path}`;
  return withApiSpan('ai_service.http_call', { 'http.target': path }, async () => {
    let res;
    try {
      const headers = injectTraceContext({
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.internalServiceToken,
        ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
      });
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      setDependencyHealth('ai_service', true);
    } catch (err) {
      setDependencyHealth('ai_service', false);
      throw new AppError(ERROR_CODES.AI_SERVICE_ERROR, `AI service unreachable: ${err.message}`, 503);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const defaultMsg =
        res.status === 429
          ? 'AI rate limit reached on the upstream model provider. Please wait a few seconds and retry.'
          : `AI service returned ${res.status}`;
      throw new AppError(
        ERROR_CODES.AI_SERVICE_ERROR,
        data?.detail || data?.message || defaultMsg,
        res.status >= 500 ? 502 : res.status
      );
    }
    return data;
  });
}

export function generateWorkflowWithAi(payload, correlationId) {
  return callAiService('/internal/v1/workflows/generate', payload, correlationId);
}

export function analyzeIntentWithAi(payload, correlationId) {
  return callAiService('/internal/v1/intent/analyze', payload, correlationId);
}

export function diagnoseRunWithAi(payload, correlationId) {
  return callAiService('/internal/v1/agents/diagnose', payload, correlationId);
}

export function proposeRepairWithAi(payload, correlationId) {
  return callAiService('/internal/v1/workflows/repair-proposal', payload, correlationId);
}

export function copilotRespondWithAi(payload, correlationId) {
  return callAiService('/internal/v1/copilot/respond', payload, correlationId);
}

export function copilotClassifyIntentWithAi(payload, correlationId) {
  return callAiService('/internal/v1/copilot/classify-intent', payload, correlationId);
}
