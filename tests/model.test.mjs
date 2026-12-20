import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE, phraseError, findRoom, canChat, messageError } from '../src/model.mjs';
test('room lookup is exact, never creates a room, and denies expiry',()=>{const rooms=[{phrase:SAMPLE,expires:200}];assert.equal(findRoom(rooms,SAMPLE,100).room,rooms[0]);assert.ok(findRoom(rooms,SAMPLE.toUpperCase(),100).error);assert.ok(findRoom(rooms,SAMPLE,200).error);assert.equal(rooms.length,1);assert.ok(phraseError('too short'));assert.ok(phraseError(' extra surrounding space '));});
test('private chat needs consent, an unblocked peer, and an active room',()=>{assert.equal(canChat('pending',false,false),false);assert.equal(canChat('declined',false,false),false);assert.equal(canChat('accepted',true,false),false);assert.equal(canChat('accepted',false,true),false);assert.equal(canChat('accepted',false,false),true);});
test('empty messages and overlong messages are rejected',()=>{assert.ok(messageError('  '));assert.ok(messageError('x'.repeat(2001)));assert.equal(messageError('hello'),'');});
