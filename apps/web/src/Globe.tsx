import { useEffect, useRef } from "react";

interface Props {
  /** Chips that orbit the globe on a tilted ring. */
  labels?: string[];
  /** Number of surface particles. */
  points?: number;
  /** Follow the pointer for a subtle tilt. */
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
}

interface P { x: number; y: number; z: number; r: number; hue: number }

/**
 * A rotating particle globe with glowing nodes and an orbiting ring of
 * labelled chips, drawn on a 2D canvas.
 */
export default function Globe({ labels = [], points = 1100, interactive = true, className, ariaLabel }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Fibonacci sphere for even coverage, plus a few denser "cities".
    const pts: P[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < points; i++) {
      const y = 1 - (i / (points - 1)) * 2;
      const rad = Math.sqrt(1 - y * y);
      const th = golden * i;
      pts.push({ x: Math.cos(th) * rad, y, z: Math.sin(th) * rad, r: Math.random() < 0.06 ? 1.8 : 0.6 + Math.random() * 0.9, hue: Math.random() });
    }
    const nodes: P[] = Array.from({ length: 22 }, () => {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rad = Math.sqrt(1 - u * u);
      return { x: Math.cos(th) * rad, y: u, z: Math.sin(th) * rad, r: 3 + Math.random() * 5, hue: Math.random() };
    });

    // Pre-rendered glow sprite.
    const glow = document.createElement("canvas");
    glow.width = glow.height = 64;
    const g = glow.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(236,255,200,1)");
    grd.addColorStop(0.25, "rgba(198,240,122,0.75)");
    grd.addColorStop(1, "rgba(198,240,122,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);

    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let px = 0, py = 0, tx = 0, ty = 0;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    if (interactive) addEventListener("pointermove", onMove);

    let raf = 0, last = performance.now(), t = 4;
    const ringTilt = -0.22;

    const project = (p: P, ry: number, rx: number, R: number, cx: number, cy: number) => {
      const cosy = Math.cos(ry), siny = Math.sin(ry), cosx = Math.cos(rx), sinx = Math.sin(rx);
      const x1 = p.x * cosy + p.z * siny;
      const z1 = -p.x * siny + p.z * cosy;
      const y2 = p.y * cosx - z1 * sinx;
      const z2 = p.y * sinx + z1 * cosx;
      const f = 3.2, s = f / (f - z2);
      return { sx: cx + x1 * R * s, sy: cy + y2 * R * s, z: z2, s };
    };

    const chip = (text: string, x: number, y: number, a: number, scale: number) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.rotate(ringTilt * 0.9);
      ctx.scale(scale, scale);
      ctx.font = "italic 500 13px 'Instrument Serif', Georgia, serif";
      const tw = ctx.measureText(text).width + 22;
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -13, tw, 26, 13);
      ctx.fillStyle = "rgba(12,16,11,0.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(226,240,210,0.5)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#EEF3E6";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 1);
      ctx.restore();
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!reduce) t += dt;
      px += (tx - px) * 0.04; py += (ty - py) * 0.04;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2, cy = h / 2;
      const R = Math.min(w, h) * 0.3;
      const ry = t * 0.12 + px * 0.5;
      const rx = 0.32 + py * 0.25;

      // Orbit ring geometry.
      const Rx = Math.min(R * 1.75, w / 2 - 48), Ry = R * 0.42;
      const ringPoint = (a: number) => {
        const ex = Math.cos(a) * Rx, ey = Math.sin(a) * Ry;
        return { x: cx + ex * Math.cos(ringTilt) - ey * Math.sin(ringTilt), y: cy + ex * Math.sin(ringTilt) + ey * Math.cos(ringTilt), front: Math.sin(a) > 0 };
      };
      const drawRing = (front: boolean) => {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= 160; i++) {
          const a = (i / 160) * Math.PI * 2;
          const p = ringPoint(a);
          if (p.front !== front) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = front ? "rgba(226,240,210,0.45)" : "rgba(226,240,210,0.14)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      };
      const chips = labels.map((text, i) => {
        const a = t * 0.18 + (i / Math.max(1, labels.length)) * Math.PI * 2;
        return { text, ...ringPoint(a), depth: Math.sin(a) };
      });

      // Back of ring + back chips.
      drawRing(false);
      chips.filter((c) => !c.front).forEach((c) => chip(c.text, c.x, c.y, 0.35 + 0.25 * (1 + c.depth), 0.86));

      // Glassy sphere body.
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.05);
      body.addColorStop(0, "rgba(120,150,110,0.32)");
      body.addColorStop(0.55, "rgba(30,44,30,0.55)");
      body.addColorStop(1, "rgba(8,12,8,0.15)");
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2);
      ctx.fillStyle = body;
      ctx.fill();
      const halo = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.6);
      halo.addColorStop(0, "rgba(198,240,122,0.10)");
      halo.addColorStop(1, "rgba(198,240,122,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(cx - R * 1.7, cy - R * 1.7, R * 3.4, R * 3.4);

      // Particles, back to front.
      const proj = pts.map((p) => ({ p, ...project(p, ry, rx, R, cx, cy) })).sort((a, b) => a.z - b.z);
      for (const q of proj) {
        const depth = (q.z + 1) / 2;
        const tw = 0.75 + 0.25 * Math.sin(t * 2 + q.p.hue * 20);
        ctx.globalAlpha = (0.12 + depth * 0.85) * tw;
        ctx.fillStyle = q.p.hue > 0.8 ? "#C6F07A" : q.p.hue > 0.7 ? "#9EE7FF" : "#EEF5E4";
        ctx.beginPath();
        ctx.arc(q.sx, q.sy, q.p.r * q.s * (0.6 + depth * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing nodes.
      for (const n of nodes) {
        const q = project(n, ry, rx, R, cx, cy);
        const depth = (q.z + 1) / 2;
        const pulse = 0.7 + 0.3 * Math.sin(t * 1.6 + n.hue * 12);
        const size = n.r * 4 * q.s * pulse * (0.5 + depth * 0.6);
        ctx.globalAlpha = 0.15 + depth * 0.8;
        ctx.drawImage(glow, q.sx - size / 2, q.sy - size / 2, size, size);
      }
      ctx.globalAlpha = 1;

      // Rim light.
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(226,240,210,0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Front of ring + front chips.
      drawRing(true);
      chips.filter((c) => c.front).forEach((c) => chip(c.text, c.x, c.y, 0.75 + 0.25 * c.depth, 1));

      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (interactive) removeEventListener("pointermove", onMove);
    };
  }, [labels.join("|"), points, interactive]);

  return <canvas ref={ref} className={className ?? "globe"} role="img" aria-label={ariaLabel ?? "A rotating globe of tokens"} />;
}
