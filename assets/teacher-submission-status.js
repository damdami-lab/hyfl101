(() => {
  const categories = {
    contribution: '학급생활 기록',
    autonomy: '자율활동', career: '진로활동', journal: '클래스 저널',
  };
  const labels = {
    loading: '확인 중', unavailable: '확인 불가', submitted: '제출', missing: '미제출',
  };
  const kinds = Object.keys(categories);
  const incomplete = cell => cell.state === 'missing';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function statusCell(source, student) {
    if (source === undefined) return { state: 'loading' };
    if (source === null) return { state: 'unavailable' };
    return { state: source.includes(student) ? 'submitted' : 'missing' };
  }

  window.createDashboardSubmissionStatus = (students, openStudent) => {
    const roster = document.getElementById('dashboardRoster');
    const filter = document.getElementById('dashboardStatusFilter');
    const refresh = document.getElementById('dashboardStatusRefresh');
    const message = document.getElementById('dashboardStatusMessage');
    const counters = document.querySelectorAll('[data-missing-count]');
    let selected = '';
    let sources;
    let request;
    let loadedAt = 0;

    function selectStudent(student) {
      selected = student;
      roster.querySelectorAll('button').forEach(button => {
        if (button.value === student) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      });
    }

    function renderStudent(student, cells) {
      const row = element('tr');
      const name = element('th');
      name.scope = 'row';
      const button = element('button', '', 'dashboard-status-student');
      button.type = 'button';
      button.value = student.num;
      if (selected === student.num) button.setAttribute('aria-current', 'true');
      button.append(element('span', student.name), element('small', student.num));
      button.addEventListener('click', () => openStudent(student.num));
      name.append(button);
      row.append(name);
      for (const cell of Object.values(cells)) {
        const td = element('td');
        const badge = element('span', labels[cell.state], 'dashboard-status-badge');
        badge.dataset.status = cell.state;
        td.append(badge);
        row.append(td);
      }
      return row;
    }

    function render() {
      const choice = filter.value;
      const rows = students.map(student => ({
        student,
        cells: Object.fromEntries(kinds.map(kind => [kind, statusCell(sources?.[kind], student.num)])),
      }));
      const shown = rows.filter(({ cells }) => {
        if (choice === 'all') return true;
        if (choice === 'missing') return Object.values(cells).some(incomplete);
        return incomplete(cells[choice]);
      });
      roster.replaceChildren(...shown.map(({ student, cells }) => renderStudent(student, cells)));
      for (const counter of counters) {
        const kind = counter.dataset.missingCount;
        const count = rows.filter(({ cells }) => incomplete(cells[kind])).length;
        counter.textContent = sources?.[kind] ? `미제출 ${count}명` : '';
      }
      if (!sources) {
        message.textContent = '제출 현황을 불러오고 있어요.';
        return;
      }
      if (!shown.length) {
        const row = element('tr');
        const empty = element('td', '확인된 미제출 학생이 없어요.', 'dashboard-status-empty');
        empty.colSpan = kinds.length + 1;
        row.append(empty);
        roster.append(row);
      }
      const unavailable = kinds.filter(kind => sources[kind] === null).map(kind => categories[kind]);
      message.dataset.error = String(!!unavailable.length);
      const count = choice === 'all' ? `전체 ${students.length}명` : `${students.length}명 중 ${shown.length}명 표시`;
      message.textContent = unavailable.length ? `${count} · 확인 불가: ${unavailable.join(', ')}` : count;
    }

    async function load(force = false) {
      if (!force && (request || Date.now() - loadedAt < 15000)) return;
      request?.abort();
      const current = new AbortController();
      request = current;
      refresh.disabled = true;
      roster.setAttribute('aria-busy', 'true');
      message.dataset.error = 'false';
      message.textContent = '제출 현황을 불러오고 있어요.';
      try {
        const response = await fetch('/api/class-activity-status', {
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(35000)]),
        });
        if (current !== request) return;
        if (response.status === 401) {
          window.location.replace('/teacher.html');
          return;
        }
        if (!response.ok) throw new Error('Status unavailable');
        const { status } = await response.json();
        if (current !== request) return;
        if (!status || !kinds.every(kind => status[kind] === null || Array.isArray(status[kind]))) {
          throw new Error('Invalid status response');
        }
        sources = status;
        render();
        loadedAt = Date.now();
      } catch {
        if (current !== request) return;
        sources = Object.fromEntries(kinds.map(kind => [kind, null]));
        render();
      } finally {
        if (current === request) {
          refresh.disabled = false;
          filter.disabled = false;
          roster.removeAttribute('aria-busy');
          request = undefined;
        }
      }
    }

    filter.disabled = true;
    filter.addEventListener('change', () => {
      render();
      roster.closest('.dashboard-status-scroll').scrollTop = 0;
    });
    refresh.addEventListener('click', () => load(true));
    window.addEventListener('focus', () => {
      if (document.querySelector('#mainContent.visible #page-home.active')) load();
    });
    render();
    return { load, selectStudent };
  };
})();
