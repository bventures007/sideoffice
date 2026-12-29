import views from "./office-views.json";

/**
 * Plays the recorded web app (`scripts/office-app.mjs`) in the window of the landing page: real pages of the example
 * company, put into a frame that may run no script, have no form and ask no server. Every click is answered from here:
 * a link opens the recorded page, a button shows what it changed when it was recorded, and what is not in the
 * recording is said so (`onNote`), so no click is without an answer.
 */
type Change = { at: number[]; html: string };
type Did = { go?: string; set?: Change[] };
type Page = { shell: number; body: string; does: Record<string, Did> };
type Index = { pages: Record<string, number>; shells: string[]; common: Record<string, Did>; root: { html: string; body: string } };
export type ViewKey = keyof typeof views;

/** The two sizes the pictures were taken in; the frame has the same, so the page lies exactly where the picture was. */
export const SIZES = { wide: { width: 1280, height: 800 }, small: { width: 430, height: 620 } } as const;
export type Size = keyof typeof SIZES;

async function unpacked<T>(address: string): Promise<T> {
  const res = await fetch(address);
  if (!res.ok || !res.body) throw new Error(`${address}: ${res.status}`);
  return new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json();
}

/**
 * What the frame may do. Its own scripts are forbidden by the policy in the document, not by leaving out `allow-scripts`:
 * without that, Safari also keeps from the frame the clicks this page listens to.
 * On an iPhone or iPad a tap counts as a click only on what has the pointer's hand, so there everything to press has it.
 */
export const FRAME_SANDBOX = "allow-same-origin allow-scripts";
export const frameDocument = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="content-security-policy" content="script-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'"><link rel="stylesheet" href="/office/app/app.css"><style>html{height:100%}body{display:flex;flex-direction:column}[data-to]{cursor:pointer}@media (pointer:coarse){button,[role=button],[role=tab],dialog{cursor:pointer!important}}</style></head><body></body></html>`;

export function officeApp(frame: HTMLIFrameElement, o: { locale: string; size: Size; dark: () => boolean; onPage: (view: ViewKey | null) => void; onNote: () => void }) {
  const doc = frame.contentDocument!;
  const at = (name: string | number) => `/office/app/${o.locale}/${name}.gz`;
  const index = unpacked<Index>(at("index"));
  const kept = new Map<string, Promise<Page>>();
  let page: Page | null = null;
  let href = "";
  let on: string | null = null;
  let asked = 0;

  const load = async (to: string) => {
    const file = (await index).pages[to];
    if (file === undefined) return null;
    if (!kept.has(to)) kept.set(to, unpacked<Page>(at(file)));
    return kept.get(to)!;
  };
  const scroller = () => doc.scrollingElement ?? doc.documentElement;
  const look = () => { doc.documentElement.dataset.theme = o.dark() ? "dark" : "light"; };

  /**
   * The links of what was just put in lose their address: whatever a browser does with a click, it can never open the
   * real app, and with it the sign-in, inside the window.
   */
  function disarm() {
    for (const a of doc.querySelectorAll<HTMLElement>("a[href]")) {
      a.dataset.to = a.getAttribute("href")!;
      a.removeAttribute("href");
      a.setAttribute("role", a.getAttribute("role") ?? "link");
      a.tabIndex = 0;
    }
  }

  async function draw() {
    const { shells, root } = await index;
    if (!page) return;
    doc.documentElement.className = root.html;
    doc.documentElement.lang = o.locale;
    doc.body.className = root.body;
    look();
    doc.body.innerHTML = page.body;
    const aside = doc.querySelector("aside");
    if (aside) aside.outerHTML = shells[page.shell];
    disarm();
    on = null;
  }

  /** Opens a recorded page; false where there is none. */
  async function open(to: string, view?: ViewKey) {
    const [plain, hash] = to.split("#");
    const mine = ++asked;
    const next = await load(plain);
    if (!next) return false;
    if (mine !== asked) return true; // a later click came first
    const same = plain === href;
    page = next;
    href = plain;
    await draw();
    if (!same || view) scroller().scrollTop = view ? views[view][o.size] : 0;
    if (hash) doc.getElementById(hash)?.scrollIntoView();
    o.onPage((Object.keys(views) as ViewKey[]).find((k) => views[k].href === plain) ?? null);
    return true;
  }

  /** The page as it was before a button changed it. */
  async function restore() {
    const top = scroller().scrollTop;
    await draw();
    scroller().scrollTop = top;
  }

  async function press(key: string, did: Did) {
    if (did.go) return (await open(did.go)) || o.onNote();
    const again = on === key;
    if (on) await restore();
    if (again) return;
    // All places first, then all changes: a change never moves the next place.
    const places = did.set!.map((c) => c.at.reduce<ChildNode | undefined>((el, i) => el?.childNodes[i], doc.body));
    const here = doc.querySelector("aside [aria-current]")?.getAttribute("data-to");
    did.set!.forEach((c, i) => { const el = places[i]; if (el && el !== doc.body) (el as Element).outerHTML = c.html; });
    disarm();
    mark(here);
    for (const d of doc.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
      d.removeAttribute("open");
      d.addEventListener("close", () => void restore());
      d.showModal();
    }
    on = key;
  }

  /** The sidebar's own buttons were recorded on one page: the mark goes to the page one is on. */
  function mark(here: string | null | undefined) {
    const was = doc.querySelector("aside nav a[aria-current]");
    const is = here ? doc.querySelector(`aside nav a[data-to="${here}"]`) : null;
    if (!was || !is || was === is) return;
    [was.className, is.className] = [is.className, was.className];
    was.removeAttribute("aria-current");
    is.setAttribute("aria-current", "page");
  }

  /** On a phone the sidebar is a drawer, opened by the last button of the bar at the foot. */
  function drawer(aside: Element, show: boolean) {
    aside.classList.toggle("max-sm:hidden", !show);
    aside.classList.toggle("max-sm:flex", show);
  }

  /** Answers a click on something of the page. */
  async function act(target: Element) {
    const aside = doc.querySelector("aside");
    for (const d of doc.querySelectorAll("aside details[open]")) if (!d.contains(target)) d.removeAttribute("open");
    const link = target.closest<HTMLElement>("a[data-to]");
    const button = target.closest<HTMLElement>('button, [role="button"], [role="tab"]');
    // The inner one counts where one stands in the other.
    if (link && !(button && link.contains(button))) {
      const to = link.dataset.to!;
      if (to.startsWith("#")) return doc.getElementById(to.slice(1))?.scrollIntoView();
      // The help is public anyway.
      if (/^\/docs\b/.test(to)) return void window.open(`/${o.locale}${to}`, "_blank", "noopener");
      return (await open(to)) || o.onNote();
    }
    const dialog = target.closest("dialog");
    if (dialog && target === dialog) return dialog.close();
    if (!button) {
      if (aside && !aside.contains(target)) drawer(aside, false);
      return;
    }
    if (button.querySelector(".lucide-x") && (dialog || aside?.contains(button))) return dialog ? dialog.close() : drawer(aside!, false);
    // A group of the sidebar folds; the page one is on stays, as in the app.
    if (button.ariaExpanded && button.closest("aside nav")) {
      const shut = button.ariaExpanded === "true";
      button.ariaExpanded = String(!shut);
      for (const a of button.parentElement!.querySelectorAll("a:not([aria-current])")) a.classList.toggle("hidden", shut);
      return;
    }
    const key = button.dataset.k;
    const did = key ? (page?.does[key] ?? (await index).common[key]) : undefined;
    if (key && did && !dialog) return press(key, did);
    if (aside && o.size === "small" && button.closest("nav") && !aside.contains(button)) return drawer(aside, true);
    // A hit of the search leads where the sidebar's link of that name leads.
    const named = dialog && [...doc.querySelectorAll<HTMLElement>("aside nav a[data-to]")].find((a) => a.textContent && button.firstElementChild?.textContent === a.querySelector("span")?.textContent);
    if (named) return (await open(named.dataset.to!)) || o.onNote();
    // Back to how the page was: the tab that was open when it was recorded.
    if (on && key && !dialog) return restore();
    o.onNote();
  }

  doc.addEventListener("click", (e) => {
    const el = e.target as Element;
    if (el.closest('a, button, [role="button"], [role="tab"]')) e.preventDefault();
    void act(el);
  });
  doc.addEventListener("submit", (e) => { e.preventDefault(); o.onNote(); });
  doc.addEventListener("keydown", (e) => {
    const el = e.target as Element;
    if ((e.key === "Enter" || e.key === " ") && el.matches('[role="button"]:not(button), a[data-to]')) { e.preventDefault(); void act(el); }
  });
  // What the pointer rests on is fetched already, so the click opens it at once.
  doc.addEventListener("pointerover", (e) => {
    const to = (e.target as Element).closest<HTMLElement>("a[data-to^='/']")?.dataset.to;
    if (to) void load(to.split("#")[0]).catch(() => {});
  });

  return {
    look,
    view: (v: ViewKey) => (href === views[v].href && !on ? Promise.resolve(true) : open(views[v].href, v)),
    /** Passes on the click that woke the window, at the same place of the page. */
    clickAt(x: number, y: number) {
      const el = doc.elementFromPoint(x, y);
      if (!el) return;
      // Open menus and boxes to tick answer a click by themselves; everything else is answered here.
      (el.closest<HTMLElement>("summary, a, button, [role=button], [role=tab], label, input") ?? (el as HTMLElement)).click?.();
    },
  };
}
