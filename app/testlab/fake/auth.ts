/** @react-native-firebase/auth: signed in from the start */
import { USER_ID } from "./data";

const user = {
	uid: USER_ID,
	email: "test@example.com",
	displayName: "Test Account",
	photoURL: null,
	emailVerified: true,
	providerData: [{ providerId: "password" }],
	metadata: { creationTime: "2024-01-01T00:00:00.000Z" },
};
type User = typeof user;
const auth = { currentUser: user as User | null };
const listeners = new Set<(user: User | null) => void>();
const change = async (next: User | null) => {
	auth.currentUser = next;
	listeners.forEach((l) => l(next));
	return { user: next };
};

export const getAuth = () => auth;
export const onAuthStateChanged = (_auth: unknown, listener: (user: User | null) => void) => {
	listeners.add(listener);
	setTimeout(() => listeners.has(listener) && listener(auth.currentUser), 0);
	return () => listeners.delete(listener);
};
export const signOut = () => change(null);
export const signInWithEmailAndPassword = () => change(user);
export const createUserWithEmailAndPassword = () => change(user);
export const signInWithCredential = () => change(user);
export const sendPasswordResetEmail = async () => undefined;
export const reload = async () => undefined;
export const connectAuthEmulator = () => undefined;
export const GoogleAuthProvider = { credential: () => ({}) };
