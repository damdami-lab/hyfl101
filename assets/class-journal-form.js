(() => {
  function bindForm(kind, label, formId, startId) {
    const form = document.getElementById(formId);
    const fields = form.querySelector('fieldset');
    const student = form.elements.studentNum;
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('[type="submit"]');
    const answerFields = Array.from(fields.querySelectorAll('textarea[name]'));
    const submitLabel = submit.textContent;
    let previousAttempt = null;

    window.classRoster.filter(({ num }) => num !== '10130').forEach(({ num, name }) => {
      student.add(new Option(`${num} ${name}`, num));
    });
    fields.disabled = false;

    document.getElementById(startId).addEventListener('click', () => {
      form.scrollIntoView({ block: 'start' });
      student.focus({ preventScroll: true });
    });

    function announce(message, { error = false, focus = false } = {}) {
      status.hidden = false;
      status.textContent = message;
      status.dataset.error = String(error);
      if (focus) status.focus();
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (fields.disabled) return;
      const answers = Object.fromEntries(answerFields.map(input => [input.name, input.value.trim()]));
      const emptyField = answerFields.find(input => !answers[input.name]);
      if (emptyField) {
        announce('빈 칸을 모두 작성해 주세요.', { error: true });
        emptyField.focus();
        return;
      }

      const studentNum = student.value;
      const studentLabel = student.selectedOptions[0].textContent;
      const fingerprint = JSON.stringify([studentNum, answers]);
      const requestId = previousAttempt?.fingerprint === fingerprint ? previousAttempt.requestId : crypto.randomUUID();
      previousAttempt = { fingerprint, requestId };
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
        if (!response.ok) throw new Error('Submission failed');
        const receipt = await response.json();
        if (receipt.id !== requestId) throw new Error('Receipt did not match');
        previousAttempt = null;
        form.reset();
        announce(`${studentLabel} 학생의 ${label} 제출이 완료됐어요.`, { focus: true });
      } catch {
        announce('제출 완료를 확인하지 못했어요. 작성 내용은 남아 있어요. 잠시 후 제출 버튼을 다시 눌러 주세요.', { error: true, focus: true });
      } finally {
        fields.disabled = false;
        submit.textContent = submitLabel;
      }
    });
  }

  bindForm('journal', '클래스 저널', 'journalForm', 'journalStart');
  bindForm('contribution', '학급 기여 돌아보기', 'contributionForm', 'contributionStart');
})();
