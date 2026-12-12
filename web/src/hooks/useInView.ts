/**
 * Sentinel-based auto-load (IntersectionObserver). When the API is missing
 * (old browsers / jsdom) the hook does nothing and callers fall back to the
 * always-rendered 「加载更多」 button.
 */
import { useEffect, useRef, useState, type RefCallback } from 'react';

export function useInView<T extends Element>(enabled: boolean, onEnter: () => void): RefCallback<T> {
  const callbackRef = useRef(onEnter);
  useEffect(() => {
    callbackRef.current = onEnter;
  });

  const [node, setNode] = useState<T | null>(null);

  useEffect(() => {
    if (!enabled || node === null) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) callbackRef.current();
        }
      },
      { rootMargin: '160px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, node]);

  return setNode;
}
