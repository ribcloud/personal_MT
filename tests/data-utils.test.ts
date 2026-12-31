import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCollectionsByProfileId,
  mergeLists,
  normalizeFirebaseList,
  summarizeTransactions,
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

test('category totals follow profile, include custom categories and keep the other options available', () => {
  const items = [
    { category: 'Oficina', amount: 10.1, profileId: 'a' },
    { category: 'Oficina', amount: 0.2, profileId: 'a' },
    { category: 'Casa', amount: 90, profileId: 'a' },
    { category: 'Oficina', amount: 15, profileId: 'b' },
    { category: 'all', amount: 1, profileId: null },
  ];
  const result = summarizeTransactions(items, 'a', 'Oficina');
  assert.deepEqual(result.rows, items.slice(0, 2));
  assert.equal(result.total, 10.3);
  assert.equal(result.counts.get('Casa'), 1);
  assert.equal(result.counts.get('Oficina'), 2);
  assert.equal(summarizeTransactions(items, 'all', 'Oficina').total, 25.3);
  assert.equal(summarizeTransactions(items, 'a', null).total, 100.3);
  assert.equal(summarizeTransactions(items, '__none__', 'all').total, 1);
  const empty = summarizeTransactions(items, 'b', 'Casa');
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.total, 0);
});
