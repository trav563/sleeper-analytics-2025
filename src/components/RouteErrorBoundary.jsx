import { Component } from 'react';
import ErrorState from './ui/ErrorState';

/**
 * Per-route error boundary so a crash inside one feature renders a recoverable
 * error panel instead of blanking the whole app (the only boundary before this
 * was the app-level one in main.jsx). Pass the route path as resetKey so
 * navigating away clears a caught error without remounting a healthy page.
 */
class RouteErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, info) {
        console.error('Route render error:', error, info?.componentStack);
    }

    componentDidUpdate(previous) {
        if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.setState({ hasError: false });
    }

    render() {
        if (this.state.hasError) {
            return (
                <><ErrorState
                    className="h-[calc(100vh-4rem)]"
                    message="This page hit an unexpected error."
                    onRetry={() => this.setState({ hasError: false })}
                />{import.meta.env.DEV && <pre className="whitespace-pre-wrap text-xs p-4">{this.state.error?.stack}</pre>}</>
            );
        }
        return this.props.children;
    }
}

export default RouteErrorBoundary;
