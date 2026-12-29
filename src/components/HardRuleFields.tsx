"use client";

import { useState } from "react";

type Contract = { name: string; title: string; fields: string[] };
type Texts = {
  when: string; contract: string; field: string; op: Record<string, string>; value: string; unit: string;
  and: string; none: string; is: string; isNot: string; condValue: string; then: string; effect: Record<string, string>;
};

/** The sentence a hard rule is: when [object] [field] [comparison] [value], then [consequence]. Built from choices. */
export function HardRuleFields({ contracts, t }: { contracts: Contract[]; t: Texts }) {
  const [contract, setContract] = useState(contracts[0]?.name ?? "");
  const [op, setOp] = useState("gt");
  const [cond, setCond] = useState("");
  const fields = contracts.find((c) => c.name === contract)?.fields ?? [];
  const numeric = op === "gt" || op === "lt";
  const label = "flex flex-col gap-1";

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <input type="hidden" name="hard" value="1" />
      <div className="flex flex-wrap items-end gap-3">
        <span className="pb-2 text-mute">{t.when}</span>
        <label className={label}>{t.contract}
          <select name="contract" value={contract} onChange={(e) => setContract(e.target.value)} className="field">{contracts.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}</select>
        </label>
        <label className={label}>{t.field}
          <select name="field" key={contract} className="field">{fields.map((f) => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        <label className={label}><span className="sr-only">{t.op.gt}</span>
          <select name="op" value={op} onChange={(e) => setOp(e.target.value)} className="field">{Object.entries(t.op).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        {op !== "missing" && <label className={`${label} w-32`}>{t.value}<input name="value" required inputMode={numeric ? "decimal" : "text"} className="field" /></label>}
        {numeric && <label className={`${label} w-20`}>{t.unit}<input name="unit" maxLength={12} className="field" placeholder="€" /></label>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>{t.and}
          <select name="condField" key={contract} value={cond} onChange={(e) => setCond(e.target.value)} className="field"><option value="">{t.none}</option>{fields.map((f) => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        {cond && (
          <>
            <select name="condIs" aria-label={t.is} className="field w-auto"><option value="is">{t.is}</option><option value="isnot">{t.isNot}</option></select>
            <label className={`${label} w-36`}>{t.condValue}<input name="condValue" required className="field" /></label>
          </>
        )}
      </div>
      <label className={`${label} max-w-sm`}>{t.then}
        <select name="effect" className="field">{Object.entries(t.effect).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
    </div>
  );
}
