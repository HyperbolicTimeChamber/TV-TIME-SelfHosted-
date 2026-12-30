import {
	GoogleAuthProvider,
	createUserWithEmailAndPassword,
	getAuth,
	sendPasswordResetEmail,
	signInWithEmailAndPassword,
	signInWithPopup,
	signOut as firebaseSignOut,
} from "firebase/auth";
import { useMediaFilterStore } from "@app/stores/mediaFilterStore";
import { clearTrackingTypes } from "@app/hooks/trackingStore";
import { firebaseApp } from "../firebase";

export const auth = getAuth(firebaseApp);

export const signInWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signInWithEmail = (email: string, password: string) =>
	signInWithEmailAndPassword(auth, email, password);
export const signUpWithEmail = (email: string, password: string) =>
	createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const signOut = async () => {
	// The Home filter's choice and saved lists go with the account
	useMediaFilterStore.getState().reset();
	if (auth.currentUser) await clearTrackingTypes(auth.currentUser.uid);
	await firebaseSignOut(auth);
};
