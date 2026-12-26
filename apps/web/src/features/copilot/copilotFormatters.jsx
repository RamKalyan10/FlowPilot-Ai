/**
 * Safe Markdown formatter & contextual starter prompts for FlowPilot Copilot.
 * Renders pure React elements without dangerouslySetInnerHTML so untrusted AI text cannot execute HTML/JS.
 */

export function getContextualStarterPrompts(currentPage = 'dashboard') {
  const byPage = {
    dashboard: [
      'Create my first automation',
      'Show my failed workflows',
      'Find my pending approvals',
      'What can Kernel do?',
    ],
    integrations: [
      'Check whether my Google account is connected',
      'Help me connect GitHub',
      'Why is an integration showing an error?',
      'Open my workflows',
    ],
    editor: [
      'Explain what this workflow does',
      'Add a Slack notification step to this workflow',
      'Validate this workflow',
      'Simulate this workflow safely',
    ],
    executions: [
      'Why did my last workflow fail?',
      'Find my slowest workflow run',
      'Take me to pending approvals',
      'Explain execution statuses',
    ],
    workflows: [
      'Create a GitHub issue summary workflow',
      'Open the latest workflow',
      'Show my failed workflows',
      'Explain how workflow triggers work',
    ],
    approvals: [
      'List my pending approvals',
      'Explain how approval policies work',
      'Open execution history',
      'Open settings',
    ],
  };

  return (
    byPage[currentPage] || [
      'Create a GitHub issue summary workflow',
      'Help me connect Gmail',
      'Show my failed workflows',
      'Explain how workflow triggers work',
    ]
  );
}

export function sanitizeLinkHref(href) {
  const raw = String(href || '').trim();
  if (raw.startsWith('/') || raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  return null;
}

export function renderInlineMarkdown(text) {
  const tokens = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={key++}
          className="rounded border border-[var(--hairline)] bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-accent"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const safeHref = m ? sanitizeLinkHref(m[2]) : null;
      if (m && safeHref) {
        tokens.push(
          <a
            key={key++}
            href={safeHref}
            target={safeHref.startsWith('/') ? undefined : '_blank'}
            rel={safeHref.startsWith('/') ? undefined : 'noopener noreferrer'}
            className="underline decoration-accent/50 underline-offset-2 hover:text-accent"
          >
            {m[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

export function renderSafeMarkdown(markdown) {
  const text = String(markdown || '');
  if (!text) return null;

  const blocks = [];
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let m;
  let blockKey = 0;

  while ((m = codeBlockRegex.exec(text)) !== null) {
    if (m.index > lastIndex) {
      blocks.push({ type: 'text', content: text.slice(lastIndex, m.index), key: blockKey++ });
    }
    blocks.push({ type: 'code', lang: m[1] || 'text', content: m[2], key: blockKey++ });
    lastIndex = codeBlockRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    blocks.push({ type: 'text', content: text.slice(lastIndex), key: blockKey++ });
  }

  return blocks.map((block) => {
    if (block.type === 'code') {
      return (
        <pre
          key={block.key}
          className="my-2 overflow-x-auto rounded-lg border border-[var(--hairline)] bg-[#080a0c] p-3 font-mono text-[11px] leading-relaxed text-zinc-200"
        >
          <code>{block.content.trim()}</code>
        </pre>
      );
    }

    const lines = block.content.split('\n');
    const elements = [];
    let listItems = [];

    const flushList = () => {
      if (listItems.length > 0) {
        elements.push(
          <ul key={`ul-${elements.length}`} className="my-1.5 list-disc space-y-1 pl-5 text-[13px]">
            {listItems.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ul>
        );
        listItems = [];
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        continue;
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        listItems.push(trimmed.slice(2));
        continue;
      }
      flushList();
      if (trimmed.startsWith('### ')) {
        elements.push(
          <h4 key={`h-${i}`} className="mt-2 text-xs font-semibold uppercase tracking-wider text-accent">
            {renderInlineMarkdown(trimmed.slice(4))}
          </h4>
        );
      } else if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
        const headingText = trimmed.replace(/^#+\s+/, '');
        elements.push(
          <h3 key={`h-${i}`} className="mt-2 text-sm font-semibold text-foreground">
            {renderInlineMarkdown(headingText)}
          </h3>
        );
      } else {
        elements.push(
          <p key={`p-${i}`} className="my-1 text-[13.5px] leading-relaxed">
            {renderInlineMarkdown(trimmed)}
          </p>
        );
      }
    }
    flushList();
    return <div key={block.key}>{elements}</div>;
  });
}
