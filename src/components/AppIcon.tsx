import { Database, LayoutGrid, Table2, Wrench, type LucideIcon } from "lucide-react";

/** Icons of the apps a workspace can add (`src/core/apps.ts`), shared by the sidebar and the Apps page. */
const ICONS: Record<string, LucideIcon> = { books: Table2, sources: Database, tools: Wrench };
export const appIcon = (key: string): LucideIcon => ICONS[key] ?? LayoutGrid;
