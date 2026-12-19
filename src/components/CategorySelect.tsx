import React, { useState, useMemo } from 'react';

const DEFAULT_CATEGORIES = [
  "Alimentação",
  "Casa",
  "Lazer",
  "Família",
  "Trabalho",
  "Salário",
  "Saúde",
  "Combustível",
  "Transporte",
  "Outros"
];

interface CategorySelectProps {
  value: string;
  onChange: (val: string) => void;
  expenses: { category: string }[];
  incomes: { category: string }[];
  budgets?: { category: string }[];
  recurrents?: { category: string }[];
}

export function CategorySelect({ value, onChange, expenses, incomes, budgets = [], recurrents = [] }: CategorySelectProps) {
  const [isCustom, setIsCustom] = useState(false);

  const allCategories = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    expenses.forEach(e => { if (e.category) set.add(e.category); });
    incomes.forEach(i => { if (i.category) set.add(i.category); });
    budgets.forEach(b => { if (b.category) set.add(b.category); });
    recurrents.forEach(r => { if (r.category) set.add(r.category); });
    return Array.from(set).sort();
  }, [expenses, incomes, budgets, recurrents]);

  if (isCustom) {
    return (
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Digite a nova categoria"
          className="flex-1 bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent transition-colors"
          required
          autoFocus
        />
        <button
          type="button"
          onClick={() => {
            setIsCustom(false);
            if (!value.trim()) onChange("Alimentação");
          }}
          className="px-3 border border-border-subtle bg-surface rounded-xl text-text-muted hover:text-text-primary"
        >
          X
        </button>
      </div>
    );
  }

  // Ensure current value is in list, otherwise add it so we don't end up with an empty select option if value is old custom
  const options = [...allCategories];
  if (value && !options.includes(value) && value !== "__nova__") {
    options.push(value);
  }

  return (
    <select
      value={value}
      onChange={(e) => {
        if (e.target.value === '__nova__') {
          setIsCustom(true);
          onChange('');
        } else {
          onChange(e.target.value);
        }
      }}
      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
    >
      {options.map((cat) => (
        <option key={cat} value={cat}>
          {cat}
        </option>
      ))}
      <option value="__nova__" className="text-accent font-semibold">
        + Adicionar Nova...
      </option>
    </select>
  );
}
