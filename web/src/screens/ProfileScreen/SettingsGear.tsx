import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import Icon from "../../components/Icon";
import {
	CircleButtonTone,
	GEAR_OPEN_AFTER_MS,
	GEAR_SPIN_DEG,
	GEAR_SPIN_EASING,
	GEAR_SPIN_MS,
	IconName,
} from "@app/enums";
import CircleButton from "../../components/CircleButton";

/** The Settings button: its gear spins when clicked, then Settings opens (app SettingsGear) */
export default function SettingsGear({ onOpen }: Readonly<{ onOpen: () => void }>) {
	const still = useReducedMotion();
	const [turns, setTurns] = useState(0);
	const opening = useRef<number | null>(null);
	useEffect(
		() => () => {
			if (opening.current) window.clearTimeout(opening.current);
		},
		[],
	);
	const press = () => {
		if (still) {
			onOpen();
			return;
		}
		// A second click while it's opening
		if (opening.current) return;
		setTurns((n) => n + 1);
		opening.current = window.setTimeout(() => {
			opening.current = null;
			onOpen();
		}, GEAR_OPEN_AFTER_MS);
	};
	return (
		<CircleButton
			tone={CircleButtonTone.RAISED}
			className="size-14!"
			onClick={press}
			ariaLabel="Settings"
		>
			<motion.span
				className="flex"
				animate={{ rotate: turns * GEAR_SPIN_DEG }}
				transition={{ duration: GEAR_SPIN_MS / 1000, ease: [...GEAR_SPIN_EASING] }}
			>
				{/* ~55% of the 56px circle */}
				<Icon name={IconName.SETTINGS} size={31} />
			</motion.span>
		</CircleButton>
	);
}
