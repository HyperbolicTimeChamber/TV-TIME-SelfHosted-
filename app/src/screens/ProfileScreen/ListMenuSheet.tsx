import React from "react";
import { View, Text, StyleSheet } from "react-native";
import BottomSheet, { SheetGroup, SheetOption } from "../../components/modals/BottomSheet";
import { CustomListView, IconName } from "../../enums";
import type { CustomList } from "../../types";
import { listCoverItem, titleCount } from "../../utils";
import { colors, spacing, typography, themedStyles } from "../../theme";

/**
 * A list's menu (Lists page ⋮ on a card, and a list's own page ⋮): the list's art behind, its name
 * and count on top, rename / share grouped, delete on its own. Each action runs once the sheet has
 * slid away.
 */
export default function ListMenuSheet({
	list,
	onReorder,
	view,
	onToggleView,
	onRename,
	onShare,
	onDelete,
	onClose,
}: {
	list: CustomList | null;
	/** Beside the lists (open foldable) a list has no bar of its own: its buttons are in here */
	onReorder?: () => void;
	view?: CustomListView;
	onToggleView?: () => void;
	onRename: (list: CustomList) => void;
	onShare: (list: CustomList) => void;
	onDelete: (list: CustomList) => void;
	onClose: () => void;
}) {
	return (
		<BottomSheet visible={!!list} onClose={onClose} art={list ? listCoverItem(list) : null}>
			{(close) =>
				list && (
					<>
						{/* The art behind says which list; the header just names it */}
						<View style={styles.header}>
							<Text style={styles.name} numberOfLines={1}>
								{list.name}
							</Text>
							<Text style={styles.count}>{titleCount(list.items.length)}</Text>
						</View>
						{(onReorder || onToggleView) && (
							<>
								<SheetGroup>
									{onReorder && (
										<SheetOption
											icon={IconName.SWAP_VERTICAL}
											color={colors.accent}
											title="Reorder titles"
											onPress={() => close(onReorder)}
										/>
									)}
									{onToggleView && (
										<SheetOption
											icon={view === CustomListView.GRID ? IconName.LIST : IconName.GRID}
											color={colors.accent}
											title={view === CustomListView.GRID ? "Show as list" : "Show as grid"}
											onPress={() => close(onToggleView)}
										/>
									)}
								</SheetGroup>
								<View style={styles.gap} />
							</>
						)}
						<SheetGroup>
							<SheetOption
								icon={IconName.CREATE}
								color={colors.accent}
								title="Rename list"
								onPress={() => close(() => onRename(list))}
							/>
							<SheetOption
								icon={IconName.SHARE}
								color={colors.accent}
								title="Share list"
								hint="As a file anyone can import"
								onPress={() => close(() => onShare(list))}
							/>
						</SheetGroup>
						<View style={styles.gap} />
						<SheetGroup>
							<SheetOption
								icon={IconName.TRASH}
								color={colors.destructiveRed}
								title="Delete list"
								hint="Removes the list, not the titles"
								destructive
								onPress={() => close(() => onDelete(list))}
							/>
						</SheetGroup>
					</>
				)
			}
		</BottomSheet>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	header: { marginBottom: spacing.lg },
	name: { ...typography.subtitle, fontSize: 20 },
	count: {
		...typography.caption,
		fontSize: 13,
		color: colors.text,
		opacity: 0.8,
		marginTop: 2,
	},
	gap: { height: spacing.md },
}));
