import { AgendaView } from "../agenda/AgendaView";
import { NotesView } from "../notes/NotesView";
import { ProjectsView } from "../projects/ProjectsView";
import { SettingsView } from "../settings/SettingsView";
import { getSection, type SectionId } from "./sections";
import { BrowserView } from "../browser/BrowserView";

export function SectionView({ id }: { id: SectionId }) {
  if (id === "settings") return <SettingsView />;
  if (id === "notes") return <NotesView />;
  if (id === "agenda") return <AgendaView />;
  if (id === "projects") return <ProjectsView />;
  if (id === "browser") return <BrowserView />;
  const section = getSection(id);
  return (
    <section className="flex flex-1 flex-col gap-1 overflow-auto p-6">
      <h1 className="text-lg font-semibold" style={{ color: section.color }}>
        {section.label}
      </h1>
      <p className="text-sm text-q-text-2">Bientôt disponible</p>
    </section>
  );
}
