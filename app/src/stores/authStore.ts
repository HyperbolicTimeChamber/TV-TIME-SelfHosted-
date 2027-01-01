import { create } from "zustand";
import { useMediaFilterStore } from "./mediaFilterStore";
import { clearTrackingTypes } from "../hooks/trackingStore";
import {
	GoogleAuthProvider,
	signInWithCredential,
	getAuth,
	signInWithEmailAndPassword,
	createUserWithEmailAndPassword,
	signOut as firebaseSignOut,
} from "@react-native-firebase/auth";
import type { User } from "@react-native-firebase/auth";
import {
	getFirestore,
	doc,
	getDocFromCache,
	getDocFromServer,
	setDoc,
} from "@react-native-firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DocumentSnapshot } from "@react-native-firebase/firestore";
import { GoogleSignin, isCancelledResponse } from "@react-native-google-signin/google-signin";
import { MIN_BUILD_FIELD, RELEASE_CHANNEL, ReleaseChannel, STARTUP_READ_TIMEOUT_MS } from "../enums";
import { importDoneKey, mergeImportFlag } from "../utils/importFlag";
import {
	DEFAULT_PROFILE_PREFS,
	mergeProfilePrefs,
	parseCachedPrefs,
	prefsFromDoc,
	profilePrefsDocFields,
	profilePrefsKey,
	type ProfilePrefs,
} from "../utils/profilePrefs";

interface AuthState {
	user: User | null;
	loading: boolean;
	appTmdbApiKey: string | null;
	appTmdbApiKeyLoading: boolean;
	hasCompletedImport: boolean;
	userFlagsLoading: boolean;
	/** Settings -> Profile (users/{uid} doc, kept on the device for an instant first render) */
	profilePrefs: ProfilePrefs;
	/** Minimum build number for this build's release channel (config/app) */
	minBuild: number | null;
	/** ISO string of config/app.lastCatalogSync (weekly server catalog refresh) */
	lastCatalogSync: string | null;
	/** Sync before lastCatalogSync — caches stamped with it only need changedShowIds re-read */
	previousCatalogSync: string | null;
	/** Show doc ids changed by the last sync */
	changedShowIds: string[] | null;
	setUser: (user: User | null) => void;
	setLoading: (loading: boolean) => void;
	loadAppConfig: () => Promise<void>;
	loadUserFlags: (userId: string) => Promise<void>;
	/** Import screen finished or skipped: flag on now, kept on the device, saved on the user doc */
	markImportDone: (userId: string) => void;
	/** Profile settings changed: applied now, kept on the device, saved on the user doc (callers run requireOnline first) */
	setProfilePrefs: (userId: string, patch: Partial<ProfilePrefs>) => void;
	/** False: the account picker was closed without choosing one */
	signInWithGoogle: () => Promise<boolean>;
	signInWithEmail: (email: string, password: string) => Promise<void>;
	signUpWithEmail: (email: string, password: string) => Promise<void>;
	signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
	user: null,
	loading: true,
	appTmdbApiKey: null,
	appTmdbApiKeyLoading: true,
	hasCompletedImport: false,
	userFlagsLoading: true,
	profilePrefs: DEFAULT_PROFILE_PREFS,
	minBuild: null,
	lastCatalogSync: null,
	previousCatalogSync: null,
	changedShowIds: null,

	setUser: (user) => {
		// The same user reported again (Firebase can fire its auth listener more than once at
		// launch, e.g. after the session check): keep the flags. Resetting userFlagsLoading
		// swapped the whole navigator for a spinner — the watchlist remounted mid-scroll, back at
		// "What's Up Next" with its pinned header gone
		if (user && get().user?.uid === user.uid) {
			set({ user, loading: false });
			return;
		}
		set({ user, loading: false, userFlagsLoading: !!user });
		if (user) {
			const store = useAuthStore.getState();
			store.loadAppConfig();
			store.loadUserFlags(user.uid);
		}
	},

	setLoading: (loading) => set({ loading }),

	loadAppConfig: async () => {
		const ref = doc(getFirestore(), "config", "app");
		const apply = (snap: DocumentSnapshot): boolean => {
			if (!snap.exists()) return false;
			const data = snap.data();
			set({
				appTmdbApiKey: data?.tmdbApiKey ?? null,
				minBuild:
					(data?.[MIN_BUILD_FIELD[RELEASE_CHANNEL as ReleaseChannel]] as number | undefined) ??
					null,
				lastCatalogSync: data?.lastCatalogSync?.toDate?.()?.toISOString?.() ?? null,
				previousCatalogSync: data?.previousCatalogSync?.toDate?.()?.toISOString?.() ?? null,
				changedShowIds: Array.isArray(data?.changedShowIds) ? data.changedShowIds : null,
			});
			return true;
		};
		// Offline cache unblocks startup instantly (no billed read); server copy refreshes below
		const cached = await getDocFromCache(ref)
			.then(apply)
			.catch(() => false);
		if (cached) set({ appTmdbApiKeyLoading: false });
		// Nothing cached → don't block the app forever on a slow network
		const timeout = setTimeout(() => set({ appTmdbApiKeyLoading: false }), STARTUP_READ_TIMEOUT_MS);
		try {
			apply(await getDocFromServer(ref));
		} catch (error) {
			console.warn("Failed to refresh app config:", error);
		} finally {
			clearTimeout(timeout);
			set({ appTmdbApiKeyLoading: false });
		}
	},

	markImportDone: (userId: string) => {
		set({ hasCompletedImport: true });
		// Kept on the device too: the Firestore write can be refused (rules) or lost offline,
		// and the import screen must not come back on the next launch
		AsyncStorage.setItem(importDoneKey(userId), "true").catch(() => {});
		setDoc(doc(getFirestore(), "users", userId), { hasCompletedImport: true }, { merge: true }).catch(
			(error: unknown) => console.warn("Failed to save hasCompletedImport:", error),
		);
	},

	setProfilePrefs: (userId: string, patch: Partial<ProfilePrefs>) => {
		const next = mergeProfilePrefs(get().profilePrefs, patch);
		set({ profilePrefs: next });
		AsyncStorage.setItem(profilePrefsKey(userId), JSON.stringify(next)).catch(() => {});
		setDoc(doc(getFirestore(), "users", userId), profilePrefsDocFields(patch), {
			merge: true,
		}).catch((error: unknown) => console.warn("Failed to save profile settings:", error));
	},

	loadUserFlags: async (userId: string) => {
		const ref = doc(getFirestore(), "users", userId);
		const isCurrentUser = () => useAuthStore.getState().user?.uid === userId;
		const localDone =
			(await AsyncStorage.getItem(importDoneKey(userId)).catch(() => null)) === "true";
		if (localDone && isCurrentUser()) set({ hasCompletedImport: true });
		// The saved Profile settings first: the profile tab draws with them at once
		const savedPrefs = await AsyncStorage.getItem(profilePrefsKey(userId)).catch(() => null);
		if (savedPrefs && isCurrentUser()) set({ profilePrefs: parseCachedPrefs(savedPrefs) });
		const apply = (snap: DocumentSnapshot): boolean => {
			// Signed out / switched account meanwhile → drop the stale result
			if (!isCurrentUser()) return false;
			// Missing doc (fresh account) → keep the default
			if (!snap.exists()) return false;
			set({
				hasCompletedImport: mergeImportFlag(
					useAuthStore.getState().hasCompletedImport,
					snap.data()?.hasCompletedImport === true,
				),
			});
			// Profile settings ride on the same doc read (no extra read); kept for the next launch
			const prefs = prefsFromDoc(snap.data());
			set({ profilePrefs: prefs });
			AsyncStorage.setItem(profilePrefsKey(userId), JSON.stringify(prefs)).catch(() => {});
			return true;
		};
		const cached = await getDocFromCache(ref)
			.then(apply)
			.catch(() => false);
		if (cached || localDone) set({ userFlagsLoading: false });
		// Nothing cached → wait for the server, but not forever (a late answer still applies)
		const timeout = setTimeout(() => set({ userFlagsLoading: false }), STARTUP_READ_TIMEOUT_MS);
		try {
			const server = await getDocFromServer(ref);
			apply(server);
			// Done on this device but the server never got the flag: try again
			if (localDone && isCurrentUser() && server.data()?.hasCompletedImport !== true) {
				setDoc(ref, { hasCompletedImport: true }, { merge: true }).catch((error: unknown) =>
					console.warn("Failed to save hasCompletedImport:", error),
				);
			}
		} catch (error) {
			console.warn("Failed to refresh user flags:", error);
		} finally {
			clearTimeout(timeout);
			set({ userFlagsLoading: false });
		}
	},

	signInWithGoogle: async () => {
		try {
			await GoogleSignin.hasPlayServices({
				showPlayServicesUpdateDialog: true,
			});
			const signInResult = await GoogleSignin.signIn();
			if (isCancelledResponse(signInResult)) return false;
			const idToken = signInResult.data?.idToken;
			if (!idToken) throw Object.assign(new Error("No ID token"), { code: "auth/no-id-token" });

			const googleCredential = GoogleAuthProvider.credential(idToken, idToken);
			await signInWithCredential(getAuth(), googleCredential);
			return true;
		} catch (error) {
			console.error("Google sign in error:", error);
			throw error;
		}
	},

	signInWithEmail: async (email: string, password: string) => {
		try {
			await signInWithEmailAndPassword(getAuth(), email, password);
		} catch (error) {
			console.error("Email sign in error:", error);
			throw error;
		}
	},

	signUpWithEmail: async (email: string, password: string) => {
		try {
			await createUserWithEmailAndPassword(getAuth(), email, password);
		} catch (error) {
			console.error("Email sign up error:", error);
			throw error;
		}
	},

	signOut: async () => {
		try {
			const auth = getAuth();
			const currentUser = auth.currentUser;
			const isGoogleUser = currentUser?.providerData.some((p) => p.providerId === "google.com");
			// Firebase sign-out is local — leave the app straight away. Revoking Google access is a
			// network round trip: awaited first, it held the user on Settings on a slow connection
			// The filter's choice and saved per-type lists don't outlive the session
			useMediaFilterStore.getState().reset();
			if (currentUser) await clearTrackingTypes(currentUser.uid);
			await firebaseSignOut(auth);
			if (isGoogleUser) GoogleSignin.revokeAccess().catch(() => {});
			set({
				appTmdbApiKey: null,
				appTmdbApiKeyLoading: true,
				hasCompletedImport: false,
				profilePrefs: DEFAULT_PROFILE_PREFS,
				minBuild: null,
				lastCatalogSync: null,
				previousCatalogSync: null,
				changedShowIds: null,
			});
		} catch (error) {
			console.error("Sign out error:", error);
			throw error;
		}
	},
}));
