import type { TaskOf } from "@/components/Room";
import { taskBoard, taskHistory } from "@/core/ops";
import type { Dict, Locale } from "@/i18n";
import { TaskDetail } from "./TaskDetail";

/**
 * For a page that shows rooms beside its own things (a goal's, a contact's): what opens under a line that became a
 * task. The task list is read once for every room on the page; `opened` is the task whose history was asked for
 * (`?task=`), and `hrefOf` leads back to the page with it, each room to its own place.
 */
export async function lineTasks({ workspaceId, t, locale, memberName, opened }: {
  workspaceId: string; t: Dict; locale: Locale; memberName: (key: string | null) => string; opened?: string;
}): Promise<(hrefOf: (taskId: string) => string) => TaskOf> {
  const [open, done] = await Promise.all([taskBoard(workspaceId, { with: "open" }), taskBoard(workspaceId, { with: "done" })]);
  const rows = new Map([...open.tasks, ...done.tasks].map((task) => [task.id, task]));
  const history = opened && rows.has(opened) ? await taskHistory(workspaceId, opened).catch(() => null) : null;
  return (hrefOf) => (taskId) => {
    const task = rows.get(taskId);
    if (!task) return null;
    const isOpened = taskId === opened && history !== null;
    return {
      open: isOpened,
      detail: <TaskDetail task={task} t={t} locale={locale} memberName={memberName} history={isOpened ? history : null} historyHref={hrefOf(taskId)}
        projectHref={(p) => `/tasks?p=${p}`} contactHref={(c) => `/tasks?c=${encodeURIComponent(c)}`} scroll={false} />,
    };
  };
}
