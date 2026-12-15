(() => {
  function bindForm(kind, label, formId, startId) {
    const form = document.getElementById(formId);
    const fields = form.querySelector('fieldset');
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('[type="submit"]');
    const answerFields = Array.from(fields.querySelectorAll('textarea[name]'));
    const initialSubmitLabel = submit.textContent;
    let submitLabel = initialSubmitLabel;
    let previousAttempt = null;
    let pending = null;

    window.studentSubmissions.register(form, kind, record => {
      pending = null;
      previousAttempt = null;
      form.reset();
      fields.disabled = false;
      for (const input of answerFields) input.value = record?.answers?.[input.name] ?? '';
      submitLabel = record ? '수정 내용 저장하기' : initialSubmitLabel;
      submit.textContent = submitLabel;
      status.hidden = true;
      if (record) announce('이전에 제출한 글이에요. 내용을 수정하고 다시 저장할 수 있어요.');
    });

    document.getElementById(startId).addEventListener('click', () => window.studentSubmissions.start(form));

    function announce(message, { error = false, focus = false } = {}) {
      status.hidden = false;
      status.textContent = message;
      status.dataset.error = String(error);
      if (focus) status.focus();
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const student = window.studentSubmissions.student();
      if (fields.disabled || !student) return;
      const answers = Object.fromEntries(answerFields.map(input => [input.name, input.value.trim()]));
      const emptyField = answerFields.find(input => !answers[input.name]);
      if (emptyField) {
        announce('빈 칸을 모두 작성해 주세요.', { error: true });
        emptyField.focus();
        return;
      }

      const { num: studentNum, name: studentLabel } = student;
      const fingerprint = JSON.stringify([studentNum, answers]);
      const requestId = previousAttempt?.fingerprint === fingerprint ? previousAttempt.requestId : crypto.randomUUID();
      previousAttempt = { fingerprint, requestId };
      const operation = {};
      pending = operation;
      fields.disabled = true;
      submit.textContent = '제출 중…';
      announce('제출 내용을 저장하고 있어요.');

      try {
        const response = await fetch('/api/class-journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, studentNum, answers, requestId }),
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
        announce(`${studentLabel} 학생의 ${label} 저장이 완료됐어요.`, { focus: true });
      } catch {
        if (pending === operation) announce('저장 완료를 확인하지 못했어요. 작성한 내용은 남아 있어요. 잠시 후 다시 눌러 주세요.', { error: true, focus: true });
      } finally {
        if (pending === operation) {
          pending = null;
          fields.disabled = false;
          submit.textContent = submitLabel;
        }
      }
    });
  }

  bindForm('journal', '클래스 저널', 'journalForm', 'journalStart');
  bindForm('contribution', '학급생활 기록', 'contributionForm', 'contributionStart');
})();
