/**
 * Tracks whether the user has interacted (tapped/clicked/typed) in the app.
 * Browsers block speechSynthesis autoplay prior to a user gesture, so greetings
 * only speak aloud after at least one user tap or when "Hear it" is pressed.
 */

let userHasTapped = false;
let listenersInstalled = false;

export function hasUserTapped(): boolean {
  return userHasTapped;
}

export function markUserTapped(): void {
  userHasTapped = true;
}

export function resetAutoplayGateForTest(): void {
  userHasTapped = false;
}

export function installAutoplayGateListeners(): void {
  if (
    listenersInstalled ||
    typeof window === "undefined" ||
    typeof window.addEventListener !== "function"
  ) {
    return;
  }
  listenersInstalled = true;
  const mark = () => {
    userHasTapped = true;
  };
  window.addEventListener("pointerdown", mark, { capture: true, passive: true });
  window.addEventListener("keydown", mark, { capture: true, passive: true });
}

installAutoplayGateListeners();
