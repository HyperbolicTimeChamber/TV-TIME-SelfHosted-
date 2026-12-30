import { useEffect, useRef, useState } from "react";
import { IconName, UPDATE_CHECK_NOTE_MS, UpdateCheckState } from "../../enums";
import { fetchRelease } from "../../services/appUpdate";
import { useUpdateStore } from "../../stores/updateStore";
import { APP_VERSION_LABEL } from "../../utils/appVersion";
import { requireOnline } from "../../utils/requireOnline";
import { LinkRow, Section } from "./NotificationControls";

const HINTS: Record<UpdateCheckState, string> = {
	[UpdateCheckState.IDLE]: `Installed: ${APP_VERSION_LABEL}`,
	[UpdateCheckState.CHECKING]: "Checking…",
	[UpdateCheckState.UP_TO_DATE]: "You're up to date",
	[UpdateCheckState.FAILED]: "Couldn't check. Try again.",
};

/** Asks the server for the channel's latest build; a newer one opens the update drawer (UpdateGate) */
export default function CheckUpdatesSection() {
	const [state, setState] = useState(UpdateCheckState.IDLE);
	// Taps before the disabled row has drawn
	const checking = useRef(false);
	useEffect(() => {
		if (state !== UpdateCheckState.UP_TO_DATE) return;
		const timer = setTimeout(() => setState(UpdateCheckState.IDLE), UPDATE_CHECK_NOTE_MS);
		return () => clearTimeout(timer);
	}, [state]);

	const check = async () => {
		if (checking.current || !requireOnline()) return;
		checking.current = true;
		setState(UpdateCheckState.CHECKING);
		try {
			const release = await fetchRelease();
			const offered = useUpdateStore.getState().applyCheckedRelease(release);
			setState(offered ? UpdateCheckState.IDLE : UpdateCheckState.UP_TO_DATE);
		} catch {
			setState(UpdateCheckState.FAILED);
		} finally {
			checking.current = false;
		}
	};

	return (
		<Section title="App">
			<LinkRow
				first
				live
				icon={IconName.REFRESH}
				label="Check for Updates"
				hint={HINTS[state]}
				disabled={state === UpdateCheckState.CHECKING}
				onPress={check}
			/>
		</Section>
	);
}
