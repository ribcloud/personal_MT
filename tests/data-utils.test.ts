import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCollectionsByProfileId,
  mergeLists,
  normalizeFirebaseList,
} from '../src/lib/data-utils';

type Item = {
  id: string;
  updatedAt?: number;
  isDeleted?: boolean;
  profileId?: string | null;
  value?: string;
};

test('normalizeFirebaseList handles null, arrays and sparse objects', () => {
  assert.deepEqual(normalizeFirebaseList<Item>(null), []);
  assert.deepEqual(
    normalizeFirebaseList<Item>([{ id: 'a' }, null, { id: 'b' }]),
    [{ id: 'a' }, { id: 'b' }]
  );
  assert.deepEqual(
    normalizeFirebaseList<Item>({ 0: { id: 'a' }, 2: { id: 'b' } }),
    [{ id: 'a' }, { id: 'b' }]
  );
});

test('mergeLists keeps the newest local record', () => {
  const merged = mergeLists<Item>(
    [{ id: 'a', updatedAt: 20, value: 'local' }],
    [{ id: 'a', updatedAt: 10, value: 'remote' }]
  );
  assert.deepEqual(merged, [{ id: 'a', updatedAt: 20, value: 'local' }]);
});

test('mergeLists keeps the newest remote record', () => {
  const merged = mergeLists<Item>(
    [{ id: 'a', updatedAt: 10, value: 'local' }],
    [{ id: 'a', updatedAt: 20, value: 'remote' }]
  );
  assert.deepEqual(merged, [{ id: 'a', updatedAt: 20, value: 'remote' }]);
});

test('mergeLists prefers remote on equal timestamps and unions ids', () => {
  const merged = mergeLists<Item>(
    [
      { id: 'a', updatedAt: 10, value: 'local' },
      { id: 'b', updatedAt: 10, value: 'only-local' },
    ],
    [
      { id: 'a', updatedAt: 10, value: 'remote' },
      { id: 'c', updatedAt: 5, value: 'only-remote' },
    ]
  );

  assert.deepEqual(merged, [
    { id: 'a', updatedAt: 10, value: 'remote' },
    { id: 'b', updatedAt: 10, value: 'only-local' },
    { id: 'c', updatedAt: 5, value: 'only-remote' },
  ]);
});

test('mergeLists preserves soft-deleted records', () => {
  const merged = mergeLists<Item>(
    [{ id: 'a', updatedAt: 2, isDeleted: true }],
    [{ id: 'a', updatedAt: 1, isDeleted: false }]
  );
  assert.equal(merged[0].isDeleted, true);
});

test('filterCollectionsByProfileId selects a titular and ignores malformed items', () => {
  const collections = {
    expenses: [
      { id: 'a', profileId: 'joao' },
      { id: 'b', profileId: 'maria' },
      { id: 'c', profileId: null },
      { id: 'd' },
      null,
      'not-an-object',
    ],
    wallets: undefined,
  };

  assert.deepEqual(filterCollectionsByProfileId(collections, 'joao'), {
    expenses: [{ id: 'a', profileId: 'joao' }],
    wallets: [],
  });
});

test('filterCollectionsByProfileId selects records without a titular with null', () => {
  const collections = {
    expenses: [
      { id: 'a', profileId: 'joao' },
      { id: 'b', profileId: null },
      { id: 'c' },
      null,
    ],
  };

  assert.deepEqual(filterCollectionsByProfileId(collections, null), {
    expenses: [
      { id: 'b', profileId: null },
      { id: 'c' },
    ],
  });
});
