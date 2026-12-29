import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { appIcon } from "@/components/AppIcon";
import { Empty, Page } from "@/components/ui";
import { SettingsTabs } from "@/components/SettingsTabs";
import { appList } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { setApp } from "../actions";

/** The app store, a tab of Settings: what this company has added (it stands under Work in the sidebar), then what else there is, each added or removed in place. */
export default async function AppsPage() {
  const { workspace } = await requireWorkspace();
  const { t } = await getI18n();
  const x = t.apps;
  const apps = await appList(workspace.id);
  const mine = apps.filter((a) => a.enabled);
  const rest = apps.filter((a) => !a.enabled);

  const card = (a: (typeof apps)[number]) => {
    const item = x.items[a.key];
    const Icon = appIcon(a.key);
    return (
      <li key={a.key} className="flex gap-4 rounded-xl border border-line bg-panel p-4">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${a.enabled ? "bg-accent text-on-accent" : "border border-line text-mute"}`}>
          <Icon size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="font-medium">{item.name}</h3>
          <p className="mt-1 flex-1 text-sm text-mute">{item.text}</p>
          <div className="mt-3 flex items-center gap-4">
            {a.enabled && <Link href={a.href} className="btn-primary">{x.open}</Link>}
            <ActionForm action={setApp} success={a.enabled ? x.removed : x.added}>
              <input type="hidden" name="key" value={a.key} />
              <input type="hidden" name="enabled" value={a.enabled ? "0" : "1"} />
              {a.enabled
                ? <button className="cursor-pointer text-sm text-mute underline-offset-4 hover:text-ink hover:underline">{x.remove}</button>
                : <button className="btn-primary">{x.add}</button>}
            </ActionForm>
          </div>
        </div>
      </li>
    );
  };

  return (
    <Page title={x.title} hint={x.hint} above={<SettingsTabs at="/apps" t={t} />}>
      <section>
        <h2 className="mb-3 text-sm font-medium text-mute">{x.mine}</h2>
        {mine.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{mine.map(card)}</ul> : <Empty>{x.none}</Empty>}
      </section>
      <section className="mt-10">
        <h2 className="mb-3 text-sm font-medium text-mute">{x.store}</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rest.map(card)}
          <li className="flex items-center justify-center rounded-xl border border-dashed border-line p-4 text-sm text-mute">{rest.length ? x.more : `${x.allAdded} ${x.more}`}</li>
        </ul>
      </section>
    </Page>
  );
}
