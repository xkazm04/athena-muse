// A map that throws while it is drawn takes nothing else with it: the question, the line under the design and the design
// itself stay, and one says so in its place. Pressed, it is drawn anew.

import { Component, type ReactNode } from "react";
import { t } from "../../locale/t";

export class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }

  render(): ReactNode {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="lm-lab-broken" role="alert">
        <p>{t("lab.map.broken")}</p>
        <button type="button" className="lm-btn" onClick={() => this.setState({ broken: false })}>
          {t("panel.retry")}
        </button>
      </div>
    );
  }
}
