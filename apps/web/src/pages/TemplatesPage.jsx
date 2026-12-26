import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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

export function TemplatesGallery() {
  const navigate = useNavigate();

  async function handleUseTemplate(tpl) {
    const res = await apiRequest('/workflows', {
      method: 'POST',
      body: { definition: tpl.definition, changeSummary: `Created from template: ${tpl.name}` },
    });
    navigate(`/editor/${res.workflow.id}`);
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {BUILTIN_TEMPLATES.map((tpl) => (
        <Card key={tpl.id} hover className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <Badge mono>{tpl.category}</Badge>
              <span className="font-mono text-[11px] text-muted-foreground">
                {tpl.definition.nodes.length} nodes
              </span>
            </div>
            <CardTitle className="mt-3 text-lg">{tpl.name}</CardTitle>
            <CardDescription>{tpl.description}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border border-[var(--hairline)] bg-background/70 p-3.5">
              <div className="verity-eyebrow mb-2.5 text-[10px]">Node Pipeline</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {tpl.definition.nodes.map((node, idx) => (
                  <div key={node.id} className="flex items-center gap-1.5">
                    <span className="rounded-md border border-[var(--hairline-strong)] bg-surface px-2 py-1 font-mono text-[10px] text-foreground-secondary">
                      {node.type}
                    </span>
                    {idx < tpl.definition.nodes.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-accent/70" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <Button size="sm" pill className="gap-1.5" onClick={() => handleUseTemplate(tpl)}>
              Use Template
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function TemplatesPage() {
  return (
    <div className="space-y-6">
      <div className="border-b pb-5">
        <span className="verity-section-pill">Blueprints</span>
        <h1 className="mt-2.5 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">Workflow Templates</h1>
        <p className="mt-1 text-sm text-muted-foreground">Start from validated, production-ready workflow definitions</p>
      </div>
      <TemplatesGallery />
    </div>
  );
}
