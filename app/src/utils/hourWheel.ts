/** Maths of the time scroller (HourWheel): pure, so it is tested without a screen */

export const HOURS = 24;
export const HALF_DAY = 12;
/** The hours repeat this many times, so the wheel turns on past midnight either way */
export const HOUR_LOOPS = 21;

/** The hour's number on a 12-hour clock */
export const hourNumber = (hour: number) => hour % HALF_DAY || HALF_DAY;

/** The row a wheel of `count` values rests on for a value: in the middle repeat, so there's as much room both ways */
export function restingRow(index: number, count: number, loops: number): number {
	return Math.floor(loops / 2) * count + index;
}

/** The row in the middle at this scroll position */
export function rowAt(y: number, rowH: number, rows: number): number {
	"worklet";
	return Math.min(rows - 1, Math.max(0, Math.round(y / rowH)));
}

/**
 * Where a label sits on the drum: `offset` px along its face from the middle, `radius` its size. Its height off the
 * middle, how far it is turned away (degrees), and how much of it is seen (0 round the back)
 */
export function onDrum(offset: number, radius: number) {
	"worklet";
	const angle = offset / radius;
	if (Math.abs(angle) >= Math.PI / 2) return { y: 0, turn: 90, seen: 0 };
	return { y: radius * Math.sin(angle), turn: (-angle * 180) / Math.PI, seen: Math.cos(angle) ** 2 };
}

/** The shorter way round to a label of a wheel that repeats every `length` px */
export function aroundWheel(offset: number, length: number): number {
	"worklet";
	const wrapped = ((offset % length) + length) % length;
	return wrapped > length / 2 ? wrapped - length : wrapped;
}

/** The same hour in the other half of the day */
export const inHalf = (hour: number, half: number) => (hour % HALF_DAY) + half * HALF_DAY;
