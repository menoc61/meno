import test from 'node:test';
import assert from 'node:assert/strict';
import {csvCell} from '../web/src/csv.ts';

test('account statement cells quote commas and double embedded quotes',()=>{
  assert.equal(csvCell('Credit pack, starter'), '"Credit pack, starter"');
  assert.equal(csvCell('Payment "verified"'), '"Payment ""verified"""');
});

test('account statement text is formula safe without changing numeric debits',()=>{
  assert.equal(csvCell('=HYPERLINK("https://example.invalid")'), '"\'=HYPERLINK(""https://example.invalid"")"');
  assert.equal(csvCell(-300), '"-300"');
});
