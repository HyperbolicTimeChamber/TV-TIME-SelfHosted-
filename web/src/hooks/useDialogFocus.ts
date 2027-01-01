import { useEffect } from "react";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Dialogs open now, the top one last: only it keeps Tab inside */
const stack: HTMLElement[] = [];
/** Whether the keys are this dialog's (none opened over it) */
export const isTopDialog = (node: HTMLElement | null) => !!node && stack.at(-1) === node;

/**
 * A dialog's keyboard focus: moves to `node` on open, Tab / Shift+Tab stay inside, and goes back to
 * what opened it on close. `node` needs tabIndex -1 (and no outline of its own)
 */
export function useDialogFocus(node: HTMLElement | null, open: boolean) {
	useEffect(() => {
		if (!node || !open) return;
		const opener = document.activeElement as HTMLElement | null;
		stack.push(node);
		if (!node.contains(opener)) node.focus({ preventScroll: true });
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Tab" || stack[stack.length - 1] !== node) return;
			const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
				(el) =>
					!el.matches(":disabled") && !el.closest("[inert]") && (el.checkVisibility?.() ?? true),
			);
			const at = items.indexOf(document.activeElement as HTMLElement);
			// Inside, away from the ends: the browser's own order
			if (e.shiftKey ? at > 0 : at >= 0 && at < items.length - 1) return;
			e.preventDefault();
			(items[e.shiftKey ? items.length - 1 : 0] ?? node).focus();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			stack.splice(stack.indexOf(node), 1);
			// The opener gone meanwhile → the dialog underneath
			const back = opener?.isConnected && opener !== document.body ? opener : stack.at(-1);
			back?.focus({ preventScroll: true });
		};
	}, [node, open]);
}
