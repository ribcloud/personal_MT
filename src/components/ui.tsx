import React from 'react';

export function Card({ 
  children, 
  className = "", 
  ...props 
}: React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-surface rounded-2xl border border-border-subtle overflow-hidden ${className}`} {...props}>
      {children}
    </div>
  );
}

export function Button({ 
  children, 
  variant = 'primary', 
  className = "", 
  ...props 
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const baseStyle = "action-button px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center cursor-pointer";
  
  const variants = {
    primary: "bg-primary hover:bg-primary-dark text-white shadow-lg shadow-primary/20",
    secondary: "bg-transparent border border-border-subtle hover:bg-surface-variant text-text-secondary",
    danger: "bg-error/10 text-error-text hover:bg-error/20 border border-error/50"
  };

  return (
    <button className={`${baseStyle} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}
