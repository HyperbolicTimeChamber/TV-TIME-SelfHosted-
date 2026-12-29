// Web stand-in for mixpanel-react-native, backed by mixpanel-browser. Off in tests.
// Core build: the default one brings the session recorder along (~100 kB gzipped), which is never used
import mixpanel from "mixpanel-browser/src/loaders/loader-module-core";

const enabled = import.meta.env.MODE !== "test";

export class Mixpanel {
	constructor(
		private token: string,
		private trackAutomaticEvents: boolean,
	) {}

	async init(
		_optOutTrackingDefault = false,
		_superProperties: Record<string, unknown> = {},
		serverURL?: string,
	) {
		if (!enabled) return;
		mixpanel.init(this.token, {
			...(serverURL ? { api_host: serverURL } : {}),
			autocapture: this.trackAutomaticEvents,
			track_pageview: false,
			persistence: "localStorage",
		});
	}

	registerSuperProperties(properties: Record<string, unknown>) {
		if (enabled) mixpanel.register(properties);
	}

	track(eventName: string, properties?: Record<string, unknown>) {
		if (enabled) mixpanel.track(eventName, properties);
	}

	async identify(distinctId: string) {
		if (enabled) mixpanel.identify(distinctId);
	}

	getPeople() {
		return {
			set: (properties: Record<string, unknown>) => {
				if (enabled) mixpanel.people.set(properties);
			},
		};
	}

	reset() {
		if (enabled) mixpanel.reset();
	}
}
