import { useEffect, useState } from "react";

export function useCurrentTime(): number {
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      setCurrentTime(Date.now());
      intervalId = window.setInterval(
        () => setCurrentTime(Date.now()),
        60_000
      );
    }, 0);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  return currentTime;
}
