import { selfHost } from "@/core/self-host";
import { cookies } from "next/headers";
import { Page, SettingRow } from "@/components/ui";
import { getI18n } from "@/i18n";
import { LOCALES } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { NavAllSwitch } from "@/components/NavAllSwitch";
import { NAV_ALL } from "@/components/nav-all";
import { MobileApps } from "@/components/MobileApps";
import { logout, setLanguage, stageCardHide, stageUnlock } from "../actions";
import { ActionForm } from "@/components/ActionForm";
import { companyStage, stageCard } from "@/core/ops";

/** What concerns only the person, reached from the account menu: how the app looks, its language, the shortcuts and who is signed in. */
export default async function ProfilePage() {
  const { user, workspace } = await requireWorkspace();
  const level = await companyStage(workspace.id);
  const card = await stageCard(workspace.id);
  const { locale, t } = await getI18n();
  const x = t.settings;
  const jar = await cookies();
  const stored = jar.get("theme")?.value;
  const theme = stored === "light" || stored === "dark" ? stored : "system";
  const choice = (on: boolean) => `cursor-pointer rounded-md px-3 py-1.5 text-sm ${on ? "bg-bg text-ink" : "text-mute hover:text-ink"}`;

  return (
    <Page title={x.profileTitle} hint={x.profileHint} read>
      <div className="flex flex-col divide-y divide-line border-y border-line">
        <SettingRow title={x.signedInAs} hint={user.email ?? user.name ?? ""}>
          <form action={logout}><button className="btn">{t.common.signOut}</button></form>
        </SettingRow>
        {!selfHost() && <SettingRow title={t.mobileApp.title} hint={t.mobileApp.hint}>
          <MobileApps t={t} />
        </SettingRow>}
        <SettingRow title={x.appearance} hint={x.appearanceHint}>
          <ThemeSwitch current={theme} labels={x.theme} />
        </SettingRow>
        <SettingRow title={x.navAll} hint={x.navAllHint}>
          <NavAllSwitch current={jar.get(NAV_ALL)?.value === "1"} labels={{ on: x.navAllOn, off: x.navAllOff }} />
        </SettingRow>
        {level.staged && (
          <SettingRow title={x.stages.title} hint={level.unlocked ? x.stages.unlockedHint : x.stages.hint(level.stage)}>
            <ActionForm action={stageUnlock} success={t.common.saved}>
              <input type="hidden" name="on" value={level.unlocked ? "0" : "1"} />
              <button className="btn">{level.unlocked ? x.stages.lock : x.stages.unlock}</button>
            </ActionForm>
          </SettingRow>
        )}
        {level.staged && level.shown < 3 && (
          <SettingRow title={x.stages.card} hint={x.stages.cardHint}>
            <ActionForm action={stageCardHide} success={t.common.saved}>
              <input type="hidden" name="hidden" value={card.hidden ? "0" : "1"} />
              <button className="btn">{card.hidden ? x.stages.cardShow : x.stages.cardHide}</button>
            </ActionForm>
          </SettingRow>
        )}
        <SettingRow title={x.language} hint={x.languageHint}>
          <form action={setLanguage} className="inline-flex rounded-lg border border-line bg-panel p-1">
            {LOCALES.map((l) => (
              <button key={l} name="lang" value={l} lang={l} aria-pressed={l === locale} className={choice(l === locale)}>{x.languages[l]}</button>
            ))}
          </form>
        </SettingRow>
        <SettingRow title={x.shortcuts}>
          <dl className="flex flex-col gap-2 text-sm">
            {[[x.shortcutPalette, "K"], [x.shortcutSidebar, "B"]].map(([label, key]) => (
              <div key={key} className="flex items-center justify-between gap-6">
                <dt className="text-mute">{label}</dt>
                <dd><kbd className="whitespace-nowrap rounded-md border border-line bg-panel px-2 py-0.5 font-mono text-xs">Ctrl / ⌘ + {key}</kbd></dd>
              </div>
            ))}
          </dl>
        </SettingRow>
      </div>
    </Page>
  );
}
