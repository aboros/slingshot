import { useEffect, useState, type RefObject } from "react";

/** Width of an element and whether its content scrolls sideways. */
export function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, overflowing: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const overflowing = el.scrollWidth > el.clientWidth + 1;
      setSize((s) =>
        s.width === width && s.overflowing === overflowing
          ? s
          : { width, overflowing },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
