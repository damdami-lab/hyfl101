(() => {
  const form = document.getElementById('journalForm');
  const fields = document.getElementById('journalFields');
  const student = document.getElementById('journalStudent');
  const status = document.getElementById('journalStatus');
  const submit = document.getElementById('journalSubmit');
  const answerKeys = ['startingPoint', 'question', 'analysis', 'conclusion'];
  let previousAttempt = null;

  window.classRoster.filter(({ num }) => num !== '10130').forEach(({ num, name }) => {
    student.add(new Option(`${num} ${name}`, num));
  });
  fields.disabled = false;

  document.getElementById('journalStart').addEventListener('click', () => {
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
    const answers = Object.fromEntries(answerKeys.map(key => [key, form.elements[key].value.trim()]));
    const emptyKey = answerKeys.find(key => !answers[key]);
    if (emptyKey) {
      announce('빈 칸을 모두 작성해 주세요.', { error: true });
      form.elements[emptyKey].focus();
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
        body: JSON.stringify({ studentNum, answers, requestId }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error('Submission failed');
      const receipt = await response.json();
      if (receipt.id !== requestId) throw new Error('Receipt did not match');
      previousAttempt = null;
      form.reset();
      announce(`${studentLabel} 학생의 클래스 저널이 제출됐어요.`, { focus: true });
    } catch {
      announce('제출 완료를 확인하지 못했어요. 작성 내용은 남아 있어요. 잠시 후 제출 버튼을 다시 눌러 주세요.', { error: true, focus: true });
    } finally {
      fields.disabled = false;
      submit.textContent = '클래스 저널 제출하기';
    }
  });
})();
