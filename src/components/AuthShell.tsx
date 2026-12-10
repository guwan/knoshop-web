import type { ReactNode } from 'react';

interface AuthShellProps {
  brand: string;
  title: string;
  description: string;
  features: Array<{ icon: ReactNode; text: string }>;
  terminal: string[];
  children: ReactNode;
}

export function AuthShell({ brand, title, description, features, terminal, children }: AuthShellProps) {
  return (
    <div className="auth-shell">
      <section className="auth-hero">
        <div className="auth-hero__top">
          <span className="auth-hero__mark">K</span>
          <span>{brand}</span>
        </div>
        <div>
          <h1 className="auth-hero__title">{title}</h1>
          <p className="auth-hero__desc">{description}</p>
          <div className="auth-hero__features">
            {features.map((feature) => (
              <div className="auth-hero__feature" key={feature.text}>
                <span className="auth-hero__feature-icon">{feature.icon}</span>
                {feature.text}
              </div>
            ))}
          </div>
        </div>
        <div className="auth-hero__terminal" aria-hidden="true">
          {terminal.map((line) => <div key={line}>{line}</div>)}
        </div>
      </section>
      <section className="auth-panel">{children}</section>
    </div>
  );
}
