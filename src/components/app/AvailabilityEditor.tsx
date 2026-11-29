import { WEEKDAYS_SHORT, WEEKDAYS } from "@/lib/core/dates";
import { Input } from "@/components/ui/input";
import { useState } from "react";

function DayMinutes({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      type="number"
      min={0}
      max={960}
      step={1}
      value={draft ?? value}
      aria-label={label}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(Math.max(0, Math.min(960, Number(e.target.value) || 0)));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function AvailabilityEditor({
  value,
  onChange,
}: {
  value: number[];
  onChange: (v: number[]) => void;
}) {
  return (
    <fieldset className="grid grid-cols-4 gap-2 sm:grid-cols-7">
      <legend className="mb-2 text-sm font-medium">Minutos disponíveis por dia</legend>
      {WEEKDAYS_SHORT.map((d, i) => (
        <label key={d} className="flex flex-col gap-1 text-xs text-muted-foreground">
          <span>{d}</span>
          <DayMinutes
            value={value[i] ?? 0}
            label={`Minutos disponíveis na ${WEEKDAYS[i]}`}
            onChange={(minutes) => {
              const n = [...value];
              n[i] = minutes;
              onChange(n);
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}
