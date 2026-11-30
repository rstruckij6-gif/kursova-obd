import { useEffect, useRef } from "react";
import { assetPath, drawTerrain, useInView } from "../lib";

export interface CoverProps {
  seed: number;
  photo?: string | null;
  alt?: string | null;
  sizes?: string;
  eager?: boolean;
  className?: string;
}
function Terrain({ seed }: { seed: number }) {
  const [box, visible] = useInView<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current, parent = box.current;
    if (!visible || !element || !parent) return;
    const draw = () => {
      const { width, height } = parent.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio, 2);
      if (!width || !height) return;
      element.width = width * ratio;
      element.height = height * ratio;
      const context = element.getContext("2d");
      if (!context) return;
      context.scale(ratio, ratio);
      drawTerrain(context, { width, height, seed });
    };
    const observer = new ResizeObserver(draw);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [visible, seed, box]);
  return <div ref={box} className="cover-terrain"><canvas ref={canvas} /></div>;
}
export const photoSet = (key: string) => [480, 960, 1600].map((width) => `${assetPath(`/media/${key}-${width}.webp`)} ${width}w`).join(", ");
export function Cover({ seed, photo, alt, sizes = "(max-width: 620px) 100vw, (max-width: 1000px) 50vw, 33vw", eager, className = "" }: CoverProps) {
  return (
    <div className={`cover ${className}`} aria-hidden={photo && alt ? undefined : true}>
      {photo ? <img src={assetPath(`/media/${photo}-960.webp`)} srcSet={photoSet(photo)} sizes={sizes} alt={alt ?? ""} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" /> : <Terrain seed={seed} />}
    </div>
  );
}
