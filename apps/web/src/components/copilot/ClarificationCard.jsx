import { HelpCircle } from 'lucide-react';

export function ClarificationCard({ questions = [] }) {
  if (!questions || questions.length === 0) return null;

  return (
    <div className="mt-2.5 rounded-xl border border-accent/30 bg-accent/10 p-3 text-xs">
      <div className="flex items-center gap-1.5 font-semibold text-accent">
        <HelpCircle className="h-3.5 w-3.5" />
        <span>Details needed</span>
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-foreground-secondary">
        {questions.map((q, idx) => (
          <li key={idx}>{q}</li>
        ))}
      </ul>
    </div>
  );
}
