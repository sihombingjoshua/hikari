import type { Note } from "./types";
import { extractWikiLinks } from "./markdown";

interface GNode {
  id: string;
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface GEdge {
  a: GNode;
  b: GNode;
}

/**
 * Graph view sederhana: node = catatan, edge = [[wikilink]].
 * Mengembalikan fungsi cleanup.
 */
export function createGraph(
  canvas: HTMLCanvasElement,
  notes: Note[],
  onOpen: (id: string) => void,
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const nodes: GNode[] = notes.map((n) => ({
    id: n.id,
    label: n.title || "Tanpa judul",
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 5,
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byTitle = new Map(notes.map((n) => [n.title.trim().toLowerCase(), n.id]));

  const edges: GEdge[] = [];
  const seen = new Set<string>();
  for (const note of notes) {
    const from = byId.get(note.id);
    if (!from) continue;
    for (const title of extractWikiLinks(note.content)) {
      const targetId = byTitle.get(title.trim().toLowerCase());
      if (!targetId || targetId === note.id) continue;
      const key = note.id < targetId ? `${note.id}|${targetId}` : `${targetId}|${note.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const to = byId.get(targetId);
      if (!to) continue;
      edges.push({ a: from, b: to });
      from.r += 0.7;
      to.r += 0.7;
    }
  }

  let width = 0;
  let height = 0;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  nodes.forEach((n, i) => {
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
    const radius = Math.min(width, height) * 0.3;
    n.x = width / 2 + Math.cos(angle) * radius;
    n.y = height / 2 + Math.sin(angle) * radius;
  });

  let dragging: GNode | null = null;
  let hovered: GNode | null = null;
  let moved = false;
  let downX = 0;
  let downY = 0;

  const pointerPos = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const findNode = (x: number, y: number): GNode | null => {
    let best: GNode | null = null;
    let bestDist = 18;
    for (const n of nodes) {
      const dist = Math.hypot(n.x - x, n.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = n;
      }
    }
    return best;
  };

  const onDown = (e: PointerEvent) => {
    const p = pointerPos(e);
    dragging = findNode(p.x, p.y);
    moved = false;
    downX = p.x;
    downY = p.y;
    if (dragging) canvas.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    const p = pointerPos(e);
    hovered = findNode(p.x, p.y);
    canvas.style.cursor = hovered ? "pointer" : "default";
    if (!dragging) return;
    if (Math.hypot(p.x - downX, p.y - downY) > 4) moved = true;
    dragging.x = p.x;
    dragging.y = p.y;
    dragging.vx = 0;
    dragging.vy = 0;
  };

  const onUp = (e: PointerEvent) => {
    if (dragging && !moved) onOpen(dragging.id);
    dragging = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);

  const step = () => {
    const cx = width / 2;
    const cy = height / 2;

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const dist2 = Math.max(dx * dx + dy * dy, 40);
        const dist = Math.sqrt(dist2);
        const force = 900 / dist2;
        dx /= dist;
        dy /= dist;
        a.vx -= dx * force;
        a.vy -= dy * force;
        b.vx += dx * force;
        b.vy += dy * force;
      }
    }

    for (const edge of edges) {
      const dx = edge.b.x - edge.a.x;
      const dy = edge.b.y - edge.a.y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const force = (dist - 110) * 0.004;
      edge.a.vx += (dx / dist) * force;
      edge.a.vy += (dy / dist) * force;
      edge.b.vx -= (dx / dist) * force;
      edge.b.vy -= (dy / dist) * force;
    }

    for (const n of nodes) {
      n.vx += (cx - n.x) * 0.002;
      n.vy += (cy - n.y) * 0.002;
      n.vx *= 0.86;
      n.vy *= 0.86;
      if (n !== dragging) {
        n.x += n.vx;
        n.y += n.vy;
      }
      n.x = Math.max(n.r + 4, Math.min(width - n.r - 4, n.x));
      n.y = Math.max(n.r + 4, Math.min(height - n.r - 4, n.y));
    }
  };

  const draw = () => {
    ctx.clearRect(0, 0, width, height);

    if (nodes.length === 0) {
      ctx.fillStyle = "rgba(150, 155, 170, 0.8)";
      ctx.font = "14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Belum ada catatan untuk digambar.", width / 2, height / 2);
      return;
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(245, 185, 76, 0.22)";
    for (const edge of edges) {
      ctx.beginPath();
      ctx.moveTo(edge.a.x, edge.a.y);
      ctx.lineTo(edge.b.x, edge.b.y);
      ctx.stroke();
    }

    const styles = getComputedStyle(document.documentElement);
    const nodeColor = styles.getPropertyValue("--graph-node").trim() || "#f5b94c";
    const labelColor = styles.getPropertyValue("--graph-label").trim() || "#aeb4c2";

    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "center";

    for (const n of nodes) {
      const gradient = ctx.createRadialGradient(
        n.x - n.r * 0.3,
        n.y - n.r * 0.3,
        1,
        n.x,
        n.y,
        n.r,
      );
      gradient.addColorStop(0, "#ffe1a1");
      gradient.addColorStop(1, nodeColor);

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();

      if (hovered === n) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.fillStyle = labelColor;
      const label = n.label.length > 24 ? `${n.label.slice(0, 24)}…` : n.label;
      ctx.fillText(label, n.x, n.y + n.r + 15);
    }
  };

  let raf = 0;
  let running = true;
  const loop = () => {
    if (!running) return;
    step();
    draw();
    raf = requestAnimationFrame(loop);
  };
  loop();

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
  };
}
