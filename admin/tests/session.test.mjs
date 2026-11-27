import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {encryptionKey,sealSession,openSession,sessionKey} from '../src/lib/session-crypto.ts';
test('session payload authenticated encryption and tamper rejection',()=>{const key=randomBytes(32),data={access:'private-access-token',refresh:'private-refresh-token'};const sealed=sealSession(data,key);assert.ok(!sealed.includes(data.access));assert.deepEqual(openSession(sealed,key),data);const bytes=Buffer.from(sealed,'base64url');bytes[bytes.length-1]^=1;assert.throws(()=>openSession(bytes.toString('base64url'),key));assert.throws(()=>openSession(sealed,randomBytes(32)))});
test('root key and opaque session identifier validation',()=>{assert.throws(()=>encryptionKey('short'));assert.equal(encryptionKey('aa'.repeat(32)).length,32);const id=randomBytes(32).toString('base64url');assert.ok(!sessionKey(id).includes(id));assert.throws(()=>sessionKey('../../secret'))});
