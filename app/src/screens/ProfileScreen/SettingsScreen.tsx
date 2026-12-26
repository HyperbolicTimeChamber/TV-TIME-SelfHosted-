import React, { useState, useCallback, useRef, type ComponentProps } from "react";
import {
	View,
	Text,
	TouchableOpacity,
	ScrollView,
	StyleSheet,
	Alert,
	Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { getFunctions, httpsCallable } from "@react-native-firebase/functions";
import { getCrashlytics, recordError } from "@react-native-firebase/crashlytics";
import { getAuth, sendPasswordResetEmail } from "@react-native-firebase/auth";
import { useAuthStore } from "../../stores";
import { foregroundCall } from "../../services/callQueue";
import { colors, spacing, typography, themedStyles, themeSummary } from "../../theme";
import SwipeBackView, { useSwipeBackPop } from "../../components/SwipeBackView";
import { CircleBackButton, CIRCLE_BUTTON_SIZE } from "../../components/CircleButton";
import { ConfirmModal } from "../../components";
import { ExportingModal, ExportSheet } from "../../components/modals";
import PoweredByTmdb from "../../components/PoweredByTmdb";
import { APP_VERSION_LABEL } from "../../utils/appVersion";
import PacmanLoader from "../../components/PacmanLoader";
import ImportingScreen from "../../components/ImportingScreen";
import {
	FAREWELL_ART,
	FAREWELL_RATIO,
	IMPORT_CONFIRM_ART,
	IMPORT_CONFIRM_RATIO,
	IMPORT_DONE_ART,
	IMPORT_DONE_RATIO,
	IMPORT_NOTHING_ART,
	IMPORT_NOTHING_RATIO,
	IMPORT_CANCELLED_ART,
	IMPORT_CANCELLED_RATIO,
	LOGOUT_ART,
	LOGOUT_RATIO,
	ModalArt,
} from "../../components/modals/ModalArt";
import {
	cancelAccountJob,
	fetchAccountExport,
	importAccountTitles,
	shareAccountExport,
	type AccountImportResult,
} from "../../services/accountExport";
import { pickJsonFile } from "../../services/customListsFiles";
import { clearLocalProfile } from "../../services/profilePhoto";
import { CloudFunction, ProfileStackParamList, Route } from "../../types";
import { ACCOUNT_IMPORT_MAX_BYTES, ReleaseChannel, UPDATE_CHANNEL } from "../../enums";
import { INSTALLED_BUILD, UPDATES_SUPPORTED } from "../../services/appUpdate";
import { showUpdateNotification } from "../../services/updateNotifications";
import { scheduleFakeAiring, sendSampleAlerts } from "../../services/airingScheduler";
import { offeredRelease, useUpdateStore } from "../../stores/updateStore";
import {
	describeAccountExport,
	describeAccountImport,
	parseAccountExport,
	type AccountExportOptions,
	type RestoreMatch,
} from "../../utils/accountExport";
import type { ImportedList } from "../../utils/customListsIO";
import { describeImport } from "../../utils/customListsIO";
import { useCustomLists } from "../../hooks/useCustomLists";
import { trackedIdsQuery } from "../../hooks/useTrackedIds";
import { emitShowRemoved } from "../../utils";
import { useQueryClient } from "@tanstack/react-query";
import { requireOnline } from "../../utils/requireOnline";
import { useWide } from "../../hooks/useLayout";
import { SettingsPaneContext } from "./SettingsFrame";
import { LinkRow, Section } from "./NotificationControls";
import { useAppPrefsStore } from "../../stores/appPrefsStore";
import { useLocalProfile } from "../../stores/localProfileStore";
import { getActiveThemePrefs } from "../../theme/prefs";
import { calendarSummary, homeSummary } from "../../utils/appPrefs";
import { displayNameOf } from "../../utils/localProfile";
import { notifySummary } from "../../utils/notifyConfig";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import AppearanceScreen from "./AppearanceScreen";
import ProfilePrefsScreen from "./ProfilePrefsScreen";
import HomePrefsScreen from "./HomePrefsScreen";
import CalendarPrefsScreen from "./CalendarPrefsScreen";
import NotificationsScreen from "./NotificationsScreen";

/** Why a picked import file can't be read */
const IMPORT_FILE_ERRORS = {
	invalid: "That isn't a Watchloom data export.",
	newer: "This file comes from a newer version of the app. Update the app and try again.",
	empty: "There's nothing in this file to import.",
	too_large: "That file is too big to be a Watchloom data export.",
	unreadable: "Couldn't read that file.",
} as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The import result's titles line(s) */
function describeTitlesImport(r: AccountImportResult): string {
	if (r.titlesAdded === 0) {
		return `Nothing new to eat — ${r.titlesSkipped === 1 ? "that title's" : `all ${r.titlesSkipped} titles are`} already tracked!`;
	}
	const kept =
		r.titlesSkipped > 0
			? ` ${plural(r.titlesSkipped, "title was", "titles were")} already tracked and left as they were.`
			: "";
	const watched =
		r.episodesImported + r.moviesImported > 0
			? ` ${plural(r.episodesImported, "episode", "episodes")} and ${plural(r.moviesImported, "movie", "movies")} marked watched.`
			: "";
	return `${plural(r.titlesAdded, "title", "titles")} added.${kept}${watched}`;
}

/** The exporting popup's way out before the share sheet opens */
const MODAL_GONE_MS = 300;

/** A random id the running export is known by, so Cancel can stop it server-side */
const newJobId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The pages that can show beside the list */
const SETTINGS_PAGES = {
	[Route.APPEARANCE]: AppearanceScreen,
	[Route.PROFILE_PREFS]: ProfilePrefsScreen,
	[Route.HOME_PREFS]: HomePrefsScreen,
	[Route.CALENDAR_PREFS]: CalendarPrefsScreen,
	[Route.NOTIFICATIONS]: NotificationsScreen,
};
type SettingsPageRoute = keyof typeof SETTINGS_PAGES;

export default function SettingsScreen() {
	const { top, bottom } = useSafeAreaInsets();
	const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParamList>>();
	const swipeBack = useSwipeBackPop(navigation);
	const hasCompletedImport = useAuthStore((s) => s.hasCompletedImport);
	const user = useAuthStore((s) => s.user);
	const signOut = useAuthStore((s) => s.signOut);
	const [testingFCM, setTestingFCM] = useState(false);
	const [deletingAccount, setDeletingAccount] = useState(false);
	// The export running (its options, for the popup's line), and its job id — cleared by Cancel,
	// so a result that still arrives is dropped
	const [exporting, setExporting] = useState<AccountExportOptions | null>(null);
	const exportJob = useRef<string | null>(null);
	const [exportSheetVisible, setExportSheetVisible] = useState(false);
	// Import: the picked file (confirm popup), the import running, its result
	const [importFile, setImportFile] = useState<{
		matches: RestoreMatch[];
		lists: ImportedList[];
		summary: string;
	} | null>(null);
	const [importing, setImporting] = useState(false);
	// The running import's job id (Cancel takes it back by it), and Cancel pressed
	const importJob = useRef<string | null>(null);
	const cancelledJob = useRef<string | null>(null);
	const [importCancelled, setImportCancelled] = useState(false);
	// The result popup: its line(s), and whether anything new came in (its title)
	const [importResult, setImportResult] = useState<{ text: string; fed: boolean } | null>(null);
	const { planImport, applyImport } = useCustomLists(user?.uid);
	const queryClient = useQueryClient();

	const isEmailUser = user?.providerData?.some((p) => p.providerId === "password") ?? false;

	const handleChangePassword = useCallback(async () => {
		const email = user?.email;
		if (!email || !requireOnline()) return;
		try {
			await sendPasswordResetEmail(getAuth(), email);
			Alert.alert("Reset Email Sent", "Check your inbox for a password reset link.");
		} catch {
			Alert.alert("Error", "Failed to send reset email. Try again later.");
		}
	}, [user?.email]);

	const handleTestFCM = useCallback(async () => {
		if (testingFCM || !requireOnline()) return;
		setTestingFCM(true);
		try {
			const functions = getFunctions();
			await httpsCallable(functions, "testFCM")({});
			Alert.alert("Success", "Test notification sent!");
		} catch (err: any) {
			Alert.alert("Error", err.message || "Failed to send test notification.");
		} finally {
			setTestingFCM(false);
		}
	}, [testingFCM]);

	const runExport = useCallback(async (options: AccountExportOptions) => {
		if (exportJob.current || !requireOnline()) return;
		const jobId = newJobId();
		exportJob.current = jobId;
		setExporting(options);
		let data: unknown;
		try {
			data = await fetchAccountExport(options, jobId);
		} catch (err: any) {
			if (exportJob.current !== jobId) return;
			exportJob.current = null;
			setExporting(null);
			Alert.alert("Export failed", err.message || "Couldn't export your data. Try again later.");
			return;
		}
		// Cancelled meanwhile: the result is dropped
		if (exportJob.current !== jobId) return;
		exportJob.current = null;
		// The modal covers the fetch only — the share sheet is the user's turn. It opens once the
		// modal has gone (opened at once, the fading popup showed behind it)
		setExporting(null);
		await new Promise((resolve) => setTimeout(resolve, MODAL_GONE_MS));
		try {
			await shareAccountExport(data, options);
		} catch (err: any) {
			Alert.alert("Export failed", err.message || "Couldn't share your data. Try again later.");
		}
	}, []);

	const cancelExport = useCallback(() => {
		const jobId = exportJob.current;
		if (!jobId) return;
		exportJob.current = null;
		setExporting(null);
		cancelAccountJob(jobId);
	}, []);

	const pickImportFile = useCallback(async () => {
		if (!requireOnline()) return;
		const picked = await pickJsonFile(ACCOUNT_IMPORT_MAX_BYTES);
		if (!picked.ok) {
			if (picked.reason !== "canceled")
				Alert.alert("Import failed", IMPORT_FILE_ERRORS[picked.reason]);
			return;
		}
		const parsed = parseAccountExport(picked.text);
		if (!parsed.ok) {
			Alert.alert("Import failed", IMPORT_FILE_ERRORS[parsed.reason]);
			return;
		}
		setImportFile({
			matches: parsed.matches,
			lists: parsed.lists,
			summary: describeAccountImport(parsed.matches, parsed.lists),
		});
	}, []);

	const runImport = useCallback(async () => {
		const file = importFile;
		if (!file || !user || !requireOnline()) return;
		setImportFile(null);
		setImporting(true);
		const jobId = newJobId();
		importJob.current = jobId;
		// What was tracked before (cached for the session — no read when Search / Calendar loaded
		// it): a cancel drops the file's other titles from view at once
		const before = await queryClient
			.ensureQueryData(trackedIdsQuery(user.uid))
			.catch(() => new Set<number>());
		newTitles.current = file.matches.map((m) => m.tmdbId).filter((id) => !before.has(id));
		const lines: string[] = [];
		let fed = false;
		try {
			if (file.matches.length > 0) {
				const result: AccountImportResult = await importAccountTitles(
					user.uid,
					file.matches,
					jobId,
				);
				// Cancelled while it ran: the server takes it back on its own (cancelImport)
				if (cancelledJob.current === jobId) return;
				lines.push(describeTitlesImport(result));
				if (result.titlesAdded > 0) fed = true;
			}
			if (cancelledJob.current === jobId) return;
			// The lists last, and no Cancel from here: they're saved in a moment, from this device
			importJob.current = null;
			// Lists merge by name, titles already in a list are skipped
			if (file.lists.length > 0) {
				const plan = await planImport(file.lists);
				if (await applyImport(plan).catch(() => false)) {
					if (plan.listsCreated + plan.listsMerged > 0) fed = true;
					lines.push(
						plan.listsCreated + plan.listsMerged > 0
							? describeImport(plan)
							: "Your lists were already up to date.",
					);
				}
			}
			setImportResult({ text: lines.join("\n"), fed });
		} catch (err: any) {
			// Cancelled: the server stopped it and took it back — not a failure
			if (cancelledJob.current === jobId) return;
			recordError(
				getCrashlytics(),
				err instanceof Error ? err : new Error(String(err?.message ?? err)),
				"AccountImportError",
			);
			Alert.alert("Import failed", err.message || "Couldn't import that file. Try again later.");
		} finally {
			if (importJob.current === jobId) importJob.current = null;
			// Cancel already closed the import screen
			if (cancelledJob.current !== jobId) setImporting(false);
		}
	}, [importFile, user, planImport, applyImport, queryClient]);

	// Import → Cancel: done at once for the user — the popup goes, the file's new titles leave the
	// lists (optimistic). The server stops the import and takes back what it added in its own
	// time; delta sync carries the deletes to every device
	const newTitles = useRef<number[]>([]);
	const cancelImport = useCallback(() => {
		const jobId = importJob.current;
		if (!jobId) return;
		importJob.current = null;
		cancelledJob.current = jobId;
		cancelAccountJob(jobId);
		for (const id of newTitles.current) emitShowRemoved(id);
		setImporting(false);
		setImportCancelled(true);
	}, []);

	const [passwordVisible, setPasswordVisible] = useState(false);
	const [logoutVisible, setLogoutVisible] = useState(false);
	const [deleteVisible, setDeleteVisible] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);

	const handleDeleteAccount = useCallback(async () => {
		if (!requireOnline()) return;
		setDeletingAccount(true);
		setDeleteError(null);
		try {
			const functions = getFunctions();
			// Returns once the auth user is gone; the data purge carries on server-side
			await foregroundCall(() => httpsCallable(functions, CloudFunction.DELETE_ACCOUNT)({}));
			if (user) await clearLocalProfile(user.uid);
			await signOut();
		} catch (err: any) {
			recordError(
				getCrashlytics(),
				err instanceof Error ? err : new Error(String(err?.message ?? err)),
				"DeleteAccountError",
			);
			setDeleteError(err.message || "Failed to delete account.");
			setDeletingAccount(false);
		}
	}, [signOut, user]);

	// Side by side pages: the picked settings page shows beside the list instead of over it
	const wide = useWide();
	const [page, setPage] = useState<SettingsPageRoute>(Route.APPEARANCE);
	const Page = SETTINGS_PAGES[page];
	const pageRow = (
		route: SettingsPageRoute,
		icon: ComponentProps<typeof LinkRow>["icon"],
		label: string,
		value?: string,
		first = false,
	) => (
		<LinkRow
			first={first}
			icon={icon}
			label={label}
			value={value}
			opens
			picked={wide ? page === route : undefined}
			onPress={() => (wide ? setPage(route) : navigation.navigate(route))}
		/>
	);
	// What each page is set to, beside its name
	const appPrefs = useAppPrefsStore((s) => s.prefs);
	const localProfile = useLocalProfile(user?.uid);
	const alertPrefs = useNotifyPrefs();
	const alerts = alertPrefs.loaded ? notifySummary(alertPrefs.prefs, Date.now()) : undefined;

	return (
		// Swipe right from anywhere slides the page off, back to the profile
		<SwipeBackView onBack={() => navigation.goBack()} {...swipeBack} style={styles.container}>
			<View style={styles.pages}>
				<ScrollView
					style={[styles.page, { paddingTop: top }]}
					// Fills the screen so the TMDB credit sits at the bottom (below the rows when they
					// run longer); the scroll view's top padding isn't part of its content height
					contentContainerStyle={[styles.content, { paddingBottom: top + bottom + spacing.lg }]}
				>
					<View style={styles.headerRow}>
						<CircleBackButton onPress={() => navigation.goBack()} />
						<Text allowFontScaling={false} style={styles.headerTitle}>
							Settings
						</Text>
						<View style={styles.headerSpacer} />
					</View>
					<Section title="Preferences">
						{pageRow(Route.APPEARANCE, "color-palette-outline", "Appearance", themeSummary(getActiveThemePrefs()), true)}
						{pageRow(Route.NOTIFICATIONS, "notifications-outline", "Notifications", alerts)}
					</Section>

					<Section title="Pages">
						{pageRow(Route.HOME_PREFS, "home-outline", "Home", homeSummary(appPrefs), true)}
						{pageRow(Route.CALENDAR_PREFS, "calendar-outline", "Calendar", calendarSummary(appPrefs))}
						{pageRow(Route.PROFILE_PREFS, "person-outline", "Profile", displayNameOf(localProfile, user?.displayName))}
					</Section>

					<Section title="Your data">
						<LinkRow
							first
							icon="sync-outline"
							label={hasCompletedImport ? "Re-sync TV Time Data" : "Import TV Time Data"}
							hint="Bring in what you watched on TV Time"
							opens
							onPress={() => navigation.navigate(Route.IMPORT_DATA)}
						/>
						<LinkRow
							icon="download-outline"
							label="Export My Data"
							hint="Save your titles, history and lists to a file"
							disabled={!!exporting}
							onPress={() => requireOnline() && setExportSheetVisible(true)}
						/>
						<LinkRow
							icon="document-outline"
							label="Import Data"
							hint="Add titles and lists from a Watchloom export"
							disabled={importing}
							onPress={pickImportFile}
						/>
					</Section>

					{__DEV__ && (
						<Section title="Debug">
							<LinkRow
								first
								label="Send Test Notification"
								disabled={testingFCM}
								onPress={handleTestFCM}
							/>
						</Section>
					)}

					{/* Staging / dev builds: the in-app update test flow (docs/testing/in-app-update.md) */}
					{UPDATES_SUPPORTED && UPDATE_CHANNEL === ReleaseChannel.DEV && <UpdateTestSection />}

					{isEmailUser && (
						<Section title="Account">
							<LinkRow
								first
								icon="key-outline"
								label="Change Password"
								hint={`Emails a reset link to ${user?.email}`}
								onPress={() => requireOnline() && setPasswordVisible(true)}
							/>
						</Section>
					)}

					{/* Apart from the cards: what ends the session, and the account */}
					<View style={styles.exits}>
						<TouchableOpacity
							style={[styles.exitButton, styles.logoutButton]}
							onPress={() => setLogoutVisible(true)}
							accessibilityRole="button"
						>
							<Text style={styles.logoutText}>Log Out</Text>
						</TouchableOpacity>
						<TouchableOpacity
							style={[styles.exitButton, styles.deleteButton]}
							onPress={() => {
								if (!requireOnline()) return;
								setDeleteError(null);
								setDeleteVisible(true);
							}}
							accessibilityRole="button"
						>
							<Text style={styles.deleteText}>Delete Account & Data</Text>
						</TouchableOpacity>
					</View>

					<View style={styles.credit}>
						<PoweredByTmdb />
						{/* The very bottom, dim: which build this is (support / bug reports) */}
						<Text style={styles.version}>{APP_VERSION_LABEL}</Text>
					</View>

					<ConfirmModal
						visible={passwordVisible}
						title="Change Your Password?"
						hint={`We'll email a reset link to ${user?.email}. Your password stays the same until you use it.`}
						confirmLabel="Send Email"
						confirmColor={colors.primary}
						onConfirm={() => {
							setPasswordVisible(false);
							handleChangePassword();
						}}
						onClose={() => setPasswordVisible(false)}
					/>

					<ConfirmModal
						visible={logoutVisible}
						title="Until Next Time"
						image={<ModalArt source={LOGOUT_ART} ratio={LOGOUT_RATIO} />}
						hint="You can sign back in any time — your watchlist and history stay saved."
						confirmLabel="Log Out"
						onConfirm={() => {
							// Signing back in needs a connection: offline it would lock the user out of
							// the cached app until they're online again
							if (!requireOnline()) return;
							setLogoutVisible(false);
							signOut();
						}}
						onClose={() => setLogoutVisible(false)}
					/>

					<ConfirmModal
						visible={deleteVisible}
						title="Is This Goodbye?"
						image={<ModalArt source={FAREWELL_ART} ratio={FAREWELL_RATIO} />}
						hint="This will permanently delete your account and all data. This cannot be undone. Want a copy first?"
						error={deleteError}
						holdLabel="Hold to Delete"
						loading={deletingAccount}
						onConfirm={handleDeleteAccount}
						leadLabel="Export My Data First"
						leadColor={colors.primary}
						onLead={() => {
							setDeleteVisible(false);
							setExportSheetVisible(true);
						}}
						onClose={() => setDeleteVisible(false)}
					/>

					<ExportSheet
						visible={exportSheetVisible}
						onClose={() => setExportSheetVisible(false)}
						onExport={runExport}
					/>

					<ConfirmModal
						visible={!!importFile}
						title="Is That Data?!"
						image={<ModalArt source={IMPORT_CONFIRM_ART} ratio={IMPORT_CONFIRM_RATIO} />}
						hint={
							importFile
								? `${importFile.summary}! I'm gonna eat it all! Don't worry — the stuff you already track stays exactly how it is. I won't eat anything twice! Heads up: you can't use the app while I'm eating.`
								: undefined
						}
						confirmLabel="Import"
						confirmColor={colors.primary}
						onConfirm={runImport}
						onClose={() => setImportFile(null)}
					/>

					<ConfirmModal
						visible={!!importResult}
						title={importResult?.fed === false ? "Huh? That's It?" : "Shishishi! I'm Stuffed!"}
						image={
							importResult?.fed === false ? (
								<ModalArt source={IMPORT_NOTHING_ART} ratio={IMPORT_NOTHING_RATIO} />
							) : (
								<ModalArt source={IMPORT_DONE_ART} ratio={IMPORT_DONE_RATIO} />
							)
						}
						hint={importResult?.text}
						confirmLabel="Done"
						confirmColor={colors.primary}
						hideCancel
						onConfirm={() => setImportResult(null)}
						onClose={() => setImportResult(null)}
					/>

					<ExportingModal
						visible={!!exporting}
						detail={exporting ? describeAccountExport(exporting) : undefined}
						onCancel={cancelExport}
					/>
					{/* Settings → Import Data: the import screen (as TV Time's), Pac-Man instead of the
				    spinner. A full-screen Modal over Settings — the app is held while it runs */}
					<Modal visible={importing} animationType="fade" onRequestClose={() => {}}>
						<ImportingScreen
							title="Gobbling up data"
							hint="Om nom nom"
							loader={<PacmanLoader background={colors.background} />}
							lines={[
								"This may take several minutes depending on how much is in your file.",
								"You'll be notified once the import is complete.",
							]}
							onCancel={cancelImport}
						/>
					</Modal>

					<ConfirmModal
						visible={importCancelled}
						title="Okay! I Put It All Back!"
						image={<ModalArt source={IMPORT_CANCELLED_ART} ratio={IMPORT_CANCELLED_RATIO} />}
						hint="Import cancelled — nothing from that file was kept."
						confirmLabel="Done"
						confirmColor={colors.primary}
						hideCancel
						onConfirm={() => setImportCancelled(false)}
						onClose={() => setImportCancelled(false)}
					/>
				</ScrollView>
				{wide && (
					<View style={styles.page}>
						<SettingsPaneContext.Provider value={true}>
							<Page />
						</SettingsPaneContext.Provider>
					</View>
				)}
			</View>
		</SwipeBackView>
	);
}

/**
 * Update test flow: pretend the channel's latest build is newer than this one (optionally forced),
 * reset "Not now", or show the new-version notification — all against the real latest staging APK
 */
function UpdateTestSection() {
	const { release, simulation, simulate, clearSkip } = useUpdateStore();
	const offered = offeredRelease({ release, simulation });
	const [crash, setCrash] = useState(false);
	if (crash) throw new Error("Test crash from Settings");
	const row = (label: string, onPress: () => void, disabled = false) => (
		<LinkRow label={label} onPress={onPress} disabled={disabled} />
	);
	return (
		<Section title="Updates (test)">
			<Text style={styles.updateStatus}>
				{`Installed build ${INSTALLED_BUILD} · channel ${UPDATE_CHANNEL}: ${
					release ? `v${release.version} (${release.build})` : "no release yet"
				}${simulation ? ` · simulating${simulation.force ? " force" : ""}` : ""}`}
			</Text>
			{row("Simulate Update", () => simulate({ force: false }), !release)}
			{row("Simulate Force Update", () => simulate({ force: true }), !release)}
			{row("Stop Simulation", () => simulate(null), !simulation)}
			{row('Reset "Not Now"', clearSkip)}
			{row("Show Update Notification", () => offered && showUpdateNotification(offered), !offered)}
			{row("Schedule Fake Airing In 2 Min", () => scheduleFakeAiring().catch(() => {}))}
			{row("Send Sample Alerts", () => sendSampleAlerts().catch(() => {}))}
			{row("Show Error Screen", () => setCrash(true))}
		</Section>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	container: {
		flex: 1,
		backgroundColor: colors.background,
	},
	content: { flexGrow: 1 },
	// The list, and beside it (open foldable) the picked page
	pages: { flex: 1, flexDirection: "row" },
	page: { flex: 1 },
	// Pushed to the bottom of the page by its auto top margin
	credit: { marginTop: "auto", paddingTop: spacing.xl },
	updateStatus: { ...typography.caption, padding: spacing.md },
	version: { ...typography.caption, color: colors.textMuted, textAlign: "center", marginTop: spacing.md },
	headerRow: {
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.sm,
	},
	headerSpacer: { width: CIRCLE_BUTTON_SIZE },
	headerTitle: {
		...typography.title,
		flex: 1,
		textAlign: "center",
		fontSize: 18,
	},
	exits: { marginTop: spacing.xl, marginHorizontal: spacing.lg, gap: spacing.md },
	exitButton: { height: 50, borderRadius: 8, alignItems: "center", justifyContent: "center" },
	logoutButton: { backgroundColor: colors.destructiveRed },
	logoutText: { ...typography.subtitle, fontSize: 15, color: colors.onPrimary },
	deleteButton: {
		backgroundColor: colors.surfaceLight,
		borderWidth: 1,
		borderColor: colors.border,
	},
	deleteText: {
		...typography.subtitle,
		fontSize: 15,
		color: colors.destructiveRed,
	},
}));
