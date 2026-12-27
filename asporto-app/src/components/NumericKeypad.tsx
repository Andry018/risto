import { Delete } from 'lucide-react';

interface NumericKeypadProps {
  /** Valore corrente come stringa (es. "12.5"). */
  value: string;
  onChange: (next: string) => void;
  allowDecimal?: boolean;
  className?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

export default function NumericKeypad({ value, onChange, allowDecimal = true, className = '' }: NumericKeypadProps) {
  const press = (key: (typeof KEYS)[number]) => {
    if (key === 'back') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (!allowDecimal || value.includes('.')) return;
      onChange(value === '' ? '0.' : value + '.');
      return;
    }
    if (value === '0') {
      onChange(key);
      return;
    }
    onChange(value + key);
  };

  return (
    <div className={`grid grid-cols-3 gap-2 ${className}`}>
      {KEYS.map(key => (
        <button
          key={key}
          type="button"
          aria-label={key === 'back' ? 'Cancella' : undefined}
          onClick={() => press(key)}
          disabled={key === '.' && !allowDecimal}
          className={`h-14 rounded-2xl font-bold text-2xl flex items-center justify-center transition active:scale-95 disabled:opacity-20 ${key === 'back' ? 'bg-[#4A1717] text-[#FCA5A5]' : 'bg-surface-light text-white'}`}
        >
          {key === 'back' ? <Delete size={24} /> : key === '.' ? ',' : key}
        </button>
      ))}
    </div>
  );
}
