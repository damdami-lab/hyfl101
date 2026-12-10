(() => {
  const pageSize = 36;
  const photoGrid = document.getElementById('teacherPhotoGrid');
  const photoStatus = document.getElementById('teacherPhotoStatus');
  const photoMore = document.getElementById('teacherPhotoMore');
  const activityList = document.getElementById('teacherActivityList');
  const activityStatus = document.getElementById('teacherActivityStatus');
  const activityMore = document.getElementById('teacherActivityMore');
  let photoOffset = 0;
  let activityOffset = 0;
  let photoRequest = 0;
  let activityRequest = 0;

  function textElement(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function photoPreview(url, caption) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'teacher-photo-preview';
    const preview = document.createElement('img');
    preview.src = url;
    preview.alt = caption || '활동 첨부 사진';
    preview.loading = 'lazy';
    control.append(preview);
    if (caption) control.append(textElement('span', caption));
    control.addEventListener('click', () => openGradeLightbox(url));
    return control;
  }

  function imageUrls(value) {
    let urls = value;
    if (typeof value === 'string') {
      try {
        urls = JSON.parse(value);
      } catch {
        return [];
      }
    }
    return Array.isArray(urls) ? urls.filter(url => typeof url === 'string' && URL.canParse(url)
      && new URL(url).protocol === 'https:') : [];
  }

  window.loadTeacherPhotos = async function loadTeacherPhotos(append = false) {
    const request = ++photoRequest;
    if (!append) {
      photoOffset = 0;
      photoGrid.replaceChildren();
    }
    photoMore.hidden = true;
    photoStatus.textContent = '사진을 불러오고 있어요.';
    const bucket = sb.storage.from('class-photos');
    const { data, error } = await bucket.list('', {
      limit: pageSize, offset: photoOffset, sortBy: { column: 'name', order: 'desc' },
    });
    if (request !== photoRequest) return;
    if (error) {
      photoStatus.textContent = '사진을 불러오지 못했어요.';
      photoMore.hidden = !append;
      return;
    }

    for (const photo of data) {
      if (!photo.id || photo.name === '.emptyFolderPlaceholder') continue;
      const url = bucket.getPublicUrl(photo.name).data.publicUrl;
      photoGrid.append(photoPreview(url, photo.name.replace(/^\d+_/, '')));
    }
    photoOffset += data.length;
    photoMore.hidden = data.length < pageSize;
    photoStatus.textContent = photoGrid.childElementCount
      ? `${photoGrid.childElementCount}장` : '등록된 사진이 없어요.';
  };

  function activityRecord(row) {
    const record = document.createElement('details');
    record.className = 'teacher-activity-record';
    record.append(textElement('summary', row.title || '제목 없는 기록'));
    const meta = [row.group_num ? `${row.group_num}조` : '', row.date].filter(Boolean).join(' · ');
    if (meta) record.append(textElement('p', meta, 'teacher-list-status'));
    if (row.content) record.append(textElement('p', row.content, 'teacher-record-text'));
    const photos = imageUrls(row.image_urls);
    if (photos.length) {
      const gallery = document.createElement('div');
      gallery.className = 'teacher-photo-grid teacher-record-gallery';
      gallery.append(...photos.map(url => photoPreview(url)));
      record.append(gallery);
    }
    return record;
  }

  window.loadTeacherActivityRecords = async function loadTeacherActivityRecords(append = false) {
    const request = ++activityRequest;
    if (!append) {
      activityOffset = 0;
      activityList.replaceChildren();
    }
    activityMore.hidden = true;
    activityStatus.textContent = '활동 기록을 불러오고 있어요.';
    const group = currentActNoticeTab === 'change';
    const table = group ? 'cm_records' : 'journal_records';
    const columns = group ? 'id,title,date,content,image_urls,group_num' : 'id,title,date,content,image_urls';
    const { data, error } = await sb.from(table).select(columns)
      .order('date', { ascending: false }).order('id', { ascending: false })
      .range(activityOffset, activityOffset + pageSize - 1);
    if (request !== activityRequest) return;
    if (error) {
      activityStatus.textContent = '활동 기록을 불러오지 못했어요.';
      activityMore.hidden = !append;
      return;
    }
    activityList.append(...data.map(activityRecord));
    activityOffset += data.length;
    activityMore.hidden = data.length < pageSize;
    activityStatus.textContent = activityList.childElementCount
      ? `${activityList.childElementCount}건` : '저장된 활동 기록이 없어요.';
  };
})();
