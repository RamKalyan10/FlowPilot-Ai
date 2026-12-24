import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2 } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Input, Select } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/ui/brand-mark';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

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
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#080a0c] px-4 py-12">
      <AmbientGradientBackdrop variant="auth" fixed />

      <div className="relative z-10 w-full max-w-lg">
        <div className="mb-8 flex justify-center">
          <BrandMark />
        </div>

        <div className="verity-card relative z-10 rounded-2xl border border-white/[0.1] bg-[#0d0f12]/90 p-6 text-white backdrop-blur-xl sm:p-8">
          <div className="verity-eyebrow text-accent">Step 1 of 1 · Workspace Setup</div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em]">
            Set up your FlowPilot workspace
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Workspaces isolate workflows, integrations, approvals, and execution history for your team.
          </p>

          <form onSubmit={handleCreate} className="mt-6 space-y-4">
            <div>
              <label htmlFor="ws-name" className="mb-1.5 block text-xs font-medium text-foreground-secondary">
                Workspace Name
              </label>
              <Input
                id="ws-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                placeholder="Acme Automation"
              />
            </div>

            <div>
              <label htmlFor="ws-tz" className="mb-1.5 block text-xs font-medium text-foreground-secondary">
                Default Timezone
              </label>
              <Select id="ws-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz === 'Asia/Kolkata' ? 'Asia/Kolkata (IST)' : tz}
                  </option>
                ))}
              </Select>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}

            <Button type="submit" size="lg" pill className="w-full gap-2" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Creating workspace...' : 'Create Workspace & Continue'}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
