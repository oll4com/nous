import { Redirect } from 'expo-router';

/** The old Requests tab: its links (a push, a saved tab) open the «Εισερχόμενα» (spec v2 §8). */
export default function RequestsRedirect() {
  return <Redirect href="/inbox" />;
}
