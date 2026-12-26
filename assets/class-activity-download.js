(() => {
  const labels = {
    autonomy: '자율활동',
    career: '진로활동',
    classics: '고전 깊이 읽기',
    journal: '클래스 저널',
    contribution: '학급생활 기록',
  };

  window.downloadClassActivity = async function downloadClassActivity(kind, button, status, onSignIn) {
    if (button.disabled || !Object.hasOwn(labels, kind)) return;
    const label = labels[kind];
    button.disabled = true;
    status.hidden = false;
    status.dataset.error = 'false';
    status.textContent = `${label} 엑셀 파일을 만들고 있어요.`;

    try {
      const response = await fetch('/api/class-activity-export?kind=' + encodeURIComponent(kind), {
        signal: AbortSignal.timeout(60000),
      });
      if (response.status === 401) {
        if (onSignIn) onSignIn();
        else window.location.replace('/teacher.html');
        return;
      }
      if (!response.ok) throw new Error('Export failed');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `1-1_${label.replaceAll(' ', '_')}.xlsx`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = `${label} 엑셀 다운로드를 시작했어요.`;
    } catch {
      status.dataset.error = 'true';
      status.textContent = '엑셀을 다운로드하지 못했어요. 잠시 후 다시 시도해 주세요.';
    } finally {
      button.disabled = false;
    }
  };
})();
