import { renderHook, act, waitFor } from '@testing-library/react';
import { usePatientTags, loadPatientTags } from '../usePatientTags';

/**
 * Tags are clinic-wide data now, so these tests drive the database rather than
 * localStorage. The one localStorage test that remains is the migration: the
 * tags a desk machine already had must survive the move and become visible
 * everywhere, not vanish.
 */

// Stands in for the settings table. In a browser on the LAN the very same
// calls are forwarded to /api/db/getSetting and /api/db/setSetting.
let store: Record<string, string>;
const getSetting = jest.fn(async (key: string) => store[key] ?? null);
const setSetting = jest.fn(async (key: string, value: string) => {
  store[key] = value;
});

beforeEach(() => {
  localStorage.clear();
  store = {};
  getSetting.mockClear();
  setSetting.mockClear();
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    database: { getSetting, setSetting },
  };
});

const settled = async (result: { current: { loading: boolean } }) =>
  waitFor(() => expect(result.current.loading).toBe(false));

describe('usePatientTags', () => {
  it('starts empty when the clinic has no tags', async () => {
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    expect(result.current.tags).toEqual([]);
  });

  it('loads the tags stored for the clinic', async () => {
    store.patient_tags = JSON.stringify(['Custom1', 'Custom2']);

    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    expect(result.current.tags).toEqual(['Custom1', 'Custom2']);
  });

  it('reads the same list regardless of which device asks', async () => {
    store.patient_tags = JSON.stringify(['Diabetic']);

    // No localStorage at all, which is what a browser on another machine looks
    // like the first time it opens the app.
    expect(await loadPatientTags()).toEqual(['Diabetic']);
  });

  it('adds a tag and saves it for the whole clinic', async () => {
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    act(() => result.current.setNewTag('MyTag'));
    await act(async () => {
      await expect(result.current.addTag()).resolves.toBe(true);
    });

    expect(result.current.tags).toContain('MyTag');
    expect(result.current.newTag).toBe('');
    expect(setSetting).toHaveBeenCalledWith('patient_tags', JSON.stringify(['MyTag']));
  });

  it('does not add a duplicate tag', async () => {
    store.patient_tags = JSON.stringify(['DuplicateTag']);
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    act(() => result.current.setNewTag('DuplicateTag'));
    await act(async () => {
      await expect(result.current.addTag()).resolves.toBe(false);
    });

    expect(result.current.tags).toEqual(['DuplicateTag']);
  });

  it('deletes a tag for the whole clinic', async () => {
    store.patient_tags = JSON.stringify(['Tag1', 'Tag2', 'Tag3']);
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    await act(async () => {
      await result.current.deleteTag('Tag2');
    });

    expect(result.current.tags).toEqual(['Tag1', 'Tag3']);
    expect(store.patient_tags).toBe(JSON.stringify(['Tag1', 'Tag3']));
  });

  it('trims whitespace from new tags', async () => {
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    act(() => result.current.setNewTag('  Trimmed Tag  '));
    await act(async () => {
      await result.current.addTag();
    });

    expect(result.current.tags).toContain('Trimmed Tag');
  });

  it('does not add empty tags', async () => {
    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    act(() => result.current.setNewTag('   '));
    await act(async () => {
      await expect(result.current.addTag()).resolves.toBe(false);
    });

    expect(result.current.tags).toEqual([]);
  });

  it('puts the list back if the save is refused', async () => {
    store.patient_tags = JSON.stringify(['Kept']);
    setSetting.mockRejectedValueOnce(new Error('Permission denied: manage_settings'));

    const { result } = renderHook(() => usePatientTags());
    await settled(result);

    act(() => result.current.setNewTag('Rejected'));
    await act(async () => {
      await expect(result.current.addTag()).rejects.toThrow('Permission denied');
    });

    expect(result.current.tags).toEqual(['Kept']);
  });

  describe('migration off this-machine-only storage', () => {
    it('lifts tags left in localStorage into the clinic settings', async () => {
      localStorage.setItem('customPatientTags', JSON.stringify(['Old1', 'Old2']));

      const { result } = renderHook(() => usePatientTags());
      await settled(result);

      expect(result.current.tags).toEqual(['Old1', 'Old2']);
      expect(setSetting).toHaveBeenCalledWith('patient_tags', JSON.stringify(['Old1', 'Old2']));
    });

    it('prefers what the clinic already has over leftovers on this machine', async () => {
      localStorage.setItem('customPatientTags', JSON.stringify(['Stale']));
      store.patient_tags = JSON.stringify(['Current']);

      const { result } = renderHook(() => usePatientTags());
      await settled(result);

      expect(result.current.tags).toEqual(['Current']);
      expect(setSetting).not.toHaveBeenCalled();
    });

    it('still shows the tags when the migration write is refused', async () => {
      localStorage.setItem('customPatientTags', JSON.stringify(['Old1']));
      setSetting.mockRejectedValueOnce(new Error('Permission denied'));

      const { result } = renderHook(() => usePatientTags());
      await settled(result);

      expect(result.current.tags).toEqual(['Old1']);
      // Not cleared, so the machine that had them keeps them if the write failed.
      expect(localStorage.getItem('customPatientTags')).toBe(JSON.stringify(['Old1']));
    });
  });
});
