import { describe, expect, it } from "vitest";

import {
  createDefaultPadLayout,
  groupTransform,
  isDefaultLayout,
  moveGroup,
  normalizePadLayout,
  OFFSET_LIMIT,
  PAD_GROUPS,
  pixelsToPercent,
  resetGroup,
  scaleGroup,
  SCALE_MAX,
  SCALE_MIN,
} from "@/lib/pad-layout";

describe("pad layout", () => {
  it("starts at the factory position for all five blocks", () => {
    const layout = createDefaultPadLayout();
    expect(PAD_GROUPS).toHaveLength(5);
    expect(isDefaultLayout(layout)).toBe(true);
    expect(layout.left).toEqual({ x: 0, y: 0, scale: 100 });
  });

  it("moves one block without touching the others, and never past the limit", () => {
    let layout = moveGroup(createDefaultPadLayout(), "right", 10, -5);
    expect(layout.right).toMatchObject({ x: 10, y: -5 });
    expect(layout.left).toMatchObject({ x: 0, y: 0 });
    layout = moveGroup(layout, "right", 500, -500);
    expect(layout.right.x).toBe(OFFSET_LIMIT);
    expect(layout.right.y).toBe(-OFFSET_LIMIT);
  });

  it("clamps the block size", () => {
    const base = createDefaultPadLayout();
    expect(scaleGroup(base, "left", 10).left.scale).toBe(SCALE_MIN);
    expect(scaleGroup(base, "left", 999).left.scale).toBe(SCALE_MAX);
    expect(scaleGroup(base, "left", 120).left.scale).toBe(120);
  });

  it("restores one block or the whole layout", () => {
    let layout = scaleGroup(moveGroup(createDefaultPadLayout(), "center", 5, 5), "left", 130);
    layout = resetGroup(layout, "center");
    expect(layout.center).toEqual({ x: 0, y: 0, scale: 100 });
    expect(layout.left.scale).toBe(130);
    expect(isDefaultLayout(layout)).toBe(false);
  });

  it("normalizes anything from storage into a complete, safe layout", () => {
    expect(isDefaultLayout(normalizePadLayout(null))).toBe(true);
    expect(isDefaultLayout(normalizePadLayout("lixo"))).toBe(true);
    const layout = normalizePadLayout({
      left: { x: 12.3456, y: "no", scale: 5000 },
      right: { x: Number.NaN, y: -99, scale: 80 },
      extra: { x: 1 },
    });
    expect(layout.left).toEqual({ x: 12.35, y: 0, scale: SCALE_MAX });
    expect(layout.right).toEqual({ x: 0, y: -OFFSET_LIMIT, scale: 80 });
    expect(layout.center).toEqual({ x: 0, y: 0, scale: 100 });
  });

  it("converts a drag in pixels to percent of the screen", () => {
    expect(pixelsToPercent(100, 50, 1000, 500)).toEqual({ dx: 10, dy: 10 });
    expect(pixelsToPercent(5, 5, 0, 0)).toEqual({ dx: 0, dy: 0 });
  });

  it("composes the CSS transform from offset, centring and both scales", () => {
    expect(groupTransform({ x: 5, y: -2, scale: 150 }, 100)).toBe("translate(5vw, -2vh) scale(1.5)");
    expect(groupTransform({ x: 0, y: 0, scale: 50 }, 120, true)).toBe(
      "translate(0vw, 0vh) translateX(-50%) scale(0.6)",
    );
  });
});
