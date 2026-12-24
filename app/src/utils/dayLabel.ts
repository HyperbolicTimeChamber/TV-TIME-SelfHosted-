import { DAY_NAMES } from "./notifyConfig";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Fri 20 Nov" */
export function dayLabel(date: string): string {
	const [y, m, d] = date.split("-").map(Number);
	return `${DAY_NAMES[new Date(y, m - 1, d).getDay()]} ${d} ${MONTH_NAMES[m - 1]}`;
}
