import React, { cloneElement, isValidElement, type ReactNode } from "react";
import {
	View,
	Text,
	TouchableOpacity,
	ActivityIndicator,
	StyleSheet,
} from "react-native";
// Drawer buttons: gesture-handler Pressables (BottomSheet's first-tap fix)
import { Pressable } from "react-native-gesture-handler";
import AnimatedModal from "./AnimatedModal";
import HoldToConfirm from "../HoldToConfirm";
import SlideToConfirm from "../SlideToConfirm";
import BottomSheet, { SHEET_HANDLE_BLOCK, SHEET_RADIUS } from "./BottomSheet";
import { ModalBackdrop } from "./ModalArt";
import { usePaneWidth } from "../../hooks/useLayout";
import { colors, spacing, typography, themedStyles } from "../../theme";

interface Props {
	visible: boolean;
	title: string;
	/** Art between the title and the hint (see ModalArt: logo, poster, character art) */
	image?: ReactNode;
	hint?: string;
	error?: string | null;
	confirmLabel?: string;
	confirmColor?: string;
	/** Spinner in the confirm button; the other buttons are locked while it runs */
	loading?: boolean;
	onConfirm: () => void;
	/** Optional choice ABOVE the confirm button (e.g. "Export My Data First" over a destructive Delete) */
	leadLabel?: string;
	leadColor?: string;
	onLead?: () => void;
	/** Optional second choice under the confirm button (e.g. "Just This One") */
	secondaryLabel?: string;
	secondaryColor?: string;
	onSecondary?: () => void;
	/** Optional third choice under the secondary one (e.g. "Just Mark It") */
	tertiaryLabel?: string;
	onTertiary?: () => void;
	cancelLabel?: string;
	/** Image flush with the top of the popup (full-bleed art); a shown title is laid over it in black.
	 *  Automatic for a ModalBackdrop, which hosts the title itself over a top shade */
	imageAtTop?: boolean;
	/** No title (the image / hint say it all) */
	hideTitle?: boolean;
	/** No Cancel (tapping outside still closes). Drawers never have one: pulling them down
	 *  or tapping outside cancels */
	hideCancel?: boolean;
	/** A bottom drawer instead of a centred popup (the banner confirms: backdrop art on top) */
	drawer?: boolean;
	/** Drawer only: the question under the art ("Do You Want to Pause This Show?"); default: the
	 *  title (a drawer shows its title there, not over the art) */
	question?: string;
	/** Drawer only: one slide-to-confirm bar ("Slide to Pause") in place of the buttons */
	slideLabel?: string;
	/** Popup only: the confirm answer has to be held ("Hold to Delete"), for what can't be undone */
	holdLabel?: string;
	onClose: () => void;
}

/** Longest answer that still fits half the popup */
const BESIDE_MAX_CHARS = 16;

/** Every confirm / choice popup: title, image, hint, then the answers along its bottom edge, split by hairlines */
export default function ConfirmModal({
	visible,
	title,
	image,
	hint,
	error,
	confirmLabel = "Confirm",
	confirmColor,
	loading = false,
	onConfirm,
	leadLabel,
	leadColor,
	onLead,
	secondaryLabel,
	secondaryColor,
	onSecondary,
	tertiaryLabel,
	onTertiary,
	cancelLabel = "Cancel",
	imageAtTop = false,
	hideTitle = false,
	hideCancel = false,
	drawer = false,
	question,
	slideLabel,
	holdLabel,
	onClose,
}: Props) {
	const screenW = usePaneWidth();
	if (drawer) {
		return (
			<ConfirmDrawer
				visible={visible}
				title={title}
				image={image}
				hint={hint}
				error={error}
				confirmLabel={confirmLabel}
				confirmColor={confirmColor}
				loading={loading}
				onConfirm={onConfirm}
				leadLabel={leadLabel}
				leadColor={leadColor}
				onLead={onLead}
				secondaryLabel={secondaryLabel}
				secondaryColor={secondaryColor}
				onSecondary={onSecondary}
				tertiaryLabel={tertiaryLabel}
				onTertiary={onTertiary}
				cancelLabel={cancelLabel}
				hideTitle={hideTitle}
				hideCancel={hideCancel}
				onClose={onClose}
				question={question}
				slideLabel={slideLabel}
				bannerWidth={screenW}
			/>
		);
	}
	// Photo art: up to the popup's top edge, the title on its own top shade
	const photo = isValidElement(image) && image.type === ModalBackdrop;
	const atTop = (imageAtTop || photo) && image != null;
	// Two answers sit side by side; more of them (or a long one) go under each other
	const choices = [secondaryLabel && onSecondary, tertiaryLabel && onTertiary].some(Boolean);
	const beside =
		!choices && !hideCancel && (holdLabel ?? confirmLabel).length <= BESIDE_MAX_CHARS;
	const action = (label: string, onPress: () => void, fill: string, busy = false) => {
		// As words the brand red reads as a warning: a harmless answer is plain
		const color = fill === colors.primary ? colors.text : fill;
		return (
		<TouchableOpacity
			style={[styles.action, beside && label !== leadLabel && styles.actionHalf, loading && !busy && styles.actionOff]}
			onPress={onPress}
			disabled={loading}
			accessibilityRole="button"
		>
			{busy ? (
				<ActivityIndicator size="small" color={color} />
			) : (
				<Text style={[styles.actionText, { color }]} numberOfLines={1} adjustsFontSizeToFit>
					{label}
				</Text>
			)}
		</TouchableOpacity>
		);
	};
	return (
		<AnimatedModal
			visible={visible}
			onClose={() => {
				if (!loading) onClose();
			}}
		>
			<View style={styles.content}>
				{atTop ? (
					<View style={styles.imageTop}>
						{photo && !hideTitle
							? cloneElement(image as React.ReactElement<{ heading?: string }>, { heading: title })
							: image}
						{!photo && !hideTitle && (
							<Text style={[styles.title, styles.titleOnImage]} pointerEvents="none">
								{title}
							</Text>
						)}
					</View>
				) : (
					<>
						{!hideTitle && <Text style={styles.title}>{title}</Text>}
						{image != null && <View style={styles.image}>{image}</View>}
					</>
				)}
				{hint ? <Text style={styles.hint}>{hint}</Text> : null}
				{error ? <Text style={styles.error}>{error}</Text> : null}
				<View style={styles.actions}>
					{leadLabel && onLead ? action(leadLabel, onLead, leadColor ?? colors.primary) : null}
					<View style={beside ? styles.actionsBeside : undefined}>
						{holdLabel ? (
							<HoldToConfirm label={holdLabel} onConfirm={onConfirm} loading={loading} />
						) : (
							action(confirmLabel, onConfirm, confirmColor ?? colors.destructiveRed, loading)
						)}
						{secondaryLabel && onSecondary
							? action(secondaryLabel, onSecondary, secondaryColor ?? colors.text)
							: null}
						{tertiaryLabel && onTertiary ? action(tertiaryLabel, onTertiary, colors.text) : null}
						{!hideCancel && beside ? <View style={styles.actionSplit} /> : null}
						{!hideCancel && action(cancelLabel, onClose, colors.text)}
					</View>
				</View>
			</View>
		</AnimatedModal>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	content: {
		backgroundColor: colors.surface,
		borderRadius: 12,
		padding: spacing.lg,
		// Rounds the top of a title-over-image backdrop with the popup
		overflow: "hidden",
	},
	// Pulled up over the popup's top padding so the art meets the top edge
	imageTop: {
		alignItems: "center",
		marginTop: -spacing.lg,
		marginBottom: spacing.sm,
	},
	titleOnImage: {
		position: "absolute",
		top: spacing.md,
		left: spacing.lg,
		right: spacing.lg,
		marginBottom: 0,
		color: colors.background,
	},
	title: {
		...typography.subtitle,
		fontSize: 16,
		textAlign: "center",
		marginBottom: spacing.sm,
	},
	// Title's marginBottom is the gap above; this matches it below (equal top / bottom)
	image: {
		alignItems: "center",
		marginBottom: spacing.sm,
	},
	hint: {
		...typography.caption,
		color: colors.textSecondary,
		textAlign: "center",
		marginBottom: spacing.lg,
	},
	error: {
		...typography.caption,
		color: colors.destructiveRed,
		textAlign: "center",
		marginBottom: spacing.md,
	},
	button: {
		backgroundColor: colors.destructiveRed,
		paddingVertical: spacing.md,
		borderRadius: 8,
		alignItems: "center",
	},
	// Along the popup's bottom edge, out over its padding
	actions: { marginHorizontal: -spacing.lg, marginBottom: -spacing.lg },
	actionsBeside: {
		flexDirection: "row",
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
	action: {
		height: 52,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.sm,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
	actionHalf: { flex: 1, borderTopWidth: 0 },
	actionSplit: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
	actionOff: { opacity: 0.4 },
	actionText: { ...typography.subtitle, fontSize: 15 },
	// Neutral fill, beside the coloured one
	secondary: {
		backgroundColor: colors.surfaceLight,
		marginTop: spacing.sm,
	},
	// On the red / colored fill; the neutral and outlined buttons use buttonTextNeutral
	buttonText: {
		...typography.subtitle,
		fontSize: 14,
		color: colors.onPrimary,
	},
	buttonTextNeutral: { color: colors.text },
	// Full bleed, as the info drawer's art: up to the sheet's edges and top (over the grab
	// handle), its top corners rounding with the sheet's
	drawerBanner: {
		marginHorizontal: -spacing.lg,
		marginTop: -SHEET_HANDLE_BLOCK,
		marginBottom: spacing.lg,
		borderTopLeftRadius: SHEET_RADIUS,
		borderTopRightRadius: SHEET_RADIUS,
		overflow: "hidden",
	},
	// The grab handle, drawn again over the art (light, so it reads on any backdrop)
	drawerBannerHandle: {
		position: "absolute",
		top: spacing.sm,
		alignSelf: "center",
		width: 36,
		height: 4,
		borderRadius: 2,
		backgroundColor: "rgba(255,255,255,0.7)",
	},
	// Emil: a pressed button answers at once — a touch smaller, not a fade
	drawerPressed: { transform: [{ scale: 0.97 }] },
	drawerQuestion: {
		...typography.title,
		fontSize: 20,
		textAlign: "center",
		marginBottom: spacing.xs,
	},
	// Secondary to the question: lighter, a little tighter
	drawerHint: { lineHeight: 19, paddingHorizontal: spacing.sm },
	// Taller, softer buttons: one clear action, the way out quieter beside it
	drawerButton: {
		height: 52,
		paddingVertical: 0,
		borderRadius: 14,
		justifyContent: "center",
	},
	drawerButtonText: { fontSize: 16 },
}));

type DrawerProps = Omit<Props, "drawer" | "imageAtTop" | "holdLabel"> & {
	confirmLabel: string;
	cancelLabel: string;
	/** The drawer's content width — a banner fills it */
	bannerWidth: number;
};

/** ConfirmModal as a bottom drawer: the banner (backdrop + logo, title over its top) full bleed
 *  at the top (as the info drawer's art), the hint, then the same buttons. Dismissed by Cancel,
 *  pulling it down or tapping outside (all locked while the action runs) */
function ConfirmDrawer({
	visible,
	title,
	image,
	hint,
	error,
	confirmLabel,
	confirmColor,
	loading = false,
	onConfirm,
	leadLabel,
	leadColor,
	onLead,
	secondaryLabel,
	secondaryColor,
	onSecondary,
	tertiaryLabel,
	onTertiary,
	hideTitle = false,
	onClose,
	question,
	slideLabel,
	bannerWidth,
}: DrawerProps) {
	// Under the art, as the pause / remove drawers ask theirs
	const ask = question ?? (hideTitle ? undefined : title);
	const photo = isValidElement(image) && image.type === ModalBackdrop;
	const banner = photo
		? cloneElement(
				image as React.ReactElement<{ heading?: string; width?: number; fadeTo?: string }>,
				{
					width: bannerWidth,
					// Fades into the sheet, as the info drawer's art
					fadeTo: colors.surface,
				},
			)
		: null;
	const button = (
		label: string,
		onPress: () => void,
		style: object[],
		content: ReactNode = <Text style={styles.buttonText}>{label}</Text>,
	) => (
		<Pressable
			onPress={onPress}
			disabled={loading}
			accessibilityRole="button"
			accessibilityLabel={label}
			style={({ pressed }) => [...style, pressed && !loading && styles.drawerPressed]}
		>
			{content}
		</Pressable>
	);
	return (
		<BottomSheet visible={visible} onClose={onClose} locked={loading}>
			{() => (
				<View>
					{banner ? (
						<View style={styles.drawerBanner}>
							{banner}
							<View style={styles.drawerBannerHandle} pointerEvents="none" />
						</View>
					) : (
						<>{image != null && <View style={styles.image}>{image}</View>}</>
					)}
					{ask ? <Text style={styles.drawerQuestion}>{ask}</Text> : null}
					{hint ? <Text style={[styles.hint, styles.drawerHint]}>{hint}</Text> : null}
					{error ? <Text style={styles.error}>{error}</Text> : null}
					{slideLabel ? (
						// One bar instead of the buttons: pulling the drawer down / tapping outside cancels
						<SlideToConfirm
							label={slideLabel}
							color={confirmColor ?? colors.destructiveRed}
							onConfirm={onConfirm}
							loading={loading}
						/>
					) : (
						<>
							{leadLabel &&
								onLead &&
								button(leadLabel, onLead, [
									styles.button,
									styles.drawerButton,
									leadColor ? { backgroundColor: leadColor } : {},
									loading ? { opacity: 0.6 } : {},
								])}
							{button(
								confirmLabel,
								onConfirm,
								[
									styles.button,
									styles.drawerButton,
									leadLabel && onLead ? { marginTop: spacing.sm } : {},
									confirmColor ? { backgroundColor: confirmColor } : {},
									loading ? { opacity: 0.6 } : {},
								],
								loading ? (
									<ActivityIndicator size="small" color={colors.onPrimary} />
								) : (
									<Text style={[styles.buttonText, styles.drawerButtonText]}>{confirmLabel}</Text>
								),
							)}
							{secondaryLabel &&
								onSecondary &&
								button(secondaryLabel, onSecondary, [
									styles.button,
									styles.drawerButton,
									styles.secondary,
									secondaryColor ? { backgroundColor: secondaryColor } : {},
									loading ? { opacity: 0.6 } : {},
								],
								<Text
									style={[
										styles.buttonText,
										styles.drawerButtonText,
										!secondaryColor && styles.buttonTextNeutral,
									]}
								>
									{secondaryLabel}
								</Text>,
							)}
							{tertiaryLabel &&
								onTertiary &&
								button(
									tertiaryLabel,
									onTertiary,
									[styles.button, styles.drawerButton, styles.secondary, loading ? { opacity: 0.6 } : {}],
									<Text style={[styles.buttonText, styles.drawerButtonText, styles.buttonTextNeutral]}>
										{tertiaryLabel}
									</Text>,
								)}
						</>
					)}
				</View>
			)}
		</BottomSheet>
	);
}
