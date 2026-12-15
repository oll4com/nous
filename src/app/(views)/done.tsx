import { Redirect } from 'expo-router';

/** The old Done tab: its links (a push, a saved tab) open the «Εισερχόμενα» (spec v2 §8). */
export default function DoneRedirect() {
  return <Redirect href="/inbox" />;
}
