import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ProfileStackParamList, Route } from "../types";
import { crashLayout } from "./crashLayout";
import { stackScreenOptions, swipeBackScreenOptions } from "./screenOptions";
import ProfileScreen from "../screens/ProfileScreen";
import SettingsScreen from "../screens/ProfileScreen/SettingsScreen";
import AppearanceScreen from "../screens/ProfileScreen/AppearanceScreen";
import NotificationsScreen from "../screens/ProfileScreen/NotificationsScreen";
import NotificationTitlesScreen from "../screens/ProfileScreen/NotificationTitlesScreen";
import NotificationSummariesScreen from "../screens/ProfileScreen/NotificationSummariesScreen";
import QuietHoursScreen from "../screens/ProfileScreen/QuietHoursScreen";
import ProfilePrefsScreen from "../screens/ProfileScreen/ProfilePrefsScreen";
import HomePrefsScreen from "../screens/ProfileScreen/HomePrefsScreen";
import CalendarPrefsScreen from "../screens/ProfileScreen/CalendarPrefsScreen";
import WatchHistoryScreen from "../screens/ProfileScreen/WatchHistory";
import ListDetailScreen from "../screens/ProfileScreen/ListDetail";
import ListsScreen from "../screens/ProfileScreen/ListsScreen";
import ImportDataScreen from "../screens/ImportDataScreen";
import ShowDetailScreen from "../screens/DetailScreens/ShowDetailScreen";

const ProfileStack = createNativeStackNavigator<ProfileStackParamList>();

export default function ProfileStackScreen() {
	return (
		<ProfileStack.Navigator screenOptions={stackScreenOptions} screenLayout={crashLayout}>
			<ProfileStack.Screen
				name={Route.PROFILE_MAIN}
				component={ProfileScreen}
				options={{ headerShown: false }}
			/>
			<ProfileStack.Screen
				name={Route.SETTINGS}
				component={SettingsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.APPEARANCE}
				component={AppearanceScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.NOTIFICATIONS}
				component={NotificationsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.NOTIFICATION_TITLES}
				component={NotificationTitlesScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.NOTIFICATION_SUMMARIES}
				component={NotificationSummariesScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.QUIET_HOURS}
				component={QuietHoursScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.PROFILE_PREFS}
				component={ProfilePrefsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.HOME_PREFS}
				component={HomePrefsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.CALENDAR_PREFS}
				component={CalendarPrefsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.WATCH_HISTORY}
				component={WatchHistoryScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.LISTS}
				component={ListsScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.LIST_DETAIL}
				component={ListDetailScreen}
				options={swipeBackScreenOptions}
			/>
			<ProfileStack.Screen
				name={Route.IMPORT_DATA}
				component={ImportDataScreen}
				options={{ title: "Import Data" }}
			/>
			<ProfileStack.Screen
				name={Route.SHOW_DETAIL}
				component={ShowDetailScreen}
				options={swipeBackScreenOptions}
			/>
		</ProfileStack.Navigator>
	);
}
