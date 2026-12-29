import React from "react";
import { reportCrash } from "../services/crashReport";

export interface CrashInfo {
	error: Error;
	/** Draws the children again, from scratch */
	retry: () => void;
	/** A report of this crash went out */
	reported: boolean;
}

interface Props {
	/** What broke, for the report (a route name) */
	area: string;
	/** A new value (another page) clears the error */
	resetKey?: string;
	fallback: (info: CrashInfo) => React.ReactNode;
	children: React.ReactNode;
}

interface State {
	error: Error | null;
	reported: boolean;
	resetKey?: string;
}

const toError = (thrown: unknown) => (thrown instanceof Error ? thrown : new Error(String(thrown)));

/**
 * Shows `fallback` in place of children that threw while rendering, and reports it. Errors in event
 * handlers and async code don't come through here (React only hands over render errors). Web shares it
 */
export default class ErrorBoundary extends React.Component<Props, State> {
	state: State = { error: null, reported: false, resetKey: this.props.resetKey };

	static getDerivedStateFromError(thrown: unknown): Partial<State> {
		return { error: toError(thrown), reported: false };
	}

	static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
		if (props.resetKey === state.resetKey) return null;
		return { error: null, reported: false, resetKey: props.resetKey };
	}

	componentDidCatch(thrown: unknown) {
		this.setState({ reported: reportCrash(toError(thrown), this.props.area) });
	}

	retry = () => this.setState({ error: null, reported: false });

	render() {
		const { error, reported } = this.state;
		if (!error) return this.props.children;
		return this.props.fallback({ error, reported, retry: this.retry });
	}
}
