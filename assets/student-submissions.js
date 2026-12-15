(() => {
  const panel = document.getElementById('studentSubmissionAccess').content.firstElementChild.cloneNode(true);
  const form = panel.querySelector('[data-student-sign-in]');
  const submit = form.querySelector('[type="submit"]');
  const signOut = panel.querySelector('[data-student-sign-out]');
  const status = panel.querySelector('[data-access-status]');
  const retry = panel.querySelector('[data-retry-record]');
  const currentPin = form.querySelector('[data-current-pin]');
  const newPinFields = form.querySelector('[data-new-pin]');
  const cancel = form.querySelector('[data-cancel-pin]');
  const entries = [];
  let student = null;
  let owner = null;
  let restoring = null;
  let checked = false;
  let settingPin = false;

  for (const { num, name } of window.classRoster) {
    if (num !== '10130') form.elements.studentNum.add(new Option(`${num} ${name}`, num));
  }

  function page() {
    return document.getElementById('page-' + location.hash.slice(1));
  }

  function announce(message, error = false) {
    status.hidden = !message;
    status.textContent = message;
    status.dataset.error = String(error);
  }

  function showPinSetup(on) {
    settingPin = on;
    currentPin.hidden = on;
    form.elements.pin.disabled = on;
    form.elements.studentNum.disabled = on;
    newPinFields.hidden = newPinFields.disabled = !on;
    cancel.hidden = !on;
    submit.textContent = on ? '새 비밀번호 저장하고 시작하기' : '로그인';
    if (on && panel.isConnected) form.elements.newPin.focus();
  }

  function cancelSetup() {
    form.reset();
    showPinSetup(false);
    announce('');
    if (panel.isConnected) form.elements.studentNum.focus();
  }

  function render() {
    const current = page();
    const active = entries.filter(entry => entry.page === current);
    if (!active.length) {
      panel.remove();
      return;
    }
    const first = active[0].form;
    if (panel.parentElement !== first.parentElement || panel.nextElementSibling !== first) first.before(panel);
    form.hidden = !!student || !!restoring;
    signOut.hidden = !student;
    if (student) {
      signOut.querySelector('[data-signed-in-student]').textContent = `${student.name} 학생으로 로그인했어요.`;
      active.forEach(loadRecord);
    } else if (!checked && !restoring) {
      restoreSession();
    }
    retry.hidden = !student || !active.some(entry => entry.failed);
  }

  function applySession(next, clear = false) {
    if (clear || (next && owner !== next.num)) {
      for (const entry of entries) {
        entry.request?.abort();
        entry.request = null;
        entry.ready = entry.failed = false;
        entry.form.toggleAttribute('data-student-locked', true);
        entry.apply(null);
      }
      owner = null;
    }
    student = next;
    if (next) owner = next.num;
    for (const entry of entries) entry.form.toggleAttribute('data-student-locked', !next || !entry.ready);
    render();
  }

  function expired() {
    announce('로그인이 만료됐어요. 다시 로그인해 주세요.', true);
    applySession(null);
  }

  async function restoreSession() {
    restoring = new AbortController();
    form.hidden = true;
    announce('로그인 상태를 확인하고 있어요.');
    let found = null;
    try {
      const response = await fetch('/api/student-login', { signal: AbortSignal.timeout(10000) });
      if (response.ok) found = (await response.json()).student;
      announce('');
    } catch {
      announce('로그인 상태를 확인하지 못했어요. 아래에서 로그인해 주세요.', true);
    } finally {
      checked = true;
      restoring = null;
      applySession(found);
    }
  }

  async function loadRecord(entry) {
    if (entry.ready || entry.request || entry.failed || !student) return;
    const num = student.num;
    const request = new AbortController();
    entry.request = request;
    announce('이전에 제출한 글을 확인하고 있어요.');
    try {
      const response = await fetch('/api/class-journal?' + new URLSearchParams({ scope: 'mine', kind: entry.kind }), {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
      });
      if (request !== entry.request || student?.num !== num) return;
      if (response.status === 401) {
        expired();
        return;
      }
      if (!response.ok) throw new Error('Could not read submission');
      const { submission } = await response.json();
      if (request !== entry.request || student?.num !== num) return;
      entry.apply(submission);
      entry.ready = true;
      entry.form.removeAttribute('data-student-locked');
    } catch {
      if (request === entry.request && student?.num === num) entry.failed = true;
    } finally {
      if (request === entry.request) {
        entry.request = null;
        const active = entries.filter(item => item.page === page());
        if (student && !active.some(item => item.request)) {
          const failed = active.some(item => item.failed);
          announce(failed ? '일부 제출 내용을 불러오지 못했어요. 다시 불러오기를 눌러 주세요.' : '', failed);
          retry.hidden = !failed;
        }
      }
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const studentNum = form.elements.studentNum.value;
    const pin = settingPin ? '1234' : form.elements.pin.value;
    const newPin = settingPin ? form.elements.newPin.value : undefined;
    if (settingPin && newPin === '1234') {
      announce('1234와 다른 숫자 네 자리로 설정해 주세요.', true);
      form.elements.newPin.focus();
      return;
    }
    if (settingPin && newPin !== form.elements.confirmation.value) {
      announce('새 비밀번호 두 칸을 똑같이 입력해 주세요.', true);
      form.elements.confirmation.focus();
      return;
    }
    submit.disabled = true;
    cancel.disabled = true;
    announce('확인하고 있어요.');
    try {
      const response = await fetch('/api/student-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentNum, pin, newPin }),
        signal: AbortSignal.timeout(25000),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) cancelSetup();
        announce(result.error || '로그인하지 못했어요.', true);
      } else if (result.needsChange) {
        form.elements.pin.value = '';
        showPinSetup(true);
        announce('');
      } else if (result.student) {
        cancelSetup();
        applySession(result.student);
      }
    } catch {
      announce('로그인에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', true);
    } finally {
      submit.disabled = false;
      cancel.disabled = false;
    }
  });

  signOut.querySelector('button').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const response = await fetch('/api/student-login', { method: 'DELETE', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('Could not sign out');
      applySession(null, true);
      cancelSetup();
    } catch {
      announce('로그아웃하지 못했어요. 다시 시도해 주세요.', true);
    } finally {
      button.disabled = false;
    }
  });

  cancel.addEventListener('click', cancelSetup);
  retry.addEventListener('click', () => {
    entries.filter(entry => entry.page === page()).forEach(entry => {
      entry.failed = false;
      loadRecord(entry);
    });
  });
  window.addEventListener('hashchange', render);

  window.studentSubmissions = {
    register(form, kind, apply) {
      entries.push({ form, kind, apply, page: form.closest('.page') });
      render();
    },
    student: () => student,
    expired,
    start(form) {
      const target = form.hasAttribute('data-student-locked') ? panel : form;
      target.scrollIntoView({ block: 'start' });
      if (!student) (settingPin ? panel.querySelector('[name="newPin"]') : panel.querySelector('select')).focus({ preventScroll: true });
      else form.querySelector('textarea')?.focus({ preventScroll: true });
    },
  };
})();
