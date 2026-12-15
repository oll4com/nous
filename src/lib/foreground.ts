import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** True while the app is in front: every poll, stream and heartbeat stops behind it (13/11: 0.3.0 drained the phone's battery in the background). */
export function useForeground(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => { const sub = AppState.addEventListener('change', (next) => setActive(next === 'active')); return () => sub.remove(); }, []);
  return active;
}

/** Reads now and every `ms` while the screen is focused and the app in front; back in front it reads at once. */
export function useForegroundPoll(load: () => unknown, ms: number) {
  const active = useForeground();
  useFocusEffect(useCallback(() => {
    if (!active) return;
    void load();
    const timer = setInterval(() => void load(), ms);
    return () => clearInterval(timer);
  }, [active, load, ms]));
}
