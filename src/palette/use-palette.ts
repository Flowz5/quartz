import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useAuth } from "../account/auth-store";
import { useBookmarks } from "../browser/bookmarks-store";
import { useNotes } from "../notes/notes-store";
import { useProjects } from "../projects/projects-store";
import { useMachineSettings } from "../settings/machine-store";
import type { SectionId } from "../app/sections";
import { flatten, homeGroups, orderGroups, search } from "./engine";
import { executeItem } from "./execute";
import { usePaletteHistory } from "./history";
import { usePalette } from "./palette-store";
import { PROVIDERS } from "./providers";
import type { PaletteContext, ResultGroup, ScoredItem } from "./types";

export function usePaletteContext(): PaletteContext {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const googleConnected = useAuth((s) => s.googleConnected);
  const machine = useMachineSettings((s) => s.settings);
  const vaultStatus = useNotes((s) => s.status);
  const entries = useNotes((s) => s.entries);
  const projects = useProjects((s) => s.projects);
  const bookmarks = useBookmarks((s) => s.bookmarks);
  return useMemo(
    () => ({
      auth: { status, user, googleConnected },
      machine,
      notes: { status: vaultStatus, paths: entries.filter((e) => !e.dir).map((e) => e.path) },
      projects,
      bookmarks,
    }),
    [status, user, googleConnected, machine, vaultStatus, entries, projects, bookmarks],
  );
}

/** Groupes à afficher pour la saisie : Accueil quand elle est vide, sinon la recherche, complétée
 *  par les réponses asynchrones tant que la saisie n'a pas changé. */
export function usePaletteResults(query: string, section: SectionId): ResultGroup[] {
  const ctx = usePaletteContext();
  const history = usePaletteHistory((s) => s.entries);
  const searching = query.trim() !== "";

  const base = useMemo(() => {
    if (searching) return search(query, PROVIDERS, ctx, history, Date.now());
    return { groups: section === "home" ? homeGroups(PROVIDERS, ctx, history) : [], pending: [] };
  }, [query, searching, section, ctx, history]);

  const [late, setLate] = useState<{ base: typeof base; groups: ResultGroup[] }>({ base, groups: [] });
  useEffect(() => {
    let current = true;
    for (const p of base.pending) {
      void p.then((group) => {
        if (!current) return;
        setLate((prev) => ({
          base,
          groups: [...(prev.base === base ? prev.groups : []).filter((g) => g.providerId !== group.providerId), group],
        }));
      });
    }
    return () => {
      current = false;
    };
  }, [base]);

  return useMemo(
    () => (late.base === base && late.groups.length > 0 ? orderGroups([...base.groups, ...late.groups], PROVIDERS) : base.groups),
    [base, late],
  );
}

/** Ligne sélectionnée : celle de `selectedId` si elle est encore affichée, sinon la première. */
export function currentItem(flat: ScoredItem[], selectedId: string | null): ScoredItem | undefined {
  return flat.find((i) => i.id === selectedId) ?? flat[0];
}

/** Sélection : première ligne à chaque saisie, puis elle suit son id quand des résultats arrivent. */
export function usePaletteSelection(groups: ResultGroup[], query: string): void {
  const flat = useMemo(() => flatten(groups), [groups]);
  useEffect(() => {
    usePalette.setState({ selectedId: null, secondary: null });
  }, [query]);
  useEffect(() => {
    const { selectedId, select } = usePalette.getState();
    if (!flat.some((i) => i.id === selectedId)) select(flat[0]?.id ?? null);
  }, [flat, query]);
}

/** Touches de la palette, posées sur la barre de saisie. Échap n'est gardé que pour fermer les
 *  actions secondaires : le reste (vider, masquer) reste au shell. */
export function usePaletteKeys(groups: ResultGroup[]): (e: KeyboardEvent<HTMLInputElement>) => void {
  const flat = useMemo(() => flatten(groups), [groups]);
  return (e) => {
    const state = usePalette.getState();
    const item = currentItem(flat, state.selectedId);
    const index = item ? flat.indexOf(item) : -1;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        if (state.secondary !== null && item?.secondary) state.moveSecondary(delta, item.secondary.length);
        else if (flat.length > 0) state.select(flat[(index + delta + flat.length) % flat.length].id);
        break;
      }
      case "Enter": {
        e.preventDefault();
        if (!item) return;
        const action = state.secondary !== null ? item.secondary?.[state.secondary] : item.primary;
        if (action) void executeItem(item, action);
        break;
      }
      case "Tab":
        e.preventDefault();
        if (state.secondary !== null) state.closeSecondary();
        else if (item?.secondary?.length) state.openSecondary();
        break;
      case "Escape":
        if (state.secondary !== null) {
          e.preventDefault();
          e.stopPropagation();
          state.closeSecondary();
        }
        break;
    }
  };
}
