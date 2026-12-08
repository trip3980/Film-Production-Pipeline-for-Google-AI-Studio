// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

test('server security hardening: headers, reserved driveRoot block, symlink confinement, corrupted JSON recovery', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const { createAppServer } = await import('../../server.ts');
  const app = await createAppServer();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const testDriveName = `_test_sec_drive_${Date.now()}`;
  const testDriveDisk = path.resolve(process.cwd(), testDriveName);
  const outsideTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flores-outside-'));
  const outsideSecretPng = path.join(outsideTmp, 'secret.png');
  fs.writeFileSync(outsideSecretPng, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Baseline security headers & x-powered-by removal
    const statusRes = await fetch(`${baseUrl}/api/render/status`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(statusRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(statusRes.headers.get('x-powered-by'), null);

    // 2. Reject reserved workspace folders, dot-dirs, and traversal in driveRoot
    for (const badRoot of ['src', 'public', 'tests', 'dist', 'renders', '.git', '.env', '../escape']) {
      const prepBad = await fetch(`${baseUrl}/api/autopilot/prep`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneNumber: 3, driveRoot: badRoot }),
      });
      assert.equal(prepBad.status, 400, `Expected 400 for reserved/unsafe driveRoot=${badRoot}`);

      const mediaBad = await fetch(
        `${baseUrl}/api/render/media?driveRoot=${encodeURIComponent(badRoot)}&path=SC_003/02_KEYFRAMES/S003-01.png`,
      );
      assert.equal(mediaBad.status, 400, `Expected 400 for unsafe media driveRoot=${badRoot}`);
    }

    // 3. Reject symlink inside allowed driveRoot pointing outside allowed roots
    const kfDir = path.join(testDriveDisk, 'SC_003', '02_KEYFRAMES');
    fs.mkdirSync(kfDir, { recursive: true });
    const symlinkPath = path.join(kfDir, 'escape.png');
    fs.symlinkSync(outsideSecretPng, symlinkPath);

    const symlinkRes = await fetch(
      `${baseUrl}/api/render/media?driveRoot=${encodeURIComponent(testDriveName)}&path=${encodeURIComponent(
        `${testDriveName}/SC_003/02_KEYFRAMES/escape.png`,
      )}`,
    );
    assert.equal(symlinkRes.status, 403);
    const symlinkJson = (await symlinkRes.json()) as { ok: boolean; error: string };
    assert.equal(symlinkJson.ok, false);

    // 4. Gracefully recover from corrupted ledger JSON files on disk
    fs.writeFileSync(path.join(testDriveDisk, 'SC_003', 'scene_checkpoint.json'), '{broken json', 'utf-8');
    fs.mkdirSync(path.join(testDriveDisk, '00_PROJECT_STATE'), { recursive: true });
    fs.writeFileSync(path.join(testDriveDisk, '00_PROJECT_STATE', 'production_state.json'), '[not_object', 'utf-8');

    const stateRes = await fetch(
      `${baseUrl}/api/autopilot/state?scene=3&driveRoot=${encodeURIComponent(testDriveName)}`,
    );
    assert.equal(stateRes.status, 200);
    const stateJson = (await stateRes.json()) as { ok: boolean; checkpoint: unknown };
    assert.equal(stateJson.ok, true);
    assert.equal(stateJson.checkpoint, null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(testDriveDisk, { recursive: true, force: true });
    fs.rmSync(outsideTmp, { recursive: true, force: true });
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }
});
