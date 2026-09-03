import { renderHook, act } from '@testing-library/react';
import { usePatientTags } from '../usePatientTags';

describe('usePatientTags', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should initialize with empty tags', () => {
    const { result } = renderHook(() => usePatientTags());

    expect(result.current.tags).toEqual([]);
  });

  it('should load tags from localStorage', () => {
    localStorage.setItem('customPatientTags', JSON.stringify(['Custom1', 'Custom2']));

    const { result } = renderHook(() => usePatientTags());

    expect(result.current.tags).toEqual(['Custom1', 'Custom2']);
  });

  it('should add a new tag', () => {
    const { result } = renderHook(() => usePatientTags());

    act(() => {
      result.current.setNewTag('MyTag');
    });

    act(() => {
      const success = result.current.addTag();
      expect(success).toBe(true);
    });

    expect(result.current.tags).toContain('MyTag');
    expect(result.current.newTag).toBe('');
    expect(localStorage.getItem('customPatientTags')).toContain('MyTag');
  });

  it('should not add duplicate tag', () => {
    const { result } = renderHook(() => usePatientTags());

    act(() => {
      result.current.setNewTag('DuplicateTag');
    });
    act(() => {
      result.current.addTag();
    });

    act(() => {
      result.current.setNewTag('DuplicateTag');
    });
    act(() => {
      const success = result.current.addTag();
      expect(success).toBe(false);
    });

    expect(result.current.tags.filter((t) => t === 'DuplicateTag').length).toBe(1);
  });

  it('should delete a tag', () => {
    localStorage.setItem('customPatientTags', JSON.stringify(['Tag1', 'Tag2', 'Tag3']));

    const { result } = renderHook(() => usePatientTags());

    act(() => {
      result.current.deleteTag('Tag2');
    });

    expect(result.current.tags).toEqual(['Tag1', 'Tag3']);
    expect(JSON.parse(localStorage.getItem('customPatientTags') || '[]')).toEqual(['Tag1', 'Tag3']);
  });

  it('should trim whitespace from new tags', () => {
    const { result } = renderHook(() => usePatientTags());

    act(() => {
      result.current.setNewTag('  Trimmed Tag  ');
    });

    act(() => {
      result.current.addTag();
    });

    expect(result.current.tags).toContain('Trimmed Tag');
  });

  it('should not add empty tags', () => {
    const { result } = renderHook(() => usePatientTags());

    act(() => {
      result.current.setNewTag('   ');
    });

    act(() => {
      const success = result.current.addTag();
      expect(success).toBe(false);
    });

    expect(result.current.tags).toEqual([]);
  });
});
