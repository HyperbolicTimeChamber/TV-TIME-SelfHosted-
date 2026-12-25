// Web stand-in for @react-native-firebase/firestore. RNFirebase's modular API
// mirrors the Firebase JS SDK, so shared app code runs unchanged. Ops are counted
// for Mixpanel (firestore_ops) the same way the app counts them.
import "../firebase";
import * as firestore from "firebase/firestore";
import { countFirestoreOps } from "@app/utils/countFirestoreOps";
import { stampTrackingWrites } from "@app/utils/stampTrackingWrites";

export * from "firebase/firestore";

// Only the functions the wrappers need, one by one: spreading the namespace object keeps all of the
// SDK in the bundle (pipelines and their regex engine included)
const stamped = stampTrackingWrites({
	doc: firestore.doc,
	setDoc: firestore.setDoc,
	updateDoc: firestore.updateDoc,
	deleteDoc: firestore.deleteDoc,
	writeBatch: firestore.writeBatch,
	runTransaction: firestore.runTransaction,
	serverTimestamp: firestore.serverTimestamp,
	Timestamp: firestore.Timestamp,
});

export const {
	getDoc,
	getDocs,
	getDocFromServer,
	getDocsFromServer,
	getCountFromServer,
	onSnapshot,
	setDoc,
	updateDoc,
	addDoc,
	deleteDoc,
	writeBatch,
	runTransaction,
} = countFirestoreOps({
	getDoc: firestore.getDoc,
	getDocs: firestore.getDocs,
	getDocFromServer: firestore.getDocFromServer,
	getDocsFromServer: firestore.getDocsFromServer,
	getCountFromServer: firestore.getCountFromServer,
	onSnapshot: firestore.onSnapshot,
	addDoc: firestore.addDoc,
	...stamped,
});
