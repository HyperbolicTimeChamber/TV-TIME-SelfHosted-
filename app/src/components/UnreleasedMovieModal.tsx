import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { hideUnreleasedModal, shouldShowUnreleasedModal } from "../services/unreleasedModalPref";
import { AnimatedModal } from "./modals";
import { colors, spacing, typography, themedStyles } from "../theme";
import { useAuthStore } from "../stores";
import Icon from "./Icon";
import { IconName } from "../enums";

interface Props {
	visible: boolean;
	onClose: () => void;
	movieTitle: string;
}

export function UnreleasedMovieModal({ visible, onClose, movieTitle }: Props) {
	const [dontShowAgain, setDontShowAgain] = useState(false);
	const user = useAuthStore((s) => s.user);

	const handleOk = async () => {
		if (dontShowAgain && user?.uid) {
			await hideUnreleasedModal(user.uid);
		}
		onClose();
	};

	return (
		<AnimatedModal visible={visible} onClose={onClose}>
			<View style={styles.content}>
				<Text style={styles.title}>Added to Watchlist</Text>
				<Text style={styles.body}>
					{movieTitle} hasn't released yet. It will appear on your watchlist when it airs.
				</Text>
				<TouchableOpacity style={styles.checkbox} onPress={() => setDontShowAgain(!dontShowAgain)}>
					<View style={[styles.box, dontShowAgain && styles.boxChecked]}>
						{dontShowAgain && <Icon name={IconName.CHECKMARK} size={14} color={colors.text} />}
					</View>
					<Text style={styles.checkLabel}>Don't show this again</Text>
				</TouchableOpacity>
				<TouchableOpacity style={styles.button} onPress={handleOk}>
					<Text style={styles.buttonText}>OK</Text>
				</TouchableOpacity>
			</View>
		</AnimatedModal>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	content: {
		backgroundColor: colors.surface,
		borderRadius: 16,
		padding: spacing.xl,
		alignItems: "center",
		marginHorizontal: spacing.lg,
	},
	title: {
		...typography.title,
		marginBottom: spacing.md,
	},
	body: {
		...typography.body,
		color: colors.textSecondary,
		textAlign: "center",
		marginBottom: spacing.lg,
		lineHeight: 20,
	},
	checkbox: {
		flexDirection: "row",
		alignItems: "center",
		marginBottom: spacing.xl,
		alignSelf: "flex-start",
	},
	box: {
		width: 20,
		height: 20,
		borderRadius: 4,
		borderWidth: 1.5,
		borderColor: colors.textMuted,
		alignItems: "center",
		justifyContent: "center",
		marginRight: spacing.sm,
	},
	boxChecked: {
		backgroundColor: colors.accent,
		borderColor: colors.accent,
	},
	check: {
		color: colors.onPrimary,
		fontSize: 12,
		fontWeight: "700",
	},
	checkLabel: {
		...typography.body,
		color: colors.textSecondary,
	},
	button: {
		backgroundColor: colors.primary,
		paddingVertical: spacing.md,
		paddingHorizontal: spacing.xxl,
		borderRadius: 8,
	},
	buttonText: {
		...typography.subtitle,
		color: colors.onPrimary,
	},
}));

export { shouldShowUnreleasedModal };
