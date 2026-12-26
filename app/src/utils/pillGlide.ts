/**
 * Tab pill glide (app + web): the indicator's two edges run to the new tab on their own springs. The front one
 * leads, the back one follows later, so the pill reaches out to the tab and then draws itself in. Both stop dead
 */
export const LEAD_SPRING = { mass: 1, stiffness: 420, damping: 41 } as const;
export const FOLLOW_SPRING = { mass: 1, stiffness: 170, damping: 26 } as const;
