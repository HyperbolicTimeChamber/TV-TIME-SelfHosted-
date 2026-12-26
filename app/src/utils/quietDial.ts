/** Maths of the quiet-hours dial (QuietDial): a 24-hour clock face with midnight on top. Pure, tested without a screen */

export const DAY_HOURS = 24;
/** The quiet time can't shrink to nothing or fill the whole day */
const MIN_LENGTH = 1;
const MAX_LENGTH = DAY_HOURS - 1;

/** What a finger on the ring moves */
export enum DialGrab {
	NONE = 0,
	START = 1,
	END = 2,
	/** The band between them: both */
	BAND = 3,
}

export const wrapHour = (hour: number) => {
	"worklet";
	return ((hour % DAY_HOURS) + DAY_HOURS) % DAY_HOURS;
};

/** Hours from `start` round to `end` */
export function hoursBetween(start: number, end: number): number {
	"worklet";
	return wrapHour(end - start) || DAY_HOURS;
}

/** The signed shorter way round from one hour to another */
export function shortWay(from: number, to: number): number {
	"worklet";
	const ahead = wrapHour(to - from);
	return ahead > DAY_HOURS / 2 ? ahead - DAY_HOURS : ahead;
}

/** Where an hour sits on a circle, `centre` px from the box's top left */
export function hourPoint(hour: number, radius: number, centre: number) {
	"worklet";
	const angle = (hour / DAY_HOURS) * 2 * Math.PI;
	return { x: centre + radius * Math.sin(angle), y: centre - radius * Math.cos(angle) };
}

/** The hour under a finger */
export function pointHour(x: number, y: number, centre: number): number {
	"worklet";
	return wrapHour((Math.atan2(x - centre, centre - y) / (2 * Math.PI)) * DAY_HOURS);
}

/** An SVG arc over `length` hours from `start`, left short by `inset` hours at both ends */
export function arcPath(start: number, length: number, radius: number, centre: number, inset = 0): string {
	"worklet";
	const span = length - inset * 2;
	if (span <= 0) return "M0 0";
	const a = hourPoint(start + inset, radius, centre);
	const b = hourPoint(start + inset + span, radius, centre);
	const large = span > DAY_HOURS / 2 ? 1 : 0;
	return `M${a.x} ${a.y}A${radius} ${radius} 0 ${large} 1 ${b.x} ${b.y}`;
}

/** What a touch takes hold of: the nearer end within `reach` px of it, else the band; the empty ring isn't held */
export function grabAt(
	touch: { x: number; y: number },
	start: number,
	length: number,
	ring: { radius: number; centre: number; reach: number },
): DialGrab {
	"worklet";
	const { radius, centre, reach } = ring;
	const off = Math.hypot(touch.x - centre, touch.y - centre) - radius;
	if (Math.abs(off) > reach) return DialGrab.NONE;
	const a = hourPoint(start, radius, centre);
	const b = hourPoint(start + length, radius, centre);
	const toStart = Math.hypot(touch.x - a.x, touch.y - a.y);
	const toEnd = Math.hypot(touch.x - b.x, touch.y - b.y);
	if (Math.min(toStart, toEnd) <= reach) return toStart < toEnd ? DialGrab.START : DialGrab.END;
	return wrapHour(pointHour(touch.x, touch.y, centre) - start) < length ? DialGrab.BAND : DialGrab.NONE;
}

/** The quiet time after a finger has gone `moved` hours round, from where it took hold */
export function dragDial(grab: DialGrab, start: number, length: number, moved: number) {
	"worklet";
	const clamp = (hours: number) => Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, hours));
	if (grab === DialGrab.START) {
		const next = clamp(length - moved);
		return { start: start + length - next, length: next };
	}
	if (grab === DialGrab.END) return { start, length: clamp(length + moved) };
	return { start: start + moved, length };
}
