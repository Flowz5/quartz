import { create } from "zustand";
import { findBookmark, sortBookmarks, type Bookmark } from "./bookmarks";
import * as fs from "./bookmarks-firestore";

interface BookmarksState {
  /** Compte dont les favoris sont suivis ; null sans compte. */
  uid: string | null;
  /** Triés : dernier ajouté en premier. */
  bookmarks: Bookmark[];
  resetFor(uid: string | null): void;
  /** Ajoute (ou retrouve) le favori de cette adresse ; null sans compte. */
  add(url: string, title: string): string | null;
  rename(id: string, title: string): void;
  remove(id: string): void;
}

let unsubscribe: (() => void) | null = null;
const log = (what: string) => (e: unknown) => console.error(`Favori ${what} :`, e);

export const useBookmarks = create<BookmarksState>((set, get) => ({
  uid: null,
  bookmarks: [],

  resetFor(uid) {
    unsubscribe?.();
    unsubscribe = null;
    set({ uid, bookmarks: [] });
    if (!uid) return;
    unsubscribe = fs.subscribeBookmarks(uid, (list) => set({ bookmarks: sortBookmarks(list) }));
  },

  add(url, title) {
    const { uid, bookmarks } = get();
    if (!uid) return null;
    const existing = findBookmark(bookmarks, url);
    if (existing) return existing.id;
    const id = fs.newBookmark(uid, { title, url });
    set({ bookmarks: sortBookmarks([...bookmarks, { id, title, url, createdAt: 0 }]) });
    return id;
  },

  rename(id, title) {
    const { uid } = get();
    const clean = title.trim();
    if (!uid || !clean) return;
    void fs.renameBookmark(uid, id, clean).catch(log("non renommé"));
  },

  remove(id) {
    const { uid } = get();
    if (!uid) return;
    set((s) => ({ bookmarks: s.bookmarks.filter((b) => b.id !== id) }));
    void fs.deleteBookmark(uid, id).catch(log("non retiré"));
  },
}));
