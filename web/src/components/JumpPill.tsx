import { AnimatePresence, motion } from "motion/react";
import Icon from "./Icon";
import { IconName } from "@app/enums";
import styles from "./styles/JumpPill.module.scss";

/** Over a list scrolled far up into its past: one click back to where it opens (app JumpPill) */
export default function JumpPill({
	visible,
	label,
	onClick,
}: {
	visible: boolean;
	label: string;
	onClick: () => void;
}) {
	return (
		<AnimatePresence>
			{visible && (
				<motion.div
					className={styles.wrap}
					initial={{ opacity: 0, y: 16 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: 16 }}
					transition={{ duration: 0.18 }}
				>
					<button className={styles.pill} onClick={onClick} aria-label={`Back to ${label}`}>
						<Icon name={IconName.ARROW_DOWN} size={16} />
						{label}
					</button>
				</motion.div>
			)}
		</AnimatePresence>
	);
}
