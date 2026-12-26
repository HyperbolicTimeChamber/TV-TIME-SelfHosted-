import React, { type ComponentProps } from "react";
import { Pressable, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AccordionArrow from "../../components/AccordionArrow";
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
		detail: {
			paddingHorizontal: spacing.md,
			paddingBottom: spacing.md,
			paddingLeft: spacing.xl,
		},
		detailFlush: { paddingLeft: spacing.md, paddingTop: spacing.md },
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
