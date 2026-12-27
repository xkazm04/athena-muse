// A panel that comes or goes gives its neighbours another place on the grid: they glide there. Only their place
// is moved; a size they take on is theirs at once.

import { Component } from "react";
import { canMove, shift } from "./move";
import { tempoOf } from "./tokens";

interface Props {
  /** What decides the places: when it changes, they are compared. */
  now: string;
  of: () => HTMLElement | null;
}

type Places = Map<Element, DOMRect>;

const placesIn = (grid: HTMLElement | null): Places => new Map([...(grid?.children ?? [])].map((el) => [el, el.getBoundingClientRect()]));

/** Nobody sees a shorter way (px). */
const NEAR = 2;

export class Glides extends Component<Props> {
  /** Where each stands before React touches the page, on its way or not. */
  override getSnapshotBeforeUpdate(before: Props): Places | null {
    return before.now !== this.props.now && canMove() ? placesIn(this.props.of()) : null;
  }

  override componentDidUpdate(_before: Props, _state: unknown, places: Places | null): void {
    const grid = this.props.of();
    // an open panel has the stage: nobody sees the others
    if (!places || !grid || grid.hasAttribute("data-focusing")) return;
    const now = placesIn(grid);
    const tempo = tempoOf(grid);
    for (const [el, is] of now) {
      const was = places.get(el);
      if (!was?.width || !is.width || !(el instanceof HTMLElement)) continue;
      const [x, y] = [was.left - is.left, was.top - is.top];
      if (Math.abs(x) + Math.abs(y) > NEAR) shift(el, [x, y], { tempo });
    }
  }

  override render(): null {
    return null;
  }
}
