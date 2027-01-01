/** How long the made-up server itself keeps the JS thread: on a real phone another process does that work. Noted in the
 *  log as a running total, to take off the app's own start time */
let depth = 0;
let total = 0;
let noted = 0;
export function ownWork<T>(run: () => T): T {
	if (depth > 0) return run();
	depth++;
	const from = Date.now();
	try {
		return run();
	} finally {
		depth--;
		total += Date.now() - from;
		if (total - noted >= 50) {
			noted = total;
			console.warn(`[fake] own work so far ${total} ms`);
		}
	}
}
