import { Color, Icon, Image, closeMainWindow, environment, showHUD } from "@raycast/api";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { showFailureToast } from "@raycast/utils";
import { launchTool, showAccessibilityHelp } from "./launch";
import { MenuMode, MenuResult, clickMenu, isAccessibilityError } from "./luminar";
import controls from "./controls.json";
import { LuminarTool, TOOLS, badge, displayName, iconAsset } from "./tools";

/**
 * Names of each tool's subsections and controls (sliders, checkboxes, buttons), read from Luminar
 * 1.29.1 by scripts/harvest-controls.ts: { <ax class>: { <subsection or "">: [control names] } }.
 */
const CONTROLS = controls as Record<string, Record<string, string[]>>;

/**
 * Everyday words for things Luminar names differently, per tool and subsection ("" = the tool itself).
 * Also lists subsections without controls of their own (Curves), so they can be opened too.
 */
const SYNONYMS: Record<string, Record<string, string[]>> = {
  DefaultEffects: {
    Optics: [
      "lens correction",
      "lens profile",
      "chromatic aberration",
      "distortion",
      "vignetting",
      "Auto Defringe",
      "defringe",
    ],
    Transform: ["perspective", "keystone", "straighten", "geometry"],
    Curves: ["tone curve", "rgb curve", "levels"],
    "Noise Reduction": ["denoise", "noise"],
    Sharpness: ["sharpen", "clarity"],
    Light: ["brightness", "contrast"],
    Color: ["white balance", "temperature"],
  },
  ExtendedColorAdjustmentLayer: { HSL: ["hue saturation luminance", "color mixer"] },
  MPCropToolFilter: { "": ["rotate", "straighten", "aspect ratio", "flip"] },
};

const plain = (s: string) =>
  s
    .replace(/\s*ᴬᴵ/g, " AI")
    .replace(/\s*ᴿᴬᵂ/g, " RAW")
    .trim();

// Everything Search Luminar can open: views, tools, account pages, settings and help.
// Views and actions are Luminar menu items, clicked by their AXIdentifier (stable, language-independent).
// Icons: white PNGs (assets/tools, assets/menu). Histogram, What's New, Install Plugins and Report a Bug
// are drawn in the same style (scripts/icons/*.svg).

type Base = {
  id: string;
  title: string;
  section: string;
  icon: Image.ImageLike;
  keywords: string[];
  /** Luminar's own shortcut, shown on the right */
  hint?: string;
  /** Luminar opens a web page for this item */
  web?: boolean;
  /** shown next to the title, e.g. "in Develop" for a subsection */
  subtitle?: string;
};

export type Item =
  | (Base & { kind: "tool"; tool: LuminarTool; sub?: string })
  | (Base & { kind: "menu"; menuId: string; mode: MenuMode });

const white = (source: Image.Source): Image.ImageLike => ({ source, tintColor: Color.PrimaryText });

const menu = (
  section: string,
  title: string,
  menuId: string,
  icon: Image.Source,
  keywords: string[] = [],
  extra: { mode?: "select" | "click"; hint?: string; web?: boolean } = {},
): Item => ({
  kind: "menu",
  id: menuId,
  title,
  section,
  icon: white(icon),
  keywords,
  menuId,
  // web pages open in the browser: no need to bring Luminar forward first
  mode: extra.web ? "background" : (extra.mode ?? "click"),
  hint: extra.hint,
  web: extra.web,
});

const VIEWS: Item[] = [
  menu("Views", "Catalog", "Main.View.Library", "menu/catalog.png", ["library", "grid", "browse"], {
    mode: "select",
    hint: "L",
  }),
  menu("Views", "Presets", "Main.View.Presets", "menu/presets.png", ["looks"], { mode: "select", hint: "T" }),
  menu("Views", "Edit", "Main.View.Edit", "menu/edit.png", ["tools", "adjust"], { mode: "select", hint: "E" }),
  menu("Views", "AI Assistant", "Main.View.AIAssistant", "menu/ai-assistant.png", ["chat", "ai", "ask"], {
    mode: "select",
    hint: "⌘K",
  }),
  menu("Views", "Compare", "Main.View.Compare", "menu/compare.png", ["before after", "split"]),
  menu("Views", "Full Screen Preview", "Main.View.FullScreenPreview", "menu/full-screen-preview.png", [
    "preview",
    "fullscreen",
  ]),
  menu("Views", "Show Histogram", "Main.View.ShowHistogram", "menu/show-histogram.png", ["histogram", "levels"]),
];

// A tool found in an older/newer Luminar may have no icon here: fall back to a generic one.
function toolIcon(tool: LuminarTool): Image.ImageLike {
  const asset = iconAsset(tool);
  const exists = typeof environment.assetsPath !== "string" || existsSync(join(environment.assetsPath, asset));
  return white(exists ? asset : Icon.Wand);
}

// A tool, plus one item per subsection (Develop → Optics…) that opens the tool with that subsection
// expanded. Control names (sliders etc.) are keywords of both, so "lens distortion" finds Develop
// and Develop → Optics.
function toolItems(tool: LuminarTool): Item[] {
  const harvested = (tool.ax && CONTROLS[tool.ax]) || {};
  const extra = (tool.ax && SYNONYMS[tool.ax]) || {};
  const subs: Record<string, string[]> = {};
  for (const [sub, names] of [...Object.entries(harvested), ...Object.entries(extra)]) {
    subs[sub] = [...new Set([...(subs[sub] ?? []), ...names.map(plain)])];
  }
  const allControls = [...new Set(Object.entries(subs).flatMap(([sub, names]) => (sub ? [sub, ...names] : names)))];
  const icon = toolIcon(tool);
  const name = displayName(tool);
  const main: Item = {
    kind: "tool",
    id: tool.id,
    title: name,
    section: tool.section,
    icon,
    keywords: [tool.section, tool.panel, badge(tool) ?? "", ...tool.keywords, ...allControls],
    tool,
  };
  const subItems = Object.entries(subs)
    .filter(([sub]) => sub)
    .map(([sub, names]): Item => ({
      kind: "tool",
      id: `${tool.id}#${sub}`,
      title: sub,
      subtitle: `in ${name}`,
      section: tool.section,
      icon,
      keywords: [name, ...names],
      tool,
      sub,
    }));
  return [main, ...subItems];
}

const ACCOUNT: Item[] = [
  menu("Account", "Upgrade Plan", "Main.Account.UpgradePlan", "menu/upgrade-plan.png", ["upgrade", "prime", "buy"]),
  menu("Account", "My Plan", "Main.Account.MyPlan", "menu/my-plan.png", ["subscription", "membership", "license"]),
  menu("Account", "My Software", "Main.Account.MySoftware", "menu/my-software.png", ["licenses", "downloads"], {
    web: true,
  }),
  menu("Account", "Get Luminar on Mobile", "Main.Account.GetLuminarOnMobile", "menu/get-luminar-on-mobile.png", [
    "ios",
    "android",
  ]),
  menu("Account", "Invite Friends", "Main.Account.InviteFriends", "menu/invite-friends.png", ["referral"]),
  menu(
    "Account",
    "Profile Settings",
    "Main.Account.ProfileSettings",
    "menu/profile-settings.png",
    ["account", "profile"],
    {
      web: true,
    },
  ),
].map((item) => ({ ...item, section: "Account" }));

const APP: Item[] = [
  menu("Luminar", "Settings", "Main.LuminarNeo.Settings", "menu/settings.png", ["preferences"]),
  menu("Luminar", "Check for Updates", "Main.LuminarNeo.CheckForUpdates", "menu/check-for-updates.png", [
    "update",
    "version",
  ]),
  menu("Luminar", "Install Plugins", "Main.LuminarNeo.InstallPlugins", "menu/install-plugins.png", [
    "photoshop",
    "lightroom",
  ]),
  menu("Luminar", "What's New", "Main.Help.WhatsNew", "menu/whats-new.png", ["release notes", "changelog"], {
    web: true,
  }),
  menu("Luminar", "Keyboard Shortcuts", "Main.Help.Shortcuts", "menu/keyboard-shortcuts.png", ["hotkeys", "keys"], {
    web: true,
  }),
  menu("Luminar", "User Guide", "Main.Help.UserGuide", "menu/user-guide.png", ["help", "manual", "docs"], {
    web: true,
  }),
  menu("Luminar", "Welcome Checklist", "Main.Help.WelcomeChecklist", "menu/welcome-checklist.png", ["onboarding"]),
  menu("Luminar", "Contact Support", "Main.Help.ContactSupport", "menu/contact-support.png", ["help"], { web: true }),
  menu("Luminar", "Report a Bug", "Main.Help.ReportBug", "menu/report-a-bug.png", ["issue", "feedback"], { web: true }),
  menu("Luminar", "Community", "Main.Help.Community", "menu/community.png", ["forum"], { web: true }),
];

/** All items for a set of tools (the catalog, or what this Luminar actually has). */
export function buildItems(tools: LuminarTool[] = TOOLS): Item[] {
  return [...VIEWS, ...tools.flatMap(toolItems), ...ACCOUNT, ...APP];
}

/** Sections in the order they appear, like Luminar's own panels. */
export function sectionsOf(items: Item[]): string[] {
  return [...new Set(items.map((item) => item.section))];
}

/** Everything with the built-in tool catalog (used by the check scripts). */
export const ITEMS: Item[] = buildItems();

// Section tag colours follow the tool icon colours in Luminar's panels.
export const SECTION_COLORS: Record<string, Color> = {
  "Image Quality": Color.Yellow,
  Essentials: Color.Blue,
  Landscape: Color.Green,
  Creative: Color.Magenta,
  Portrait: Color.Orange,
  Professional: Color.Purple,
  Generative: Color.Green,
  Enhancement: Color.Blue,
  Merge: Color.Red,
};

const MENU_MESSAGES: Partial<Record<MenuResult, string>> = {
  NO_APP: "Luminar didn't start",
  DISABLED: "Not available right now. Close the open Luminar window or open a photo first",
  NOT_FOUND: "This Luminar version doesn't have it",
};

/** Runs an item. Success is silent: Luminar (or the browser) comes to the front. Only problems show a HUD. */
export async function runItem(item: Item) {
  if (item.kind === "tool") return launchTool(item.tool, item.sub);

  await closeMainWindow({ clearRootSearch: true });
  try {
    const result = await clickMenu(item.menuId, item.mode);
    const message = MENU_MESSAGES[result];
    if (message) await showHUD(message);
  } catch (error) {
    if (isAccessibilityError(error)) await showAccessibilityHelp();
    else await showFailureToast(error, { title: `Couldn't open ${item.title}` });
  }
}
