import { useEffect, useState } from 'react';

const minutesLeft = (until: number | null): number =>
  until === null ? 0 : Math.max(0, Math.ceil((until - Date.now()) / 60_000));

// Minutes left until `until` (ms), rounded up; 0 once it has passed. In minutes
// so that a message read aloud by a screen reader does not repeat every second.
export function useWait(until: number | null): number {
  const [minutes, setMinutes] = useState(() => minutesLeft(until));

  useEffect(() => {
    setMinutes(minutesLeft(until));
    if (until === null) return;
    const timer = window.setInterval(() => {
      const left = minutesLeft(until);
      setMinutes(left);
      if (left === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  return minutes;
}
