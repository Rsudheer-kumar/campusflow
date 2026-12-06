import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessBlockD, isBlockD } from '../src/utils/block-access.js';

test('Block D is limited to faculty and HOD roles', () => {
  for (const roles of [[], ['STUDENT'], ['STAFF'], ['FACILITY_MANAGER']]) {
    assert.equal(canAccessBlockD(roles), false);
  }
  for (const role of ['FACULTY', 'DEPARTMENT_HEAD', 'ADMIN']) {
    assert.equal(canAccessBlockD([role]), true);
  }
});

test('Block D detection covers current and older resource locations', () => {
  assert.equal(isBlockD({ block: 'BLOCK_D' }), true);
  assert.equal(isBlockD({ location: { block: 'BLOCK_D' } }), true);
  assert.equal(isBlockD({ location: { building: 'Block D - Innovation Center' } }), true);
  assert.equal(isBlockD({ location: { building: 'Innovation Center' } }), true);
  assert.equal(isBlockD({ block: 'BLOCK_A', location: { building: 'Block A' } }), false);
});
