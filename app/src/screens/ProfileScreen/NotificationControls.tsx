import React, { useContext, useState } from "react";
import { Pressable, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import Icon from "../../components/Icon";
import { IconName } from "../../enums";
import AccordionArrow, { Collapse } from "../../components/AccordionArrow";
import HourWheel from "../../components/HourWheel";
import SlidingTabs from "../../components/SlidingTabs";
import SquashSwitch from "../../components/SquashSwitch";
import TickSlider from "../../components/TickSlider";
import { SETTINGS_PAD, SETTINGS_RADIUS, colors, spacing, typography, themedStyles } from "../../theme";
import { RowTouchContext } from "../../hooks/useStopDrift";
import { DAY_NAMES, weekdaysLabel, type NumberLimit } from "../../utils/notifyConfig";
import { unitLabel } from "../../utils/sliderMath";

/** Building blocks of the settings pages: a card, switch rows, one-line choices, sliders, a time scroller */

const DAY_SIZE = 36;

/** "9 am", "12 pm", "midnight" */
export function hourLabel(hour: number): string {
	if (hour === 0) return "12 am";
	if (hour === 12) return "12 pm";
	return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}

/** A group of settings: its title above, its rows in one card. `bare`: on the page itself, no card behind them */
export function Section({
	title,
	bare,
	children,
}: {
	title?: string;
	bare?: boolean;
	children: React.ReactNode;
}) {
	return (
		<View style={styles.group}>
			{title ? (
				<Text style={styles.sectionTitle} accessibilityRole="header">
					{title}
				</Text>
			) : null}
			<View style={[styles.section, bare && styles.sectionBare]}>{children}</View>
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
	const touched = useContext(RowTouchContext);
	const row = [styles.row, !first && styles.rowDivider];
	if (!onPress) return <View style={row}>{children}</View>;
	return (
		<Pressable
			style={({ pressed }) => [row, pressed && styles.rowPressed]}
			onPress={onPress}
			onTouchStart={() => touched?.(onPress)}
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
	live,
}: {
	icon?: IconName;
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
	/** The hint reports on the row's own action: read out as it changes */
	live?: boolean;
}) {
	const touched = useContext(RowTouchContext);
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
			onTouchStart={() => !disabled && touched?.(onPress)}
			disabled={disabled}
			accessibilityRole="button"
			accessibilityLabel={[label, value, live && hint].filter(Boolean).join(", ")}
			accessibilityHint={live ? undefined : hint}
			accessibilityLiveRegion={live ? "polite" : undefined}
			accessibilityState={{ selected: picked, expanded, disabled }}
		>
			{icon ? <Icon name={icon} size={20} color={colors.primary} /> : null}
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
					icon={<Icon name={IconName.CHEVRON_DOWN} size={18} color={colors.textMuted} />}
				/>
			) : opens ? (
				<Icon name={IconName.CHEVRON_FORWARD} size={18} color={colors.textMuted} />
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
	note,
	own,
	first,
	inline,
	children,
}: {
	label?: string;
	unit?: string;
	hint?: string;
	/** Under the control: what the pick means */
	note?: string;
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
			{note ? <Text style={[styles.hint, styles.note]}>{note}</Text> : null}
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

/** The week in one line, as in Samsung's alarms: a letter each, the picked ones in a circle, Sunday in red */
function DayCircles({
	picked,
	onPress,
	role,
}: {
	picked: number[];
	onPress: (day: number) => void;
	role: "radio" | "checkbox";
}) {
	return (
		<View style={styles.days}>
			{DAY_NAMES.map((name, day) => {
				const selected = picked.includes(day);
				return (
					<TouchableOpacity
						key={name}
						style={[styles.day, selected && styles.dayOn]}
						onPress={() => onPress(day)}
						activeOpacity={0.7}
						hitSlop={4}
						accessibilityRole={role}
						accessibilityState={{ checked: selected }}
						accessibilityLabel={name}
					>
						<Text
							allowFontScaling={false}
							style={[styles.dayText, day === 0 && styles.dayTextSunday, selected && styles.dayTextOn]}
						>
							{name[0]}
						</Text>
					</TouchableOpacity>
				);
			})}
		</View>
	);
}

/** One weekday, named above ("Every Sun") */
export function WeekdayChoice({ value, onChange }: { value: number; onChange: (day: number) => void }) {
	return (
		<Detail label={weekdaysLabel([value])}>
			<DayCircles role="radio" picked={[value]} onPress={onChange} />
		</Detail>
	);
}

/** Several weekdays (at least one), named above ("Every Mon, Tue") */
export function WeekdaysChoice({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
	return (
		<Detail label={weekdaysLabel(value)}>
			<DayCircles
				role="checkbox"
				picked={value}
				onPress={(day) => {
					const selected = value.includes(day);
					if (selected && value.length === 1) return;
					onChange(selected ? value.filter((d) => d !== day) : [...value, day]);
				}}
			/>
		</Detail>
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

/** A time on the hour: tapped, it opens the phone's time scroller under it. One at a time keeps the page's scroll free */
export function HourRow({
	label,
	hint,
	value,
	onChange,
	own,
	first,
}: {
	label: string;
	hint?: string;
	value: number;
	onChange: (hour: number) => void;
	own?: boolean;
	first?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const touched = useContext(RowTouchContext);
	const toggle = () => setOpen((was) => !was);
	return (
		<View>
			<Detail inline own={own} first={first} label={label} hint={hint}>
				<Pressable
					style={({ pressed }) => [styles.time, pressed && styles.timePressed]}
					onPress={toggle}
					onTouchStart={() => touched?.(toggle)}
					hitSlop={8}
					accessibilityRole="button"
					accessibilityLabel={`${label}: ${hourLabel(value)}`}
					accessibilityState={{ expanded: open }}
				>
					<Text style={[styles.timeText, open && styles.timeTextOpen]}>{hourLabel(value)}</Text>
				</Pressable>
			</Detail>
			<Collapse open={open}>
				<View style={styles.wheel}>
					<HourWheel label={label} words={hourLabel(value)} value={value} onChange={onChange} />
				</View>
			</Collapse>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		group: { marginTop: spacing.xl, marginHorizontal: spacing.lg },
		section: {
			backgroundColor: colors.surface,
			borderRadius: SETTINGS_RADIUS,
			overflow: "hidden",
		},
		sectionBare: { backgroundColor: "transparent" },
		sectionTitle: {
			...typography.caption,
			color: colors.textSecondary,
			textTransform: "uppercase",
			letterSpacing: 0.8,
			paddingHorizontal: SETTINGS_PAD,
			marginBottom: spacing.sm,
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: SETTINGS_PAD,
		},
		linkRow: { minHeight: 52 },
		rowPressed: { backgroundColor: colors.surfaceLight },
		rowOff: { opacity: 0.4 },
		rowValue: { ...typography.body, color: colors.textSecondary, flexShrink: 1, maxWidth: "50%" },
		rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
		textWrap: { flex: 1 },
		rowText: { ...typography.subtitle, fontSize: 15, color: colors.text },
		hint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
		detail: { paddingHorizontal: SETTINGS_PAD, paddingBottom: SETTINGS_PAD },
		detailOwn: { paddingTop: SETTINGS_PAD },
		detailInline: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		detailLabel: { ...typography.caption, color: colors.text },
		detailUnit: { color: colors.textMuted },
		note: { marginTop: spacing.sm },
		detailControl: { marginTop: spacing.sm },
		// The tabs' own bar (Search) folds away: only the track, on the card
		choices: { backgroundColor: "transparent", borderTopWidth: 0, paddingHorizontal: 0, paddingVertical: 0 },
		days: { flexDirection: "row", justifyContent: "space-between" },
		day: { width: DAY_SIZE, height: DAY_SIZE, borderRadius: DAY_SIZE / 2, alignItems: "center", justifyContent: "center" },
		dayOn: { backgroundColor: colors.primary },
		dayText: { ...typography.body, fontSize: 16, fontWeight: "500", color: colors.text },
		dayTextSunday: { color: colors.destructiveRed },
		dayTextOn: { color: colors.onPrimary, fontWeight: "700" },
		time: {
			minWidth: 84,
			alignItems: "center",
			paddingVertical: spacing.sm,
			paddingHorizontal: spacing.md,
			borderRadius: 11,
			backgroundColor: colors.surfaceLight,
		},
		timePressed: { opacity: 0.7 },
		timeText: { ...typography.subtitle, fontSize: 15, color: colors.text, fontVariant: ["tabular-nums"] },
		timeTextOpen: { color: colors.primary },
		wheel: { paddingHorizontal: SETTINGS_PAD, paddingBottom: SETTINGS_PAD },
	}),
);
