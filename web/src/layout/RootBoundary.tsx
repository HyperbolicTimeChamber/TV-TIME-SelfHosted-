import type { ReactNode } from "react";
import ErrorBoundary from "@app/components/ErrorBoundary";
import { CRASH_COPY } from "@app/utils/crashCopy";
import CrashScreen from "../components/CrashScreen";

/** Last resort, around the whole app: no router or store here, so it reloads the page */
export default function RootBoundary({ children }: { children: ReactNode }) {
	return (
		<ErrorBoundary
			area="app"
			fallback={({ reported }) => (
				<CrashScreen
					copy={CRASH_COPY}
					onRetry={() => window.location.reload()}
					reported={reported}
				/>
			)}
		>
			{children}
		</ErrorBoundary>
	);
}
