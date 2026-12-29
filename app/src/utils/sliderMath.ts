import type { NumberLimit } from "./notifyConfig";

/** Math of the number slider: pure, so it is tested without a screen */

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Settings sliders (TickSlider, app + web): the knob holding the value, and the track's height */
export const SLIDER_KNOB = 32;
export const SLIDER_TRACK = 18;
/** The knob under a finger: this much bigger, so it shows around the fingertip */
export const SLIDER_KNOB_GROW = 1.3;
/** A press this far outside the knob still grabs it (it then moves from where it is, not to the finger) */
export const SLIDER_GRAB_SLOP = 6;

/** 0–1 positions of the tick marks: one for each value the slider stops at */
export function tickFractions(limit: NumberLimit): number[] {
	const steps = limit.max - limit.min;
	return steps <= 0 ? [] : Array.from({ length: steps + 1 }, (_, i) => i / steps);
}

/** How far a press at `x` is from the knob's centre when it grabs the knob, or null when it lands beside it */
export function grabOffset(x: number, fraction: number, width: number): number | null {
	const offset = x - (SLIDER_KNOB / 2 + fraction * Math.max(0, width - SLIDER_KNOB));
	return Math.abs(offset) <= SLIDER_KNOB / 2 + SLIDER_GRAB_SLOP ? offset : null;
}

/** 0–1 position of a value on the slider track (values past the slider's end sit at the end) */
export function valueToFraction(value: number, limit: NumberLimit): number {
	if (limit.max <= limit.min) return 0;
	return clamp((value - limit.min) / (limit.max - limit.min), 0, 1);
}

/** The whole-number value at a 0–1 track position */
export function fractionToValue(fraction: number, limit: NumberLimit): number {
	return clamp(Math.round(limit.min + clamp(fraction, 0, 1) * (limit.max - limit.min)), limit.min, limit.max);
}

/** A track position from a touch x within a track `width` px wide (the thumb's centre follows the finger) */
export function touchToFraction(x: number, width: number, thumb: number): number {
	const usable = width - thumb;
	return usable <= 0 ? 0 : clamp((x - thumb / 2) / usable, 0, 1);
}

/** "1 day", "5 days"; `zero` replaces the text for 0 (e.g. "No limit") */
export function unitLabel(value: number, singular: string, plural = `${singular}s`, zero?: string): string {
	if (value === 0 && zero) return zero;
	return value === 1 ? singular : plural;
}
