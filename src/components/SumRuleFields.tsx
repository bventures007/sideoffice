"use client";

import { useState } from "react";

type Contract = { name: string; title: string; fields: string[]; numbers: string[] };
type Texts = { when: string; plus: string; of: string; onlyIf: string; none: string; values: string; per: string; limit: string; unit: string; own: string; noOwn: string; then: string; effect: Record<string, string> };

/** The sentence a sum rule is: this object's amount plus the amounts of other objects of the same key, at most a limit. */
export function SumRuleFields({ contracts, kinds, t }: { contracts: Contract[]; kinds: string[]; t: Texts }) {
  const withNumbers = contracts.filter((c) => c.numbers.length > 0);
  const [contract, setContract] = useState(withNumbers.find((c) => c.name === "order")?.name ?? withNumbers[0]?.name ?? "");
  const [over, setOver] = useState(withNumbers.find((c) => c.name === "invoice")?.name ?? withNumbers[0]?.name ?? "");
  const [limitFrom, setLimitFrom] = useState(withNumbers.find((c) => c.name === "customer")?.name ?? "");
  const [cond, setCond] = useState("");
  const of = (name: string) => contracts.find((c) => c.name === name);
  const label = "flex flex-col gap-1";
  const options = (list: Contract[]) => list.map((c) => <option key={c.name} value={c.name}>{c.title}</option>);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <input type="hidden" name="summing" value="1" />
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>{t.when}<select name="contract" value={contract} onChange={(e) => setContract(e.target.value)} className="field">{options(withNumbers)}</select></label>
        <select name="field" key={contract} aria-label={t.when} className="field w-auto">{of(contract)?.numbers.map((f) => <option key={f}>{f}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>{t.plus}<select name="overContract" value={over} onChange={(e) => { setOver(e.target.value); setCond(""); }} className="field">{options(withNumbers)}</select></label>
        <select name="overField" key={over} aria-label={t.plus} className="field w-auto">{of(over)?.numbers.map((f) => <option key={f}>{f}</option>)}</select>
        <label className={label}>{t.onlyIf}<select name="overCondField" key={`${over}-c`} value={cond} onChange={(e) => setCond(e.target.value)} className="field"><option value="">{t.none}</option>{of(over)?.fields.map((f) => <option key={f}>{f}</option>)}</select></label>
        {cond && <label className={`${label} w-44`}>{t.values}<input name="overCondValues" required className="field" placeholder="open, overdue" /></label>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} w-40`}>{t.per}<input name="per" required list="sum-kinds" defaultValue="customer" className="field font-mono text-[13px]" /></label>
        <datalist id="sum-kinds">{kinds.map((k) => <option key={k} value={k} />)}</datalist>
        <label className={`${label} w-32`}>{t.limit}<input name="value" required inputMode="decimal" className="field" /></label>
        <label className={`${label} w-20`}>{t.unit}<input name="unit" maxLength={12} defaultValue="€" className="field" /></label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>{t.own}<select name="limitContract" value={limitFrom} onChange={(e) => setLimitFrom(e.target.value)} className="field"><option value="">{t.noOwn}</option>{options(withNumbers)}</select></label>
        {limitFrom && <select name="limitField" key={limitFrom} aria-label={t.own} defaultValue={of(limitFrom)?.numbers.includes("creditLimit") ? "creditLimit" : undefined} className="field w-auto">{of(limitFrom)?.numbers.map((f) => <option key={f}>{f}</option>)}</select>}
      </div>
      <label className={`${label} max-w-sm`}>{t.then}<select name="effect" className="field">{Object.entries(t.effect).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    </div>
  );
}
