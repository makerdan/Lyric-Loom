const PROGRESS_KEY = "lyric-loom-walkthrough-progress";
const LAST_SECTION_KEY = "lyric-loom-help-last-section";
const LAST_TAB_KEY = "lyric-loom-help-last-tab";
const FIRST_OPEN_KEY = "lyric-loom-help-first-opened";

export type HelpTab = "guide" | "ai";

export type SectionId =
  | "welcome"
  | "walkthroughs"
  | "deconstructor"
  | "rhymesmith"
  | "variant-forge"
  | "connection-maps"
  | "studio"
  | "mysongs"
  | "knowledge"
  | "terms"
  | "poe-integration"
  | "pro-tips"
  | "shortcuts"
  | "settings";

const ROUTE_TO_SECTION: Record<string, SectionId> = {
  "/lyric-lens/rhymesmith": "rhymesmith",
  "/lyric-lens/variant-forge": "variant-forge",
  "/lyric-lens": "deconstructor",
};

function loadProgress(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveProgress(p: Record<string, number>): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {}
}

export class HelpCenterEngine {
  private progress: Record<string, number>;
  private currentSection: SectionId;

  constructor(initialSection: SectionId = "welcome") {
    this.progress = loadProgress();
    this.currentSection = initialSection;
  }

  switchSection(id: SectionId): void {
    this.currentSection = id;
    try {
      localStorage.setItem(LAST_SECTION_KEY, id);
    } catch {}
  }

  getCurrentSection(): SectionId {
    return this.currentSection;
  }

  static getSectionForRoute(pathname: string): SectionId | null {
    for (const [route, section] of Object.entries(ROUTE_TO_SECTION)) {
      if (pathname === route || pathname.startsWith(route + "/")) {
        return section;
      }
    }
    return null;
  }

  searchSection(pathname: string): SectionId {
    return HelpCenterEngine.getSectionForRoute(pathname) ?? "welcome";
  }

  static getLastVisitedSection(): SectionId | null {
    try {
      const raw = localStorage.getItem(LAST_SECTION_KEY);
      return (raw as SectionId) || null;
    } catch {
      return null;
    }
  }

  static hasEverOpened(): boolean {
    try {
      return !!localStorage.getItem(FIRST_OPEN_KEY);
    } catch {
      return false;
    }
  }

  static markOpened(): void {
    try {
      localStorage.setItem(FIRST_OPEN_KEY, "1");
    } catch {}
  }

  static getLastTab(): HelpTab | null {
    try {
      const raw = localStorage.getItem(LAST_TAB_KEY);
      return raw === "guide" || raw === "ai" ? raw : null;
    } catch {
      return null;
    }
  }

  static setLastTab(tab: HelpTab): void {
    try {
      localStorage.setItem(LAST_TAB_KEY, tab);
    } catch {}
  }

  getWalkthroughProgress(walkthroughId: string): number {
    return this.progress[walkthroughId] ?? 0;
  }

  completeWalkthroughStep(walkthroughId: string, step: number): void {
    const current = this.progress[walkthroughId] ?? 0;
    if (step > current) {
      this.progress[walkthroughId] = step;
      saveProgress(this.progress);
    }
  }

  resetWalkthrough(walkthroughId: string): void {
    delete this.progress[walkthroughId];
    saveProgress(this.progress);
  }

  getAllProgress(): Record<string, number> {
    return { ...this.progress };
  }
}
