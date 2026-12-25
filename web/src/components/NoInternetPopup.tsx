import ConfirmModal from "./ConfirmModal";
import { ModalArt } from "./ModalArt";

export interface PopupProps {
	visible: boolean;
	art: string;
	onClose: () => void;
}

/** The look of NoInternetModal, loaded apart from it */
export default function NoInternetPopup({ visible, art, onClose }: PopupProps) {
	return (
		<ConfirmModal
			visible={visible}
			title="No Internet Connection"
			image={<ModalArt src={art} />}
			hint="This needs a connection. You can still browse what's saved — try again once you're back online."
			confirmLabel="OK"
			hideCancel
			onConfirm={onClose}
			onClose={onClose}
		/>
	);
}
