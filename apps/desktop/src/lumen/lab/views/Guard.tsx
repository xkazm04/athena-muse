// A view that throws while it is drawn gives its place to the cards and takes nothing else with it: the question,
// the line under the design and the design itself stay. Pressed again, the view is tried anew.

import { Component, type ReactNode } from "react";

export class Guard extends Component<{ onBroken: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }

  componentDidCatch(): void {
    this.props.onBroken();
  }

  render(): ReactNode {
    return this.state.broken ? null : this.props.children;
  }
}
