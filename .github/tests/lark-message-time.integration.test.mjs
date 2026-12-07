import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {parseLarkMessageTime} from "../../functions/lark-message-time.mjs";

const now=Date.parse("2026-10-29T03:00:00.000Z");
const sent=Date.parse("2026-10-28T21:17:01.235Z");
const utc="2026-10-28T21:17:01.235Z";

test("Unix seconds, milliseconds and microseconds all preserve actual Lark Sent instant",()=>{
  assert.equal(parseLarkMessageTime(String(Math.floor(sent/1000)),now),"2026-10-28T21:17:01.000Z");
  assert.equal(parseLarkMessageTime(String(sent),now),utc);
  assert.equal(parseLarkMessageTime(String(BigInt(sent)*1000n+456n),now),utc);
});
test("missing, malformed, out-of-range and far-future provider dates never become a delivery receipt",()=>{
  for(const input of [null,undefined,0,1700000000, "", "bad", "173", "1".repeat(11), "1".repeat(12),
    "1".repeat(14),"1".repeat(15),"1".repeat(17),"1700000000x","-1700000000","1700000000.0",
    "0000000000",String(Date.parse("1999-12-31T00:00:00Z")),
    String(now+6*60_000),String((BigInt(now)+BigInt(6*60_000))*1000n)]){
    assert.equal(parseLarkMessageTime(input,now),null,JSON.stringify(input));
  }
  assert.equal(parseLarkMessageTime(String(now+5*60_000),now),new Date(now+5*60_000).toISOString());
});
test("Lark sync preserves real metadata date when full-body response omits it; never equates sync time with send time",async()=>{
  const source=await readFile(new URL("../../functions/api/crm/communications/sync.ts",import.meta.url),"utf8");
  assert.match(source,/import \{ parseLarkMessageTime \} from "\.\.\/\.\.\/\.\.\/lark-message-time\.mjs"/);
  assert.match(source,/internal_date: message\.internal_date \?\? metadata\?\.internal_date/);
  assert.match(source,/folder_id: message\.folder_id \?\? metadata\?\.folder_id \?\? requestedFolder/);
  assert.match(source,/const receivedAt = parseLarkMessageTime\(message\.internal_date\)/);
  assert.match(source,/if \(exactMatch && receivedAt\)/);
  assert.match(source,/const confirmedAt = receivedAt;/);
  assert.doesNotMatch(source,/new Date\(Number\(message\.internal_date\)\)/);
  assert.doesNotMatch(source,/const confirmedAt = receivedAt \?\? syncedAt/);
  assert.match(source,/status='sent_confirmed', confirmed_at=\?/);
  assert.match(source,/INSERT OR IGNORE INTO activity_events/);
});
