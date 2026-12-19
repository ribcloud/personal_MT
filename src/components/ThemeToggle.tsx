import { Moon, Palette, Sun } from 'lucide-react';
import { THEME_OPTIONS, useTheme, type Theme } from '../contexts/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  surface?: boolean;
}

const NEXT_LABEL: Record<Theme, string> = {
  light: 'Mudar para tema escuro',
  dark: 'Mudar para tema clássico',
  classic: 'Mudar para tema claro',
};

const THEME_ICON: Record<Theme, typeof Sun> = {
  light: Sun,
  dark: Moon,
  classic: Palette,
};

export function ThemeToggle({ compact = false, surface = false }: ThemeToggleProps) {
  const { theme, cycleTheme, setTheme } = useTheme();
  const nextTheme = THEME_OPTIONS[(THEME_OPTIONS.findIndex((option) => option.id === theme) + 1) % THEME_OPTIONS.length].id;
  const label = NEXT_LABEL[theme];
  const ActionIcon = THEME_ICON[nextTheme];
  const CurrentIcon = THEME_ICON[theme];

  if (compact) {
    return (
      <button
        type="button"
        onClick={cycleTheme}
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
    <div className="mb-1">
      <div className="flex items-center gap-2 px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-nav-muted">
        <CurrentIcon className="w-3.5 h-3.5 text-nav-accent" />
        Tema
      </div>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Tema">
        {THEME_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setTheme(option.id)}
            aria-pressed={theme === option.id}
            title={option.id === 'classic' ? 'Cores originais do app' : undefined}
            className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
              theme === option.id
                ? 'bg-nav-active-bg text-nav-active-text'
                : 'text-nav-muted hover:text-nav-text hover:bg-nav-hover-bg'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
