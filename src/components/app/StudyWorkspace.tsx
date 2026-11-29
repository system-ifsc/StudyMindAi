import type { ReactNode } from "react";

export function WorkspaceTabs<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: string }[];
  label: string;
}) {
  return (
    <nav
      aria-label={label}
      className="flex max-w-full gap-1 overflow-x-auto rounded-xl border bg-muted/30 p-1"
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-current={item.value === value ? "page" : undefined}
          onClick={() => onChange(item.value)}
          className={`min-h-10 shrink-0 rounded-lg px-4 text-sm font-medium transition-colors ${item.value === value ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}

export function WorkspaceStats({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-3 divide-x rounded-2xl border bg-card">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 px-3 py-3 sm:px-5">
          <dt className="text-xs text-muted-foreground sm:text-sm">{item.label}</dt>
          <dd className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StudyProgress({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-primary/10"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}
