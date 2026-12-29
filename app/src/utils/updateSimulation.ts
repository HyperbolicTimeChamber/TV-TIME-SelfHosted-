/** Debug test flow (Settings → Updates (test)): pretend the channel has a newer build (optionally a forced one) */
export interface UpdateSimulation {
	force: boolean;
	/** The build it was started on: it ends once another one is installed */
	build?: number;
}

/**
 * The saved simulation, if it was started on this build. One left on used to survive the upgrade it was testing:
 * the pretend release is always one build above the installed one, so the drawer kept coming back
 */
export function savedSimulation(saved: string | null, installedBuild: number): UpdateSimulation | null {
	if (!saved) return null;
	try {
		const simulation = JSON.parse(saved) as UpdateSimulation | null;
		return simulation?.build === installedBuild ? simulation : null;
	} catch {
		return null;
	}
}
