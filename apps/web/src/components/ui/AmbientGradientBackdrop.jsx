import { DispersionBandsShader } from '@/components/ui/DispersionBandsShader';
import { cn } from '@/lib/utils';

const VARIANTS = {
  // Full hero showcase (brighter cyan arc at bottom, cleared behind headline)
  hero: {
    mask: 'radial-gradient(98% 89% at 50% 4.9%, rgba(0, 0, 0, 0) 60.64%, rgb(0, 0, 0) 100%)',
    opacity: 'opacity-100',
    seed: 748,
    speed: 0.25,
    scrim:
      'linear-gradient(180deg, #080a0c 0%, rgba(8,10,12,0.12) 42%, rgba(8,10,12,0) 85%, rgba(8,10,12,0.25) 100%), linear-gradient(90deg, #080a0c 0%, rgba(8,10,12,0) 14%, rgba(8,10,12,0) 86%, #080a0c 100%)',
  },
  // Auth / Onboarding centered card screens (softly masked behind lower perimeter)
  auth: {
    mask: 'radial-gradient(95% 80% at 50% 18%, rgba(0, 0, 0, 0) 48%, rgb(0, 0, 0) 100%)',
    opacity: 'opacity-80 dark:opacity-90',
    seed: 748,
    speed: 0.2,
    scrim:
      'linear-gradient(180deg, rgba(8,10,12,0.55) 0%, rgba(8,10,12,0.18) 55%, rgba(8,10,12,0.4) 100%)',
  },
  // Authenticated workspace pages (gentle ambient corner flow, never overcasts tables/forms)
  workspace: {
    mask: 'radial-gradient(76% 58% at 88% 104%, rgba(0, 0, 0, 0.98) 0%, rgba(0, 0, 0, 0.45) 45%, rgba(0, 0, 0, 0) 80%)',
    opacity: 'opacity-[0.12] dark:opacity-[0.38]',
    seed: 501,
    speed: 0.16,
    scrim:
      'radial-gradient(100% 100% at 50% 0%, hsl(var(--background) / 0.78) 0%, hsl(var(--background) / 0.15) 65%, transparent 100%)',
  },
  // Ultra-subtle backdrop for Visual Editor, loading, and error states
  subtle: {
    mask: 'radial-gradient(68% 52% at 50% 108%, rgba(0, 0, 0, 0.88) 0%, rgba(0, 0, 0, 0.3) 48%, rgba(0, 0, 0, 0) 80%)',
    opacity: 'opacity-[0.09] dark:opacity-[0.22]',
    seed: 501,
    speed: 0.12,
    scrim: 'none',
  },
  // Landing page mid-scroll ambient flow (keeps sections connected without hurting contrast)
  ambient: {
    mask: 'radial-gradient(78% 62% at 12% 35%, rgba(0, 0, 0, 0.68) 0%, rgba(0, 0, 0, 0) 70%), radial-gradient(74% 58% at 92% 72%, rgba(0, 0, 0, 0.68) 0%, rgba(0, 0, 0, 0) 72%)',
    opacity: 'opacity-[0.30]',
    seed: 501,
    speed: 0.14,
    scrim: 'none',
  },
};

export function AmbientGradientBackdrop({ variant = 'workspace', className, fixed = false }) {
  const cfg = VARIANTS[variant] || VARIANTS.workspace;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none select-none overflow-hidden',
        fixed ? 'fixed inset-0 z-0' : 'absolute inset-0 z-0',
        className
      )}
    >
      <div
        className={cn('h-full w-full transition-opacity duration-500', cfg.opacity)}
        style={{
          WebkitMaskImage: cfg.mask,
          maskImage: cfg.mask,
        }}
      >
        <DispersionBandsShader
          seed={cfg.seed}
          speed={cfg.speed}
          ephemeralAmp={0}
          lensScale={10}
          lensSpacingX={0.4}
          lensSpacingY={0.01}
          lensRadius={0.1}
          dispersionStrength={0}
          edgeDisp={5}
        />
      </div>
      {cfg.scrim !== 'none' && (
        <div
          className="absolute inset-0"
          style={{ background: cfg.scrim }}
        />
      )}
    </div>
  );
}
