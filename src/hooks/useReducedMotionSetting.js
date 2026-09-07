import { useCallback, useEffect, useState } from 'react';

/**
 * Whether this device should skip the animations.
 *
 * There are 294 animated elements in the app. On the clinic's own machine that
 * is free; on a three-year-old tablet reaching the app over wifi it is most of
 * why scrolling stutters — every card fades and slides on mount, and the
 * browser is compositing all of it on a weaker GPU.
 *
 * The choice is per device and lives in that device's own browser, because it
 * is a property of the hardware, not of the clinic: the desktop keeps its
 * animations while the old tablet turns them off. `localStorage` can throw
 * outright in a private window, so every read and write is guarded and the
 * answer falls back to the system preference.
 */

const KEY = 'dentcare.reduceMotion';

function readStored() {
  try {
    const value = window.localStorage.getItem(KEY);
    if (value === 'on') return true;
    if (value === 'off') return false;
  } catch {
    // Storage unavailable — fall through to the system preference.
  }
  return null;
}

function systemPrefers() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function useReducedMotionSetting() {
  const [choice, setChoice] = useState(readStored);
  const [system, setSystem] = useState(systemPrefers);

  // Someone turning it on in the operating system should be obeyed without a
  // reload, and without overriding a deliberate choice made here.
  useEffect(() => {
    let media;
    try {
      media = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return undefined;
    }
    const onChange = (event) => setSystem(event.matches);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  const setReduced = useCallback((value) => {
    setChoice(value);
    try {
      if (value === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, value ? 'on' : 'off');
    } catch {
      // Nothing more to do; the setting simply will not survive a reload.
    }
  }, []);

  return {
    // An explicit choice wins; otherwise follow the device.
    reduced: choice === null ? system : choice,
    isExplicit: choice !== null,
    followingSystem: choice === null && system,
    setReduced,
  };
}

export default useReducedMotionSetting;
