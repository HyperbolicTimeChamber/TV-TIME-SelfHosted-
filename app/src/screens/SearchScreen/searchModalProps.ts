import type { WatchProgress } from "../../enums";
import type { AddFailure, TMDBShow } from "../../types";
import type { useSearchActions } from "./useSearchActions";

/** The popups of the add / remove flow (SearchModals, app and web) */
export interface SearchModalsProps {
	movieModal: TMDBShow | null;
	onMovieModalClose: () => void;
	onMovieAddOnly: () => void;
	onMovieAddAndWatch: () => void;
	removeModal: TMDBShow | null;
	removeError: string | null;
	removing: boolean;
	onConfirmRemove: () => void;
	onRemoveModalClose: () => void;
	/** Remove refused — already watched */
	watchedBlock: { item: TMDBShow; progress: WatchProgress } | null;
	onGoToShow: (item: TMDBShow) => void;
	onWatchedBlockClose: () => void;
	unreleasedModal: { title: string } | null;
	onUnreleasedClose: () => void;
	resumeModal: {
		item: TMDBShow;
		highestEp: { season: number; episode: number };
		nextEp: { season: number; episode: number };
	} | null;
	onResumeFromWhere: () => void;
	onStartFresh: () => void;
	onResumeModalClose: () => void;
	addFailure: AddFailure | null;
	onRetryAdd: () => void;
	onAddFailureClose: () => void;
}

/** useSearchActions wired to its popups: `<SearchModals {...searchModalProps(actions, openTitle)} />` */
export function searchModalProps(
	actions: ReturnType<typeof useSearchActions>,
	goToShow: (show: TMDBShow) => void,
): SearchModalsProps {
	return {
		movieModal: actions.movieModal,
		onMovieModalClose: () => actions.setMovieModal(null),
		onMovieAddOnly: actions.handleMovieAddOnly,
		onMovieAddAndWatch: actions.handleMovieAddAndWatch,
		removeModal: actions.removeModal,
		removeError: actions.removeError,
		removing: actions.removing,
		onConfirmRemove: actions.handleConfirmRemove,
		onRemoveModalClose: () => {
			actions.setRemoveModal(null);
			actions.setRemoveError(null);
		},
		watchedBlock: actions.watchedBlock,
		onGoToShow: (show) => {
			actions.setWatchedBlock(null);
			goToShow(show);
		},
		onWatchedBlockClose: () => actions.setWatchedBlock(null),
		unreleasedModal: actions.unreleasedModal,
		onUnreleasedClose: () => actions.setUnreleasedModal(null),
		resumeModal: actions.resumeModal,
		onResumeFromWhere: actions.handleResumeFromWhere,
		onStartFresh: actions.handleStartFresh,
		onResumeModalClose: () => actions.setResumeModal(null),
		addFailure: actions.addFailure,
		onRetryAdd: actions.retryAdd,
		onAddFailureClose: actions.dismissAddFailure,
	};
}
