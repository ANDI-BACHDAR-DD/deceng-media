"use client";

import { MotionConfig } from "framer-motion";
import { Clapperboard, House, Info, LayoutGrid, ListVideo, Plus, Search, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { ToolIcon } from "@/components/tool-icon";
import { FilePicker } from "@/components/tray/file-picker";
import { Notice } from "@/components/tray/notice";
import { TrayPanel } from "@/components/tray/tray-panel";
import { plural } from "@/lib/format";
import { SITE } from "@/lib/site";
import { TOOL_GROUPS, TOOLS } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray } from "@/stores/tray";
import { useUi } from "@/stores/ui";
import { CommandMenu } from "./command-menu";
import { InstallButton } from "./install";
import { JobPill } from "./job-pill";
import { PrivacyPill } from "./privacy-pill";
import { Runtime } from "./runtime";
import { ThemeToggle } from "./theme-toggle";

const RAIL = "flex h-10 items-center gap-3.5 rounded-xl px-[11px] text-[13.5px] font-medium whitespace-nowrap transition-colors";
const railLook = (active: boolean) => (active ? "bg-ink text-canvas" : "text-muted hover:bg-raised-2 hover:text-ink");
/** The words of the rail. They are there for screen readers all the time, and for eyes once the rail is open. */
const LABEL = "opacity-0 transition-opacity duration-150 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100";

function RailLink({ href, path, icon: Icon, children }: { href: string; path: string; icon: LucideIcon; children: string }) {
  return <Link href={href} aria-current={path === href ? "page" : undefined} className={cn(RAIL, railLook(path === href))}><Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" /><span className={LABEL}>{children}</span></Link>;
}

/** Floats beside the work like the tab bar of a headset: icons at rest, names when a pointer or the keyboard comes near. */
function Rail({ path }: { path: string }) {
  const name = useAccount((state) => (state.status === "signed-in" ? state.profile?.full_name || state.email : null));
  return (
    <nav aria-label="Tools" className="group/rail glass glass-thick fixed top-1/2 left-4 z-40 hidden w-[58px] -translate-y-1/2 flex-col gap-0.5 overflow-hidden rounded-[22px] p-2 transition-[width] duration-200 ease-out hover:w-[236px] focus-within:w-[236px] lg:flex">
      <RailLink href="/" path={path} icon={House}>Studio</RailLink>
      {TOOL_GROUPS.map((group) => (
        <div key={group} className="mt-1.5 space-y-0.5 border-t pt-1.5">
          {TOOLS.filter((tool) => tool.group === group).map((tool) => {
            const href = `/tools/${tool.slug}`;
            return <Link key={tool.slug} href={href} aria-current={path === href ? "page" : undefined} className={cn(RAIL, railLook(path === href))}><ToolIcon slug={tool.slug} className="size-[18px] shrink-0" /><span className={LABEL}>{tool.name}</span></Link>;
          })}
        </div>
      ))}
      <div className="mt-1.5 space-y-0.5 border-t pt-1.5">
        <RailLink href="/account" path={path} icon={UserRound}>{name ?? "Account"}</RailLink>
        <RailLink href="/#about" path={path} icon={Info}>About the maker</RailLink>
      </div>
    </nav>
  );
}

const never = () => () => undefined;

function Header() {
  const mac = useSyncExternalStore(never, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false);
  const count = useTray((state) => state.files.length);
  const openTray = useTray((state) => state.setSheetOpen);
  const openCommand = useUi((state) => state.setCommandOpen);
  return (
    <header className="sticky top-0 z-30 h-[60px] lg:h-[72px]">
      {/* Fades out downwards, so that the light of the screen can reach the top of the window. */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -bottom-3 -z-10 bg-canvas/70 backdrop-blur-xl" style={{ maskImage: "linear-gradient(#000 62%, transparent)" }} />
      <div className="mx-auto flex h-full max-w-[1480px] items-center gap-2 px-4 lg:px-7">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg text-[17px] font-extrabold tracking-[-0.035em]" aria-label={`${SITE.name}, studio`}><Logo className="size-8" /><span className="hidden sm:inline">{SITE.name}</span></Link>
        <div className="ml-auto flex items-center gap-1.5 lg:gap-2">
          <button type="button" onClick={() => openCommand(true)} className="hidden h-9 items-center gap-2.5 rounded-full border bg-track px-3.5 text-[13px] text-muted transition-colors hover:border-line-strong hover:text-ink md:flex">
            <Search className="size-4" strokeWidth={1.75} aria-hidden="true" />Find a tool<kbd className="ml-3 font-mono text-[11px] text-faint">{mac ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          {count > 0 ? <button type="button" onClick={() => openTray(true)} className="hidden h-9 items-center gap-2 rounded-full border border-line-strong bg-track px-3.5 text-[13px] font-medium transition-colors hover:bg-raised-2 lg:flex"><ListVideo className="size-4 text-muted" strokeWidth={1.75} aria-hidden="true" />{plural(count, "file")}</button> : null}
          <JobPill />
          <PrivacyPill />
          <ThemeToggle />
          <InstallButton className="hidden rounded-full lg:inline-flex" />
        </div>
      </div>
    </header>
  );
}

/** For one hand: everything within reach of a thumb, and adding media in the middle. */
function Dock({ path }: { path: string }) {
  const count = useTray((state) => state.files.length);
  const trayOpen = useTray((state) => state.sheetOpen);
  const openTray = useTray((state) => state.setSheetOpen);
  const openCommand = useUi((state) => state.setCommandOpen);
  const item = "flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium text-muted transition-colors active:bg-raised-2 aria-[current=page]:text-ink [&_svg]:size-[21px]";
  return (
    <nav aria-label="Main" className="glass glass-thick fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[460px] items-center rounded-[26px] p-1.5 lg:hidden">
      <Link href="/" className={item} aria-current={path === "/" ? "page" : undefined}><House strokeWidth={1.75} />Studio</Link>
      <button type="button" className={item} onClick={() => openCommand(true)}><LayoutGrid strokeWidth={1.75} />Tools</button>
      <FilePicker>{(open) => <button type="button" onClick={open} aria-label="Add media" className="mx-1.5 grid size-14 shrink-0 place-items-center rounded-[20px] bg-violet-deep text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25)] transition-transform active:scale-95"><Plus className="size-6" strokeWidth={2.25} /></button>}</FilePicker>
      <button type="button" className={item} onClick={() => openTray(true)} aria-expanded={trayOpen}>
        <span className="relative"><Clapperboard strokeWidth={1.75} />{count > 0 ? <span className="absolute -top-1.5 -right-2.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 font-mono text-[10px] font-bold text-canvas">{count}</span> : null}</span>
        Media
      </button>
      <Link href="/account" className={item} aria-current={path === "/account" ? "page" : undefined}><UserRound strokeWidth={1.75} />Account</Link>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <Runtime />
      <a href="#content" className="sr-only z-[70] rounded-xl bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <Header />
        <main id="content" className="flex-1 px-4 pb-[calc(116px+env(safe-area-inset-bottom))] sm:px-6 lg:pr-10 lg:pb-14 lg:pl-[106px]">{children}</main>
      </div>
      <Rail path={path} />
      <Dock path={path} />
      <TrayPanel />
      <CommandMenu />
      <Notice />
    </MotionConfig>
  );
}
