import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { BrandMark } from '@/components/ui/brand-mark';

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#use-cases', label: 'Use Cases' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#integrations', label: 'Integrations' },
  { href: '#faq', label: 'FAQ' },
];

export function LandingNavbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const user = useAppStore((s) => s.user);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-200 ${
        scrolled
          ? 'border-b border-white/[0.08] bg-[#080a0c]/80 backdrop-blur-md'
          : 'bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-[76px] max-w-[1280px] items-center justify-between px-6">
        <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandMark />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-8 md:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-[14.5px] font-normal text-white/80 transition-colors hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-4 sm:flex">
          {user ? (
            <>
              <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-white/85 lg:inline-flex">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#21d2ed]/20 font-mono text-[10px] font-semibold uppercase text-[#21d2ed]">
                  {(user.email || 'U')[0]}
                </span>
                <span className="max-w-[140px] truncate">{user.displayName || user.email}</span>
              </span>
              <Link
                to="/dashboard"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-white px-5 text-[14px] font-medium text-[#09090b] transition-colors hover:bg-white/90"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/auth"
                className="text-[14.5px] font-normal text-white/85 transition-colors hover:text-white"
              >
                Sign In
              </Link>
              <Link
                to="/auth?mode=register"
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-white/15 bg-white/[0.06] px-5 text-[14px] font-medium text-white transition-colors hover:border-white/25 hover:bg-white/[0.11]"
              >
                Try FlowPilot Free
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Toggle navigation menu"
          className="rounded-lg p-2 text-white/80 hover:bg-white/[0.08] hover:text-white sm:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/[0.08] bg-[#080a0c]/95 px-6 py-4 backdrop-blur-md sm:hidden">
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex flex-col gap-2 border-t border-white/[0.08] pt-3">
            {user ? (
              <Link
                to="/dashboard"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-white text-sm font-medium text-[#09090b]"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/auth"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-[10px] border border-white/15 text-sm text-white"
                >
                  Sign In
                </Link>
                <Link
                  to="/auth?mode=register"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-[10px] bg-white text-sm font-medium text-[#09090b]"
                >
                  Try FlowPilot Free
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
