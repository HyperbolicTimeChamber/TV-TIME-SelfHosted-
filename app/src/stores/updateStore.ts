import { AppState } from "react-native";
import { create } from "zustand";
import UpdateNotification from "../../modules/update-notification";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CacheKey, UpdateDownloadResult, UpdateDrawerAction } from "../enums";
import {
	rememberDrawerDownload,
	trackUpdateDownloadFinished,
	trackUpdateDrawerAction,
	type UpdateEventProps,
} from "../services/mixpanel";
import { APP_VERSION } from "../utils/appVersion";
import { savedSimulation, type UpdateSimulation } from "../utils/updateSimulation";
import {
	INSTALLED_BUILD,
	discardStaleDownload,
	downloadApk,
	installApk,
	type ChannelRelease,
	type DownloadHandle,
} from "../services/appUpdate";

/** Where an in-app update stands */
export enum UpdatePhase {
	IDLE = "idle",
	DOWNLOADING = "downloading",
	/** Downloaded; the installer was opened (or can be reopened) */
	READY = "ready",
	FAILED = "failed",
}

interface UpdateState {
	/** config/release entry for this build's channel */
	release: ChannelRelease | null;
	simulation: UpdateSimulation | null;
	/** "Not now" was tapped on this build */
	skippedBuild: number | null;
	/** Sheet dismissed for this session (it comes back on the next launch) */
	dismissed: boolean;
	/** Drawer closed while downloading: the download goes on, the drawer comes back when it's done or failed */
	hidden: boolean;
	phase: UpdatePhase;
	/** 0..1 while downloading */
	progress: number;
	apkUri: string | null;
	setRelease: (release: ChannelRelease | null) => void;
	/** Settings → Check for Updates: takes the server's entry. True: a newer build, and the drawer opens (also after
	 *  "Not now" or a dismissal) */
	applyCheckedRelease: (release: ChannelRelease | null) => boolean;
	loadLocal: () => Promise<void>;
	skip: () => void;
	/** Closing the drawer: "Not now", or out of the way of a running download */
	close: () => void;
	startDownload: () => void;
	cancelDownload: () => void;
	install: () => void;
	simulate: (simulation: UpdateSimulation | null) => void;
	/** Debug: forget "Not now" */
	clearSkip: () => void;
}

let handle: DownloadHandle | null = null;

/** The release the app offers: the real one, or a simulated newer copy of it (debug) */
export function offeredRelease(s: Pick<UpdateState, "release" | "simulation">): ChannelRelease | null {
	if (!s.release) return null;
	if (!s.simulation) return s.release;
	return {
		...s.release,
		build: Math.max(s.release.build, INSTALLED_BUILD + 1),
		minBuild: s.simulation.force ? INSTALLED_BUILD + 1 : s.release.minBuild,
	};
}

/** This build is below the channel's minimum: the app may not be used */
export function isForced(s: Pick<UpdateState, "release" | "simulation">): boolean {
	const r = offeredRelease(s);
	return !!r?.minBuild && INSTALLED_BUILD > 0 && INSTALLED_BUILD < r.minBuild;
}

/** Mixpanel's properties for the build on offer */
export function updateEventProps(
	s: Pick<UpdateState, "release" | "simulation">,
): UpdateEventProps | null {
	const r = offeredRelease(s);
	if (!r) return null;
	return {
		from_version: APP_VERSION,
		from_build: INSTALLED_BUILD,
		to_version: r.version,
		to_build: r.build,
		forced: isForced(s),
	};
}

function trackAction(action: UpdateDrawerAction, s: Pick<UpdateState, "release" | "simulation">) {
	const props = updateEventProps(s);
	if (props) trackUpdateDrawerAction(action, props);
}

function trackFinished(result: UpdateDownloadResult, s: Pick<UpdateState, "release" | "simulation">) {
	const props = updateEventProps(s);
	if (props) trackUpdateDownloadFinished(result, props);
}

/** A newer build is out and wasn't put off ("Not now") — or it's forced */
export function shouldOffer(s: UpdateState): boolean {
	if (isForced(s)) return true;
	const r = offeredRelease(s);
	if (!r || INSTALLED_BUILD <= 0 || r.build <= INSTALLED_BUILD) return false;
	if (s.hidden && s.phase === UpdatePhase.DOWNLOADING) return false;
	return !s.dismissed && s.skippedBuild !== r.build;
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
	release: null,
	simulation: null,
	skippedBuild: null,
	dismissed: false,
	hidden: false,
	phase: UpdatePhase.IDLE,
	progress: 0,
	apkUri: null,

	setRelease: (release) => {
		if (release) discardStaleDownload(release.build);
		const { release: prev, phase } = get();
		// A newer build than the one downloaded: its Install would open the older APK
		if (release && prev && release.build > prev.build && phase === UpdatePhase.READY) {
			set({ release, phase: UpdatePhase.IDLE, progress: 0, apkUri: null });
		} else set({ release });
	},

	applyCheckedRelease: (release) => {
		get().setRelease(release);
		const offered = offeredRelease(get());
		if (!offered || INSTALLED_BUILD <= 0 || offered.build <= INSTALLED_BUILD) return false;
		get().clearSkip();
		return true;
	},

	loadLocal: async () => {
		const [skipped, saved] = await Promise.all([
			AsyncStorage.getItem(CacheKey.UPDATE_SKIPPED_BUILD).catch(() => null),
			AsyncStorage.getItem(CacheKey.UPDATE_SIMULATION).catch(() => null),
		]);
		const simulation = savedSimulation(saved, INSTALLED_BUILD);
		if (saved && !simulation) AsyncStorage.removeItem(CacheKey.UPDATE_SIMULATION).catch(() => {});
		set({
			skippedBuild: skipped ? Number(skipped) : null,
			simulation,
		});
	},

	skip: () => {
		trackAction(UpdateDrawerAction.LATER, get());
		putOff();
	},

	close: () => {
		if (get().phase === UpdatePhase.DOWNLOADING) set({ hidden: true });
		else get().skip();
	},

	startDownload: () => {
		const release = offeredRelease(get());
		if (!release || get().phase === UpdatePhase.DOWNLOADING) return;
		trackAction(
			get().phase === UpdatePhase.FAILED ? UpdateDrawerAction.RETRY : UpdateDrawerAction.UPGRADE_NOW,
			get(),
		);
		rememberDrawerDownload(release.build);
		set({ phase: UpdatePhase.DOWNLOADING, progress: 0, apkUri: null, hidden: false });
		// Android build with the native module: its foreground service downloads (its card replaces
		// the "available" notification and keeps going if the app is closed or swiped away); the
		// drawer follows it through onDownload events (listenToNativeDownload)
		if (UpdateNotification) {
			UpdateNotification.startDownload(release.version, release.notes ?? "", release.apkUrl, release.size ?? 0);
			return;
		}
		handle = downloadApk(release, (progress) => set({ progress }));
		handle.done
			.then((apkUri) => {
				const { hidden } = get();
				trackFinished(UpdateDownloadResult.DONE, get());
				set({ phase: UpdatePhase.READY, progress: 1, apkUri, hidden: false });
				return hidden ? undefined : installApk(apkUri);
			})
			.catch((err: Error) => {
				trackFinished(
					err.message === "cancelled" ? UpdateDownloadResult.CANCELLED : UpdateDownloadResult.FAILED,
					get(),
				);
				// Cancelled: back to the offer; anything else: a retry button
				set({ phase: err.message === "cancelled" ? UpdatePhase.IDLE : UpdatePhase.FAILED, progress: 0, hidden: false });
			})
			.finally(() => {
				handle = null;
			});
	},

	cancelDownload: () => {
		trackAction(UpdateDrawerAction.CANCEL_DOWNLOAD, get());
		if (UpdateNotification) UpdateNotification.cancelDownload();
		handle?.cancel();
		set({ phase: UpdatePhase.IDLE, progress: 0 });
	},

	install: () => {
		const { apkUri } = get();
		if (apkUri) trackAction(UpdateDrawerAction.INSTALL, get());
		if (apkUri) installApk(apkUri).catch(() => set({ phase: UpdatePhase.FAILED }));
	},

	simulate: (requested) => {
		const simulation = requested && { ...requested, build: INSTALLED_BUILD };
		set({ simulation, dismissed: false });
		if (simulation) AsyncStorage.setItem(CacheKey.UPDATE_SIMULATION, JSON.stringify(simulation)).catch(() => {});
		else AsyncStorage.removeItem(CacheKey.UPDATE_SIMULATION).catch(() => {});
	},

	clearSkip: () => {
		set({ skippedBuild: null, dismissed: false, hidden: false });
		AsyncStorage.removeItem(CacheKey.UPDATE_SKIPPED_BUILD).catch(() => {});
	},
}));

/** No drawer for the build on offer until a newer one */
function putOff() {
	const build = offeredRelease(useUpdateStore.getState())?.build;
	useUpdateStore.setState({ dismissed: true, hidden: false, skippedBuild: build ?? null });
	if (build) AsyncStorage.setItem(CacheKey.UPDATE_SKIPPED_BUILD, String(build)).catch(() => {});
}

/** The native download's progress → the drawer; done → Android's installer when the app is open */
UpdateNotification?.addListener("onDownload", (event) => {
	const store = useUpdateStore;
	const { hidden } = store.getState();
	switch (event.type) {
		case "progress":
			store.setState({ phase: UpdatePhase.DOWNLOADING, progress: event.fraction });
			break;
		case "done":
			trackFinished(UpdateDownloadResult.DONE, store.getState());
			store.setState({ phase: UpdatePhase.READY, progress: 1, apkUri: event.uri, hidden: false });
			// Drawer closed meanwhile: it comes back with Install rather than the installer jumping in
			if (!hidden && AppState.currentState === "active") store.getState().install();
			break;
		case "failed":
			trackFinished(UpdateDownloadResult.FAILED, store.getState());
			store.setState({ phase: UpdatePhase.FAILED, progress: 0, hidden: false });
			break;
		case "cancelled":
			trackFinished(UpdateDownloadResult.CANCELLED, store.getState());
			// Cancelled on the notification with the drawer closed: that's a no, not a reason to offer it again
			if (hidden) putOff();
			store.setState({ phase: UpdatePhase.IDLE, progress: 0 });
			break;
	}
});
