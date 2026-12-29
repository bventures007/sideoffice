/** The cookie that says this device shows every page in the sidebar, the deep ones too, instead of folding them into the Archive. */
export const NAV_ALL = "nav-all";

/** The cookie that says which stage a sandbox is looked at in (`/demo?stage=`), for showing the office in a stage; honoured only in a demo company. */
export const STAGE_VIEW = "stage-view";
export const stageViewOf = (v: string | undefined): 1 | 2 | 3 | null => (v === "1" || v === "2" || v === "3" ? (Number(v) as 1 | 2 | 3) : null);
