import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated } from "react-native";
import Icon from "./Icon";
import { colors, spacing, typography, themedStyles } from "../theme";
import { LoadErrorKind, MediaType, IconName } from "../enums";
import type { LoadErrorInfo } from "../utils";
import { MessageButton, MessageText } from "./MessageScreenParts";
import NotFoundArt, { useArtHeight } from "./NotFoundArt";

interface Action {
	label: string;
	onPress: () => void;
}

interface Props {
	info: LoadErrorInfo;
	mediaType: MediaType;
	primary: Action;
	secondary?: Action;
}

/** Full-screen load failure: icon, title, explanation and next steps */
export default function ErrorState({ info, mediaType, primary, secondary }: Props) {
	const fade = useRef(new Animated.Value(0)).current;
	const rise = useRef(new Animated.Value(16)).current;
	const showArt = info.kind === LoadErrorKind.NOT_FOUND;

	useEffect(() => {
		Animated.parallel([
			Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }),
			Animated.spring(rise, { toValue: 0, damping: 14, stiffness: 140, useNativeDriver: true }),
		]).start();
	}, [fade, rise]);

	const icon =
		info.kind === LoadErrorKind.OFFLINE
			? IconName.CLOUD_OFFLINE
			: info.kind === LoadErrorKind.SERVER
				? IconName.ALERT_CIRCLE
				: mediaType === MediaType.MOVIE
					? IconName.FILM
					: IconName.TV;

	// Reserve the character's height + a gap so the buttons never overlap it
	const artH = useArtHeight();

	return (
		<View style={styles.root}>
			{showArt && <NotFoundArt />}
			<Animated.View
				style={[
					styles.container,
					showArt && [styles.containerWithArt, { paddingBottom: artH + spacing.xl }],
					{ opacity: fade, transform: [{ translateY: rise }] },
				]}
			>
				{!showArt && (
					<View style={styles.iconRing}>
						<Icon name={icon} size={44} color={colors.textSecondary} />
					</View>
				)}
				<Text style={styles.title}>{info.title}</Text>
				<MessageText>{info.message}</MessageText>
				<MessageButton {...primary} />
				{secondary && <MessageButton {...secondary} secondary />}
				{info.code && !showArt && <Text style={styles.code}>Error {info.code}</Text>}
			</Animated.View>
		</View>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	root: {
		flex: 1,
		backgroundColor: colors.background,
	},
	container: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.xxl,
	},
	// Text + buttons stack right on top of the character (fixed gap); extra height goes above
	containerWithArt: {
		justifyContent: "flex-end",
		paddingTop: spacing.xxl,
	},
	iconRing: {
		width: 112,
		height: 112,
		borderRadius: 56,
		backgroundColor: colors.surface,
		borderWidth: 1,
		borderColor: colors.border,
		justifyContent: "center",
		alignItems: "center",
		marginBottom: spacing.xl,
	},
	title: {
		...typography.title,
		fontSize: 20,
		textAlign: "center",
	},
	code: {
		...typography.caption,
		color: colors.textMuted,
		marginTop: spacing.xl,
	},
}));
