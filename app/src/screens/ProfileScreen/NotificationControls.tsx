import React, { type ComponentProps } from "react";
import { Pressable, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AccordionArrow from "../../components/AccordionArrow";
import SlidingTabs from "../../components/SlidingTabs";
import SquashSwitch from "../../components/SquashSwitch";
import TickSlider from "../../components/TickSlider";
import { colors, spacing, typography, themedStyles } from "../../theme";
import { DAY_NAMES, type NumberLimit } from "../../utils/notifyConfig";
import { unitLabel } from "../../utils/sliderMath";

/** Building blocks of the settings pages: a card, switch rows, one-line choices, sliders, an hour stepper */

/** "9 am", "12 pm", "midnight" */
export function hourLabel(hour: number): string {
	if (hour === 0) return "12 am";
	if (hour === 12) return "12 pm";
	return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}

/** A group of settings: its title above, its rows in one card */
export function Section({ title, children }: { title?: string; children: React.ReactNode }) {
	return (
		<View style={styles.group}>
			{title ? (
				<Text style={styles.sectionTitle} accessibilityRole="header">
					{title}
				</Text>
			) : null}
			<View style={styles.section}>{children}</View>
		</View>
	);
}

/** A card row, lit while pressed; `first` drops the divider above it */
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
	const row = [styles.row, !first && styles.rowDivider];
	if (!onPress) return <View style={row}>{children}</View>;
	return (
		<Pressable
			style={({ pressed }) => [row, pressed && styles.rowPressed]}
			onPress={onPress}
			// A row around a switch: the switch is what a screen reader finds
			accessible={!!label}
			accessibilityRole="button"
			accessibilityLabel={label}
		>
			{children}
		</Pressable>
	);
}

/**
 * A row that does something: icon, name, a line on what it is, its current value. The chevron means it opens a page;
 * `expanded` turns it into one that opens and closes more rows
 */
export function LinkRow({
	icon,
	label,
	hint,
	value,
	onPress,
	opens = false,
	expanded,
	picked,
	disabled,
	first,
}: {
	icon?: ComponentProps<typeof Ionicons>["name"];
	label: string;
	hint?: string;
	value?: string;
	onPress: () => void;
	opens?: boolean;
	expanded?: boolean;
	/** Its page shows beside the list (two-page layout) */
	picked?: boolean;
	disabled?: boolean;
	first?: boolean;
}) {
	return (
		<Pressable
			style={({ pressed }) => [
				styles.row,
				styles.linkRow,
				!first && styles.rowDivider,
				(picked || pressed) && styles.rowPressed,
				disabled && styles.rowOff,
			]}
			onPress={onPress}
			disabled={disabled}
			accessibilityRole="button"
			accessibilityLabel={[label, value].filter(Boolean).join(", ")}
			accessibilityHint={hint}
			accessibilityState={{ selected: picked, expanded, disabled }}
		>
			{icon ? <Ionicons name={icon} size={20} color={colors.primary} /> : null}
			<View style={styles.textWrap}>
				<Text style={styles.rowText}>{label}</Text>
				{hint ? <Text style={styles.hint}>{hint}</Text> : null}
			</View>
			{value ? (
				<Text style={styles.rowValue} numberOfLines={1}>
					{value}
				</Text>
			) : null}
			{expanded !== undefined ? (
				<AccordionArrow
					open={expanded}
					size={18}
					icon={<Ionicons name="chevron-down" size={18} color={colors.textMuted} />}
				/>
			) : opens ? (
				<Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
			) : null}
		</Pressable>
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
		<Row first={first} onPress={() => onChange(!value)}>
			<View style={styles.textWrap}>
				<Text style={styles.rowText}>{label}</Text>
				{hint ? <Text style={styles.hint}>{hint}</Text> : null}
			</View>
			<SquashSwitch value={value} onValueChange={onChange} accessibilityLabel={label} />
		</Row>
	);
}

/**
 * A setting with its control below. Under a switch it belongs to that row; `own`: a row of its own, with the divider
 * above unless `first`. No `label` when the card's title already says it. `unit`: what its slider counts, after the
 * label. `inline`: a small control beside the label
 */
export function Detail({
	label,
	unit,
	hint,
	own,
	first,
	inline,
	children,
}: {
	label?: string;
	unit?: string;
	hint?: string;
	own?: boolean;
	first?: boolean;
	inline?: boolean;
	children: React.ReactNode;
}) {
	const words = (
		<>
			{label ? (
				<Text style={own ? styles.rowText : styles.detailLabel}>
					{label}
					{unit ? <Text style={styles.detailUnit}> ({unit})</Text> : null}
				</Text>
			) : null}
			{hint ? <Text style={styles.hint}>{hint}</Text> : null}
		</>
	);
	return (
		<View style={[styles.detail, own && styles.detailOwn, own && !first && styles.rowDivider, inline && styles.detailInline]}>
			{inline ? <View style={styles.textWrap}>{words}</View> : words}
			<View style={!inline && (label || hint) ? styles.detailControl : null}>{children}</View>
		</View>
	);
}

/** One choice of a few, in one line: the pill glides to the pick (Search's TV / Movies tabs) */
export function Choices<T extends string | number>({
	options,
	value,
	onChange,
}: {
	options: { value: T; label: string }[];
	/** null: none picked yet */
	value: T | null;
	onChange: (value: T) => void;
}) {
	return (
		<SlidingTabs
			style={styles.choices}
			tabs={options.map((o) => ({ key: String(o.value), label: o.label }))}
			activeKey={value === null ? "" : String(value)}
			onTabPress={(key) => {
				const picked = options.find((o) => String(o.value) === key);
				if (picked && picked.value !== value) onChange(picked.value);
			}}
		/>
	);
}

const DAY_OPTIONS = DAY_NAMES.map((label, value) => ({ value, label }));

/** One weekday */
export function WeekdayChoice({ value, onChange }: { value: number; onChange: (day: number) => void }) {
	return <Choices options={DAY_OPTIONS} value={value} onChange={onChange} />;
}

/** Several weekdays (at least one), in the look of `Choices` */
export function WeekdaysChoice({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
	return (
		<View style={styles.days}>
			{DAY_OPTIONS.map((day) => {
				const selected = value.includes(day.value);
				return (
					<TouchableOpacity
						key={day.value}
						style={[styles.day, selected && styles.dayOn]}
						onPress={() => {
							if (selected && value.length === 1) return;
							onChange(selected ? value.filter((v) => v !== day.value) : [...value, day.value]);
						}}
						activeOpacity={0.7}
						accessibilityRole="checkbox"
						accessibilityState={{ checked: selected }}
						accessibilityLabel={day.label}
					>
						<Text allowFontScaling={false} style={[styles.dayText, selected && styles.dayTextOn]}>
							{day.label}
						</Text>
					</TouchableOpacity>
				);
			})}
		</View>
	);
}

/** A whole-number slider. `unit` words the value for a screen reader ("day" → "5 days"), `zero` words 0 ("No limit").
 *  `step`: the value moves by this much per mark, and `limit` counts marks */
export function NumberSlider({
	value,
	limit,
	onChange,
	unit,
	zero,
	step = 1,
	label,
}: {
	value: number;
	limit: NumberLimit;
	onChange: (value: number) => void;
	unit: string;
	zero?: string;
	step?: number;
	label: string;
}) {
	const none = value === 0 ? zero : undefined;
	return (
		<TickSlider
			value={value / step}
			limit={limit}
			onChange={(marks) => onChange(marks * step)}
			shown={value}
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
		group: { marginTop: spacing.xl, marginHorizontal: spacing.lg },
		section: {
			backgroundColor: colors.surface,
			borderRadius: 8,
			overflow: "hidden",
		},
		sectionTitle: {
			...typography.caption,
			color: colors.textSecondary,
			textTransform: "uppercase",
			letterSpacing: 0.8,
			paddingHorizontal: spacing.md,
			marginBottom: spacing.sm,
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			paddingVertical: spacing.md,
			paddingHorizontal: spacing.md,
		},
		linkRow: { minHeight: 52 },
		rowPressed: { backgroundColor: colors.surfaceLight },
		rowOff: { opacity: 0.4 },
		rowValue: { ...typography.body, color: colors.textSecondary, flexShrink: 1, maxWidth: "50%" },
		rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
		textWrap: { flex: 1 },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		hint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
		detail: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
		detailOwn: { paddingTop: spacing.md },
		detailInline: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		detailLabel: { ...typography.caption, color: colors.text },
		detailUnit: { color: colors.textMuted },
		detailControl: { marginTop: spacing.sm },
		// The tabs' own bar (Search) folds away: only the track, on the card
		choices: { backgroundColor: "transparent", borderTopWidth: 0, paddingHorizontal: 0, paddingVertical: 0 },
		days: {
			flexDirection: "row",
			gap: 2,
			padding: 3,
			borderRadius: 14,
			backgroundColor: colors.surfaceLight,
		},
		day: { flex: 1, minHeight: 34, alignItems: "center", justifyContent: "center", borderRadius: 11 },
		dayOn: { backgroundColor: colors.primary },
		dayText: { ...typography.caption, fontWeight: "600", color: colors.textSecondary },
		dayTextOn: { color: colors.onPrimary },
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
