import { Redirect } from 'expo-router';

/** The old Updates tab: its links (a push, a saved tab) open the «Εισερχόμενα» (spec v2 §8). */
export default function UpdatesRedirect() {
  return <Redirect href="/inbox" />;
}
