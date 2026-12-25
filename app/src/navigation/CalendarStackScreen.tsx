import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { CalendarStackParamList, Route } from "../types";
import { crashLayout } from "./crashLayout";
import { stackScreenOptions, swipeBackScreenOptions } from "./screenOptions";
import CalendarScreen from "../screens/CalendarScreen";
import ShowDetailScreen from "../screens/DetailScreens/ShowDetailScreen";

const CalendarStack = createNativeStackNavigator<CalendarStackParamList>();

export default function CalendarStackScreen() {
	return (
		<CalendarStack.Navigator screenOptions={stackScreenOptions} screenLayout={crashLayout}>
			<CalendarStack.Screen
				name={Route.CALENDAR_MAIN}
				component={CalendarScreen}
				options={{ headerShown: false }}
			/>
			<CalendarStack.Screen
				name={Route.SHOW_DETAIL}
				component={ShowDetailScreen}
				options={swipeBackScreenOptions}
			/>
		</CalendarStack.Navigator>
	);
}
