import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { purgeExpiredContent } from '../server/retention.mjs';
test('expired content and reports are removed without touching active conversations',async()=>{
 const SQL=await initSqlJs();const db=new SQL.Database();
 db.run(`CREATE TABLE rooms(id TEXT,expires INTEGER);CREATE TABLE messages(id TEXT,room_id TEXT,body TEXT);CREATE TABLE reports(message_id TEXT);CREATE TABLE requests(room_id TEXT);CREATE TABLE sessions(expires INTEGER);
 INSERT INTO rooms VALUES('old',100),('live',300);
 INSERT INTO messages VALUES('a','old','expired secret'),('b','live','keep');
 INSERT INTO reports VALUES('a'),('b');INSERT INTO requests VALUES('old'),('live');INSERT INTO sessions VALUES(100),(300);`);
 purgeExpiredContent(db,200);purgeExpiredContent(db,200);
 assert.deepEqual(db.exec('SELECT body FROM messages')[0].values,[['keep']]);
 assert.deepEqual(db.exec('SELECT message_id FROM reports')[0].values,[['b']]);
 assert.deepEqual(db.exec('SELECT room_id FROM requests')[0].values,[['live']]);
 assert.deepEqual(db.exec('SELECT expires FROM sessions')[0].values,[[300]]);
 assert.equal(db.exec('SELECT COUNT(*) FROM rooms')[0].values[0][0],2);db.close();
});
