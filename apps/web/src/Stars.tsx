import { useEffect, useRef } from "react";

/** Fixed background of slowly twinkling, drifting stars. */
export default function Stars() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1;
    const stars = Array.from({ length: 170 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.1 + 0.2, p: Math.random() * Math.PI * 2, v: 0.002 + Math.random() * 0.006,
    }));
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = innerWidth; h = innerHeight;
      c.width = w * dpr; c.height = h * dpr;
    };
    resize();
    addEventListener("resize", resize);
    let raf = 0, t = 0;
    const draw = () => {
      t += 0.016;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        if (!reduce) { s.y -= s.v / 60; if (s.y < 0) s.y = 1; }
        ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.3 + s.p));
        ctx.fillStyle = "#E8F2DA";
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} className="stars" aria-hidden="true" />;
}
