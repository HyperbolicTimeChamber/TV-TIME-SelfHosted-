/**
 * The filter button's drawing and motion, as pure worklet-safe functions of one progress value
 * (0 closed, 1 open), shared by app and web
 */

/** The funnel's two halves, top middle to spout (24 grid): point i goes to point i of an X stroke */
const FUNNEL: readonly (readonly (readonly number[])[])[] = [
	[
		[12.02, 4],
		[10.77, 4],
		[9.58, 4],
		[8.33, 4],
		[7.08, 4],
		[5.89, 4],
		[4.65, 4.11],
		[3.62, 4.77],
		[3.22, 5.89],
		[3.34, 7.12],
		[3.98, 8.18],
		[4.78, 9.06],
		[5.61, 9.99],
		[6.45, 10.91],
		[7.25, 11.8],
		[8.08, 12.73],
		[8.9, 13.67],
		[9.4, 14.75],
		[9.5, 15.99],
		[9.5, 17.23],
		[9.5, 18.43],
		[9.5, 19.68],
		[9.78, 20.87],
		[10.88, 21.1],
		[12, 20.57],
	],
	[
		[12.02, 4],
		[13.17, 4],
		[14.37, 4],
		[15.51, 4],
		[16.66, 4],
		[17.86, 4],
		[19.01, 4.04],
		[20.07, 4.46],
		[20.7, 5.45],
		[20.78, 6.59],
		[20.4, 7.67],
		[19.64, 8.59],
		[18.87, 9.45],
		[18.11, 10.3],
		[17.3, 11.19],
		[16.53, 12.04],
		[15.76, 12.9],
		[15, 13.82],
		[14.57, 14.88],
		[14.5, 16.03],
		[14.5, 17.22],
		[14.49, 18.37],
		[14.02, 19.39],
		[13.01, 20.02],
		[12, 20.57],
	],
];

/** The funnel straightening into the X */
export function funnelMorphPath(p: number): string {
	"worklet";
	let path = "";
	for (let side = 0; side < 2; side++) {
		const half = FUNNEL[side];
		for (let i = 0; i < half.length; i++) {
			const t = i / (half.length - 1);
			const toX = side === 1 ? 18 - 12 * t : 6 + 12 * t;
			const x = half[i][0] + (toX - half[i][0]) * p;
			const y = half[i][1] + (6 + 12 * t - half[i][1]) * p;
			path += (i === 0 ? "M" : "L") + x.toFixed(2) + " " + y.toFixed(2);
		}
	}
	return path;
}

/** With a type picked its icon leaves first, then the X grows from the middle */
export function growXPath(p: number): string {
	"worklet";
	const g = 6 * Math.max(0, (p - 0.4) / 0.6);
	if (g <= 0) return "M0 0";
	const a = (12 - g).toFixed(2);
	const b = (12 + g).toFixed(2);
	return `M${a} ${a}L${b} ${b}M${b} ${a}L${a} ${b}`;
}

/** The picked type's icon while the X takes its place */
export function typeIconMotion(p: number): { opacity: number; scale: number } {
	"worklet";
	return { opacity: Math.max(0, 1 - p * 2.2), scale: 1 - 0.4 * p };
}

/** A pill's height + the gap above the next one */
const PILL_STEP = 58;

/**
 * Pill `index` of 3 (0 = the top one): it starts small behind the round button and grows on its way
 * up, the nearest first, a touch past full size before it settles
 */
export function pillMotion(
	p: number,
	index: number,
): { opacity: number; translateY: number; scale: number } {
	"worklet";
	const q = Math.max(0, Math.min(1, p * 1.5 - (2 - index) * 0.25));
	const eased = 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2);
	return {
		opacity: Math.min(1, q * 3),
		translateY: (3 - index) * PILL_STEP * (1 - eased),
		scale: 0.2 + 0.8 * eased,
	};
}
