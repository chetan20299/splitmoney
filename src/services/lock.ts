import { getSetting, setSetting, UserError } from '../db/repo';
import { BRAND } from '../config/brand';

/**
 * App lock via the device's own screen lock (Face ID, Touch ID, fingerprint or PIN) using WebAuthn
 * platform authenticators. It gates the UI, like the native app did; records are not encrypted at rest.
 */
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

export async function lockAvailable() {
  const PKC = (globalThis as any).PublicKeyCredential;
  try { return !!PKC && (await PKC.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}

/** Registers a device credential (prompts Face ID / fingerprint once). Returns false if the user cancelled. */
export async function enableLock(): Promise<boolean> {
  if (!(await lockAvailable())) throw new UserError('This browser or device has no Face ID, fingerprint or screen lock available. Set one up in your phone settings, then try again.');
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: rand(32), rp: { name: BRAND.name },
        user: { id: rand(16), name: BRAND.name, displayName: BRAND.name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    setSetting('lockCred', b64(cred.rawId));
    return true;
  } catch { return false; }
}

/** Ask the device to verify the user. No credential or no authenticator → never lock people out of their data. */
export async function unlock(): Promise<boolean> {
  const id = getSetting('lockCred');
  if (!id || !(await lockAvailable())) return true;
  try {
    return !!(await navigator.credentials.get({
      publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60_000 },
    }));
  } catch { return false; }
}
