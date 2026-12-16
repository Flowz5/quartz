import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, addDoc, updateDoc } from "firebase/firestore";
import { getFirebase } from "../account/firebase";
import { parseProject, type Project } from "./model";

function projects(uid: string) {
  const fb = getFirebase();
  if (!fb) throw new Error("Comptes non configurés sur cette installation");
  return collection(fb.db, "users", uid, "projects");
}

/** Suit la liste des projets (cache local d'abord, hors ligne compris). Documents invalides ignorés. */
export function subscribeProjects(uid: string, cb: (p: Project[]) => void): () => void {
  return onSnapshot(
    projects(uid),
    (snap) => cb(snap.docs.flatMap((d) => parseProject(d.id, d.data()) ?? [])),
    (e) => console.error("Projets illisibles :", e),
  );
}

export async function createProject(uid: string, data: Omit<Project, "id">): Promise<string> {
  const ref = await addDoc(projects(uid), { ...data, createdAt: serverTimestamp() });
  return ref.id;
}

export const renameProject = (uid: string, id: string, name: string) => updateDoc(doc(projects(uid), id), { name });

export const deleteProject = (uid: string, id: string) => deleteDoc(doc(projects(uid), id));
