const pollPath = /^\/p\/([a-f0-9]{32})\/?$/;
const apiPath = /^\/api\/polls\/([a-f0-9]{32})(\/votes)?$/;
const voterIdPattern = /^[a-f0-9]{32}$/;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function readBody(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    throw new RequestError(415, 'JSON으로 요청해 주세요.');
  }

  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let source = '';
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      throw new RequestError(413, '입력 내용이 너무 길어요.');
    }
    source += decoder.decode(value, { stream: true });
  }

  try {
    const body = JSON.parse(source + decoder.decode());
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // Invalid JSON and non-object payloads use the same message.
  }
  throw new RequestError(400, '입력 내용을 확인해 주세요.');
}

function isDate(value) {
  if (typeof value !== 'string' || !/^[2-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function createPoll(request, db) {
  const body = await readBody(request);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 60) {
    throw new RequestError(400, '모임 이름은 1~60자로 입력해 주세요.');
  }
  if (!Array.isArray(body.dates) || body.dates.length < 2 || body.dates.length > 10 ||
      new Set(body.dates).size !== body.dates.length || !body.dates.every(isDate)) {
    throw new RequestError(400, '서로 다른 후보 날짜를 2~10개 골라 주세요.');
  }

  const id = crypto.randomUUID().replaceAll('-', '');
  await db.prepare('INSERT INTO polls (id, title, dates) VALUES (?, ?, ?)')
    .bind(id, title, JSON.stringify(body.dates.sort())).run();
  return json({ id }, 201);
}

async function readPoll(db, id) {
  const poll = await db.prepare('SELECT title, dates FROM polls WHERE id = ?').bind(id).first();
  if (!poll) throw new RequestError(404, '이 투표를 찾을 수 없어요.');
  return { id, title: poll.title, dates: JSON.parse(poll.dates) };
}

async function results(db, poll, voterId) {
  const { results: votes } = await db.prepare(
    'SELECT voter_id, name, dates FROM votes WHERE poll_id = ? ORDER BY name, voter_id',
  ).bind(poll.id).all();
  const response = {
    ...poll,
    total: votes.length,
    counts: poll.dates.map(date => ({ date, names: [] })),
    myVote: null,
  };

  for (const vote of votes) {
    const dates = JSON.parse(vote.dates);
    for (const entry of response.counts) {
      if (dates.includes(entry.date)) entry.names.push(vote.name);
    }
    if (vote.voter_id === voterId) response.myVote = { name: vote.name, dates };
  }
  return json(response);
}

async function saveVote(request, db, poll) {
  const { voterId, dates, ...body } = await readBody(request);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (typeof voterId !== 'string' || !voterIdPattern.test(voterId) || !name || name.length > 20) {
    throw new RequestError(400, '닉네임을 1~20자로 입력해 주세요.');
  }
  if (!Array.isArray(dates) || dates.length > poll.dates.length ||
      new Set(dates).size !== dates.length || !dates.every(date => poll.dates.includes(date))) {
    throw new RequestError(400, '투표에 등록된 날짜만 선택할 수 있어요.');
  }

  await db.prepare(`
    INSERT INTO votes (poll_id, voter_id, name, dates) VALUES (?, ?, ?, ?)
    ON CONFLICT (poll_id, voter_id) DO UPDATE SET name = excluded.name, dates = excluded.dates
  `).bind(poll.id, voterId, name, JSON.stringify(dates)).run();
  return results(db, poll, voterId);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/polls' && request.method === 'POST') {
        return await createPoll(request, env.DB);
      }
      const match = url.pathname.match(apiPath);
      if (match) {
        const [, id, votesRoute] = match;
        if (votesRoute && request.method === 'PUT') {
          return await saveVote(request, env.DB, await readPoll(env.DB, id));
        }
        if (!votesRoute && request.method === 'GET') {
          const voterId = request.headers.get('X-Voter-Id');
          return await results(env.DB, await readPoll(env.DB, id), voterId);
        }
        return json({ error: '지원하지 않는 요청이에요.' }, 405);
      }
      if (url.pathname.startsWith('/api/')) {
        return json({ error: '이 주소를 찾을 수 없어요.' }, 404);
      }
      if (pollPath.test(url.pathname) && ['GET', 'HEAD'].includes(request.method)) {
        return env.ASSETS.fetch(new Request(new URL('/', url), request));
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: '잠시 후 다시 시도해 주세요.' }, 500);
    }
  },
};
