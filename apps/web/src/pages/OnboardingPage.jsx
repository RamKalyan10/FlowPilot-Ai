import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function OnboardingPage() {
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [name, setName] = useState('My Workspace');
  const [timezone, setTimezone] = useState(TIMEZONES.includes(detectedTz) ? detectedTz : 'UTC');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const setActiveWorkspaceId = useAppStore((s) => s.setActiveWorkspaceId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleCreate(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/workspaces', {
        method: 'POST',
        body: { name, settings: { defaultTimezone: timezone } },
      });
      setActiveWorkspaceId(res.workspace.id);
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-12">
      <Card>
        <CardHeader>
          <CardTitle>Set up your FlowPilot workspace</CardTitle>
          <CardDescription>
            Workspaces isolate workflows, integrations, approvals, and execution history for your team.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium">Workspace Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz === 'Asia/Kolkata' ? 'Asia/Kolkata (IST)' : tz}
                  </option>
                ))}
              </select>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Creating workspace...' : 'Create Workspace & Continue'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
