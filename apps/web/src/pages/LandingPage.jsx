import { useEffect } from 'react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { HeroSection } from '@/components/landing/HeroSection';
import { ShowcaseSections } from '@/components/landing/ShowcaseSections';
import { DetailsSections } from '@/components/landing/DetailsSections';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

export function LandingPage() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <div id="hero" className="relative min-h-screen bg-[#080a0c] text-foreground">
      {/* Gentle ambient gradient flow across the full landing page without overcasting content */}
      <AmbientGradientBackdrop variant="ambient" fixed />
      <LandingNavbar />
      <main className="relative z-10">
        <HeroSection />
        <ShowcaseSections />
        <DetailsSections />
      </main>
    </div>
  );
}
