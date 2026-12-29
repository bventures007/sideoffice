import { Plus } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import type { Dict } from "@/i18n";
import { createRoom } from "../actions";

/**
 * The founder makes a working group: a name and who is in it (rule 37: who is in a room is the founder's and the
 * co-founder's to say). The co-founder is ticked to begin with. The new room opens once it is made. `small` is the
 * plus beside "Rooms" in the rail; otherwise the page's "New" at the top right.
 */
export function NewRoom({ everyone, t, small }: { everyone: { key: string; name: string | null }[]; t: Dict; small?: boolean }) {
  const n = t.rooms.newRoom;
  return (
    <NewDialog label={n.label} title={n.title} close={t.common.close}
      trigger={small ? { content: <Plus size={14} aria-label={n.label} />, className: "cursor-pointer rounded-md p-0.5 text-mute hover:text-ink" } : undefined}>
      <ActionForm action={createRoom} success={n.made} className="flex flex-col gap-4 text-sm">
        <p className="text-mute">{n.hint}</p>
        <label className="flex flex-col gap-1">
          <span>{n.name}</span>
          <input name="title" required maxLength={120} className="field" placeholder={n.namePlaceholder} />
        </label>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="pb-1">{n.members}</legend>
          {everyone.map((p) => (
            <label key={p.key} className="flex items-center gap-2">
              <input type="checkbox" name="member" value={p.key} defaultChecked={p.key === "cofounder"} />
              {p.name ?? t.desk.cofounder} <span className="text-mute">@{p.key}</span>
            </label>
          ))}
        </fieldset>
        <button className="btn-primary self-start">{n.create}</button>
      </ActionForm>
    </NewDialog>
  );
}
