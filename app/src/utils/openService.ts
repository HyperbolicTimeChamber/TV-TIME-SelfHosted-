import { Linking } from "react-native";
import ServiceApps from "../../modules/service-apps";

/** The service's own app when it's installed (the link, else its home screen), else the browser */
export function openService(url: string, androidPackage: string | null) {
	try {
		if (ServiceApps?.openInApp(url, androidPackage)) return;
	} catch {}
	Linking.openURL(url).catch(() => {});
}
