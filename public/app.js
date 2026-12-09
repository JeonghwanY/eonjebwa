const app = document.querySelector('#app');
const $ = selector => document.querySelector(selector);
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC',
});
const fullDateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC',
});
const dateText = date => dateFormat.format(new Date(date));
const fullDateText = date => fullDateFormat.format(new Date(date));

function render(template) {
  app.replaceChildren($(template).content.cloneNode(true));
  app.setAttribute('aria-busy', 'false');
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

async function request(path, { method = 'GET', body, voterId } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (voterId) headers['X-Voter-Id'] = voterId;
  let response;
  try {
    response = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error('인터넷 연결을 확인하고 다시 시도해 주세요.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || '잠시 후 다시 시도해 주세요.');
  return data;
}

function localDate(year, month, day) {
  return [year, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

function createView() {
  render('#create-view');
  const now = new Date();
  const firstMonth = now.getFullYear() * 12 + now.getMonth();
  const today = localDate(now.getFullYear(), now.getMonth(), now.getDate());
  const days = $('#calendar-days');
  const chosen = $('#chosen-dates');
  const message = $('#create-message');
  const previous = $('#previous-month');
  const next = $('#next-month');
  const selected = new Set();
  let visibleMonth = firstMonth;

  function drawChips() {
    chosen.replaceChildren(...Array.from(selected).sort().map(date => {
      const chip = element('button', dateText(date) + ' ×');
      chip.type = 'button';
      chip.setAttribute('aria-label', fullDateText(date) + ' 선택 해제');
      chip.addEventListener('click', () => {
        selected.delete(date);
        message.textContent = '';
        drawCalendar();
        drawChips();
        days.querySelector(`[data-date="${date}"]`)?.focus();
      });
      return chip;
    }));
  }

  function drawCalendar() {
    const year = Math.floor(visibleMonth / 12);
    const month = visibleMonth % 12;
    $('#calendar-month').textContent = `${year}년 ${month + 1}월`;
    previous.disabled = visibleMonth === firstMonth;
    const fragment = document.createDocumentFragment();
    for (let offset = 0; offset < new Date(year, month, 1).getDay(); offset++) {
      fragment.append(document.createElement('span'));
    }
    for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day++) {
      const date = localDate(year, month, day);
      const button = element('button', day, date === today ? 'day today' : 'day');
      button.type = 'button';
      button.disabled = date < today;
      button.dataset.date = date;
      button.setAttribute('aria-label', fullDateText(date));
      button.setAttribute('aria-pressed', String(selected.has(date)));
      button.addEventListener('click', () => {
        if (selected.has(date)) {
          selected.delete(date);
        } else if (selected.size < 10) {
          selected.add(date);
        } else {
          message.textContent = '날짜는 최대 10개까지 고를 수 있어요.';
          return;
        }
        message.textContent = '';
        button.setAttribute('aria-pressed', String(selected.has(date)));
        drawChips();
      });
      fragment.append(button);
    }
    days.replaceChildren(fragment);
  }

  previous.addEventListener('click', () => { visibleMonth--; drawCalendar(); });
  next.addEventListener('click', () => { visibleMonth++; drawCalendar(); });
  drawCalendar();

  $('#create-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('#title').value.trim();
    if (!title || selected.size < 2) {
      message.textContent = title ? '후보 날짜를 두 개 이상 골라 주세요.' : '모임 이름을 입력해 주세요.';
      if (!title) $('#title').focus();
      return;
    }
    const button = event.submitter;
    button.disabled = true;
    button.textContent = '링크 만드는 중…';
    message.textContent = '';
    try {
      const { id } = await request('/api/polls', {
        method: 'POST', body: { title, dates: [...selected] },
      });
      location.assign('/p/' + id);
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
      button.textContent = '투표 링크 만들기';
    }
  });
}

function getVoterId(pollId) {
  const key = 'moimnal:voter:' + pollId;
  const voterId = crypto.randomUUID().replaceAll('-', '');
  try {
    const stored = localStorage.getItem(key);
    if (/^[a-f0-9]{32}$/.test(stored ?? '')) return stored;
    localStorage.setItem(key, voterId);
  } catch {
    // The current tab can still submit when storage is unavailable.
  }
  return voterId;
}

function showResults(poll) {
  const counts = [...poll.counts].sort((a, b) => b.names.length - a.names.length);
  const highest = counts[0]?.names.length ?? 0;
  $('#result-summary').textContent = poll.total
    ? `${poll.total}명 참여 · ${highest ? '가능한 사람이 많은 순' : '선택된 날짜가 없어요'}`
    : '아직 참여한 사람이 없어요.';
  $('#results').replaceChildren(...counts.map(({ date, names }) => {
    const row = element('div', '', 'result');
    const heading = element('div', '', 'result-heading');
    heading.append(element('strong', fullDateText(date)));
    if (highest && names.length === highest) heading.append(element('span', '최다', 'winner'));
    heading.append(element('strong', names.length + '명'));
    const bar = element('div', '', 'bar');
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.style.width = (poll.total ? 100 * names.length / poll.total : 0) + '%';
    bar.append(fill);
    row.append(heading, bar);
    if (names.length) row.append(element('p', names.join(', '), 'names'));
    return row;
  }));
}

async function pollView(id) {
  const voterId = getVoterId(id);
  const path = '/api/polls/' + id;
  const poll = await request(path, { voterId });
  render('#poll-view');
  document.title = poll.title + ' · 언제봐';
  $('#poll-title').textContent = poll.title;
  const input = $('#nickname');
  const noDates = $('#no-dates');
  const save = $('#save-vote');
  const refresh = $('#refresh');
  const message = $('#vote-message');
  const checkboxes = poll.dates.map(date => {
    const label = element('label', '', 'option');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = date;
    checkbox.checked = Boolean(poll.myVote?.dates.includes(date));
    checkbox.addEventListener('change', () => { if (checkbox.checked) noDates.checked = false; });
    label.append(checkbox, document.createTextNode(fullDateText(date)));
    $('#vote-dates').append(label);
    return checkbox;
  });

  if (poll.myVote) {
    input.value = poll.myVote.name;
    noDates.checked = !poll.myVote.dates.length;
    save.textContent = '투표 수정하기';
  }
  noDates.addEventListener('change', () => {
    if (noDates.checked) for (const checkbox of checkboxes) checkbox.checked = false;
  });

  $('#copy-link').addEventListener('click', async () => {
    const url = new URL('/p/' + id, location.origin).href;
    const status = $('#share-message');
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = '링크가 복사됐어요.';
    } catch {
      status.replaceChildren();
      const field = document.createElement('input');
      field.type = 'url';
      field.readOnly = true;
      field.value = url;
      field.setAttribute('aria-label', '공유 링크');
      status.append(field);
      field.select();
    }
  });

  refresh.addEventListener('click', async () => {
    refresh.disabled = true;
    save.disabled = true;
    try {
      showResults(await request(path, { voterId }));
    } catch (error) {
      $('#result-summary').textContent = error.message;
    } finally {
      refresh.disabled = false;
      save.disabled = false;
    }
  });

  $('#vote-form').addEventListener('submit', async event => {
    event.preventDefault();
    const dates = checkboxes.filter(checkbox => checkbox.checked).map(checkbox => checkbox.value);
    message.classList.remove('success');
    if (!input.value.trim() || (!dates.length && !noDates.checked)) {
      message.textContent = input.value.trim()
        ? '날짜를 고르거나 가능한 날이 없다고 표시해 주세요.'
        : '닉네임을 입력해 주세요.';
      return;
    }
    if (save.disabled) return;
    save.disabled = true;
    refresh.disabled = true;
    try {
      const updated = await request(path + '/votes', {
        method: 'PUT', body: { voterId, name: input.value, dates },
      });
      showResults(updated);
      message.textContent = '투표를 저장했어요.';
      message.classList.add('success');
      save.textContent = '투표 수정하기';
    } catch (error) {
      message.textContent = error.message;
    } finally {
      save.disabled = false;
      refresh.disabled = false;
    }
  });
  showResults(poll);
}

const match = location.pathname.match(/^\/p\/([a-f0-9]{32})\/?$/);
if (!match) {
  createView();
} else {
  app.append(element('p', '투표를 불러오는 중…', 'muted'));
  pollView(match[1]).catch(error => {
    const section = element('section', '', 'card');
    const link = element('a', '새 투표 만들기');
    link.href = '/';
    section.append(element('h1', error.message), link);
    app.replaceChildren(section);
    app.setAttribute('aria-busy', 'false');
  });
}
