/** The cookie that says how this device shows the tasks, once the person picked it. */
export const TASKS_VIEW = "tasks-view";
export type TasksView = "board" | "list";
export const tasksViewOf = (v: string | undefined): TasksView | null => (v === "board" || v === "list" ? v : null);
