import { useNavigate } from 'react-router-dom';
import { apiRequest } from '@/services/apiClient';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const BUILTIN_TEMPLATES = [
  {
    id: 'github-daily-digest',
    category: 'Engineering',
    name: 'Daily GitHub Issue Summary',
    description: 'Fetch open GitHub issues on a schedule, summarize with AI, and email the digest.',
    definition: {
      schemaVersion: '1.0',
      name: 'Daily GitHub Issue Summary',
      description: 'Summarizes open GitHub issues daily.',
      trigger: { nodeId: 'schedule-1' },
      nodes: [
        { id: 'schedule-1', type: 'trigger.schedule', version: 1, position: { x: 80, y: 120 }, config: { cron: '0 9 * * *', timezone: 'UTC' } },
        { id: 'github-1', type: 'github.list_issues', version: 1, position: { x: 320, y: 120 }, config: { repository: 'owner/repo', state: 'open' } },
        { id: 'ai-1', type: 'ai.summarize', version: 1, position: { x: 560, y: 120 }, config: { instruction: 'Summarize open issues.' } },
        { id: 'gmail-1', type: 'gmail.send_email', version: 1, position: { x: 800, y: 120 }, config: { to: 'team@example.com', subject: 'GitHub Summary', body: '{{nodes.ai-1.output.summary}}' } },
      ],
      edges: [
        { id: 'e1', source: 'schedule-1', sourcePort: 'output', target: 'github-1', targetPort: 'input' },
        { id: 'e2', source: 'github-1', sourcePort: 'output', target: 'ai-1', targetPort: 'input' },
        { id: 'e3', source: 'ai-1', sourcePort: 'output', target: 'gmail-1', targetPort: 'input' },
      ],
      settings: { executionTimeoutSeconds: 900, errorPolicy: 'stop', maxRetries: 2, approvalPolicy: 'workspace_default' },
    },
  },
  {
    id: 'webhook-slack-triage',
    category: 'Operations',
    name: 'Webhook Triage to Slack',
    description: 'Classify incoming webhook payloads with AI and notify a Slack channel.',
    definition: {
      schemaVersion: '1.0',
      name: 'Webhook Triage to Slack',
      description: 'Classify incoming webhooks and post to Slack.',
      trigger: { nodeId: 'wh-1' },
      nodes: [
        { id: 'wh-1', type: 'trigger.webhook', version: 1, position: { x: 80, y: 120 }, config: { verifySignature: true } },
        { id: 'ai-1', type: 'ai.classify', version: 1, position: { x: 320, y: 120 }, config: { categories: ['urgent', 'normal', 'low'] } },
        { id: 'slack-1', type: 'slack.send_message', version: 1, position: { x: 560, y: 120 }, config: { channel: '#alerts', text: 'Category: {{nodes.ai-1.output.category}}' } },
      ],
      edges: [
        { id: 'e1', source: 'wh-1', sourcePort: 'output', target: 'ai-1', targetPort: 'input' },
        { id: 'e2', source: 'ai-1', sourcePort: 'output', target: 'slack-1', targetPort: 'input' },
      ],
      settings: { executionTimeoutSeconds: 600, errorPolicy: 'stop', maxRetries: 2, approvalPolicy: 'workspace_default' },
    },
  },
];

export function TemplatesPage() {
  const navigate = useNavigate();

  async function handleUseTemplate(tpl) {
    const res = await apiRequest('/workflows', {
      method: 'POST',
      body: { definition: tpl.definition, changeSummary: `Created from template: ${tpl.name}` },
    });
    navigate(`/editor/${res.workflow.id}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Workflow Templates</h1>
        <p className="text-sm text-muted-foreground">Start from validated, production-ready workflow definitions</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {BUILTIN_TEMPLATES.map((tpl) => (
          <Card key={tpl.id}>
            <CardHeader>
              <div className="text-xs font-medium text-primary">{tpl.category}</div>
              <CardTitle>{tpl.name}</CardTitle>
              <CardDescription>{tpl.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button size="sm" onClick={() => handleUseTemplate(tpl)}>Use Template</Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
