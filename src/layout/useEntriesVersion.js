import { useOutletContext } from "react-router-dom";

// Counts the entries saved from the navbar's "Shto të dhënë" since the app opened. A page passes
// it on as a reload key, so the numbers on screen take in an entry added while it's open.
export default function useEntriesVersion() {
  return useOutletContext()?.entriesVersion ?? 0;
}
