import { useEffect, useState, type ReactNode } from 'react';
import { assetUrl, hrefFor, navigate } from './lib.ts';

export function Link({
  to,
  children,
  ...rest
}: {
  to: string;
  children: ReactNode;
  className?: string;
  'aria-current'?: 'page';
}) {
  return (
    <a
      href={hrefFor(to)}
      {...rest}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
export const Brand = () => (
  <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight no-underline">
    <img src={assetUrl('logo.svg')} alt="" width="32" height="32" />
    LiveLoom
  </Link>
);
export const PageHead = ({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children?: ReactNode;
}) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="max-w-2xl">
      <h1>{title}</h1>
      <p className="mt-1 text-muted">{intro}</p>
    </div>
    <div className="row">{children}</div>
  </header>
);
export const Panel = ({
  title,
  actions,
  children,
  className = '',
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <section className={`panel ${className}`}>
    {(title || actions) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {title && <h2>{title}</h2>}
        <div className="row">{actions}</div>
      </div>
    )}
    {children}
  </section>
);
export const Field = ({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) => (
  <label className={`field ${className}`}>
    <span>{label}</span>
    {children}
  </label>
);
export const Text = ({
  label,
  value,
  onChange,
  className,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  maxLength?: number;
}) => (
  <Field label={label} className={className}>
    <input className="input" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
  </Field>
);
/** Lets people type freely; only in-range numbers are applied, and the value is clamped on leaving the field. */
export function Num({
  label,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  className,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (Number(t) === value && t !== '' ? t : String(value)));
  }, [value]);
  return (
    <Field label={label} className={className}>
      <input
        className="input"
        type="number"
        value={text}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        onChange={(e) => {
          const raw = e.target.value as string;
          setText(raw);
          const n = Number(raw);
          if (raw !== '' && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => {
          const n = Number(text);
          const next = text === '' || !Number.isFinite(n) ? value : Math.min(max, Math.max(min, n));
          setText(String(next));
          if (next !== value) onChange(next);
        }}
      />
    </Field>
  );
}
export const Select = ({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: readonly (string | [string, string])[];
  onChange: (v: string) => void;
  className?: string;
}) => (
  <Field label={label} className={className}>
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => {
        const [v, l] = typeof o === 'string' ? [o, o.replaceAll('_', ' ')] : o;
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  </Field>
);
export const Check = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) => (
  <label className="flex items-center gap-2 text-sm">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);
export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-6 text-center text-sm text-muted">{children}</p>
);
export const SourceTag = ({ source }: { source: 'demo' | 'live' }) => (
  <span className={`tag ${source === 'demo' ? 'tag-demo' : 'tag-live'}`}>
    {source === 'demo' ? 'Demo' : 'Live'}
  </span>
);

export function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
