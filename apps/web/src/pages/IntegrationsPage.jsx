import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  ChevronDown,
  Code2,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Info,
  KeyRound,
  Layers,
  LayoutGrid,
  Link2,
  Link2Off,
  List as ListIcon,
  Loader2,
  MessageSquare,
  Plug,
  Receipt,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import {
  computePermissionsForAccessMode,
  getNodeDefinition,
  getProviderSetupGuide,
  parseAllowedPermissions,
} from '@flowpilot/contracts';
import { IconCloud } from '@/components/ui/icon-cloud';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, PasswordInput, Select } from '@/components/ui/input';

const AUTH_LABELS = {
  oauth2: 'OAuth 2.0',
  api_key: 'API Key',
  pat: 'Personal Token',
  bot_token: 'Bot Token',
  basic_token: 'Username + Token',
  connection_string: 'Connection URI',
  service_account: 'Service Account',
  hmac_secret: 'Signed Webhook',
};

const CATEGORY_ICONS = {
  Communication: MessageSquare,
  'Project Management': Briefcase,
  'Developer Tools': Code2,
  CRM: Users,
  Storage: FolderOpen,
  Databases: Database,
  'Data and Analytics': BarChart3,
  Forms: FileSpreadsheet,
  Finance: Receipt,
  'AI Providers': Sparkles,
};

function makeSvgDataUrl(svg) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Verified HTTP-200 native brand logos (SimpleIcons + Iconify full-color + inline brand SVGs)
const PROVIDER_ICON_URLS = {
  google: 'https://api.iconify.design/logos/google-icon.svg?width=64&height=64',
  github: 'https://cdn.simpleicons.org/github',
  slack: makeSvgDataUrl(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 256 256"><path fill="#e01e5a" d="M53.841 161.32c0 14.832-11.987 26.82-26.819 26.82S.203 176.152.203 161.32c0-14.831 11.987-26.818 26.82-26.818H53.84zm13.41 0c0-14.831 11.987-26.818 26.819-26.818s26.819 11.987 26.819 26.819v67.047c0 14.832-11.987 26.82-26.82 26.82c-14.83 0-26.818-11.988-26.818-26.82z"/><path fill="#36c5f0" d="M94.07 53.638c-14.832 0-26.82-11.987-26.82-26.819S79.239 0 94.07 0s26.819 11.987 26.819 26.819v26.82zm0 13.613c14.832 0 26.819 11.987 26.819 26.819s-11.987 26.819-26.82 26.819H26.82C11.987 120.889 0 108.902 0 94.069c0-14.83 11.987-26.818 26.819-26.818z"/><path fill="#2eb67d" d="M201.55 94.07c0-14.832 11.987-26.82 26.818-26.82s26.82 11.988 26.82 26.82s-11.988 26.819-26.82 26.819H201.55zm-13.41 0c0 14.832-11.988 26.819-26.82 26.819c-14.831 0-26.818-11.987-26.818-26.82V26.82C134.502 11.987 146.489 0 161.32 0s26.819 11.987 26.819 26.819z"/><path fill="#ecb22e" d="M161.32 201.55c14.832 0 26.82 11.987 26.82 26.818s-11.988 26.82-26.82 26.82c-14.831 0-26.818-11.988-26.818-26.82V201.55zm0-13.41c-14.831 0-26.818-11.988-26.818-26.82c0-14.831 11.987-26.818 26.819-26.818h67.25c14.832 0 26.82 11.987 26.82 26.819s-11.988 26.819-26.82 26.819z"/></svg>'
  ),
  notion: 'https://cdn.simpleicons.org/notion',
  discord: 'https://cdn.simpleicons.org/discord',
  webhooks: 'https://api.iconify.design/lucide/webhook.svg?color=%230694b4&width=64&height=64',
  telegram: 'https://cdn.simpleicons.org/telegram',
  zoom: 'https://cdn.simpleicons.org/zoom',
  todoist: 'https://cdn.simpleicons.org/todoist',
  asana: 'https://cdn.simpleicons.org/asana',
  gitlab: 'https://cdn.simpleicons.org/gitlab',
  bitbucket: 'https://cdn.simpleicons.org/bitbucket',
  azure_devops: 'https://api.iconify.design/devicon/azuredevops.svg?width=64&height=64',
  jenkins: 'https://cdn.simpleicons.org/jenkins',
  vercel: 'https://cdn.simpleicons.org/vercel',
  netlify: 'https://cdn.simpleicons.org/netlify',
  docker_hub: 'https://cdn.simpleicons.org/docker',
  hubspot: 'https://cdn.simpleicons.org/hubspot',
  zoho_crm: 'https://cdn.simpleicons.org/zoho',
  freshsales: makeSvgDataUrl(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><path fill="#25C16F" d="M16 3C8.82 3 3 8.82 3 16v9.5A3.5 3.5 0 0 0 6.5 29H16c7.18 0 13-5.82 13-13S23.18 3 16 3Z"/><path fill="#fff" d="M11.5 11.5h9v2.8h-6.1v2.2h5.1v2.7h-5.1v4h-2.9v-11.7Z"/></svg>'
  ),
  box: 'https://cdn.simpleicons.org/box',
  miro: 'https://cdn.simpleicons.org/miro',
  supabase: 'https://cdn.simpleicons.org/supabase',
  postgresql: 'https://cdn.simpleicons.org/postgresql',
  mysql: 'https://cdn.simpleicons.org/mysql',
  firebase: 'https://cdn.simpleicons.org/firebase',
  mongodb_atlas: 'https://cdn.simpleicons.org/mongodb',
  redis: 'https://cdn.simpleicons.org/redis',
  google_bigquery: 'https://cdn.simpleicons.org/googlebigquery',
  google_cloud_storage: 'https://cdn.simpleicons.org/googlecloud',
  tally: makeSvgDataUrl(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect x="4" y="5" width="24" height="5" rx="2.5" fill="#F81CE5"/><rect x="4" y="13.5" width="18" height="5" rx="2.5" fill="#111827"/><rect x="4" y="22" width="12" height="5" rx="2.5" fill="#111827"/></svg>'
  ),
  zoho_books: 'https://cdn.simpleicons.org/zoho',
  google_gemini: 'https://api.iconify.design/logos/google-gemini.svg?width=64&height=64',
  groq: makeSvgDataUrl(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="none" stroke="#F55036" stroke-width="4.2"/><path d="M16 10v6l5 3" fill="none" stroke="#F55036" stroke-width="3.6" stroke-linecap="round"/></svg>'
  ),
};

function ProviderLogo({ provider, shortName }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? PROVIDER_ICON_URLS[provider] || null : null;

  return (
    <span
      className={
        src
          ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white/95 shadow-sm'
          : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--hairline-strong)] bg-background/85 font-mono text-xs font-semibold uppercase text-accent'
      }
    >
      {src ? (
        <img
          src={src}
          alt={shortName || provider}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-5 w-5 object-contain"
        />
      ) : (
        (shortName || provider).slice(0, 2)
      )}
    </span>
  );
}

function MiniSparkline({ points = '0,22 14,19 28,20 42,13 56,15 70,5', colorClass = 'text-accent' }) {
  return (
    <svg viewBox="0 0 74 28" className={`h-7 w-16 shrink-0 ${colorClass}`} fill="none" aria-hidden="true">
      <polyline points={points} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SetupGuideCard({ provider, defaultExpanded = true, collapsible = false }) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const guide = getProviderSetupGuide(provider.provider) || provider.setupGuide;
  if (!guide) return null;

  return (
    <div className="verity-glass rounded-xl border border-accent/25 bg-[radial-gradient(90%_80%_at_0%_0%,hsl(var(--accent)/0.08)_0%,transparent_65%)] p-4 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => collapsible && setExpanded((v) => !v)}
          className={`flex items-center gap-2 text-left font-medium text-foreground ${
            collapsible ? 'cursor-pointer hover:text-accent' : 'cursor-default'
          }`}
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span>How to connect {provider.shortName || provider.name}</span>
          {collapsible && (
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          )}
        </button>

        {guide.portalUrl && (
          <a
            href={guide.portalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--hairline)] bg-surface px-2.5 py-0.5 text-[10px] font-medium text-accent transition-colors hover:border-accent/40"
          >
            {guide.portalName || 'Provider Console'}
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-2.5">
          {guide.summary && (
            <p className="text-[11px] leading-relaxed text-muted-foreground">{guide.summary}</p>
          )}

          {guide.navigationPath?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--hairline)] bg-background/60 px-2.5 py-1.5">
              <span className="mr-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">Path:</span>
              {guide.navigationPath.map((crumb, idx) => (
                <span key={idx} className="inline-flex items-center gap-1 text-[10.5px] text-foreground-secondary">
                  {idx > 0 && <span className="text-muted-foreground">→</span>}
                  <span className="rounded bg-surface px-1.5 py-0.5 font-medium text-foreground">{crumb}</span>
                </span>
              ))}
            </div>
          )}

          {guide.uiMock && (
            <div className="overflow-hidden rounded-lg border border-[var(--hairline-strong)] bg-[#0b1016]">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] bg-black/40 px-2.5 py-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-400/70" />
                  <span className="h-2 w-2 rounded-full bg-amber-400/70" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
                  <span className="ml-1 truncate font-mono text-[9.5px] text-muted-foreground">
                    {guide.uiMock.addressBar}
                  </span>
                </div>
                {guide.uiMock.primaryButton && (
                  <span className="shrink-0 rounded bg-accent px-2 py-0.5 text-[9.5px] font-semibold text-accent-foreground">
                    {guide.uiMock.primaryButton}
                  </span>
                )}
              </div>

              {guide.uiMock.tabs?.length > 0 && (
                <div className="flex flex-wrap gap-1 border-b border-[var(--hairline)] bg-background/40 px-2.5 py-1.5">
                  {guide.uiMock.tabs.map((tab) => {
                    const active = tab === guide.uiMock.activeTab;
                    return (
                      <span
                        key={tab}
                        className={`rounded-md px-2 py-0.5 text-[9.5px] font-medium ${
                          active
                            ? 'border border-accent/45 bg-accent/15 text-accent'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {tab}
                      </span>
                    );
                  })}
                </div>
              )}

              {guide.uiMock.highlights?.length > 0 && (
                <div className="space-y-1 p-2.5">
                  {guide.uiMock.highlights.map((h, i) => (
                    <div key={i} className="flex flex-wrap items-baseline gap-1.5 text-[10.5px]">
                      <span className="font-semibold text-accent">{h.area}:</span>
                      <span className="text-foreground-secondary">{h.action}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <ol className="space-y-1.5">
            {(guide.steps || []).map((step, idx) => (
              <li key={idx} className="flex items-start gap-2 text-[11px] leading-relaxed text-foreground-secondary">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/15 font-mono text-[9px] font-semibold text-accent">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          {guide.tokenPreview && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--hairline)] bg-background/70 px-2.5 py-1.5">
              <span className="verity-eyebrow text-[9px]">What You Need</span>
              <code className="font-mono text-[10px] text-emerald-300">{guide.tokenPreview}</code>
            </div>
          )}

          {!provider.configured && !provider.supportsDirectCredentials && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-300">
              Pending workspace administrator OAuth setup — once enabled by your workspace admin, you can connect in one click.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CredentialsModal({ provider, onClose, onConnected }) {
  const [formValues, setFormValues] = useState(() => {
    const init = {};
    for (const f of provider.credentialFields || []) {
      init[f.name] = f.defaultValue ?? '';
    }
    return init;
  });
  const [accountLabel, setAccountLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest(`/integrations/${provider.provider}/credentials`, {
        method: 'POST',
        body: {
          ...formValues,
          ...(accountLabel.trim() ? { accountLabel: accountLabel.trim() } : {}),
        },
      });
      onConnected(res);
    } catch (err) {
      setErrorMsg(err.message || 'Verification failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Configure ${provider.name}`}
    >
      <div className="verity-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--hairline-strong)] bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-accent" />
              <h2 className="text-lg font-medium tracking-[-0.02em]">Connect {provider.name}</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Credentials are validated live and encrypted securely before storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          <SetupGuideCard provider={provider} collapsible defaultExpanded={false} />

          {provider.isDatabase && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Database connections default to <strong>Read-Only</strong> mode with SSRF &amp; parameterized query guards. Only Workspace Admins can enable Read &amp; Write access.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-red-400">{errorMsg}</div>
          )}

          <div>
            <label htmlFor="cred-account-label" className="mb-1 block font-medium text-foreground-secondary">
              Connection Label (optional)
            </label>
            <Input
              id="cred-account-label"
              placeholder={provider.shortName || provider.name}
              value={accountLabel}
              onChange={(e) => setAccountLabel(e.target.value)}
            />
          </div>

          {(provider.credentialFields || []).map((f) => (
            <div key={f.name}>
              <label htmlFor={`cred-${f.name}`} className="mb-1 block font-medium text-foreground-secondary">
                {f.label} {f.required && <span className="text-red-400">*</span>}
              </label>

              {Array.isArray(f.options) ? (
                <Select
                  id={`cred-${f.name}`}
                  value={formValues[f.name] ?? ''}
                  onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  className="h-9 text-xs"
                >
                  {f.options.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              ) : f.type === 'json' ? (
                <textarea
                  id={`cred-${f.name}`}
                  rows={5}
                  required={f.required}
                  placeholder={f.placeholder}
                  value={formValues[f.name] ?? ''}
                  onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2.5 font-mono text-[11px] text-foreground focus-visible:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                />
              ) : f.secret ? (
                <PasswordInput
                  id={`cred-${f.name}`}
                  required={f.required}
                  autoComplete="off"
                  placeholder={f.placeholder}
                  value={formValues[f.name] ?? ''}
                  onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : (
                <Input
                  id={`cred-${f.name}`}
                  type="text"
                  required={f.required}
                  autoComplete="off"
                  placeholder={f.placeholder}
                  value={formValues[f.name] ?? ''}
                  onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}

              {f.helpText && <p className="mt-1 text-[11px] text-muted-foreground">{f.helpText}</p>}
            </div>
          ))}

          <div className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] pt-4">
            <a
              href={provider.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
            >
              Setup docs <ExternalLink className="h-3 w-3" />
            </a>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" pill onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" pill disabled={submitting} className="gap-1.5">
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Verify &amp; Save
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function IntegrationInfoModal({ provider, onClose }) {
  const restrictions = provider.freeTier?.restrictions || [];
  const actions = provider.actions || [];
  const triggers = provider.triggers || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`${provider.name} information`}
    >
      <div className="verity-glass relative flex max-h-[85vh] w-[94vw] max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-[radial-gradient(70%_60%_at_10%_0%,hsl(var(--accent)/0.13)_0%,transparent_60%),radial-gradient(65%_55%_at_95%_100%,hsl(var(--accent)/0.10)_0%,transparent_60%)] shadow-[0_24px_90px_rgba(0,0,0,0.75)] md:h-[76vh] md:w-[76vw]">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--hairline)] bg-white/[0.025] px-6 py-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <ProviderLogo provider={provider.provider} shortName={provider.shortName} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-semibold tracking-[-0.02em] text-foreground">
                  {provider.name}
                </h2>
                <Badge mono variant="outline">{provider.category}</Badge>
                <Badge mono variant="secondary">{AUTH_LABELS[provider.authType] || provider.authType}</Badge>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{provider.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close info dialog"
            className="rounded-lg border border-transparent p-1.5 text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-white/[0.06] hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Horizontal Two-Column Split Body (Left: How to Connect | Right: Features & Benefits) */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--hairline)] md:grid-cols-2 md:divide-x md:divide-y-0">
          {/* LEFT SIDE: HOW TO CONNECT */}
          <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <span className="verity-eyebrow text-[10.5px] text-accent">01 · How to Connect</span>
            </div>
            <SetupGuideCard provider={provider} defaultExpanded collapsible={false} />
          </div>

          {/* RIGHT SIDE: FEATURES & BENEFITS */}
          <div className="min-h-0 space-y-4 overflow-y-auto p-5 sm:p-6 text-xs">
            <div className="flex items-center justify-between">
              <span className="verity-eyebrow text-[10.5px] text-accent">02 · Features &amp; Benefits</span>
              <span className="font-mono text-[10.5px] text-muted-foreground">
                {actions.length} {actions.length === 1 ? 'action' : 'actions'}
                {triggers.length > 0 ? ` · ${triggers.length} ${triggers.length === 1 ? 'trigger' : 'triggers'}` : ''}
              </span>
            </div>

            {provider.freeTier && (
              <div className="verity-glass rounded-xl border border-[var(--hairline)] bg-white/[0.025] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-foreground">
                  <span>{provider.freeTier.accountType}</span>
                  {provider.freeTier.commercialUseAllowed === false && (
                    <Badge variant="warning" mono>Non-Commercial Tier</Badge>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  {provider.freeTier.quotas}
                </p>
                {restrictions.map((note, idx) => (
                  <p key={idx} className="mt-1 text-[11px] text-amber-300/90">• {note}</p>
                ))}
              </div>
            )}

            {triggers.length > 0 && (
              <div className="verity-glass rounded-xl border border-[var(--hairline)] bg-white/[0.02] p-4">
                <div className="verity-eyebrow mb-2 text-[10px]">
                  Triggers Supported ({triggers.length})
                </div>
                <ul className="space-y-2">
                  {triggers.map((t, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--hairline)] bg-background/50 px-3 py-2 text-[11px]"
                    >
                      <span className="text-foreground-secondary">{t.description || t.event}</span>
                      <Badge mono variant="outline">{t.mode || 'event'}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="verity-glass rounded-xl border border-[var(--hairline)] bg-white/[0.02] p-4">
              <div className="verity-eyebrow mb-2.5 text-[10px]">
                Actions Provided After Connecting ({actions.length})
              </div>
              {actions.length > 0 ? (
                <ul className="space-y-2">
                  {actions.map((actionType) => {
                    const def = getNodeDefinition(actionType);
                    return (
                      <li
                        key={actionType}
                        className="rounded-lg border border-[var(--hairline)] bg-background/55 px-3 py-2.5 transition-colors hover:border-accent/35"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-medium text-foreground">
                            {def?.displayName || actionType}
                          </span>
                          <code className="rounded bg-surface/90 px-1.5 py-0.5 font-mono text-[10px] text-accent">
                            {actionType}
                          </code>
                        </div>
                        {def?.description && (
                          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                            {def.description}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-[11px] leading-relaxed text-foreground-secondary">
                  Webhook / Event trigger support only.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--hairline)] bg-white/[0.025] px-6 py-3.5">
          <a
            href={provider.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
          >
            Official Docs <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button size="sm" variant="outline" pill onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

function ManageConnectionModal({
  provider,
  activeConn,
  busy,
  onClose,
  onTestHealth,
  onSavePermissions,
  onReconnectDirect,
  onReconnectOAuth,
  onDisconnect,
}) {
  const restrictions = provider.freeTier?.restrictions || [];
  const options = provider.accessOptions || [];
  const [selectedPerms, setSelectedPerms] = useState(() => {
    const parsed = parseAllowedPermissions(activeConn?.allowed_permissions_json);
    if (Array.isArray(parsed)) return parsed;
    return computePermissionsForAccessMode(provider.provider, activeConn?.access_mode || 'read_write');
  });

  useEffect(() => {
    const parsed = parseAllowedPermissions(activeConn?.allowed_permissions_json);
    if (Array.isArray(parsed)) {
      setSelectedPerms(parsed);
    } else if (activeConn) {
      setSelectedPerms(computePermissionsForAccessMode(provider.provider, activeConn.access_mode || 'read_write'));
    }
  }, [activeConn, provider.provider]);

  const togglePerm = (id) => {
    setSelectedPerms((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage ${provider.name}`}
    >
      <div className="verity-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--hairline-strong)] bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-4">
          <div className="flex items-center gap-3">
            <ProviderLogo provider={provider.provider} shortName={provider.shortName} />
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em]">{provider.name}</h2>
              <p className="text-xs text-muted-foreground">
                {provider.category} · {AUTH_LABELS[provider.authType] || provider.authType}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage dialog"
            className="rounded-lg p-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          {activeConn && (
            <div className="space-y-3 rounded-xl border border-[var(--hairline)] bg-background/60 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">
                  {activeConn.account_label || activeConn.provider_account_id}
                </span>
                <Badge dot mono variant={activeConn.connection_status === 'connected' ? 'success' : 'destructive'}>
                  {activeConn.connection_status}
                </Badge>
              </div>
              {activeConn.last_error && (
                <div className="rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">
                  {activeConn.last_error}
                </div>
              )}

              <div className="space-y-2 border-t border-[var(--hairline)] pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground-secondary">
                    Allowed Access Permissions ({selectedPerms.length}/{options.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedPerms(computePermissionsForAccessMode(provider.provider, 'read_write'))}
                      className="rounded border border-[var(--hairline)] bg-surface px-2 py-0.5 text-[10px] text-muted-foreground hover:border-accent/40 hover:text-foreground"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPerms(computePermissionsForAccessMode(provider.provider, 'read_only'))}
                      className="rounded border border-[var(--hairline)] bg-surface px-2 py-0.5 text-[10px] text-muted-foreground hover:border-accent/40 hover:text-foreground"
                    >
                      Read Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPerms([])}
                      className="rounded border border-[var(--hairline)] bg-surface px-2 py-0.5 text-[10px] text-muted-foreground hover:border-red-500/40 hover:text-red-400"
                    >
                      Disable All
                    </button>
                  </div>
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {options.map((opt) => {
                    const checked = selectedPerms.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-start justify-between gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
                          checked
                            ? 'border-accent/35 bg-accent/10'
                            : 'border-[var(--hairline)] bg-background/40 hover:bg-background/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={() => togglePerm(opt.id)}
                            className="mt-0.5 h-3.5 w-3.5 rounded accent-accent"
                          />
                          <div>
                            <div className="font-medium text-foreground">{opt.label}</div>
                            <div className="text-[10px] text-muted-foreground">{opt.description}</div>
                          </div>
                        </div>
                        <Badge
                          mono
                          variant={
                            opt.level === 'delete'
                              ? 'destructive'
                              : opt.level === 'write'
                                ? 'warning'
                                : 'success'
                          }
                        >
                          {opt.level}
                        </Badge>
                      </label>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  size="sm"
                  pill
                  disabled={busy}
                  onClick={() => onSavePermissions(selectedPerms)}
                  className="w-full gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Access Permissions
                </Button>
              </div>
            </div>
          )}

          {provider.freeTier && (
            <div className="rounded-xl border border-[var(--hairline)] bg-background/40 p-3.5">
              <div className="flex items-center justify-between font-medium text-foreground">
                <span>{provider.freeTier.accountType}</span>
                {provider.freeTier.commercialUseAllowed === false && (
                  <Badge variant="warning" mono>Non-Commercial Tier</Badge>
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{provider.freeTier.quotas}</p>
              {restrictions.map((note, idx) => (
                <p key={idx} className="mt-1 text-[11px] text-amber-300/90">• {note}</p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-4">
            <a
              href={provider.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
            >
              Official Docs <ExternalLink className="h-3 w-3" />
            </a>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" pill disabled={busy} className="gap-1.5" onClick={onTestHealth}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Test Health
              </Button>
              {provider.supportsDirectCredentials ? (
                <Button size="sm" variant="outline" pill disabled={busy} onClick={onReconnectDirect}>
                  Update Credentials
                </Button>
              ) : provider.authType === 'oauth2' && provider.oauthConfigured ? (
                <Button size="sm" variant="outline" pill disabled={busy} onClick={onReconnectOAuth}>
                  Reconnect OAuth
                </Button>
              ) : null}
              <Button size="sm" variant="destructive" pill disabled={busy} onClick={onDisconnect}>
                Disconnect
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function IntegrationsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [feedback, setFeedback] = useState(null);
  const [busyProvider, setBusyProvider] = useState(null);
  const [modalProvider, setModalProvider] = useState(null);
  const [manageProvider, setManageProvider] = useState(null);
  const [infoProvider, setInfoProvider] = useState(null);
  const [viewMode, setViewMode] = useState('grid');

  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [authFilter, setAuthFilter] = useState('all');

  const queryClient = useQueryClient();

  useEffect(() => {
    const connectedProvider = searchParams.get('connected');
    const oauthError = searchParams.get('error');
    if (connectedProvider) {
      setFeedback({ type: 'success', text: `Connected ${connectedProvider}.` });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
      setSearchParams({}, { replace: true });
    } else if (oauthError) {
      setFeedback({ type: 'error', text: `OAuth connection failed: ${oauthError}` });
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, queryClient, workspaceId]);

  const { data: catalogData, isLoading: loadingCatalog } = useQuery({
    queryKey: ['integration-catalog'],
    queryFn: () => apiRequest('/integrations/catalog'),
  });

  const { data: connData } = useQuery({
    queryKey: ['integrations', workspaceId],
    queryFn: () => apiRequest('/integrations'),
    enabled: Boolean(workspaceId),
  });

  const disconnectMutation = useMutation({
    mutationFn: ({ id, provider }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}`, { method: 'DELETE' });
    },
    onSuccess: (_d, vars) => {
      setFeedback({ type: 'success', text: `Disconnected ${vars.provider}.` });
      setManageProvider(null);
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  const testMutation = useMutation({
    mutationFn: ({ id, provider }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}/test`, { method: 'POST' });
    },
    onSuccess: (res, vars) => {
      setFeedback({
        type: res.healthy ? 'success' : 'error',
        text: res.healthy
          ? `${vars.provider} health check passed (${res.message || 'ok'}).`
          : `${vars.provider} health check failed: ${res.message || 'unknown error'}`,
      });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  const restrictionMutation = useMutation({
    mutationFn: ({ id, provider, allowedPermissions }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}/restrictions`, {
        method: 'PATCH',
        body: { allowedPermissions },
      });
    },
    onSuccess: (res, vars) => {
      const mode = res?.integration?.access_mode || 'updated';
      setFeedback({
        type: 'success',
        text: `Updated ${vars.provider} permissions (${vars.allowedPermissions.length} enabled · ${mode}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  async function handleOAuthConnect(providerSpec) {
    setFeedback(null);
    setBusyProvider(providerSpec.provider);
    try {
      const res = await apiRequest(`/integrations/${providerSpec.provider}/connect`, { method: 'POST', body: {} });
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else if (res.connected) {
        setFeedback({ type: 'success', text: `Connected ${providerSpec.name}.` });
        await queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
      }
    } catch (err) {
      if (providerSpec.supportsDirectCredentials) {
        setModalProvider(providerSpec);
      } else {
        setFeedback({ type: 'error', text: err.message });
      }
    } finally {
      setBusyProvider(null);
    }
  }

  function handlePrimaryConnectClick(p) {
    if (p.authType === 'oauth2' && p.oauthConfigured) {
      handleOAuthConnect(p);
    } else if (p.supportsDirectCredentials) {
      setModalProvider(p);
    } else {
      setInfoProvider(p);
    }
  }

  const providers = catalogData?.providers || [];
  const categories = ['All', ...(catalogData?.categories || [])];
  const connected = connData?.integrations || [];

  const summary = useMemo(() => {
    const connMap = new Map(connected.map((c) => [c.provider, c]));
    let connectedCount = 0;
    let attentionCount = 0;
    for (const p of providers) {
      const c = connMap.get(p.provider);
      if (c?.connection_status === 'connected') connectedCount += 1;
      else if (c && c.connection_status !== 'connected') attentionCount += 1;
    }
    return {
      total: providers.length,
      connected: connectedCount,
      disconnected: Math.max(providers.length - connectedCount - attentionCount, 0),
      attention: attentionCount,
    };
  }, [providers, connected]);

  const categoryCounts = useMemo(() => {
    const counts = { All: providers.length };
    for (const p of providers) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [providers]);

  // Dynamic IconCloud images strictly showing connected integrations in native brand colors
  const cloudImages = useMemo(() => {
    const urls = connected
      .filter((c) => c.connection_status === 'connected')
      .map((c) => PROVIDER_ICON_URLS[c.provider])
      .filter(Boolean);
    return [...new Set(urls)];
  }, [connected]);

  const filteredProviders = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return providers.filter((p) => {
      const activeConn = connected.find((c) => c.provider === p.provider);
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (authFilter !== 'all' && p.authType !== authFilter) return false;
      if (statusFilter === 'connected' && activeConn?.connection_status !== 'connected') return false;
      if (statusFilter === 'disconnected' && activeConn) return false;
      if (statusFilter === 'attention' && (!activeConn || activeConn.connection_status === 'connected')) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.provider.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.actions || []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [providers, connected, selectedCategory, authFilter, statusFilter, searchText]);

  const activeManageConn = manageProvider
    ? connected.find((c) => c.provider === manageProvider.provider)
    : null;

  return (
    <div className="space-y-4">
      {/* HERO BANNER WITH DYNAMIC 3D ICON CLOUD */}
      <section className="fp-hero-surface relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-[1.2fr_auto_0.75fr]">
          {/* Left copy */}
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
              <Plug className="h-3 w-3" />
              Connected Stack
            </span>
            <h1 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Integrations</h1>
            <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
              Connect {providers.length || 36}+ communication, DevOps, CRM, storage, database, and AI services. All credentials are encrypted securely and scoped to your workspace.
            </p>
          </div>

          {/* Center 3D Icon Cloud Orb (Strictly Connected Integrations) */}
          <div className="relative mx-auto flex h-[220px] w-[220px] items-center justify-center rounded-full border border-accent/25 bg-[radial-gradient(circle_at_center,hsl(var(--accent)/0.2)_0%,transparent_72%)] shadow-[0_0_50px_-12px_hsl(var(--accent)/0.45)] sm:h-[250px] sm:w-[250px]">
            {cloudImages.length > 0 ? (
              <IconCloud images={cloudImages} size={236} />
            ) : (
              <div className="px-6 text-center">
                <Plug className="mx-auto h-6 w-6 text-accent/60" />
                <p className="mt-2 text-xs text-muted-foreground">No connected services yet</p>
              </div>
            )}
          </div>

          {/* Right Dynamic Cloud Status Card */}
          <div className="rounded-xl border border-[var(--hairline-strong)] bg-background/65 p-4 backdrop-blur-sm">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              {summary.connected} Connected
            </span>
            <p className="mt-3 text-sm text-foreground-secondary">
              Your connected integrations in one dynamic cloud.
            </p>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--hairline)] bg-surface/80 px-3 py-2 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span>New connections join automatically.</span>
            </div>
          </div>
        </div>
      </section>

      {/* 4 KPI CARDS WITH SPARKLINES */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Card hover className="rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                <Layers className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[11px] text-muted-foreground">Total Providers</div>
                <div className="text-2xl font-semibold leading-tight tabular-nums">{summary.total}</div>
              </div>
            </div>
            <MiniSparkline points="0,24 16,20 30,21 44,14 58,15 72,5" colorClass="text-accent" />
          </div>
        </Card>

        <Card hover className="rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                <Link2 className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[11px] text-muted-foreground">Connected</div>
                <div className="text-2xl font-semibold leading-tight text-emerald-400 tabular-nums">{summary.connected}</div>
              </div>
            </div>
            <MiniSparkline points="0,24 16,22 30,18 44,16 58,10 72,4" colorClass="text-emerald-400" />
          </div>
        </Card>

        <Card hover className="rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline)] bg-foreground/[0.04] text-muted-foreground">
                <Link2Off className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[11px] text-muted-foreground">Disconnected</div>
                <div className="text-2xl font-semibold leading-tight tabular-nums">{summary.disconnected}</div>
              </div>
            </div>
            <MiniSparkline points="0,22 15,20 30,17 45,16 58,9 72,6" colorClass="text-accent/70" />
          </div>
        </Card>

        <Card hover className="rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[11px] text-muted-foreground">Needs Attention</div>
                <div className={`text-2xl font-semibold leading-tight tabular-nums ${summary.attention > 0 ? 'text-red-400' : ''}`}>
                  {summary.attention}
                </div>
              </div>
            </div>
            <MiniSparkline points="0,24 16,23 30,22 44,19 58,14 72,7" colorClass="text-amber-400" />
          </div>
        </Card>
      </div>

      {/* SEARCH + FILTERS + GRID/LIST TOGGLE */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search integrations"
              placeholder="Search providers, actions, or databases..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="pl-8"
            />
          </div>
          <Select
            aria-label="Filter connection status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-36 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="connected">Connected</option>
            <option value="disconnected">Disconnected</option>
            <option value="attention">Needs Attention</option>
          </Select>
          <Select
            aria-label="Filter auth method"
            value={authFilter}
            onChange={(e) => setAuthFilter(e.target.value)}
            className="w-40 text-xs"
          >
            <option value="all">All Auth Types</option>
            {Object.entries(AUTH_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
          <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--hairline)] bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`rounded-md p-1.5 transition-colors ${viewMode === 'grid' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`rounded-md p-1.5 transition-colors ${viewMode === 'list' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <ListIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* CATEGORY PILLS WITH ICONS & COUNTS */}
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat];
            const count = categoryCounts[cat] ?? 0;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  active
                    ? 'border-accent bg-accent/15 font-medium text-accent'
                    : 'border-[var(--hairline)] bg-surface/80 text-muted-foreground hover:border-foreground/20 hover:text-foreground'
                }`}
              >
                {Icon && <Icon className="h-3 w-3" />}
                <span>{cat}</span>
                <span className="font-mono text-[10px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-500/30 bg-red-500/10 text-red-400'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* INTEGRATION CARDS */}
      {loadingCatalog ? (
        <div className="flex items-center justify-center py-14 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading integrations catalog...
        </div>
      ) : filteredProviders.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <Plug className="h-5 w-5 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">No integrations match your current filters.</p>
          </CardContent>
        </Card>
      ) : (
        <div className={viewMode === 'grid' ? 'grid gap-3.5 md:grid-cols-2 lg:grid-cols-3' : 'space-y-2.5'}>
          {filteredProviders.map((p) => {
            const activeConn = connected.find((c) => c.provider === p.provider);
            const isBusy = busyProvider === p.provider;
            const actionCount = p.actions?.length || 0;
            const triggerCount = p.triggers?.length || 0;

            return (
              <Card
                key={p.provider}
                hover
                className={`group relative overflow-hidden rounded-2xl bg-[radial-gradient(65%_50%_at_50%_100%,hsl(var(--accent)/0.07)_0%,transparent_75%)] ${
                  viewMode === 'list' ? 'flex flex-wrap items-center justify-between gap-4 p-4' : 'flex flex-col justify-between p-5'
                }`}
              >
                <div className={viewMode === 'list' ? 'flex min-w-0 flex-1 items-center gap-3.5' : 'space-y-3'}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <ProviderLogo provider={p.provider} shortName={p.shortName} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">{p.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {p.category} · {AUTH_LABELS[p.authType] || p.authType}
                        </div>
                      </div>
                    </div>

                    {viewMode === 'grid' && (
                      activeConn ? (
                        <Badge dot mono variant={activeConn.connection_status === 'connected' ? 'success' : 'destructive'}>
                          {activeConn.connection_status}
                        </Badge>
                      ) : !p.configured ? (
                        <Badge mono variant="secondary">env_needed</Badge>
                      ) : (
                        <Badge dot mono variant="outline">disconnected</Badge>
                      )
                    )}
                  </div>

                  {viewMode === 'grid' && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                  )}

                  {p.freeTier?.commercialUseAllowed === false && (
                    <Badge variant="warning" mono>Non-Commercial Tier</Badge>
                  )}
                </div>

                <div className={viewMode === 'list' ? 'flex items-center gap-3' : 'mt-4 space-y-3'}>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    <span>
                      {actionCount} {actionCount === 1 ? 'action' : 'actions'}
                      {triggerCount > 0 ? ` · ${triggerCount} ${triggerCount === 1 ? 'trigger' : 'triggers'}` : ''}
                    </span>
                    {activeConn && (() => {
                      const opts = p.accessOptions || [];
                      const parsed = parseAllowedPermissions(activeConn.allowed_permissions_json);
                      const count = Array.isArray(parsed)
                        ? parsed.length
                        : computePermissionsForAccessMode(p.provider, activeConn.access_mode || 'read_write').length;
                      return (
                        <span className="ml-auto font-mono text-[10px] text-foreground-secondary">
                          {count}/{opts.length} perms
                        </span>
                      );
                    })()}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {activeConn ? (
                      <Button
                        size="sm"
                        variant="outline"
                        pill
                        disabled={isBusy}
                        onClick={() => setManageProvider(p)}
                        className="flex-1 gap-1.5"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        Manage
                      </Button>
                    ) : p.authType === 'hmac_secret' ? (
                      <Badge mono variant="secondary">Built-in via Workflow</Badge>
                    ) : (
                      <Button
                        size="sm"
                        pill
                        disabled={isBusy || (!p.configured && !p.supportsDirectCredentials)}
                        onClick={() => handlePrimaryConnectClick(p)}
                        className="flex-1 gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                        Connect
                      </Button>
                    )}

                    <button
                      type="button"
                      onClick={() => setInfoProvider(p)}
                      title="Connection guide & actions info"
                      aria-label={`Connection info for ${p.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--hairline)] bg-surface text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {modalProvider && (
        <CredentialsModal
          provider={modalProvider}
          onClose={() => setModalProvider(null)}
          onConnected={() => {
            setFeedback({ type: 'success', text: `Connected and verified ${modalProvider.name}.` });
            setModalProvider(null);
            queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
          }}
        />
      )}

      {infoProvider && (
        <IntegrationInfoModal
          provider={infoProvider}
          onClose={() => setInfoProvider(null)}
        />
      )}

      {manageProvider && activeManageConn && (
        <ManageConnectionModal
          provider={manageProvider}
          activeConn={activeManageConn}
          busy={busyProvider === manageProvider.provider}
          onClose={() => setManageProvider(null)}
          onTestHealth={() =>
            activeManageConn && testMutation.mutate({ id: activeManageConn.id, provider: manageProvider.provider })
          }
          onSavePermissions={(allowedPermissions) =>
            activeManageConn &&
            restrictionMutation.mutate({
              id: activeManageConn.id,
              provider: manageProvider.provider,
              allowedPermissions,
            })
          }
          onReconnectDirect={() => {
            const target = manageProvider;
            setManageProvider(null);
            setModalProvider(target);
          }}
          onReconnectOAuth={() => handleOAuthConnect(manageProvider)}
          onDisconnect={() =>
            activeManageConn &&
            disconnectMutation.mutate({ id: activeManageConn.id, provider: manageProvider.provider })
          }
        />
      )}
    </div>
  );
}
