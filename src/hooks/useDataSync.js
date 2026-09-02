import { useEffect, useRef } from 'react';

export function useDataSync(callback) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const handler = () => callbackRef.current();
    window.addEventListener('db-changed', handler);
    return () => window.removeEventListener('db-changed', handler);
  }, []);
}
