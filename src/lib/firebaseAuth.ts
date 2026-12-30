import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { app } from './firebaseApp';
import { firebaseEmulatorEnabled } from './firebaseEmulator';

export const auth: Auth = getAuth(app);
// Firebase's emails and reset page have no zh-HK text and fall back to English.
auth.languageCode = 'zh-TW';

const emuGuard = globalThis as { __stdAuthEmulator?: boolean };
if (firebaseEmulatorEnabled() && !emuGuard.__stdAuthEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  emuGuard.__stdAuthEmulator = true;
}
