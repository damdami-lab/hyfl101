(() => {
  const form = document.getElementById('journalReviewForm');
  const codeField = document.getElementById('journalReviewCode');
  const status = document.getElementById('journalReviewStatus');
  const results = document.getElementById('journalReviewResults');
  const list = document.getElementById('journalReviewList');
  const count = document.getElementById('journalReviewCount');
  const refresh = document.getElementById('journalReviewRefresh');
  const roster = window.classRoster.filter(({ num }) => num !== '10130');
  const answerLabels = [
    ['startingPoint', '1. 출발점'], ['question', '2. 탐구 질문'],
    ['analysis', '3. 조사와 해석'], ['conclusion', '4. 나의 결론'],
  ];
  const dateFormat = new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
  });
  let session = null;

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function showCodeForm(message = '') {
    session?.controller.abort();
    session = null;
    results.hidden = true;
    list.replaceChildren();
    form.hidden = false;
    refresh.disabled = false;
    form.reset();
    status.hidden = !message;
    status.dataset.error = 'true';
    status.textContent = message;
  }

  function render(submissions) {
    const byStudent = new Map();
    for (const record of submissions) {
      if (!byStudent.has(record.studentNum)) byStudent.set(record.studentNum, []);
      byStudent.get(record.studentNum).push(record);
    }
    count.textContent = `${byStudent.size}명 제출 · 전체 ${roster.length}명`;

    list.replaceChildren(...roster.map(({ num, name }) => {
      const records = byStudent.get(num) || [];
      const label = `${num} ${name}`;
      if (!records.length) return element('p', `${label} · 미제출`, 'journal-review-entry');
      const details = element('details', null, 'journal-review-entry');
      details.append(element('summary', `${label} · 제출 ${records.length}건`));
      records.sort((first, second) => second.submittedAt.localeCompare(first.submittedAt));
      records.forEach(({ submittedAt, answers }, index) => {
        const article = element('article');
        article.append(element('h3', `${index === 0 ? '최근 제출 · ' : ''}${dateFormat.format(new Date(submittedAt))}`));
        const fields = element('dl');
        for (const [key, title] of answerLabels) {
          fields.append(element('dt', title), element('dd', answers[key]));
        }
        article.append(fields);
        details.append(article);
      });
      return details;
    }));
  }

  async function load() {
    const pending = session;
    if (!pending) return;
    refresh.disabled = true;
    try {
      const records = [];
      let cursor = null;
      do {
        const url = cursor ? '/api/class-journal?cursor=' + encodeURIComponent(cursor) : '/api/class-journal';
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${pending.code}` },
          signal: AbortSignal.any([pending.controller.signal, AbortSignal.timeout(20000)]),
        });
        if (response.status === 401) throw new Error('담임 확인 코드를 확인해 주세요.');
        if (!response.ok) throw new Error('제출 현황을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
        const data = await response.json();
        records.push(...data.submissions);
        cursor = data.cursor;
      } while (cursor);
      if (pending !== session) return;
      render(records);
      form.hidden = true;
      results.hidden = false;
    } catch (error) {
      if (pending === session) {
        const message = error.name === 'TimeoutError'
          ? '응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요.'
          : error.message;
        showCodeForm(message);
      }
    } finally {
      if (pending === session) refresh.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    session?.controller.abort();
    session = { code: codeField.value.trim(), controller: new AbortController() };
    codeField.value = '';
    status.hidden = false;
    status.dataset.error = 'false';
    status.textContent = '제출 현황을 불러오고 있어요.';
    load();
  });
  refresh.addEventListener('click', load);
  document.getElementById('journalReviewLock').addEventListener('click', () => {
    showCodeForm();
    codeField.focus();
  });
})();
