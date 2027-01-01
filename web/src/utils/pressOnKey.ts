import type { KeyboardEvent } from "react";

/** A `role="button"` box pressed with Enter / Space; keys from the buttons inside it are theirs */
export function pressOnKey(e: KeyboardEvent, press: () => void) {
	if (e.target !== e.currentTarget || e.repeat) return;
	if (e.key !== "Enter" && e.key !== " ") return;
	e.preventDefault();
	press();
}
