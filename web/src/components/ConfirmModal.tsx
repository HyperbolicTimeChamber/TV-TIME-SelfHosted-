import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { Spin } from "antd";
import AnimatedModal from "./AnimatedModal";
import BottomSheet from "./BottomSheet";
import HoldToConfirm from "./HoldToConfirm";
import { ModalBackdrop } from "./ModalArt";
import SlideToConfirm from "./SlideToConfirm";
import { colors } from "../theme/index";
import styles from "./styles/ui.module.scss";
import { cssVars } from "../utils/cssVars";

interface Props {
	visible: boolean;
	title: string;
	/** Art between the title and the hint (see ModalArt: logo, poster, character art) */
	image?: ReactNode;
	hint?: string;
	error?: string | null;
	confirmLabel: string;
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
	/** No Cancel (tapping outside still closes) */
	hideCancel?: boolean;
	/** A bottom drawer instead of a centred popup (the banner confirms: backdrop art on top) */
	drawer?: boolean;
	/** Drawer only: the question under the art ("Do you want to pause this show?") */
	question?: string;
	/** Drawer only: one slide-to-confirm bar replaces the buttons (pull the drawer down / tap outside to cancel) */
	slideLabel?: string;
	/** Popup only: the confirm answer has to be held ("Hold to Delete"), for what can't be undone */
	holdLabel?: string;
	onClose: () => void;
}

/** Longest answer that still fits half the popup */
const BESIDE_MAX_CHARS = 16;

/** Every confirm / choice popup (app ConfirmModal): title, image, hint, then the answers along its bottom edge, split
 *  by hairlines */
export default function ConfirmModal({
	visible,
	title,
	image,
	hint,
	error,
	confirmLabel,
	confirmColor,
	loading,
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
	// Photo art: up to the popup's top edge, the title on its own top shade
	const photo = isValidElement(image) && image.type === ModalBackdrop;
	const atTop = (imageAtTop || photo) && image != null;
	const buttons = (
		<>
			{leadLabel && onLead && (
				<button
					className={`${styles.button} ${styles.danger} bg-(--lead)!`}
					style={cssVars({ "--lead": leadColor ?? "var(--accent, #4a90d9)" })}
					onClick={onLead}
					disabled={loading}
				>
					{leadLabel}
				</button>
			)}
			<button
				className={`${styles.button} ${styles.danger} ${confirmColor ? "bg-(--confirm)!" : ""}`}
				style={confirmColor ? cssVars({ "--confirm": confirmColor }) : undefined}
				onClick={onConfirm}
				disabled={loading}
			>
				{loading ? <Spin size="small" /> : confirmLabel}
			</button>
			{secondaryLabel && onSecondary && (
				<button
					className={`${styles.button} ${styles.muted} ${secondaryColor ? "bg-(--secondary)!" : ""}`}
					style={secondaryColor ? cssVars({ "--secondary": secondaryColor }) : undefined}
					onClick={onSecondary}
					disabled={loading}
				>
					{secondaryLabel}
				</button>
			)}
			{tertiaryLabel && onTertiary && (
				<button
					className={`${styles.button} ${styles.muted}`}
					onClick={onTertiary}
					disabled={loading}
				>
					{tertiaryLabel}
				</button>
			)}
		</>
	);
	if (drawer) {
		// App ConfirmDrawer: the banner full bleed at the top, the question under the art (the title when
		// there is none), hint, then the buttons — or one slide-to-confirm bar. Pressing a button never
		// starts the sheet's drag (Add to List's first-tap fix). No Cancel button: pulling the drawer down
		// or tapping outside cancels
		const line = question ?? (hideTitle ? undefined : title);
		return (
			<BottomSheet visible={visible} label={title} onClose={onClose} locked={!!loading} trapFocus>
				{photo ? (
					<div className={styles.drawerBanner}>{image}</div>
				) : (
					image != null && <div className={styles.modalImage}>{image}</div>
				)}
				{line && <p className={styles.drawerQuestion}>{line}</p>}
				{hint && <p className={styles.modalHint}>{hint}</p>}
				{error && <p className={styles.modalError}>{error}</p>}
				<div className={styles.drawerButtons} onPointerDownCapture={(e) => e.stopPropagation()}>
					{slideLabel ? (
						<SlideToConfirm
							label={slideLabel}
							color={confirmColor ?? "#e74c3c"}
							onConfirm={onConfirm}
							loading={!!loading}
						/>
					) : (
						buttons
					)}
				</div>
			</BottomSheet>
		);
	}
	// Two answers sit side by side; more of them (or a long one) go under each other
	const choices = [secondaryLabel && onSecondary, tertiaryLabel && onTertiary].some(Boolean);
	const beside = !choices && !hideCancel && (holdLabel ?? confirmLabel).length <= BESIDE_MAX_CHARS;
	const action = (label: string, onClick: () => void, color: string, busy = false) => (
		<button
			className={`${styles.action} ${busy ? styles.actionBusy : ""} text-(--answer)!`}
			// As words the brand red reads as a warning: a harmless answer is plain (app parity)
			style={cssVars({
				"--answer": [colors.primary, "var(--primary)"].includes(color) ? "var(--text)" : color,
			})}
			onClick={onClick}
			disabled={loading}
		>
			{busy ? <Spin size="small" /> : label}
		</button>
	);
	return (
		<AnimatedModal visible={visible} onClose={() => !loading && onClose()} trapFocus>
			{atTop ? (
				<div className={`${styles.modalImage} ${styles.modalImageTop}`}>
					{photo && !hideTitle
						? cloneElement(image as ReactElement<{ heading?: string }>, { heading: title })
						: image}
					{!photo && !hideTitle && (
						<p className={`${styles.modalTitle} ${styles.modalTitleOnImage}`}>{title}</p>
					)}
				</div>
			) : (
				<>
					{!hideTitle && <p className={styles.modalTitle}>{title}</p>}
					{image != null && <div className={styles.modalImage}>{image}</div>}
				</>
			)}
			{hint && <p className={styles.modalHint}>{hint}</p>}
			{error && <p className={styles.modalError}>{error}</p>}
			<div className={styles.actions}>
				{leadLabel && onLead && action(leadLabel, onLead, leadColor ?? "var(--primary)")}
				<div className={beside ? styles.actionsBeside : undefined}>
					{holdLabel ? (
						<HoldToConfirm label={holdLabel} onConfirm={onConfirm} loading={loading} />
					) : (
						action(confirmLabel, onConfirm, confirmColor ?? "var(--destructive-red)", loading)
					)}
					{secondaryLabel &&
						onSecondary &&
						action(secondaryLabel, onSecondary, secondaryColor ?? "var(--text)")}
					{tertiaryLabel && onTertiary && action(tertiaryLabel, onTertiary, "var(--text)")}
					{!hideCancel && action(cancelLabel, onClose, "var(--text)")}
				</div>
			</div>
		</AnimatedModal>
	);
}
