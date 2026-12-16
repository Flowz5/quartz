import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { getFirebase } from "../account/firebase";
import { parseBookmark, type Bookmark } from "./bookmarks";

function bookmarks(uid: string) {
  const fb = getFirebase();
  if (!fb) throw new Error("Comptes non configurés sur cette installation");
  return collection(fb.db, "users", uid, "bookmarks");
}

/** Suit les favoris (cache local d'abord, hors ligne compris). Documents invalides ignorés. */
export function subscribeBookmarks(uid: string, cb: (list: Bookmark[]) => void): () => void {
  return onSnapshot(
    bookmarks(uid),
    (snap) => cb(snap.docs.flatMap((d) => parseBookmark(d.id, d.data()) ?? [])),
    (e) => console.error("Favoris illisibles :", e),
  );
}

/** Crée le favori et rend son identifiant tout de suite (généré localement) : l'écriture
 *  part sans être attendue, pour ne pas bloquer hors ligne. */
export function newBookmark(uid: string, data: { title: string; url: string }): string {
  const ref = doc(bookmarks(uid));
  setDoc(ref, { ...data, createdAt: serverTimestamp() }).catch((e: unknown) =>
    console.error("Favori non enregistré :", e),
  );
  return ref.id;
}

export const renameBookmark = (uid: string, id: string, title: string) =>
  updateDoc(doc(bookmarks(uid), id), { title });

export const deleteBookmark = (uid: string, id: string) => deleteDoc(doc(bookmarks(uid), id));
