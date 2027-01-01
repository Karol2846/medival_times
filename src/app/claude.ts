import { RETRY_DELAY, type Remote } from "./sync";
import type { SaveFile } from "./types";

// Tylko te kawałki API artifactów, z których gra korzysta.
interface Snapshot {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface Doc {
  get(): Promise<Snapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  onSnapshot(next: (snapshot: Snapshot) => void, error: (e: unknown) => void): () => void;
}
interface Capabilities {
  db: { doc(path: string): Doc };
  user: { id(): Promise<string | null> };
  downloads: { save(request: { filename: string; data: string }): Promise<unknown> };
}
export interface Platform {
  use<K extends keyof Capabilities>(name: K): Promise<Capabilities[K] | null>;
}

/** null: strona działa poza Claude, np. przez `npm run dev`. */
export const getPlatform = (): Platform | null => (window as { claude?: Platform }).claude ?? null;

/**
 * Zapis gracza w jego prywatnej części bazy. Brak sieci i brak dostępu wyglądają tu tak samo (null),
 * więc oba są błędem połączenia: uznanie ich za grę lokalną założyłoby drugą grę obok istniejącej.
 */
export async function connectRemote(platform: Platform): Promise<Remote> {
  const [db, user] = await Promise.all([platform.use("db"), platform.use("user")]);
  const id = await user?.id();
  if (!db || !id) throw new Error("unavailable");
  const doc = db.doc(`data/users/${id}/save`);
  const textOf = (snapshot: Snapshot): string | null => {
    const text = snapshot.data()?.text;
    return typeof text === "string" ? text : null;
  };
  return {
    async read() {
      const snapshot = await doc.get();
      // Kopia z przeglądarki ani nasz niepotwierdzony zapis nie mówią, co naprawdę jest w sieci.
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) throw new Error("unconfirmed");
      return textOf(snapshot);
    },
    write: (text) => doc.set({ text }),
    onChange(listener) {
      // Po błędzie nasłuchiwanie jest martwe. Nowe zaczyna od bieżącego zapisu, więc samo nadrabia przerwę.
      const listen = () => {
        let failed = false;
        let stop: (() => void) | undefined;
        const fail = () => {
          if (failed) return;
          failed = true;
          setTimeout(listen, RETRY_DELAY);
          stop?.();
        };
        try {
          stop = doc.onSnapshot(
            ({ metadata }) => !failed && !metadata.fromCache && !metadata.hasPendingWrites && listener(),
            fail,
          );
          // Błąd mógł przyjść, zanim było co wypisać.
          if (failed) stop();
        } catch {
          fail();
        }
      };
      listen();
    },
  };
}

export async function connectDownloads(platform: Platform): Promise<SaveFile | null> {
  const downloads = await platform.use("downloads");
  if (!downloads) return null;
  return async (filename, text) => {
    try {
      await downloads.save({ filename, data: text });
      return "saved";
    } catch (error) {
      return (error as { code?: string }).code === "declined" ? "declined" : "failed";
    }
  };
}
