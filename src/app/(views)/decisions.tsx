import { Redirect } from 'expo-router';

/** The old Decisions tab: its links (a push, a saved tab) open the «Εισερχόμενα» (spec v2 §8). */
export default function DecisionsRedirect() {
  return <Redirect href="/inbox" />;
}
