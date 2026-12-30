import { useEffect, useRef } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Icon from "../../components/Icon";
import Reanimated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import CircleButton from "../../components/CircleButton";
import {
	CircleButtonTone,
	GEAR_OPEN_AFTER_MS,
	GEAR_SPIN_DEG,
	GEAR_SPIN_EASING,
	GEAR_SPIN_MS,
	IconName,
} from "../../enums";
import { colors } from "../../theme";

const EASING = Easing.bezier(...GEAR_SPIN_EASING);

/** The Settings button: its gear spins when tapped, then Settings opens (at once with reduce-motion) */
export default function SettingsGear({
	size,
	style,
	onOpen,
}: Readonly<{ size: number; style?: StyleProp<ViewStyle>; onOpen: () => void }>) {
	const still = useReducedMotion();
	const turn = useSharedValue(0);
	const target = useRef(0);
	const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
	const opening = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (opening.current) clearTimeout(opening.current);
		},
		[],
	);
	const press = () => {
		if (still) {
			onOpen();
			return;
		}
		// A second tap while it's opening
		if (opening.current) return;
		// Onwards from where it is: back to 0 first would show as a jump
		target.current += GEAR_SPIN_DEG;
		turn.value = withTiming(target.current, { duration: GEAR_SPIN_MS, easing: EASING });
		opening.current = setTimeout(() => {
			opening.current = null;
			onOpen();
		}, GEAR_OPEN_AFTER_MS);
	};
	return (
		<CircleButton
			tone={CircleButtonTone.RAISED}
			style={style}
			onPress={press}
			accessibilityLabel="Settings"
		>
			<Reanimated.View style={spin}>
				<Icon name={IconName.SETTINGS} size={size} color={colors.text} />
			</Reanimated.View>
		</CircleButton>
	);
}
