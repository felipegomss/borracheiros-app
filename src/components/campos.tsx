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

/** Uma linha só até a pessoa dar enter; aí cresce. */
export function CampoLinhas({ label, hint, ...area }: { label: string; hint?: string } & React.ComponentProps<"textarea">) {
  return (
    <label className="block font-semibold">
      {label}
      {hint && <span className="font-medium text-tinta-suave"> {hint}</span>}
      <textarea {...area} rows={1} className="campo mt-1.5 field-sizing-content max-h-60 resize-none py-3" />
    </label>
  );
}

export function Selecao({ label, children, className = "", ...select }: { label: string } & React.ComponentProps<"select">) {
  return (
    <label className={`block min-w-0 flex-1 font-semibold ${className}`}>
      {label}
      <select {...select} className="campo mt-1.5">{children}</select>
    </label>
  );
}

export function CampoQuantidade({ quantity = null, unit }: { quantity?: number | null; unit?: string | null }) {
  return (
    <div className="flex gap-3">
      <Campo label="Quanto" hint="(se souber)" name="quantidade" inputMode="decimal" autoComplete="off" maxLength={7} defaultValue={quantity === null ? "" : String(quantity).replace(".", ",")} />
      <Selecao label="De quê" name="unidade" defaultValue={unit ?? "un"}>
        {UNITS.map((u) => <option key={u}>{u}</option>)}
      </Selecao>
    </div>
  );
}
