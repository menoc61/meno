import test from 'node:test';
import assert from 'node:assert/strict';
import {csvCell} from '../src/lib/csv.ts';

test('CSV cells quote delimiters and embedded quotes',()=>{
  assert.equal(csvCell('client, one'), '"client, one"');
  assert.equal(csvCell('said "yes"'), '"said ""yes"""');
});

test('text values cannot start spreadsheet formulas while numbers stay numeric',()=>{
  assert.equal(csvCell('=HYPERLINK("https://example.invalid")'), '"\'=HYPERLINK(""https://example.invalid"")"');
  assert.equal(csvCell('  +SUM(A1:A2)'), '"\'  +SUM(A1:A2)"');
  assert.equal(csvCell(-125), '"-125"');
});
