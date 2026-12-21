/** Just enough of react-native for service modules under test. */
export const Platform = { OS: 'android', Version: 34, select: (o: any) => o.android ?? o.default };
export const PermissionsAndroid = { check: async () => true, request: async () => 'granted' };
export const Linking = { openSettings: async () => {}, openURL: async () => {} };
export const AppState = { addEventListener: () => ({ remove() {} }), currentState: 'active' };
