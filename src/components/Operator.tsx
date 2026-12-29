import { OPERATOR } from "@/legal";

/** The operator's name and address as an address block. */
export function OperatorAddress({ country }: { country?: string }) {
  return (
    <address className="not-italic">
      {OPERATOR.company}<br />
      {OPERATOR.careOf && <>{OPERATOR.careOf}<br /></>}
      {OPERATOR.street}<br />
      {OPERATOR.postalCodeCity}
      {OPERATOR.country && <><br />{country ?? OPERATOR.country}</>}
    </address>
  );
}
