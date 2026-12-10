(() => {
  const form = document.getElementById('journalReviewForm');
  const codeField = document.getElementById('journalReviewCode');
  const status = document.getElementById('journalReviewStatus');
  const results = document.getElementById('journalReviewResults');
  const list = document.getElementById('journalReviewList');
  const count = document.getElementById('journalReviewCount');
  const refresh = document.getElementById('journalReviewRefresh');
  const kinds = [...document.querySelectorAll('[data-review-kind]')];
  const scope = document.getElementById('journalReviewScope');
  const requestedKind = new URLSearchParams(window.location.search).get('kind');
  const initialTab = kinds.find(tab => tab.dataset.reviewKind === requestedKind) ?? kinds[0];
  let currentKind = initialTab.dataset.reviewKind;
  let activeRequest = null;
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

  function markCurrentKind() {
    for (const tab of kinds) {
      const active = tab.dataset.reviewKind === currentKind;
      tab.setAttribute('aria-pressed', String(active));
      if (active) scope.textContent = tab.textContent;
    }
  }

  markCurrentKind();

  function showCodeForm(message = '') {
    activeRequest?.abort();
    activeRequest = null;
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

  function render(submissions, kind) {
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
      records.forEach(({ submittedAt, answers, activities }, index) => {
        const article = element('article');
        article.append(element('h3', `${index === 0 ? '최근 제출 · ' : ''}${dateFormat.format(new Date(submittedAt))}`));
        const fields = element('dl');
        const entries = kind === 'journal'
          ? answerLabels.map(([key, title]) => [title, answers[key]])
          : activities.map(({ activity, content }) => [activity, content]);
        for (const [title, content] of entries) {
          fields.append(element('dt', title), element('dd', content));
        }
        article.append(fields);
        details.append(article);
      });
      return details;
    }));
  }

  async function load() {
    if (!session) return;
    activeRequest?.abort();
    const request = new AbortController();
    activeRequest = request;
    const kind = currentKind;
    refresh.disabled = true;
    count.textContent = '제출 현황을 불러오고 있어요.';
    list.replaceChildren();

    try {
      const records = [];
      let cursor = null;
      do {
        const query = new URLSearchParams({ kind });
        if (cursor) query.set('cursor', cursor);
        const response = await fetch('/api/class-journal?' + query, {
          headers: { Authorization: `Bearer ${session.code}` },
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
        });
        if (request !== activeRequest) return;
        if (response.status === 401) {
          showCodeForm('담임 확인 코드를 확인해 주세요.');
          return;
        }
        if (!response.ok) throw new Error('제출 현황을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
        const data = await response.json();
        records.push(...data.submissions);
        cursor = data.cursor;
      } while (cursor);
      if (request !== activeRequest) return;
      render(records, kind);
      form.hidden = true;
      results.hidden = false;
    } catch (error) {
      if (request === activeRequest) {
        const message = error.name === 'TimeoutError'
          ? '응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요.'
          : error.message;
        if (results.hidden) showCodeForm(message);
        else count.textContent = message;
      }
    } finally {
      if (request === activeRequest) refresh.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    session = { code: codeField.value.trim() };
    codeField.value = '';
    status.hidden = false;
    status.dataset.error = 'false';
    status.textContent = '제출 현황을 불러오고 있어요.';
    load();
  });
  refresh.addEventListener('click', load);
  for (const tab of kinds) {
    tab.addEventListener('click', () => {
      if (currentKind === tab.dataset.reviewKind) return;
      currentKind = tab.dataset.reviewKind;
      markCurrentKind();
      load();
    });
  }
  document.getElementById('journalReviewLock').addEventListener('click', () => {
    showCodeForm();
    codeField.focus();
  });
})();
