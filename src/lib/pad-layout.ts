/**
 * Posição e tamanho de cada bloco do controle na tela. Cada bloco guarda um deslocamento em
 * relação à posição de fábrica (x em % da largura, y em % da altura da tela) e um tamanho
 * relativo, que se soma ao tamanho geral do controle (Configurações → Controles).
 */

export const PAD_GROUPS = ["triggersLeft", "triggersRight", "left", "center", "right"] as const;
export type PadGroupId = (typeof PAD_GROUPS)[number];

export type PadGroupLayout = {
  /** deslocamento horizontal, em % da largura da tela (vw) */
  x: number;
  /** deslocamento vertical, em % da altura da tela (vh) */
  y: number;
  /** tamanho do bloco, em % (100 = o tamanho geral do controle) */
  scale: number;
};
export type PadLayout = Record<PadGroupId, PadGroupLayout>;

export const PAD_GROUP_LABELS: Record<PadGroupId, string> = {
  triggersLeft: "Gatilhos L1 e L2",
  triggersRight: "Gatilhos R1 e R2",
  left: "Direcional e analógico",
  center: "Select e Start",
  right: "Botões de ação e analógico",
};

export const OFFSET_LIMIT = 45;
export const SCALE_MIN = 50;
export const SCALE_MAX = 160;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

function clampOffset(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? round2(clamp(v, -OFFSET_LIMIT, OFFSET_LIMIT)) : 0;
}
function clampScale(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.round(clamp(v, SCALE_MIN, SCALE_MAX)) : 100;
}

export function createDefaultPadLayout(): PadLayout {
  const layout = {} as PadLayout;
  for (const id of PAD_GROUPS) layout[id] = { x: 0, y: 0, scale: 100 };
  return layout;
}

export const defaultPadLayout: PadLayout = createDefaultPadLayout();

/** Aceita qualquer coisa vinda do localStorage e devolve um layout completo e dentro dos limites. */
export function normalizePadLayout(raw: unknown): PadLayout {
  const layout = createDefaultPadLayout();
  if (!raw || typeof raw !== "object") return layout;
  const r = raw as Record<string, unknown>;
  for (const id of PAD_GROUPS) {
    const g = r[id];
    if (!g || typeof g !== "object") continue;
    const gl = g as Record<string, unknown>;
    layout[id] = { x: clampOffset(gl["x"]), y: clampOffset(gl["y"]), scale: clampScale(gl["scale"]) };
  }
  return layout;
}

export function moveGroup(layout: PadLayout, id: PadGroupId, dx: number, dy: number): PadLayout {
  const g = layout[id];
  return { ...layout, [id]: { ...g, x: clampOffset(g.x + dx), y: clampOffset(g.y + dy) } };
}

export function scaleGroup(layout: PadLayout, id: PadGroupId, scale: number): PadLayout {
  return { ...layout, [id]: { ...layout[id], scale: clampScale(scale) } };
}

export function resetGroup(layout: PadLayout, id: PadGroupId): PadLayout {
  return { ...layout, [id]: { x: 0, y: 0, scale: 100 } };
}

export function isDefaultLayout(layout: PadLayout): boolean {
  return PAD_GROUPS.every((id) => {
    const g = layout[id];
    return g.x === 0 && g.y === 0 && g.scale === 100;
  });
}

/** Converte um arrasto em pixels para a unidade do layout (% da tela). */
export function pixelsToPercent(dxPx: number, dyPx: number, width: number, height: number) {
  return { dx: width > 0 ? (dxPx / width) * 100 : 0, dy: height > 0 ? (dyPx / height) * 100 : 0 };
}

/** CSS transform de um bloco: deslocamento, centralização opcional e tamanho (geral × do bloco). */
export function groupTransform(g: PadGroupLayout, baseScalePercent: number, centered = false): string {
  const scale = (baseScalePercent / 100) * (g.scale / 100);
  return `translate(${g.x}vw, ${g.y}vh)${centered ? " translateX(-50%)" : ""} scale(${scale})`;
}
