import { Action, ActionPanel, Color, Icon, Keyboard, List, LocalStorage } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { availableTools } from "./availability";
import { Item, SECTION_COLORS, buildItems, runItem, sectionsOf } from "./items";
import { Discovery, LUMINAR_APP_PATH, discover, luminarVersion } from "./luminar";

const RECENT_LIMIT = 5;

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const { value: recentIds = [], setValue: setRecentIds } = useLocalStorage<string[]>("recent", []);

  const discovery = useDiscovery();
  const items = useMemo(() => buildItems(availableTools(discovery)), [discovery]);
  const sections = useMemo(() => sectionsOf(items), [items]);
  const recent = recentIds.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => !!item);

  async function open(item: Item) {
    await setRecentIds([item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, RECENT_LIMIT));
    await runItem(item);
  }

  async function forget(item: Item) {
    await setRecentIds(recentIds.filter((id) => id !== item.id));
  }

  function row(item: Item, inRecent = false) {
    const color = SECTION_COLORS[item.section];
    return (
      <List.Item
        key={`${inRecent ? "recent" : "all"}-${item.id}`}
        title={item.title}
        subtitle={item.subtitle}
        icon={item.icon}
        keywords={item.keywords}
        accessories={[
          ...(item.hint ? [{ text: item.hint }] : []),
          ...(item.web ? [{ icon: Icon.ArrowNe, tooltip: "Opens in your browser" }] : []),
          { tag: { value: item.section, color: color ?? Color.SecondaryText } },
        ]}
        actions={
          <ActionPanel>
            <Action title="Open in Luminar" icon={{ fileIcon: LUMINAR_APP_PATH }} onAction={() => open(item)} />
            <Action.Open
              title="Open Luminar"
              target={LUMINAR_APP_PATH}
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            {inRecent && (
              <Action
                title="Remove from Recent"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => forget(item)}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List searchBarPlaceholder="Search Luminar tools, views and actions…" filtering onSearchTextChange={setSearchText}>
      {/* Recent only while browsing, so search results don't list the same item twice */}
      {!searchText && recent.length > 0 && (
        <List.Section title="Recent">{recent.map((item) => row(item, true))}</List.Section>
      )}
      {sections.map((section) => (
        <List.Section key={section} title={section}>
          {items
            // subsections (Develop → Optics) only show up while searching
            .filter((item) => item.section === section && (searchText || !(item.kind === "tool" && item.sub)))
            .map((item) => row(item))}
        </List.Section>
      ))}
    </List>
  );
}

const DISCOVERY_KEY = "discovery";

// What this Luminar actually has: the last reading for the installed version, refreshed in the
// background every time the command opens (read-only, takes about a second, never launches Luminar).
// A panel that isn't on screen keeps its previous reading.
function useDiscovery(): Discovery | null {
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const version = await luminarVersion();
      const raw = await LocalStorage.getItem<string>(DISCOVERY_KEY);
      let cached: Discovery | null = null;
      try {
        cached = raw ? (JSON.parse(raw) as Discovery) : null;
      } catch {
        cached = null;
      }
      if (cached && cached.version !== version) cached = null; // Luminar was updated: read again
      if (!cancelled && cached) setDiscovery(cached);

      const fresh = await discover().catch(() => null);
      if (!fresh || (!fresh.tools && !fresh.extra)) return;
      const next: Discovery = {
        version,
        tools: fresh.tools ?? cached?.tools ?? null,
        sections: fresh.tools ? fresh.sections : (cached?.sections ?? []),
        collapsed: fresh.tools ? fresh.collapsed : (cached?.collapsed ?? 0),
        extra: fresh.extra ?? cached?.extra ?? null,
      };
      await LocalStorage.setItem(DISCOVERY_KEY, JSON.stringify(next));
      if (!cancelled) setDiscovery(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return discovery;
}
