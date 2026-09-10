import { useState, useCallback, useEffect } from 'react';

/**
 * The clinic's list of patient tags.
 *
 * These used to live in `localStorage` under `customPatientTags`. localStorage
 * belongs to one browser profile on one machine, so the tags existed only on
 * whichever computer created them: the desk machine showed them and every
 * other device on the network - which reaches the app over the LAN server in
 * a browser, with its own empty store - showed none. The tags were on the
 * patient records the whole time; there was simply nothing to render them
 * against.
 *
 * They are clinic-wide data, so they live in the database like everything else
 * and travel over both transports.
 *
 * Anything already in localStorage is lifted into the database the first time
 * this runs, so the tags on the desk machine are not lost - they become
 * visible everywhere instead.
 */

const SETTING_KEY = 'patient_tags';
const LEGACY_KEY = 'customPatientTags';

const readLegacy = (): string[] => {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
};

const parseTags = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.filter((t): t is string => typeof t === 'string');
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
    } catch {
      return [];
    }
  }
  return [];
};

// Reached the same way the other settings are, which is also how it crosses
// the LAN: in a browser `window.electronAPI.database` is a proxy that forwards
// every call to /api/db/<method> on the server.
interface SettingsApi {
  getSetting?: (key: string) => Promise<unknown>;
  setSetting?: (key: string, value: string) => Promise<unknown>;
}

const db = (): SettingsApi | undefined =>
  (window as unknown as { electronAPI?: { database?: SettingsApi } }).electronAPI?.database;

/** Read the clinic's tags, migrating any left behind in localStorage. */
export async function loadPatientTags(): Promise<string[]> {
  const get = db()?.getSetting;
  const stored = parseTags(get ? await get(SETTING_KEY) : null);
  if (stored.length > 0) return stored;

  const legacy = readLegacy();
  if (legacy.length > 0) {
    try {
      await db()?.setSetting?.(SETTING_KEY, JSON.stringify(legacy));
      // Kept, not deleted: if the write failed because this user cannot manage
      // settings, the tags are still on the machine that had them.
    } catch {
      /* fall through - the tags are still returned below */
    }
    return legacy;
  }
  return [];
}

interface UsePatientTagsReturn {
  tags: string[];
  loading: boolean;
  newTag: string;
  setNewTag: (value: string) => void;
  addTag: () => Promise<boolean>;
  deleteTag: (tag: string) => Promise<void>;
  reload: () => Promise<void>;
}

export function usePatientTags(): UsePatientTagsReturn {
  const [tags, setTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTag, setNewTag] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setTags(await loadPatientTags());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await loadPatientTags();
      if (!cancelled) {
        setTags(loaded);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(
    async (next: string[]) => {
      // Shown first so the list does not lag the click, then written. A failed
      // write is put back rather than left looking saved.
      const previous = tags;
      setTags(next);
      try {
        await db()?.setSetting?.(SETTING_KEY, JSON.stringify(next));
      } catch (e) {
        setTags(previous);
        throw e;
      }
    },
    [tags]
  );

  const addTag = useCallback(async (): Promise<boolean> => {
    const tag = newTag.trim();
    if (!tag || tags.includes(tag)) return false;
    await persist([...tags, tag]);
    setNewTag('');
    return true;
  }, [newTag, tags, persist]);

  const deleteTag = useCallback(
    async (tagToDelete: string): Promise<void> => {
      await persist(tags.filter((tag) => tag !== tagToDelete));
    },
    [tags, persist]
  );

  return { tags, loading, newTag, setNewTag, addTag, deleteTag, reload };
}

export default usePatientTags;
