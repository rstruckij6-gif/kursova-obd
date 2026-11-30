import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { reducedMotion } from "./navigation";

export function useInView<T extends Element>(margin = "200px"): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: margin });
    observer.observe(element);
    return () => observer.disconnect();
  }, [margin]);
  return [ref, visible];
}
export function useSceneProgress<T extends HTMLElement>(update: (progress: number) => void) {
  const ref = useRef<T>(null);
  const callback = useRef(update);
  useEffect(() => { callback.current = update; });
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const element = ref.current;
      if (!element) return;
      const rect = element.getBoundingClientRect(), distance = rect.height - window.innerHeight;
      callback.current(distance > 0 ? Math.min(1, Math.max(0, -rect.top / distance)) : 0);
    };
    const schedule = () => { frame ||= requestAnimationFrame(measure); };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return ref;
}
export function useMagnet<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || reducedMotion() || !window.matchMedia("(hover: hover)").matches) return;
    const move = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      element.style.translate = `${(event.clientX - rect.left - rect.width / 2) * 0.22}px ${(event.clientY - rect.top - rect.height / 2) * 0.3}px`;
    };
    const leave = () => { element.style.translate = "0 0"; };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    return () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
    };
  }, []);
  return ref;
}
