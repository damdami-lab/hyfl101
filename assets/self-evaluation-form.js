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
    const initialSubmitLabel = submit.textContent;
    let submitLabel = initialSubmitLabel;
    const entries = [];
    let previousAttempt = null;
    let pending = null;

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
      input.required = !window.evaluationActivities.isContentOptional(kind, activity);
      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.textContent = activity;
      field.append(label);
      if (!input.required) {
        const help = document.createElement('p');
        help.id = `${input.id}-help`;
        help.textContent = '이 칸은 비워도 돼요. 환경 탐구 내용은 클래스 저널 메뉴에서 제출해 주세요.';
        field.append(help);
        input.setAttribute('aria-describedby', help.id);
      }
      field.append(input);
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
    window.studentSubmissions.register(form, kind, record => {
      pending = null;
      previousAttempt = null;
      form.reset();
      fields.disabled = false;
      if (record) {
        const contents = new Map(record.activities.map(({ activity, content }) => [activity, content]));
        for (const entry of entries) {
          entry.checkbox.checked = contents.has(entry.activity);
          entry.input.value = contents.get(entry.activity) ?? '';
        }
      }
      updateChoices();
      submitLabel = record ? '수정 내용 저장하기' : initialSubmitLabel;
      submit.textContent = submitLabel;
      status.hidden = true;
      if (record) announce('이전에 제출한 글이에요. 내용을 수정하고 다시 저장할 수 있어요.');
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const student = window.studentSubmissions.student();
      if (fields.disabled || !student) return;
      const selected = updateChoices();
      if (!selected.length) {
        announce('직접 참여한 활동을 한 개 이상 선택해 주세요.', true);
        entries[0].checkbox.focus();
        return;
      }
      const empty = selected.find(entry => entry.input.required && !entry.input.value.trim());
      if (empty) {
        announce(`${empty.activity} 활동 내용을 작성해 주세요.`, true);
        empty.input.focus();
        return;
      }

      const { num: studentNum, name: studentLabel } = student;
      const activities = selected.map(entry => ({ activity: entry.activity, content: entry.input.value.trim() }));
      const fingerprint = JSON.stringify([studentNum, activities]);
      const requestId = previousAttempt?.fingerprint === fingerprint ? previousAttempt.requestId : crypto.randomUUID();
      previousAttempt = { fingerprint, requestId };
      const operation = {};
      pending = operation;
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
        if (pending !== operation) return;
        if (response.status === 401) {
          window.studentSubmissions.expired();
          return;
        }
        if (!response.ok) throw new Error('Submission failed');
        const receipt = await response.json();
        if (pending !== operation) return;
        if (receipt.id !== requestId) throw new Error('Receipt did not match');
        previousAttempt = null;
        submitLabel = '수정 내용 저장하기';
        announce(`${studentLabel} 학생의 ${kind === 'autonomy' ? '자율활동' : '진로활동'} 자기평가서가 저장됐어요.`);
      } catch {
        if (pending === operation) announce('저장 완료를 확인하지 못했어요. 작성 내용은 남아 있으니 잠시 후 다시 눌러 주세요.', true);
      } finally {
        if (pending === operation) {
          pending = null;
          fields.disabled = false;
          if (!form.hidden && window.studentSubmissions.student()) status.focus();
          submit.textContent = submitLabel;
        }
      }
    });
  }
})();
