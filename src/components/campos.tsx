import { UNITS } from "@/lib/units";

type FieldProps = { label: string; hint?: string } & React.ComponentProps<"input">;

export function Campo({ label, hint, className = "", ...input }: FieldProps) {
  return (
    <label className={`block min-w-0 flex-1 font-semibold ${className}`}>
      {label}
      {hint && <span className="font-medium text-tinta-suave"> {hint}</span>}
      <input {...input} className="campo mt-1.5" />
    </label>
  );
}

export function CampoQuantidade() {
  return (
    <div className="flex gap-3">
      <Campo label="Quanto" hint="(se souber)" name="quantidade" inputMode="decimal" autoComplete="off" maxLength={7} />
      <label className="block min-w-0 flex-1 font-semibold">
        De quê
        <select name="unidade" className="campo mt-1.5">{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      </label>
    </div>
  );
}
