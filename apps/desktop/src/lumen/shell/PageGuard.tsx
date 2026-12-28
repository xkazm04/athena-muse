// A page that throws takes only itself away: the bar, the dock and she stay, and this stands in its place until the
// person tries again or goes on. What went wrong is for the log and not for the page.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { useMain } from "../../main/store";
import { t } from "../locale/t";

interface Props {
  /** The page it guards: another one is tried by itself. */
  of: string;
  /** It stands at Home already: there is no other way there. */
  home: boolean;
  children: ReactNode;
}

export class PageGuard extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, { componentStack }: ErrorInfo) {
    console.error(`[athena] the page ${this.props.of} could not be shown:`, error, componentStack);
  }

  componentDidUpdate(before: Props) {
    if (this.state.failed && before.of !== this.props.of) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="lm-canvas" role="region" aria-label={t("stage.panels")}>
        <section className="lm-panel lm-panel--note" data-state="error">
          <div className="lm-pb">
            <div className="lm-problem" role="alert">
              <p>{t("page.failed")}</p>
              <div className="lm-pl-actions">
                <button type="button" className="lm-btn" data-primary="" onClick={() => this.setState({ failed: false })}>
                  {t("page.failed.again")}
                </button>
                {this.props.home ? null : (
                  <button type="button" className="lm-btn" onClick={() => useMain.getState().navigate({ view: "home" })}>
                    {t("page.failed.home")}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }
}
