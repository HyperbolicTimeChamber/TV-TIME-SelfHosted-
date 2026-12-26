import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, AppState, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Notifications from "expo-notifications";
import * as Battery from "expo-battery";
import * as IntentLauncher from "expo-intent-launcher";
import { colors, spacing, typography, themedStyles } from "../../theme";
import { SettingsFrame, SettingsHeader } from "./SettingsFrame";
import { ProfileStackParamList, Route } from "../../types";
import {
	AlertPriority,
	EpisodeScope,
	LockVisibility,
	NotifyPreset,
	PictureStyle,
} from "../../enums";
import { NOTIFICATIONS_FOOTER } from "../../utils/settingsOptions";
import {
	applyPreset,
	LEAD_STEP_MIN,
	LIMITS,
	PRESET_LABELS,
	localDate,
	presetOf,
	snoozedUntil,
	summariesSummary,
} from "../../utils/notifyConfig";
import { clockLabel, dayLabel } from "../../utils/notifyEvents";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import { buildSampleAlerts, sendSampleAlert, type SampleAlert } from "../../services/airingScheduler";
import { Collapse } from "../../components/AccordionArrow";
import ConfirmModal from "../../components/modals/ConfirmModal";
import OptionsSheet, { type SheetOption } from "../../components/modals/OptionsSheet";
import {
	Choices,
	Detail,
	HourStepper,
	LinkRow,
	NumberSlider,
	Row,
	Section,
	SwitchRow,
	hourLabel,
} from "./NotificationControls";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The test-alert picker's row icons, by sample key */
const SAMPLE_ICONS: Record<string, SheetOption["icon"]> = {
	episode: "tv-outline",
	episodes: "albums-outline",
	premiere: "sparkles-outline",
	finale: "flag-outline",
	batch: "layers-outline",
	morning: "moon-outline",
	movie: "film-outline",
	reminder: "alarm-outline",
	headsup: "notifications-outline",
	digest: "calendar-outline",
	daily: "today-outline",
	backlog: "time-outline",
	ended: "stop-circle-outline",
	newseason: "add-circle-outline",
	moved: "swap-horizontal-outline",
	nudge: "refresh-outline",
	plain: "chatbubble-outline",
};

/** How long a snooze lasts: a number of days (the slider), or until it's turned off */
enum Snooze {
	DAYS = "days",
	FOREVER = "forever",
}
const SNOOZE_OPTIONS = [
	{ value: Snooze.DAYS, label: "For a while" },
	{ value: Snooze.FOREVER, label: "Until I turn it off" },
];
const PRESET_OPTIONS = (Object.keys(PRESET_LABELS) as NotifyPreset[])
	.filter((value) => value !== NotifyPreset.CUSTOM)
	.map((value) => ({ value, label: PRESET_LABELS[value].label }));
const SCOPE_OPTIONS = [
	{ value: EpisodeScope.CAUGHT_UP, label: "Caught up" },
	{ value: EpisodeScope.WATCHING, label: "Watching" },
	{ value: EpisodeScope.TRACKED, label: "All tracked" },
];
const SCOPE_HINTS: Record<EpisodeScope, string> = {
	[EpisodeScope.CAUGHT_UP]: "Shows you're watching and have no unwatched episodes of",
	[EpisodeScope.WATCHING]: "Every show you're watching, caught up or not",
	[EpisodeScope.TRACKED]: "Every show you track that isn't paused",
};
const PICTURE_OPTIONS = [
	{ value: PictureStyle.RICH, label: "With picture" },
	{ value: PictureStyle.PLAIN, label: "Text only" },
];
const PRIORITY_OPTIONS = [
	{ value: AlertPriority.HIGH, label: "Pop up" },
	{ value: AlertPriority.DEFAULT, label: "Normal" },
	{ value: AlertPriority.LOW, label: "Silent" },
];
const VISIBILITY_OPTIONS = [
	{ value: LockVisibility.PUBLIC, label: "Show all" },
	{ value: LockVisibility.PRIVATE, label: "Hide details" },
	{ value: LockVisibility.SECRET, label: "Hide it" },
];

/** Date + hour of a snooze end, e.g. "Fri 20 Nov, 8:00 pm" */
const when = (ms: number) => `${dayLabel(localDate(ms))}, ${clockLabel(ms)}`;

/** Settings → Notifications: per-device alert settings (saved on this device, no network) + what blocks them */
export default function NotificationsScreen() {
	const { top } = useSafeAreaInsets();
	const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParamList>>();
	const { prefs, edit, reset: resetPrefs } = useNotifyPrefs();
	const [permissionDenied, setPermissionDenied] = useState(false);
	const [batteryRestricted, setBatteryRestricted] = useState(false);
	const [testMessage, setTestMessage] = useState("");

	// What blocks alerts: re-read on return from the system settings
	const checkStatus = useCallback(async () => {
		if (Platform.OS !== "android") return;
		const permission = await Notifications.getPermissionsAsync().catch(() => null);
		setPermissionDenied(permission ? !permission.granted : false);
		const optimised = await Battery.isBatteryOptimizationEnabledAsync().catch(() => false);
		setBatteryRestricted(optimised);
	}, []);
	useEffect(() => {
		checkStatus();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") checkStatus();
		});
		return () => sub.remove();
	}, [checkStatus]);

	const now = Date.now();
	const snoozedTo = snoozedUntil(prefs, now);
	const snoozeForever = prefs.pause.on && prefs.pause.until === 0;
	const snoozed = snoozeForever || snoozedTo > 0;
	const snoozeDays = snoozedTo ? Math.max(1, Math.ceil((snoozedTo - now) / DAY_MS)) : 1;
	const setSnoozeDays = (days: number) => edit((p) => void (p.pause = { on: true, until: Date.now() + days * DAY_MS }));
	const setSnooze = (value: Snooze) => {
		if (value === Snooze.DAYS) setSnoozeDays(snoozeDays);
		else edit((p) => void (p.pause = { on: true, until: 0 }));
	};
	const toggleSnooze = (on: boolean) => {
		if (on) setSnoozeDays(1);
		else edit((p) => void (p.pause = { on: false, until: 0 }));
	};
	const setAway = (days: number) =>
		edit((p) => {
			p.vacation = { on: true, from: localDate(Date.now()), to: localDate(Date.now() + (days - 1) * DAY_MS) };
		});
	const awayDays = prefs.vacation.on && prefs.vacation.from && prefs.vacation.to
		? Math.round((Date.parse(`${prefs.vacation.to}T00:00:00`) - Date.parse(`${prefs.vacation.from}T00:00:00`)) / DAY_MS) + 1
		: 0;

	// Movie reminders: up to two, each a number of days before release
	const remindFirst = prefs.movies.remindDays[0] ?? 7;
	const remindSecond = prefs.movies.remindDays[1] ?? null;
	const setReminders = (first: number, second: number | null) =>
		edit((p) => void (p.movies.remindDays = second === null || second === first ? [first] : [first, second]));

	const preset = presetOf(prefs);
	// Custom switched off with a mix of one's own: the presets come back with none picked, and nothing changes until
	// one is
	const [picking, setPicking] = useState(false);
	const custom = prefs.customMix || (preset === NotifyPreset.CUSTOM && !picking);
	const setCustom = (on: boolean) => {
		setPicking(!on && preset === NotifyPreset.CUSTOM);
		edit((p) => void (p.customMix = on));
	};
	const mutedCount = Object.keys(prefs.muted).length;
	const titlesHint = prefs.soloOnly
		? `Only ${prefs.solo.length} chosen title${prefs.solo.length === 1 ? "" : "s"} alert`
		: mutedCount > 0
			? `${mutedCount} muted`
			: "Mute a show or movie, or only follow a few";

	// "Send a test alert": pick which kind to preview (built with the current look settings)
	const [picker, setPicker] = useState<{ samples: SampleAlert[]; realTitles: boolean } | null>(null);
	const openPicker = async () => {
		const built = await buildSampleAlerts(prefs).catch(() => null);
		if (built) setPicker(built);
	};
	const sendSample = async (sample: SampleAlert) => {
		const ok = await sendSampleAlert(sample, prefs).catch(() => false);
		setTestMessage(ok ? `Sent “${sample.label}”. It should appear in a moment.` : "Couldn't send: check that notifications are allowed for Watchloom.");
	};

	const [advanced, setAdvanced] = useState(false);
	const [resetOpen, setResetOpen] = useState(false);
	const reset = () => {
		resetPrefs();
		setResetOpen(false);
	};

	return (
		<SettingsFrame style={styles.container}>
			<ScrollView style={{ paddingTop: top }} contentContainerStyle={styles.scrollContent}>
				<SettingsHeader title="Notifications" />

				{permissionDenied || batteryRestricted ? (
					<Section>
						{permissionDenied ? (
							<Row
								first
								label="Open the system notification settings"
								onPress={() => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS)}
							>
								<View style={styles.textWrap}>
									<Text style={[styles.rowText, styles.rowTextDanger]}>Notifications are off for Watchloom</Text>
									<Text style={styles.rowHint}>Tap to open the system settings</Text>
								</View>
							</Row>
						) : null}
						{batteryRestricted ? (
							<Row
								first={!permissionDenied}
								label="Open the system battery settings"
								onPress={() => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS)}
							>
								<View style={styles.textWrap}>
									<Text style={styles.rowText}>Battery optimisation may delay alerts</Text>
									<Text style={styles.rowHint}>Tap to open the system battery settings</Text>
								</View>
							</Row>
						) : null}
					</Section>
				) : null}

				{/* Pause / away */}
				<Section title="Pause">
					<SwitchRow
						first
						label="Snooze all alerts"
						hint={
							snoozedTo
								? `Snoozed until ${when(snoozedTo)}`
								: snoozeForever
									? "Snoozed until you turn this off"
									: "Alerts are on"
						}
						value={snoozed}
						onChange={toggleSnooze}
					/>
					<Collapse open={snoozed}>
						<Detail>
							<Choices options={SNOOZE_OPTIONS} value={snoozeForever ? Snooze.FOREVER : Snooze.DAYS} onChange={setSnooze} />
						</Detail>
						<Collapse open={snoozedTo > 0}>
							<Detail label="Snooze for" unit="days">
								<NumberSlider label="Snooze days" value={snoozeDays} limit={LIMITS.snoozeDays} unit="day" onChange={setSnoozeDays} />
							</Detail>
						</Collapse>
					</Collapse>
					<SwitchRow
						label="Vacation mode"
						hint={
							prefs.vacation.on && awayDays > 0
								? `Nothing alerts ${dayLabel(prefs.vacation.from)} to ${dayLabel(prefs.vacation.to)}`
								: "Nothing alerts while you're away"
						}
						value={prefs.vacation.on}
						onChange={(on) => (on ? setAway(7) : edit((p) => void (p.vacation = { on: false, from: "", to: "" })))}
					/>
					<Collapse open={prefs.vacation.on}>
						<Detail label="Away for" unit="days, starting today">
							<NumberSlider label="Away days" value={Math.max(1, awayDays)} limit={LIMITS.awayDays} unit="day" onChange={setAway} />
						</Detail>
					</Collapse>
				</Section>

				{/* Presets */}
				<Section title="Quick setup">
					<Collapse open={!custom}>
						<Detail own first hint={preset === NotifyPreset.CUSTOM ? "Pick one to replace your own mix" : PRESET_LABELS[preset].hint}>
							<Choices
								options={PRESET_OPTIONS}
								value={preset === NotifyPreset.CUSTOM ? null : preset}
								onChange={(value) => {
									setPicking(false);
									edit((p) => Object.assign(p, applyPreset(p, value)));
								}}
							/>
						</Detail>
					</Collapse>
					<SwitchRow
						first={custom}
						label="Custom"
						hint="Your own mix, set with the switches below"
						value={custom}
						onChange={setCustom}
					/>
				</Section>

				{/* Episodes and seasons */}
				<Section title="Shows">
					<SwitchRow
						first
						label="New episodes"
						hint="When an episode of a show you track airs"
						value={prefs.episodes.on}
						onChange={(v) => edit((p) => void (p.episodes.on = v))}
					/>
					<Collapse open={prefs.episodes.on}>
						<Detail label="Which shows" hint={SCOPE_HINTS[prefs.episodes.scope]}>
							<Choices options={SCOPE_OPTIONS} value={prefs.episodes.scope} onChange={(v) => edit((p) => void (p.episodes.scope = v))} />
						</Detail>
						<Detail label="How long before it airs" unit="minutes" hint="Only for episodes with an exact air time">
							<NumberSlider
								label="Minutes before it airs"
								value={prefs.episodes.leadMin}
								limit={LIMITS.leadSteps}
								step={LEAD_STEP_MIN}
								unit="minute"
								zero="On time"
								onChange={(v) => edit((p) => void (p.episodes.leadMin = v))}
							/>
						</Detail>
						<SwitchRow
							label="Skip specials"
							hint="Leave out season 0 extras"
							value={prefs.episodes.skipSpecials}
							onChange={(v) => edit((p) => void (p.episodes.skipSpecials = v))}
						/>
					</Collapse>
					<SwitchRow
						label="Season premieres"
						hint="When a new season of a show you track starts"
						value={prefs.premieres.on}
						onChange={(v) => edit((p) => void (p.premieres.on = v))}
					/>
					<Collapse open={prefs.premieres.on}>
						<SwitchRow
							label="Heads-up the day before"
							value={prefs.premieres.dayBefore}
							onChange={(v) => edit((p) => void (p.premieres.dayBefore = v))}
						/>
					</Collapse>
					<SwitchRow
						label="Season finales"
						hint="The last episode of a season, or the series finale when the show ends"
						value={prefs.finales.on}
						onChange={(v) => edit((p) => void (p.finales.on = v))}
					/>
					<SwitchRow
						label="Show ended or cancelled"
						hint="When a show you track gets its final status"
						value={prefs.seriesEnded.on}
						onChange={(v) => edit((p) => void (p.seriesEnded.on = v))}
					/>
					<SwitchRow
						label="New season announced"
						hint="When a new season shows up for a show you track"
						value={prefs.newSeason.on}
						onChange={(v) => edit((p) => void (p.newSeason.on = v))}
					/>
					<SwitchRow
						label="Air date changed"
						hint="When an episode moves to another day or time"
						value={prefs.dateChanged.on}
						onChange={(v) => edit((p) => void (p.dateChanged.on = v))}
					/>
				</Section>

				{/* Movies */}
				<Section title="Movies">
					<SwitchRow
						first
						label="Movie releases"
						hint="The day a movie on your list comes out"
						value={prefs.movies.releaseOn}
						onChange={(v) => edit((p) => void (p.movies.releaseOn = v))}
					/>
					<SwitchRow
						label="Upcoming movie reminders"
						hint="A heads-up before a movie on your list is released"
						value={prefs.movies.remindOn}
						onChange={(v) => edit((p) => void (p.movies.remindOn = v))}
					/>
					<Collapse open={prefs.movies.remindOn}>
						<Detail label="Remind me" unit="days before release">
							<NumberSlider
								label="Reminder days before release"
								value={remindFirst}
								limit={LIMITS.remindDays}
								unit="day"
								onChange={(v) => setReminders(v, remindSecond)}
							/>
						</Detail>
						<SwitchRow
							label="Second reminder"
							value={remindSecond !== null}
							onChange={(on) => setReminders(remindFirst, on ? (remindFirst === 1 ? 7 : 1) : null)}
						/>
						<Collapse open={remindSecond !== null}>
							<Detail label="And again" unit="days before release">
								<NumberSlider
									label="Second reminder days before release"
									value={remindSecond ?? 1}
									limit={LIMITS.remindDays}
									unit="day"
									onChange={(v) => setReminders(remindFirst, v)}
								/>
							</Detail>
						</Collapse>
					</Collapse>
				</Section>

				{/* Titles */}
				<Section title="Titles & timing">
					<LinkRow
						first
						icon="film-outline"
						label="Choose titles"
						hint={titlesHint}
						opens
						onPress={() => navigation.navigate(Route.NOTIFICATION_TITLES)}
					/>
					<LinkRow
						icon="calendar-outline"
						label="Summaries & reminders"
						value={summariesSummary(prefs)}
						opens
						onPress={() => navigation.navigate(Route.NOTIFICATION_SUMMARIES)}
					/>
					<LinkRow
						icon="moon-outline"
						label="Quiet hours"
						value={prefs.quiet.on ? `${hourLabel(prefs.quiet.startHour)} – ${hourLabel(prefs.quiet.endHour)}` : "Off"}
						opens
						onPress={() => navigation.navigate(Route.QUIET_HOURS)}
					/>
				</Section>

				{/* Look and sound */}
				<Section title="Look & sound">
					<Detail own first label="Alert style" hint="Text only also saves a little data">
						<Choices options={PICTURE_OPTIONS} value={prefs.look.picture} onChange={(v) => edit((p) => void (p.look.picture = v))} />
					</Detail>
					<SwitchRow
						label="Spoiler-safe"
						hint="Episodes by number only: no title, no still from the episode"
						value={prefs.look.spoilerSafe}
						onChange={(v) => edit((p) => void (p.look.spoilerSafe = v))}
					/>
					<Detail own label="How it appears">
						<Choices options={PRIORITY_OPTIONS} value={prefs.look.priority} onChange={(v) => edit((p) => void (p.look.priority = v))} />
					</Detail>
					<Detail own label="On the lock screen">
						<Choices options={VISIBILITY_OPTIONS} value={prefs.look.visibility} onChange={(v) => edit((p) => void (p.look.visibility = v))} />
					</Detail>
					<SwitchRow label="Sound" value={prefs.look.sound} onChange={(v) => edit((p) => void (p.look.sound = v))} />
					<SwitchRow label="Vibration" value={prefs.look.vibrate} onChange={(v) => edit((p) => void (p.look.vibrate = v))} />
					<Row label="Send a test alert" onPress={openPicker}>
						<View style={styles.textWrap}>
							<Text style={styles.rowText}>Send a test alert</Text>
							<Text style={styles.rowHint}>{testMessage || "See how your alerts look and sound"}</Text>
						</View>
					</Row>
				</Section>

				{/* Rarely changed: closed until asked for */}
				<Section>
					<LinkRow
						first
						icon="options-outline"
						label="Advanced"
						hint="Planning ahead, alerts per day, default time and grouping"
						expanded={advanced}
						onPress={() => setAdvanced((open) => !open)}
					/>
					<Collapse open={advanced}>
						<View style={styles.advanced}>
							<Detail own first inline label="Alerts with only a date" hint="Episodes without an exact air time, movie releases and reminders">
								<HourStepper label="Default alert time" value={prefs.timing.defaultHour} onChange={(v) => edit((p) => void (p.timing.defaultHour = v))} />
							</Detail>
							<Detail own label="Plan ahead" unit="days" hint="How far in advance alerts are scheduled">
								<NumberSlider
									label="Plan ahead days"
									value={prefs.timing.horizonDays}
									limit={LIMITS.horizonDays}
									unit="day"
									onChange={(v) => edit((p) => void (p.timing.horizonDays = v))}
								/>
							</Detail>
							<Detail own label="Most alerts per day" hint="Extras fold into one alert. 0 = no limit">
								<NumberSlider
									label="Most alerts per day"
									value={prefs.timing.maxPerDay}
									limit={LIMITS.maxPerDay}
									unit="alert"
									zero="No limit"
									onChange={(v) => edit((p) => void (p.timing.maxPerDay = v))}
								/>
							</Detail>
							<SwitchRow
								label="Group overnight alerts"
								hint="Several shows held by quiet hours arrive as one"
								value={prefs.grouping.overnight}
								onChange={(v) => edit((p) => void (p.grouping.overnight = v))}
							/>
							<SwitchRow
								label="Combine episodes of one show"
								hint="Off: every episode gets its own alert"
								value={prefs.grouping.combineEpisodes}
								onChange={(v) => edit((p) => void (p.grouping.combineEpisodes = v))}
							/>
							<Detail own label="Rows in an expanded alert">
								<NumberSlider
									label="Rows in an expanded alert"
									value={prefs.grouping.maxRows}
									limit={LIMITS.maxRows}
									unit="row"
									onChange={(v) => edit((p) => void (p.grouping.maxRows = v))}
								/>
							</Detail>
						</View>
					</Collapse>
				</Section>

				<Section>
					<Row first label="Reset notification settings" onPress={() => setResetOpen(true)}>
						<Text style={[styles.rowText, styles.rowTextDanger]}>Reset to defaults</Text>
					</Row>
				</Section>
				<Text style={styles.footer}>{NOTIFICATIONS_FOOTER}</Text>
			</ScrollView>

			<ConfirmModal
				visible={resetOpen}
				title="Reset notifications?"
				hint="Every setting here goes back to its default. Muted titles are cleared too."
				confirmLabel="Reset"
				onConfirm={reset}
				onClose={() => setResetOpen(false)}
			/>
			<OptionsSheet
				visible={picker !== null}
				title="Send a test alert"
				subtitle={
					picker?.realTitles
						? "Built from your shows and look settings"
						: "Sample names, no pictures yet"
				}
				options={(picker?.samples ?? []).map((s) => ({
					key: s.key,
					label: s.label,
					hint: s.hint,
					icon: SAMPLE_ICONS[s.key] ?? "notifications-outline",
					onPress: () => {
						sendSample(s);
					},
				}))}
				onClose={() => setPicker(null)}
			/>
		</SettingsFrame>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background },
		scrollContent: { paddingBottom: spacing.xl },
		textWrap: { flex: 1 },
		advanced: { borderTopWidth: 1, borderTopColor: colors.border },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		rowTextDanger: { color: colors.destructiveRed },
		rowHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
		footer: {
			...typography.caption,
			color: colors.textMuted,
			textAlign: "center",
			marginHorizontal: spacing.lg,
			marginVertical: spacing.lg,
		},
	}),
);
