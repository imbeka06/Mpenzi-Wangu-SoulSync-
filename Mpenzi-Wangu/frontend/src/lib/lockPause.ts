// Pause the app lock while the phone's photo picker or a permission dialog is
// open. Those screens send the app to the background, but the user did not
// leave the app on purpose, so the lock must not come up.

let pausedUntil = 0;

// 10 minutes is enough to pick a photo. After that the lock works as usual.
const PAUSE_MS = 10 * 60 * 1000;

export const pauseAppLock = () => {
  pausedUntil = Date.now() + PAUSE_MS;
};

export const resumeAppLock = () => {
  pausedUntil = 0;
};

export const isAppLockPaused = () => Date.now() < pausedUntil;
