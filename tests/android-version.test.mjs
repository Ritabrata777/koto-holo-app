import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {checkVersion} from '../mobile/version.mjs';

test('Android minimum is read-only, persists on migration and supports rollback', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated;');
    const sql = await readFile(new URL('../migrations/007_android_policy.sql', import.meta.url),'utf8');
    await db.exec(sql);
    const minimum = async () => (await db.query('select public.hs_android_min_version() as code')).rows[0].code;
    await db.exec('set role anon');
    assert.equal(await minimum(),1000002);
    await assert.rejects(db.exec('update public.hs_android_policy set minimum_code=1'), /permission denied/);
    await db.exec('reset role; update public.hs_android_policy set minimum_code=1000003');
    await db.exec(sql);
    assert.equal(await minimum(),1000003);
    await db.exec('update public.hs_android_policy set minimum_code=1000002');
    assert.equal(await minimum(),1000002);
  } finally { await db.close(); }
});

test('block old Android builds and reject unverified responses', async () => {
  const check = (code, result) => checkVersion(code,'https://example.com','test',async () => result);
  assert.equal(await check(1000001,Response.json(1000002)),false);
  assert.equal(await check(1000002,Response.json(1000002)),true);
  assert.equal(await check(1000010,Response.json(1000002)),true);
  await assert.rejects(check(1000002,Response.json(null)), /Invalid/);
  await assert.rejects(check(1000002,new Response(null,{status:503})), /unavailable/);
});
