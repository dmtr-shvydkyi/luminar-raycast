import { Discovery } from "./luminar";
import { LuminarTool, TOOLS } from "./tools";

// Which tools to show, given what was read from this Luminar's panels (see discover()).
//
// - No discovery yet: the built-in catalog (Luminar 1.29.1).
// - Tools panel read: exactly the tools it has, in its order, including ones the catalog doesn't know
//   (older versions: Relight AI, Portrait Bokeh…). Catalog tools that aren't there are dropped, unless
//   they may be hiding in a collapsed section (collapsed sections are invisible to accessibility).
// - Extra panel read: the same for Extra, matched by English label. If no label matches at all
//   (another interface language), the catalog's Extra tools are kept.

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[ᴬᴵᴿᵂ]/g, "")
    .trim()
    .replace(/\s*&\s*/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function availableTools(discovery: Discovery | null | undefined): LuminarTool[] {
  if (!discovery) return TOOLS;
  const catalogTools = TOOLS.filter((t) => t.panel === "Tools");
  const catalogExtra = TOOLS.filter((t) => t.panel === "Extra");

  let tools = catalogTools;
  if (discovery.tools?.length) {
    const byAx = new Map(catalogTools.map((t) => [t.ax, t]));
    // The Favorites section comes first and repeats tools from other sections: the last occurrence
    // of a tool is its real place.
    const last = new Map<string, { index: number; section: string; label: string }>();
    discovery.tools.forEach((row, index) => last.set(row.ax, { index, section: row.section, label: row.label }));

    const found = [...last.entries()]
      .sort((a, b) => a[1].index - b[1].index)
      .map(([ax, row]): LuminarTool => {
        const known = byAx.get(ax);
        if (known) return known;
        return {
          id: `found-${slug(ax)}`,
          label: row.label,
          section: row.section || "Tools",
          panel: "Tools",
          ax,
          keywords: [],
        };
      });

    const visible = new Set(discovery.sections.map((s) => s || "Tools"));
    const allVisible = discovery.collapsed === 0;
    const maybeCollapsed = catalogTools.filter((t) => !last.has(t.ax ?? "") && !allVisible && !visible.has(t.section));

    // keep sections together: collapsed-section tools go after the visible ones of the same section
    const merged = [...found, ...maybeCollapsed];
    const sectionRank = new Map<string, number>();
    merged.forEach((t) => sectionRank.has(t.section) || sectionRank.set(t.section, sectionRank.size));
    tools = merged
      .map((t, i) => ({ t, i }))
      .sort((a, b) => sectionRank.get(a.t.section)! - sectionRank.get(b.t.section)! || a.i - b.i)
      .map(({ t }) => t);
  }

  let extra = catalogExtra;
  if (discovery.extra?.length) {
    const labels = new Set(discovery.extra);
    const matched = catalogExtra.filter((t) => labels.has(t.label));
    if (matched.length > 0) {
      const known = new Set(catalogExtra.map((t) => t.label));
      const unknown = discovery.extra
        .filter((label) => !known.has(label))
        .map((label): LuminarTool => ({
          id: `found-extra-${slug(label)}`,
          label,
          section: "Extra",
          panel: "Extra",
          keywords: [],
        }));
      extra = [...matched, ...unknown];
    }
  }

  return [...tools, ...extra];
}
