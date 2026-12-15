(() => {
  const categories = {
    contribution: '학급생활 기록',
    autonomy: '자율활동', career: '진로활동', classics: '고전 깊이 읽기', journal: '클래스 저널',
  };
  const labels = {
    loading: '확인 중', unavailable: '확인 불가', submitted: '제출', missing: '미제출',
    partial: '일부 제출', unassigned: '과제 없음',
  };
  const kinds = Object.keys(categories);
  const incomplete = cell => cell.state === 'missing' || cell.state === 'partial';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function statusCell(kind, source, student, assignment) {
    if (source === undefined) return { state: 'loading' };
    if (source === null) return { state: 'unavailable' };
    if (kind !== 'classics') return { state: source.includes(student) ? 'submitted' : 'missing' };

    const assignments = assignment ? [assignment] : source;
    if (!assignments.length) return { state: 'unassigned' };
    const count = assignments.filter(task => task.submitted.includes(student)).length;
    const state = count === assignments.length ? 'submitted' : count ? 'partial' : 'missing';
    return { state, detail: `${count}/${assignments.length} 제출` };
  }

  window.createDashboardSubmissionStatus = (students, openStudent) => {
    const roster = document.getElementById('dashboardRoster');
    const filter = document.getElementById('dashboardStatusFilter');
    const refresh = document.getElementById('dashboardStatusRefresh');
    const message = document.getElementById('dashboardStatusMessage');
    const classicsOptions = document.getElementById('dashboardClassicsOptions');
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
        if (cell.detail) td.append(element('small', cell.detail, 'dashboard-status-detail'));
        row.append(td);
      }
      return row;
    }

    function render() {
      const choice = filter.value;
      const assignment = sources?.classics?.find(task => choice === `classics:${task.id}`);
      const rows = students.map(student => ({
        student,
        cells: Object.fromEntries(kinds.map(kind => [kind, statusCell(kind, sources?.[kind], student.num, assignment)])),
      }));
      const shown = rows.filter(({ cells }) => {
        if (choice === 'all') return true;
        if (choice === 'missing') return Object.values(cells).some(incomplete);
        return incomplete(cells[assignment ? 'classics' : choice]);
      });
      roster.replaceChildren(...shown.map(({ student, cells }) => renderStudent(student, cells)));
      for (const counter of counters) {
        const kind = counter.dataset.missingCount;
        const count = rows.filter(({ cells }) => incomplete(cells[kind])).length;
        const prefix = kind === 'classics' && assignment ? `${assignment.session}차시 · ` : '';
        counter.textContent = sources?.[kind] ? `${prefix}미제출 ${count}명` : '';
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

    function setSources(next) {
      sources = next;
      const currentFilter = filter.value;
      const options = (sources.classics ?? []).map(task => new Option(
        `${task.session}차시 · ${task.title} 미제출`, `classics:${task.id}`,
      ));
      classicsOptions.replaceChildren(...options);
      classicsOptions.hidden = !options.length;
      filter.value = Array.from(filter.options).some(option => option.value === currentFilter) ? currentFilter : 'all';
      render();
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
        setSources(status);
        loadedAt = Date.now();
      } catch {
        if (current !== request) return;
        setSources(Object.fromEntries(kinds.map(kind => [kind, null])));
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
