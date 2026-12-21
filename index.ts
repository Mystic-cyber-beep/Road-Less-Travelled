// The background location task must be registered before anything else runs, so Android
// can start it headless (screen locked, app closed, Google Maps in front).
import './src/services/tracking';
import './src/services/autoTrack';
import './src/widgets';
import 'expo-router/entry';
