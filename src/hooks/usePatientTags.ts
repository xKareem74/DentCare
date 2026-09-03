import { useState, useCallback } from 'react';

interface UsePatientTagsReturn {
  tags: string[];
  newTag: string;
  setNewTag: (value: string) => void;
  addTag: () => boolean;
  deleteTag: (tag: string) => void;
}

export function usePatientTags(): UsePatientTagsReturn {
  const [tags, setTags] = useState<string[]>(() => {
    return JSON.parse(localStorage.getItem('customPatientTags') || '[]');
  });
  const [newTag, setNewTag] = useState('');

  const addTag = useCallback((): boolean => {
    const tag = newTag.trim();
    if (tag && !tags.includes(tag)) {
      const updatedTags = [...tags, tag];
      setTags(updatedTags);
      localStorage.setItem('customPatientTags', JSON.stringify(updatedTags));
      setNewTag('');
      return true;
    }
    return false;
  }, [newTag, tags]);

  const deleteTag = useCallback(
    (tagToDelete: string): void => {
      const updatedTags = tags.filter((tag) => tag !== tagToDelete);
      setTags(updatedTags);
      localStorage.setItem('customPatientTags', JSON.stringify(updatedTags));
    },
    [tags]
  );

  return {
    tags,
    newTag,
    setNewTag,
    addTag,
    deleteTag,
  };
}

export default usePatientTags;
