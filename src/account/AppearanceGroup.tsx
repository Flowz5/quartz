import { Check } from "lucide-react";
import { Group, Row } from "../settings/ui";
import { ACCENTS, updateAccountSettings, type AccentId } from "./account-settings";
import { useAuth } from "./auth-store";

export function AppearanceGroup() {
  const user = useAuth((s) => s.user);
  const accent = useAuth((s) => s.settings.accent);

  return (
    <Group id="apparence" title="Apparence">
      {user ? (
        <Row label="Couleur d'accent" hint="Synchronisée avec votre compte">
          <div role="radiogroup" aria-label="Couleur d'accent" className="flex items-center gap-2">
            {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === accent}
                aria-label={ACCENTS[id].label}
                title={ACCENTS[id].label}
                onClick={() =>
                  updateAccountSettings(user.uid, { accent: id }).catch((e: unknown) =>
                    console.error("Couleur d'accent non enregistrée :", e),
                  )
                }
                className={`flex size-6 items-center justify-center rounded-full border transition-transform hover:scale-110 ${id === accent ? "border-q-text" : "border-q-border"}`}
                style={{ backgroundColor: ACCENTS[id].hex }}
              >
                {id === accent && <Check size={12} strokeWidth={2.5} className="text-q-bg" />}
              </button>
            ))}
          </div>
        </Row>
      ) : (
        <p className="py-3 text-sm text-q-text-2">Connectez-vous pour synchroniser l'apparence</p>
      )}
    </Group>
  );
}
