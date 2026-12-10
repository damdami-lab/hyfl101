(() => {
  const activityLimit = 4;
  const tabs = [...document.querySelectorAll('[data-evaluation-kind]')];

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      for (const item of tabs) {
        const active = item === tab;
        item.setAttribute('aria-pressed', String(active));
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
    });
  }

  for (const form of document.querySelectorAll('[data-evaluation-form]')) {
    const kind = form.dataset.evaluationForm;
    const fields = form.querySelector('[data-evaluation-fields]');
    const choices = form.querySelector('[data-evaluation-choices]');
    const answers = form.querySelector('[data-evaluation-answers]');
    const count = form.querySelector('[data-evaluation-count]');
    const status = form.querySelector('[data-evaluation-status]');
    const submit = form.querySelector('[data-evaluation-submit]');
    const submitLabel = submit.textContent;
    const student = form.elements.studentNum;
    const entries = [];
    let previousAttempt = null;

    for (const { num, name } of window.classRoster) {
      if (num !== '10130') student.add(new Option(`${num} ${name}`, num));
    }

    window.evaluationActivities[kind].forEach((activity, index) => {
      const choice = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      choice.append(checkbox, document.createTextNode(activity));
      choices.append(choice);

      const field = document.createElement('div');
      field.className = 'class-journal-field';
      const input = document.createElement('textarea');
      input.id = `evaluation-${kind}-answer-${index}`;
      input.rows = 4;
      input.maxLength = 3000;
      input.required = true;
      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.textContent = activity;
      field.append(label, input);
      answers.append(field);
      entries.push({ activity, checkbox, field, input });
    });

    function updateChoices() {
      const selected = entries.filter(entry => entry.checkbox.checked);
      count.textContent = `${selected.length}개 선택 · 최대 ${activityLimit}개`;
      for (const { checkbox, field, input } of entries) {
        checkbox.disabled = !checkbox.checked && selected.length >= activityLimit;
        field.hidden = !checkbox.checked;
        input.disabled = !checkbox.checked;
      }
      return selected;
    }

    function announce(message, error = false) {
      status.hidden = false;
      status.dataset.error = String(error);
      status.textContent = message;
    }

    choices.addEventListener('change', () => {
      updateChoices();
      status.hidden = true;
    });
    updateChoices();
    fields.disabled = false;

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (fields.disabled) return;
      const selected = updateChoices();
      if (!selected.length) {
        announce('직접 참여한 활동을 한 개 이상 선택해 주세요.', true);
        entries[0].checkbox.focus();
        return;
      }
      const empty = selected.find(entry => !entry.input.value.trim());
      if (empty) {
        announce('선택한 활동의 내용을 모두 작성해 주세요.', true);
        empty.input.focus();
        return;
      }

      const studentNum = student.value;
      const studentLabel = student.selectedOptions[0].textContent;
      const activities = selected.map(entry => ({ activity: entry.activity, content: entry.input.value.trim() }));
      const fingerprint = JSON.stringify([studentNum, activities]);
      const requestId = previousAttempt?.fingerprint === fingerprint ? previousAttempt.requestId : crypto.randomUUID();
      previousAttempt = { fingerprint, requestId };
      fields.disabled = true;
      submit.textContent = '제출 중…';
      announce('자기평가서를 저장하고 있어요.');

      try {
        const response = await fetch('/api/class-journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, studentNum, activities, requestId }),
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok || (await response.json()).id !== requestId) throw new Error('Submission failed');
        previousAttempt = null;
        form.reset();
        updateChoices();
        announce(`${studentLabel} 학생의 ${kind === 'autonomy' ? '자율활동' : '진로활동'} 자기평가서가 제출됐어요.`);
      } catch {
        announce('제출 완료를 확인하지 못했어요. 작성 내용은 남아 있으니 잠시 후 다시 눌러 주세요.', true);
      } finally {
        fields.disabled = false;
        if (!form.hidden) status.focus();
        submit.textContent = submitLabel;
      }
    });
  }
})();
