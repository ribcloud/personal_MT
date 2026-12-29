import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export function PasswordField(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe';
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} spellCheck={false}
        autoCapitalize="none" autoCorrect="off" style={{ ...props.style, paddingRight: '3rem' }} />
      <button type="button" aria-controls={props.id} aria-label={label} title={label}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-lg opacity-75 hover:opacity-100 focus-visible:outline-2"
        disabled={props.disabled} onMouseDown={e => e.preventDefault()}
        onClick={() => setVisible(shown => !shown)}>
        <Icon size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
