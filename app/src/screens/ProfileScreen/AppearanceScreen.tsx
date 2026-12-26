import React, { useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	View,
	Text,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	colors,
	spacing,
	typography,
	themedStyles,
	ACCENT_OPTIONS,
	THEME_OPTIONS,
} from "../../theme";
import { getActiveThemePrefs, setThemePrefs } from "../../theme/prefs";
import type { ThemePrefs } from "../../theme";
import { Section } from "./NotificationControls";
import ThemePreview from "./ThemePreview";
import { SettingsFrame, SettingsHeader } from "./SettingsFrame";

/** Theme (dark / light / system) and accent color. Applies at once: the app remounts on the change */
export default function AppearanceScreen() {
	const { top } = useSafeAreaInsets();
	// This screen remounts with the rest of the tree, so reading the live prefs is enough
	const prefs = getActiveThemePrefs();
	// The option being applied: the whole app remounts on the change, which holds the JS thread
	// for a moment. Its spinner (native, keeps turning meanwhile) shows the tap landed, and every
	// other tap waits — repeated taps queued one remount after another
	const [pending, setPending] = useState<string | null>(null);
	const apply = (key: string, next: ThemePrefs) => {
		if (pending) return;
		if (next.mode === prefs.mode && next.accent === prefs.accent) return;
		setPending(key);
		// Two frames: the spinner is on screen before the remount starts
		requestAnimationFrame(() => requestAnimationFrame(() => setThemePrefs(next)));
	};

	return (
		<SettingsFrame style={styles.container}>
			<ScrollView style={{ paddingTop: top }}>
				<SettingsHeader title="Appearance" />

				<Section title="Preview">
					<ThemePreview />
				</Section>

				<Section title="Theme">
					{THEME_OPTIONS.map((option, i) => (
						<Pressable
							key={option.mode}
							style={({ pressed }) => [styles.row, i > 0 && styles.rowDivider, pressed && styles.rowPressed]}
							disabled={!!pending}
							onPress={() => apply(option.mode, { ...prefs, mode: option.mode })}
						>
							<Text style={styles.rowText}>{option.label}</Text>
							{pending === option.mode ? (
								<ActivityIndicator size="small" color={colors.primary} style={styles.radioSpinner} />
							) : (
								<View style={[styles.radio, option.mode === prefs.mode && styles.radioOn]}>
									{option.mode === prefs.mode ? <View style={styles.radioDot} /> : null}
								</View>
							)}
						</Pressable>
					))}
				</Section>

				<Section title="Accent color">
					<View style={styles.swatches}>
						{ACCENT_OPTIONS.map((option) => (
							<TouchableOpacity
								key={option.id}
								style={styles.swatchWrap}
								disabled={!!pending}
								onPress={() => apply(option.id, { ...prefs, accent: option.id })}
							>
								<View style={[styles.swatch, option.id === prefs.accent && styles.swatchOn]}>
									<View style={[styles.swatchFill, { backgroundColor: option.primary }]} />
									{option.accent !== option.primary && (
										<View style={[styles.swatchHalf, { backgroundColor: option.accent }]} />
									)}
									{pending === option.id && (
										<View style={styles.swatchBusy}>
											<ActivityIndicator size="small" color={colors.onImage} />
										</View>
									)}
								</View>
								<Text style={styles.swatchLabel}>{option.label}</Text>
							</TouchableOpacity>
						))}
					</View>
				</Section>
			</ScrollView>
		</SettingsFrame>
	);
}

const SWATCH = 44;

const styles = themedStyles(() =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background },
		row: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			paddingVertical: spacing.lg,
			paddingHorizontal: spacing.md,
		},
		rowPressed: { backgroundColor: colors.surfaceLight },
		rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		radio: {
			width: 20,
			height: 20,
			borderRadius: 10,
			borderWidth: 2,
			borderColor: colors.textMuted,
			alignItems: "center",
			justifyContent: "center",
		},
		radioOn: { borderColor: colors.primary },
		radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
		// Same footprint as the radio it replaces: the row doesn't shift
		radioSpinner: { width: 20, height: 20 },
		swatches: {
			flexDirection: "row",
			flexWrap: "wrap",
			gap: spacing.lg,
			padding: spacing.md,
		},
		swatchWrap: { alignItems: "center", gap: spacing.xs },
		swatch: {
			width: SWATCH,
			height: SWATCH,
			borderRadius: SWATCH / 2,
			overflow: "hidden",
			borderWidth: 2,
			borderColor: "transparent",
		},
		swatchOn: { borderColor: colors.text },
		swatchFill: { ...StyleSheet.absoluteFill },
		/** Classic: today's blue accent as the lower half of the red swatch */
		swatchHalf: {
			position: "absolute",
			left: 0,
			right: 0,
			bottom: 0,
			height: "50%",
		},
		swatchBusy: {
			...StyleSheet.absoluteFill,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.badgeOverlay,
		},
		swatchLabel: { ...typography.caption, color: colors.textSecondary },
	}),
);
