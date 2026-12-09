import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/worker.js';
import { openDatabase } from './local-db.js';

function setup(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const env = {
    DB: db,
    ASSETS: {
      async fetch(request) {
        assert.equal(new URL(request.url).pathname, '/');
        return new Response('<main>언제봐</main>');
      },
    },
  };
  return (path, method = 'GET', body, voterId) => {
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    if (voterId) headers['X-Voter-Id'] = voterId;
    return worker.fetch(new Request('http://localhost' + path, {
      method, headers, body: body && JSON.stringify(body),
    }), env);
  };
}

test('shared link serves the app and returning voters replace their original choices', async t => {
  const call = setup(t);
  const first = '2030-05-10';
  const second = '2030-05-11';
  const created = await call('/api/polls', 'POST', { title: ' 스터디 ', dates: [second, first] });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const api = '/api/polls/' + id;
  const vote = api + '/votes';
  const min = 'a'.repeat(32);
  const han = 'b'.repeat(32);
  assert.match(await (await call('/p/' + id)).text(), /언제봐/);

  const initial = await (await call(api)).json();
  assert.equal(initial.title, '스터디');
  assert.equal(initial.total, 0);
  assert.deepEqual(initial.dates, [first, second]);

  await call(vote, 'PUT', { voterId: min, name: '민', dates: [first, second] });
  await call(vote, 'PUT', { voterId: han, name: '한', dates: [second] });
  const shared = await (await call(api, 'GET', undefined, han)).json();
  assert.equal(shared.total, 2);
  assert.deepEqual(shared.counts.map(date => date.names.length), [1, 2]);
  assert.deepEqual(shared.myVote, { name: '한', dates: [second] });
  assert.ok(!JSON.stringify(shared).includes(min));

  await call(vote, 'PUT', { voterId: han, name: '한', dates: [] });
  const changed = await (await call(api)).json();
  assert.equal(changed.total, 2);
  assert.deepEqual(changed.counts.map(date => date.names.length), [1, 1]);
  assert.equal(changed.myVote, null);
});

test('rejects invalid dates, duplicate dates, and votes outside the poll', async t => {
  const call = setup(t);
  for (const dates of [['2030-02-30', '2030-03-01'], ['2030-05-10', '2030-05-10']]) {
    assert.equal((await call('/api/polls', 'POST', { title: '스터디', dates })).status, 400);
  }
  const created = await call('/api/polls', 'POST', {
    title: '스터디', dates: ['2030-05-10', '2030-05-11'],
  });
  const { id } = await created.json();
  const response = await call(`/api/polls/${id}/votes`, 'PUT', {
    voterId: 'c'.repeat(32), name: '한', dates: ['2030-05-12'],
  });
  assert.equal(response.status, 400);
  assert.equal((await call('/api/polls/' + 'f'.repeat(32))).status, 404);
});
