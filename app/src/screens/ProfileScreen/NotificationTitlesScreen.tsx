import React, { useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from "react-native";
import { ACCORDION_MS } from "../../components/AccordionArrow";
import ConfirmModal from "../../components/modals/ConfirmModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { SETTINGS_RADIUS, colors, spacing, typography, themedStyles } from "../../theme";
import { SettingsFrame, SettingsHeader } from "./SettingsFrame";
import { MediaType } from "../../enums";
import { localDate, titleSilenced } from "../../utils/notifyConfig";
import { dayLabel } from "../../utils/notifyEvents";
import { useAlwaysStretches } from "../../hooks/useAlwaysStretches";
import { useNotifyPrefs } from "../../hooks/useNotifyPrefs";
import { listTrackedTitles } from "../../services/airingScheduler";
import { SwitchRow } from "./NotificationControls";

const DAY_MS = 24 * 60 * 60 * 1000;

interface TitleRow {
	docId: string;
	title: string;
	mediaType: MediaType;
}

/** Settings → Notifications → Choose titles: mute a show or movie (for a week, a month, for good) or alert only for a few */
export default function NotificationTitlesScreen() {
	const { top, bottom } = useSafeAreaInsets();
	const { onLayout, minHeight } = useAlwaysStretches();
	const { prefs, edit } = useNotifyPrefs();
	const [titles, setTitles] = useState<TitleRow[]>([]);
	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		listTrackedTitles()
			.then(setTitles)
			.catch(() => {})
			.finally(() => setLoaded(true));
	}, []);

	const now = Date.now();
	// The title being muted (its popup asks for how long; Cancel leaves it alone)
	const [muting, setMuting] = useState<{ docId: string; title: string } | null>(null);
	const muteFor = (days: number | null) => {
		if (!muting) return;
		const { docId } = muting;
		edit((p) => void (p.muted[docId] = days === null ? 0 : Date.now() + days * DAY_MS));
		setMuting(null);
	};
	const mute = (docId: string, title: string) => setMuting({ docId, title });
	const unmute = (docId: string) => edit((p) => void delete p.muted[docId]);
	const toggleSolo = (docId: string) =>
		edit((p) => void (p.solo = p.solo.includes(docId) ? p.solo.filter((d) => d !== docId) : [...p.solo, docId]));

	const status = (docId: string): string => {
		const until = prefs.muted[docId];
		if (until !== undefined && (until === 0 || until > now)) {
			return until === 0 ? "Muted" : `Muted until ${dayLabel(localDate(until))}`;
		}
		if (prefs.soloOnly) return prefs.solo.includes(docId) ? "Alerts on" : "Not chosen";
		return "Alerts on";
	};

	return (
		<SettingsFrame style={styles.container}>
			<View style={{ paddingTop: top }}>
				<SettingsHeader title="Choose titles" />
			</View>
			<FlatList
				data={titles}
				keyExtractor={(t) => t.docId}
				onLayout={onLayout}
				contentContainerStyle={{ minHeight, paddingBottom: bottom + spacing.lg }}
				ListHeaderComponent={
					<View style={styles.card}>
						<SwitchRow
							first
							label="Only chosen titles"
							hint="Alerts only for the titles you star below"
							value={prefs.soloOnly}
							onChange={(v) => edit((p) => void (p.soloOnly = v))}
						/>
					</View>
				}
				ListEmptyComponent={
					loaded ? <Text style={styles.empty}>Track a show or a movie and it appears here.</Text> : null
				}
				renderItem={({ item }) => {
					const silenced = titleSilenced(prefs, item.docId, now);
					const mutedNow = prefs.muted[item.docId] !== undefined && (prefs.muted[item.docId] === 0 || prefs.muted[item.docId] > now);
					const chosen = prefs.solo.includes(item.docId);
					return (
						<View style={styles.row}>
							<View style={styles.textWrap}>
								<Text style={[styles.rowText, silenced && styles.dim]} numberOfLines={1}>
									{item.title}
								</Text>
								<Text style={styles.rowHint}>
									{item.mediaType === MediaType.MOVIE ? "Movie" : "Show"} · {status(item.docId)}
								</Text>
							</View>
							{prefs.soloOnly ? (
								<Reanimated.View entering={FadeIn.duration(ACCORDION_MS)} exiting={FadeOut.duration(ACCORDION_MS)}>
								<TouchableOpacity
									onPress={() => toggleSolo(item.docId)}
									hitSlop={8}
									accessibilityRole="button"
									accessibilityLabel={chosen ? `Remove ${item.title} from chosen titles` : `Choose ${item.title}`}
									style={styles.iconButton}
								>
									<Ionicons name={chosen ? "star" : "star-outline"} size={22} color={chosen ? colors.primary : colors.textMuted} />
								</TouchableOpacity>
								</Reanimated.View>
							) : null}
							<TouchableOpacity
								onPress={() => (mutedNow ? unmute(item.docId) : mute(item.docId, item.title))}
								hitSlop={8}
								accessibilityRole="button"
								accessibilityLabel={mutedNow ? `Unmute ${item.title}` : `Mute ${item.title}`}
								style={styles.iconButton}
							>
								<Ionicons
									name={mutedNow ? "notifications-off" : "notifications-outline"}
									size={22}
									color={mutedNow ? colors.destructiveRed : colors.textMuted}
								/>
							</TouchableOpacity>
						</View>
					);
				}}
			/>
			<ConfirmModal
				visible={muting !== null}
				title={`Mute ${muting?.title ?? ""}?`}
				hint="No alerts for it until the mute ends."
				confirmLabel="For a week"
				confirmColor={colors.primary}
				onConfirm={() => muteFor(7)}
				secondaryLabel="For a month"
				onSecondary={() => muteFor(30)}
				tertiaryLabel="Until I unmute"
				onTertiary={() => muteFor(null)}
				onClose={() => setMuting(null)}
			/>
		</SettingsFrame>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background },
		card: {
			marginVertical: spacing.md,
			marginHorizontal: spacing.lg,
			backgroundColor: colors.surface,
			borderRadius: SETTINGS_RADIUS,
			overflow: "hidden",
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			marginHorizontal: spacing.lg,
			paddingVertical: spacing.md,
			borderBottomWidth: 1,
			borderBottomColor: colors.border,
		},
		textWrap: { flex: 1 },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		dim: { color: colors.textMuted },
		rowHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
		iconButton: { padding: spacing.xs },
		empty: { ...typography.caption, color: colors.textMuted, textAlign: "center", marginTop: spacing.xl },
	}),
);
