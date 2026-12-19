// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getApps, initializeApp } from 'firebase-admin/app';

describe('photo-upload admin init', () => {
  it('uses its own named app with the project id even when a bare default app exists', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    // functions/src/entitlementResolver.js does this at import time.
    if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp();
    const { __getAdmin__ } = await import('./photo-upload.js');
    const admin = await __getAdmin__();
    expect(admin.auth.app.name).toBe('photo-upload');
    expect(admin.auth.app.options.projectId).toBe('savetheday-2377a');
    expect(admin.db).toBeTruthy();
  });
});
