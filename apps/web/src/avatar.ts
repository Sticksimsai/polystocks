/** Initials and a stable colour for a person's avatar. */
const HUES: Record<string, number> = { elon: 212 };

export function initials(name: string): string {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

export function avatarStyle(id: string): { background: string } {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { background: `hsl(${HUES[id] ?? h} 28% 30%)` };
}
