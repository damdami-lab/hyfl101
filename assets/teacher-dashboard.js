(() => {
  const studentPicker = document.getElementById('dashboardStudent');
  const roster = document.getElementById('dashboardRoster');
  const assignment = document.getElementById('dashboardAssignment');
  const assignmentForm = document.getElementById('dashboardAssignmentForm');
  const assignmentStatus = document.getElementById('dashboardAssignmentStatus');
  const exportStatus = document.getElementById('dashboardExportStatus');
  const labels = {
    autonomy: '자율활동',
    career: '진로활동',
    classics: '고전 깊이 읽기',
    journal: '클래스 저널',
    legacy: '이전 과제',
  };
  const questions = [
    ['startingPoint', '출발점'], ['question', '탐구 질문'],
    ['analysis', '조사와 해석'], ['conclusion', '나의 결론'],
  ];
  const dateFormat = new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
  });
  let activityRequest;
  let refreshSelectedStudent;
  let kind = 'all';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function formatTime(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? '' : dateFormat.format(date);
  }

  function status(node, message, error = false) {
    node.hidden = false;
    node.textContent = message;
    node.dataset.error = String(error);
  }

  function addText(parent, label, value) {
    if (label) parent.append(element('h5', label));
    if (value) parent.append(element('p', value, 'dashboard-answer'));
  }

  function addAttachments(parent, value) {
    let files = value;
    if (typeof value === 'string') {
      try { files = JSON.parse(value); } catch { return; }
    }
    if (!Array.isArray(files)) return;
    const links = element('div', '', 'dashboard-attachments');
    for (const [index, file] of files.entries()) {
      const url = typeof file === 'string' ? file : file?.url;
      if (typeof url !== 'string' || !URL.canParse(url) || new URL(url).protocol !== 'https:') continue;
      const link = element('a', file?.name || `첨부 ${index + 1} 열기`);
      link.href = url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      links.append(link);
    }
    if (links.childElementCount) parent.append(links);
  }

  function submissionDetails(title, stamp, open) {
    const details = element('details', '', 'dashboard-submission');
    details.open = open;
    const summary = element('summary');
    summary.append(element('strong', title));
    if (stamp) summary.append(element('span', stamp));
    const body = element('div', '', 'dashboard-submission-body');
    details.append(summary, body);
    return { details, body };
  }

  function renderVersions(category, records) {
    if (!records.length) return [element('p', '아직 제출하지 않았어요.', 'dashboard-empty')];
    return records.map((record, index) => {
      const label = index ? `이전 제출 ${index}` : '최신 제출';
      const { details, body } = submissionDetails(label, formatTime(record.submittedAt), !index);
      const fields = category === 'journal'
        ? questions.map(([key, question]) => [question, record.answers?.[key]])
        : (record.activities ?? []).map(({ activity, content }) => [activity, content]);
      for (const [title, value] of fields) addText(body, title, value);
      return details;
    });
  }

  function renderAssignments(category, { assignments, submissions }) {
    const classics = category === 'classics';
    const byAssignment = new Map();
    for (const submission of submissions) {
      const id = String(submission.assignment_id);
      if (!byAssignment.has(id)) byAssignment.set(id, []);
      byAssignment.get(id).push(submission);
    }
    const ordered = classics ? [...assignments].sort((a, b) => a.session_num - b.session_num) : assignments;
    const tasks = [];
    for (const task of ordered) {
      const id = String(task.id);
      const matches = byAssignment.get(id) ?? [];
      const title = classics ? `${task.session_num}차시 · ${task.title}` : task.title;
      tasks.push(renderAssignment(task, title, matches, classics));
      byAssignment.delete(id);
    }
    for (const [id, matches] of byAssignment) {
      tasks.push(renderAssignment({}, `과제 ${id}`, matches, classics));
    }
    return tasks.length ? tasks : [element('p', '등록된 과제가 없어요.', 'dashboard-empty')];
  }

  function renderAssignment(task, title, submissions, classics) {
    const meta = [submissions.length ? '제출 완료' : '미제출', task.due_date && `마감 ${task.due_date}`]
      .filter(Boolean).join(' · ');
    const { details, body } = submissionDetails(title, meta, !!submissions.length);
    if (!classics && task.activity_type) {
      body.append(element('p', task.activity_type === 'change' ? '체인지 메이커' : '클래스 저널', 'teacher-list-status'));
    }
    if (task.description) addText(body, '과제 안내', task.description);
    for (const submission of submissions) {
      const submitted = formatTime(submission.updated_at || submission.submitted_at);
      addText(body, submitted ? `제출 내용 · ${submitted}` : '제출 내용', submission.content);
      addAttachments(body, submission.image_urls);
    }
    if (!task.description && !submissions.length) addText(body, '', '아직 제출하지 않았어요.');
    return details;
  }

  function renderActivities(output, activities) {
    output.replaceChildren();
    const visibleKinds = kind === 'all' ? Object.keys(labels) : [kind];
    for (const category of visibleKinds) {
      const data = activities[category];
      if (category === 'legacy' && data && !data.assignments.length && !data.submissions.length) continue;
      const section = element('section', '', 'dashboard-submission-group');
      section.append(element('h4', labels[category]));
      if (!data) {
        section.append(element('p', '자료를 불러오지 못했어요. 새로고침으로 다시 확인해 주세요.', 'dashboard-empty'));
      } else {
        section.append(...(Array.isArray(data) ? renderVersions(category, data) : renderAssignments(category, data)));
      }
      output.append(section);
    }
    if (!output.childElementCount) output.append(element('p', '등록된 이전 과제가 없어요.', 'dashboard-empty'));
  }

  function loadActivities(panel, student, controls, output, refresh) {
    activityRequest?.abort();
    const request = new AbortController();
    activityRequest = request;
    refresh.disabled = true;
    output.setAttribute('aria-busy', 'true');
    output.replaceChildren(element('p', '과제와 제출물을 불러오고 있어요.', 'dashboard-empty'));
    controls.hidden = true;

    return fetch('/api/student-activity?' + new URLSearchParams({ student }), {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
    }).then(async response => {
      if (request !== activityRequest || !panel.isConnected) return;
      if (response.status === 401) {
        window.location.replace('/teacher.html');
        return;
      }
      if (!response.ok) throw new Error('Could not read submissions');
      const { activities } = await response.json();
      if (request !== activityRequest || !panel.isConnected) return;
      const legacy = activities.legacy;
      controls.querySelector('[data-kind="legacy"]').hidden = !!legacy
        && !legacy.assignments.length && !legacy.submissions.length;
      if (controls.querySelector(`[data-kind="${kind}"]`)?.hidden) kind = 'all';
      controls.querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
      });
      controls.onclick = event => {
        const next = event.target.closest('button[data-kind]');
        if (!next) return;
        kind = next.dataset.kind;
        controls.querySelectorAll('button').forEach(button => {
          button.setAttribute('aria-pressed', String(button === next));
        });
        renderActivities(output, activities);
      };
      controls.hidden = false;
      renderActivities(output, activities);
    }).catch(() => {
      if (request !== activityRequest || !panel.isConnected) return;
      output.replaceChildren(element('p', '과제와 제출물을 불러오지 못했어요. 새로고침으로 다시 확인해 주세요.', 'dashboard-empty'));
    }).finally(() => {
      if (request !== activityRequest || !panel.isConnected) return;
      refresh.disabled = false;
      output.removeAttribute('aria-busy');
    });
  }

  function showStudent(num) {
    const student = STUDENTS.find(candidate => candidate.num === num);
    studentPicker.value = student?.num ?? '';
    roster.querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.value === num));
    });
    if (!student) {
      activityRequest?.abort();
      refreshSelectedStudent = undefined;
      dashStudent = null;
      document.getElementById('dashContent').replaceChildren(
        element('p', '학생을 선택하면 기본사항과 과제별 제출 내용을 볼 수 있어요.', 'dashboard-empty'),
      );
      return;
    }
    kind = 'all';
    openDashPanel(student.num, student.name);
    const panel = document.getElementById('tab-submissions');
    const header = element('div', '', 'dashboard-submission-toolbar');
    const controls = element('div', '', 'dashboard-submission-filters');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '과제 항목');
    for (const [category, label] of Object.entries({ all: '전체 과제', ...labels })) {
      const button = element('button', label);
      button.type = 'button';
      button.dataset.kind = category;
      controls.append(button);
    }
    const refresh = element('button', '새로고침', 'dashboard-text-button');
    refresh.type = 'button';
    const output = element('div', '', 'dashboard-submissions');
    refreshSelectedStudent = () => loadActivities(panel, student.num, controls, output, refresh);
    refresh.addEventListener('click', refreshSelectedStudent);
    header.append(controls, refresh);
    panel.append(header, output);
    refreshSelectedStudent();
  }

  for (const student of STUDENTS) {
    const option = new Option(`${student.name} · ${student.num}`, student.num);
    studentPicker.add(option);
    const button = element('button');
    button.type = 'button';
    button.value = student.num;
    button.setAttribute('aria-pressed', 'false');
    button.append(element('span', student.name), element('span', student.num));
    button.addEventListener('click', () => showStudent(student.num));
    roster.append(button);
  }
  studentPicker.addEventListener('change', () => showStudent(studentPicker.value));
  studentPicker.value = '';

  for (const button of document.querySelectorAll('[data-dashboard-export]')) {
    button.addEventListener('click', () => {
      window.downloadClassActivity(button.dataset.dashboardExport, button, exportStatus);
    });
  }

  document.getElementById('classicsOpenAssignment').addEventListener('click', () => {
    showTab('home');
    assignment.open = true;
    assignmentForm.elements.sessionNum.focus();
  });

  assignmentForm.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = assignmentForm.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const fields = new FormData(assignmentForm);
    const title = fields.get('title').trim();
    if (!title) {
      status(assignmentStatus, '과제 제목을 입력해 주세요.', true);
      return;
    }
    submit.disabled = true;
    status(assignmentStatus, '과제를 등록하고 있어요.');
    try {
      const response = await fetch('/api/classics-assignment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionNum: Number(fields.get('sessionNum')), title,
          description: fields.get('description'), dueDate: fields.get('dueDate'),
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 401) {
        window.location.replace('/teacher.html');
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        status(assignmentStatus, result.error || '과제 등록에 실패했어요.', true);
        return;
      }
      assignmentForm.reset();
      assignment.open = false;
      status(assignmentStatus, '고전 깊이 읽기 과제가 학생 페이지에 등록됐어요.');
      refreshSelectedStudent?.();
    } catch {
      status(assignmentStatus, '등록 여부를 확인하지 못했어요. 등록된 과제 목록을 확인해 주세요.', true);
    } finally {
      submit.disabled = false;
    }
  });
})();
