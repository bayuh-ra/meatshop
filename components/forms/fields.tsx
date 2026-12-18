'use client';

import { forwardRef, useState } from 'react';
import { Eye, EyeOff, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export const inputCls = 'w-full h-11 rounded-xl border border-gray-300 px-3 text-base md:text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 bg-white';

export function FormField({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-gray-800 mb-1">{label}</span>
      {children}
      {error ? <span className="block text-xs text-primary-hover mt-1" role="alert">{error}</span> : hint ? <span className="block text-xs text-gray-500 mt-1">{hint}</span> : null}
    </label>
  );
}

export const PasswordField = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function PasswordField(props, ref) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} {...props} type={show ? 'text' : 'password'} className={cn(inputCls, 'pr-12')} />
      <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-gray-500 hover:text-gray-800" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
});

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-sm text-primary-hover flex items-center gap-1" role="alert"><TriangleAlert className="w-4 h-4" /> {message}</p>;
}

export function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="mt-2 w-full h-12 rounded-full bg-primary hover:bg-primary-hover text-white font-semibold text-sm shadow-md shadow-red-900/20 active:scale-[0.99] disabled:bg-gray-300 disabled:text-gray-600 disabled:shadow-none transition">
      {pending ? 'Please wait…' : children}
    </button>
  );
}
