// The canvas: a ground without an end, seen through a camera. Everything on it has a place in the world, in px at
// 100 %. What the person does moves the camera or a thing; nothing is ever made smaller or folded to fit a window.

export interface Spot {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
/** `x`, `y`: its top left corner. */
export interface Box extends Spot, Size {}
/** The place of the world in the middle of what is free of panels, and how large it is drawn: 1 is 100 %. */
export interface Camera extends Spot {
  z: number;
}
/** What lies over the canvas at its edges, in px on the screen: the bar, the question's panel, the box to write in. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
/** The canvas on the screen. */
export interface View {
  size: Size;
  insets: Insets;
}
/** How far away one stands. A look draws each distance in its own way. It changes rarely, never with every step of a wheel. */
export type Distance = "far" | "mid" | "near";
