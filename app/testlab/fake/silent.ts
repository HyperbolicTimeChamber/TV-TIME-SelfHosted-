/**
 * Messaging, Crashlytics, Analytics, App Check, Mixpanel and Google sign-in: nothing is sent. The app's entry file
 * loads messaging before its own code, so the request guard goes in here.
 */
import "./install";

const nothing = () => undefined;
const later = async (): Promise<any> => undefined;
const unsubscribe = () => nothing;

// messaging
export const getMessaging = () => ({});
export const setBackgroundMessageHandler = nothing;
export const requestPermission = async () => 1;
export const getToken = async () => "fake-token";
export const getInitialNotification = async () => null;
export const onNotificationOpenedApp = unsubscribe;
export const onMessage = unsubscribe;
export const subscribeToTopic = later;
export const unsubscribeFromTopic = later;

// crashlytics: a crash the app reports goes to the phone's log instead
const logged = (error: unknown) => console.warn(`[fake] reported error: ${(error as Error)?.stack ?? String(error)}`);
const crash = {
	setCrashlyticsCollectionEnabled: later,
	setUserId: later,
	setAttribute: later,
	setAttributes: later,
	log: nothing,
	recordError: logged,
};
export const getCrashlytics = () => crash;
export const recordError = (_crashlytics: unknown, error: unknown) => logged(error);
export default () => crash;

// analytics, app, app-check
export const getAnalytics = () => ({});
export const logEvent = later;
export const setUserProperty = later;
export const setUserProperties = later;
export const getApp = () => ({ name: "[DEFAULT]" });
export const initializeAppCheck = later;
export class ReactNativeFirebaseAppCheckProvider {
	configure() {}
}

// google-signin
export const GoogleSignin = {
	configure: nothing,
	hasPlayServices: async () => true,
	signIn: async () => ({ data: { idToken: "fake" } }),
	revokeAccess: later,
	signOut: later,
};

// mixpanel-react-native
export class Mixpanel {
	init = later;
	track = nothing;
	identify = later;
	reset = nothing;
	flush = nothing;
	registerSuperProperties = nothing;
	getPeople = () => ({ set: nothing });
}
