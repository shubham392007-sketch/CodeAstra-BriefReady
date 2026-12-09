export const frameClips = {
  rounded: "inset(0 round 9%)",
  arch: "inset(0 round 50% 50% 0 0)",
  circle: "ellipse(50% 50% at 50% 50%)",
  square: "inset(0)",
} as const;
export type FrameMask = keyof typeof frameClips;
