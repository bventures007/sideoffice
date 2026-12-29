/** The cookie that says how this device shows the Office, once the person picked it. */
export const OFFICE_VIEW = "office-view";
export type OfficeView = "chart" | "tiles";
export const officeViewOf = (v: string | undefined): OfficeView | null => (v === "chart" || v === "tiles" ? v : null);
