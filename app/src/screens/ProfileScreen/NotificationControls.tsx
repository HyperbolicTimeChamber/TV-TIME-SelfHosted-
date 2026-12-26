import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import SquashSwitch from "../../components/SquashSwitch";
import TickSlider from "../../components/TickSlider";
import { colors, spacing, typography, themedStyles } from "../../theme";
import { DAY_NAMES, type NumberLimit } from "../../utils/notifyConfig";
import { unitLabel } from "../../utils/sliderMath";

/** Building blocks of the settings pages: a card, switch rows, chip pickers, sliders, an hour stepper */

/** "9 am", "12 pm", "midnight" */
export function hourLabel(hour: number): string {
	if (hour === 0) return "12 am";
	if (hour === 12) return "12 pm";
	return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}

export function Section({ title, children }: { title?: string; children: React.ReactNode }) {
	return (
		<View style={styles.section}>
			{title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
			{children}
		</View>
	);
}

/** A card row; `first` drops the divider above it */
export function Row({
	first,
	children,
	onPress,
	label,
}: {
	first?: boolean;
	children: React.ReactNode;
	onPress?: () => void;
	label?: string;
}) {
	const body = <View style={[styles.row, !first && styles.rowDivider]}>{children}</View>;
	if (!onPress) return body;
	return (
		<TouchableOpacity activeOpacity={0.7} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
			{body}
		</TouchableOpacity>
	);
}

export function SwitchRow({
	label,
	hint,
	value,
	onChange,
	first,
}: {
	label: string;
	hint?: string;
	value: boolean;
	onChange: (value: boolean) => void;
	first?: boolean;
}) {
	return (
		<Row first={first}>
			<View style={styles.textWrap}>
				<Text style={styles.rowText}>{label}</Text>
				{hint ? <Text style={styles.hint}>{hint}</Text> : null}
			</View>
			<SquashSwitch value={value} onValueChange={onChange} accessibilityLabel={label} />
		</Row>
	);
}

/**
 * A detail under a switch: label on top, its control below, indented as a child of the row above.
 * `flush`: it stands on its own, in line with the card's title. `unit`: what its slider counts, after the label
 */
export function Detail({
	label,
	unit,
	hint,
	flush,
	children,
}: {
	label: string;
	unit?: string;
	hint?: string;
	flush?: boolean;
	children: React.ReactNode;
}) {
	return (
		<View style={[styles.detail, flush && styles.detailFlush]}>
			<Text style={styles.detailLabel}>
				{label}
				{unit ? <Text style={styles.detailUnit}> ({unit})</Text> : null}
			</Text>
			{hint ? <Text style={styles.hint}>{hint}</Text> : null}
			<View style={styles.detailControl}>{children}</View>
		</View>
	);
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
	return (
		<TouchableOpacity
			style={[styles.chip, selected && styles.chipOn]}
			onPress={onPress}
			activeOpacity={0.7}
			accessibilityRole="button"
			accessibilityState={{ selected }}
			accessibilityLabel={label}
		>
			<Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
		</TouchableOpacity>
	);
}

/** One choice of several */
export function Chips<T extends string | number>({
	options,
	value,
	onChange,
}: {
	options: { value: T; label: string }[];
	value: T | null;
	onChange: (value: T) => void;
}) {
	return (
		<View style={styles.chips}>
			{options.map((o) => (
				<Chip key={String(o.value)} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
			))}
		</View>
	);
}

/** Any number of choices; at least `min` stay selected */
export function MultiChips<T extends string | number>({
	options,
	value,
	onChange,
	min = 0,
}: {
	options: { value: T; label: string }[];
	value: T[];
	onChange: (value: T[]) => void;
	min?: number;
}) {
	return (
		<View style={styles.chips}>
			{options.map((o) => {
				const selected = value.includes(o.value);
				return (
					<Chip
						key={String(o.value)}
						label={o.label}
						selected={selected}
						onPress={() => {
							if (selected && value.length <= min) return;
							onChange(selected ? value.filter((v) => v !== o.value) : [...value, o.value]);
						}}
					/>
				);
			})}
		</View>
	);
}

const DAY_OPTIONS = DAY_NAMES.map((label, value) => ({ value, label }));

/** One weekday */
export function WeekdayChips({ value, onChange }: { value: number; onChange: (day: number) => void }) {
	return <Chips options={DAY_OPTIONS} value={value} onChange={onChange} />;
}

/** Several weekdays (at least one) */
export function WeekdaysChips({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
	return <MultiChips options={DAY_OPTIONS} value={value} onChange={onChange} min={1} />;
}

/** A whole-number slider. `unit` words the value for a screen reader ("day" → "5 days"), `zero` words 0 ("No limit") */
export function NumberSlider({
	value,
	limit,
	onChange,
	unit,
	zero,
	label,
}: {
	value: number;
	limit: NumberLimit;
	onChange: (value: number) => void;
	unit: string;
	zero?: string;
	label: string;
}) {
	const none = value === 0 ? zero : undefined;
	return (
		<TickSlider
			value={value}
			limit={limit}
			onChange={onChange}
			label={label}
			words={none ?? `${value} ${unitLabel(value, unit)}`}
			bubble={none}
		/>
	);
}

/** − 9 am + (wraps around midnight) */
export function HourStepper({ value, onChange, label }: { value: number; onChange: (hour: number) => void; label: string }) {
	const step = (d: number) => onChange((value + d + 24) % 24);
	return (
		<View style={styles.stepper}>
			<TouchableOpacity
				style={styles.stepButton}
				onPress={() => step(-1)}
				accessibilityRole="button"
				accessibilityLabel={`${label}: earlier`}
				hitSlop={6}
			>
				<Text style={styles.stepGlyph}>−</Text>
			</TouchableOpacity>
			<Text style={styles.stepValue} accessibilityLabel={`${label}: ${hourLabel(value)}`}>
				{hourLabel(value)}
			</Text>
			<TouchableOpacity
				style={styles.stepButton}
				onPress={() => step(1)}
				accessibilityRole="button"
				accessibilityLabel={`${label}: later`}
				hitSlop={6}
			>
				<Text style={styles.stepGlyph}>+</Text>
			</TouchableOpacity>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		section: {
			marginTop: spacing.lg,
			marginHorizontal: spacing.lg,
			backgroundColor: colors.surface,
			borderRadius: 8,
			overflow: "hidden",
		},
		sectionTitle: {
			...typography.caption,
			color: colors.textMuted,
			paddingHorizontal: spacing.md,
			paddingTop: spacing.md,
			paddingBottom: spacing.xs,
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			paddingVertical: spacing.md,
			paddingHorizontal: spacing.md,
		},
		rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
		textWrap: { flex: 1 },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		hint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
		detail: {
			paddingHorizontal: spacing.md,
			paddingBottom: spacing.md,
			paddingLeft: spacing.xl,
		},
		detailFlush: { paddingLeft: spacing.md, paddingTop: spacing.xs },
		detailLabel: { ...typography.caption, color: colors.text },
		detailUnit: { color: colors.textMuted },
		detailControl: { marginTop: spacing.xs },
		chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, paddingRight: spacing.md },
		chip: {
			paddingHorizontal: spacing.md,
			paddingVertical: 7,
			borderRadius: 16,
			backgroundColor: colors.border,
		},
		chipOn: { backgroundColor: colors.primary },
		chipText: { ...typography.caption, color: colors.text },
		chipTextOn: { color: colors.onPrimary, fontWeight: "700" },
		stepper: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		stepButton: {
			width: 34,
			height: 34,
			borderRadius: 17,
			backgroundColor: colors.border,
			alignItems: "center",
			justifyContent: "center",
		},
		stepGlyph: { ...typography.subtitle, color: colors.text, lineHeight: 22 },
		stepValue: { ...typography.subtitle, fontSize: 15, color: colors.text, minWidth: 56, textAlign: "center" },
	}),
);
