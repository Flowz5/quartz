import { fuzzyMatch } from "./fuzzy";
import { recentIds, usageBonus, type UsageEntry } from "./history";
import type { PaletteContext, PaletteItem, Provider, ResultGroup, ScoredItem } from "./types";

const GROUP_LIMIT = 5;
const PREFIXED_LIMIT = 50;
const RECENT_LIMIT = 8;

/** Sépare un préfixe connu du reste de la saisie. Un préfixe alphabétique exige une espace
 *  après lui (« n notes ») ; un préfixe symbolique peut être collé (« =12*3 »). */
export function parseQuery(raw: string, prefixes: string[]): { prefix: string | null; text: string } {
  const trimmed = raw.trimStart();
  for (const prefix of prefixes) {
    const symbolic = !/\p{L}/u.test(prefix);
    if (trimmed.startsWith(prefix + " ") || (symbolic && trimmed.startsWith(prefix))) {
      return { prefix, text: trimmed.slice(prefix.length).trim() };
    }
  }
  return { prefix: null, text: raw.trim() };
}

function scoreItem(item: PaletteItem, text: string): ScoredItem | null {
  let best: ScoredItem | null = null;
  const title = fuzzyMatch(text, item.title);
  if (title) best = { ...item, score: title.score, positions: title.positions };
  for (const keyword of item.keywords ?? []) {
    const m = fuzzyMatch(text, keyword);
    if (m && (!best || m.score > best.score)) best = { ...item, score: m.score, positions: [] };
  }
  return best;
}

const byScore = (a: ScoredItem, b: ScoredItem) => b.score - a.score;

function toGroup(provider: Provider, items: ScoredItem[], limit: number): ResultGroup {
  return { providerId: provider.id, title: provider.group, items: [...items].sort(byScore).slice(0, limit) };
}

/** Lance la recherche : groupes synchrones tout de suite, groupes asynchrones dans `pending`. */
export function search(
  raw: string,
  providers: Provider[],
  ctx: PaletteContext,
  history: Record<string, UsageEntry>,
  now: number,
): { groups: ResultGroup[]; pending: Promise<ResultGroup>[] } {
  const prefixes = providers.flatMap((p) => (p.prefix ? [p.prefix] : []));
  const { prefix, text } = parseQuery(raw, prefixes);
  const active = prefix ? providers.filter((p) => p.prefix === prefix) : providers;
  const limit = prefix ? PREFIXED_LIMIT : GROUP_LIMIT;

  const groups: ResultGroup[] = [];
  const pending: Promise<ResultGroup>[] = [];
  for (const provider of active) {
    if (provider.items) {
      if (text === "") continue;
      const scored: ScoredItem[] = [];
      for (const item of provider.items(ctx)) {
        const s = scoreItem(item, text);
        if (s) scored.push({ ...s, score: s.score + usageBonus(history[item.id], now) });
      }
      if (scored.length > 0) groups.push(toGroup(provider, scored, limit));
    } else if (provider.search) {
      const result = provider.search(text, ctx, prefix !== null);
      if (Array.isArray(result)) {
        if (result.length > 0) groups.push(toGroup(provider, result, limit));
      } else {
        pending.push(result.then((items) => toGroup(provider, items, limit)));
      }
    }
  }
  return { groups: orderGroups(groups, providers), pending };
}

/** Groupes épinglés d'abord, puis par meilleur score décroissant ; groupes vides omis. */
export function orderGroups(groups: ResultGroup[], providers: Provider[]): ResultGroup[] {
  const pinned = (g: ResultGroup) => providers.find((p) => p.id === g.providerId)?.pinned === true;
  const top = (g: ResultGroup) => Math.max(...g.items.map((i) => i.score));
  return groups
    .filter((g) => g.items.length > 0)
    .sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || top(b) - top(a));
}

/** Accueil, saisie vide : Récents (s'il y en a) puis toutes les sections. */
export function homeGroups(
  providers: Provider[],
  ctx: PaletteContext,
  history: Record<string, UsageEntry>,
): ResultGroup[] {
  const known = new Map<string, PaletteItem>();
  for (const p of providers) for (const item of p.items?.(ctx) ?? []) if (!item.volatile) known.set(item.id, item);
  const unscored = (item: PaletteItem): ScoredItem => ({ ...item, score: 0, positions: [] });

  const groups: ResultGroup[] = [];
  const recent = recentIds(history, Object.keys(history).length)
    .filter((id) => known.has(id))
    .slice(0, RECENT_LIMIT)
    .map((id) => unscored(known.get(id)!));
  if (recent.length > 0) groups.push({ providerId: "recent", title: "Récents", items: recent });

  const sections = providers.find((p) => p.id === "sections");
  if (sections?.items) {
    groups.push({ providerId: sections.id, title: sections.group, items: sections.items(ctx).map(unscored) });
  }
  return groups;
}

export function flatten(groups: ResultGroup[]): ScoredItem[] {
  return groups.flatMap((g) => g.items);
}
