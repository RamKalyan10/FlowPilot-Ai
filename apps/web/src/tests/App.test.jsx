import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../pages/LandingPage';
import { AuthPage } from '../pages/AuthPage';

describe('FlowPilot Frontend', () => {
  it('renders LandingPage with core value proposition', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Deterministic AI Workflow Automation/i)).toBeInTheDocument();
    expect(screen.getByText(/Start Building/i)).toBeInTheDocument();
  });

  it('renders AuthPage login form', () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Sign in to FlowPilot AI/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
  });
});
