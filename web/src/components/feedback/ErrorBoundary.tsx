import { Component, type ReactNode } from "react";
import "./feedback.scss";

type Props = { children: ReactNode; resetKey?: string };
type State = { failed: boolean };

// Catches render errors in a routed view so one broken screen doesn't blank the app.
// The error itself is never shown to the user.
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="empty-state empty-state--error" role="alert">
        <h3>This page hit a problem</h3>
        <p>Nothing you saved was lost. Reload the page, or pick another page from the menu.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
