import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  surface?: boolean;
}

export function ThemeToggle({ compact = false, surface = false }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro';
  const ActionIcon = isDark ? Sun : Moon;
  const CurrentIcon = isDark ? Moon : Sun;

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        className={
          surface
            ? 'p-2.5 rounded-xl border border-border-subtle bg-surface text-text-muted hover:text-text-primary hover:bg-surface-variant transition-colors'
            : 'p-2 rounded-lg text-nav-muted hover:text-nav-text hover:bg-nav-hover-bg transition-colors'
        }
      >
        <ActionIcon className="w-4 h-4" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-nav-muted hover:text-nav-text hover:bg-nav-hover-bg transition-colors"
    >
      <span className="flex items-center gap-2.5">
        <CurrentIcon className="w-4 h-4 text-nav-accent" />
        Tema
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-nav-accent">
        {isDark ? 'Escuro' : 'Claro'}
      </span>
    </button>
  );
}
