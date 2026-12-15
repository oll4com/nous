// Android runs the push wake and the background check headless, with no screen, so no route (and not _layout) loads: their tasks are defined
// here first, else a push to a closed app logs "No task registered for key expo-task-manager" and only Expo's bare copy shows.
import './src/lib/notify';
import 'expo-router/entry';
