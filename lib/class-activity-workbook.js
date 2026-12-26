import ExcelJS from 'exceljs';
import { addStyledRow, groupSubmissions, koreanTime, makeSheet, roster } from './class-workbook-format.js';

export const activityNames = new Map([
  ['autonomy', '자율활동'], ['career', '진로활동'], ['classics', '고전 깊이 읽기'], ['journal', '클래스 저널'],
  ['contribution', '학급생활 기록'],
]);

const identityColumns = [['학번', 11], ['이름', 14]];
const submissionColumns = [['제출 상태', 14], ['제출 시각 (한국 시간)', 23]];
const noteColumn = ['담임 기록', 46];
const answerFieldsByKind = {
  journal: [
    ['startingPoint', '출발점'], ['question', '탐구 질문'],
    ['analysis', '조사와 해석'], ['conclusion', '나의 결론'],
  ],
  contribution: [
    ['situation', '어떤 상황이었나요?'], ['action', '나는 무엇을 했나요?'],
    ['impact', '어떤 도움이 되었나요?'],
  ],
};

function timeLabel(value) {
  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value || '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : koreanTime.format(date);
}

function attachments(value) {
  let files = value;
  if (typeof value === 'string') {
    try { files = JSON.parse(value); } catch { files = [value]; }
  }
  return Array.isArray(files) ? files.map((file, index) => {
    const url = typeof file === 'string' ? file : file?.url;
    const name = typeof file === 'string' ? '' : file?.name;
    if (typeof url !== 'string' || !url) return name || '';
    try {
      return new URL(url).protocol === 'https:' ? { text: name || `첨부 ${index + 1} 열기`, hyperlink: url } : url;
    } catch {
      return url;
    }
  }) : [];
}

function writeSheet(workbook, name, columns, rows, editable = []) {
  const attachmentCount = Math.max(0, ...rows.map(row => row.length - columns.length));
  const headers = [...columns, ...Array.from({ length: attachmentCount }, (_, index) => [`첨부 ${index + 1}`, 28])];
  const sheet = makeSheet(workbook, name, headers);
  for (const row of rows) {
    addStyledRow(sheet, headers, [...row, ...Array(headers.length - row.length).fill('')], editable);
  }
  sheet.autoFilter = { from: 'A1', to: { row: sheet.rowCount, column: headers.length } };
}

function addCurrentSubmissions(workbook, kind, records) {
  const answerFields = answerFieldsByKind[kind];
  const contentColumns = answerFields ? answerFields.map(([, label]) => [label, 62])
    : [['활동명', 34], ['제출 내용', 92]];
  const columns = [...identityColumns, ...submissionColumns, ...contentColumns, noteColumn];
  const byStudent = groupSubmissions(records);
  const rows = [];
  for (const { num, name } of roster) {
    const submissions = byStudent.get(num) ?? [];
    if (!submissions.length) {
      rows.push([num, name, '미제출']);
      continue;
    }
    submissions.forEach((record, index) => {
      const details = answerFields ? [answerFields.map(([key]) => record.answers?.[key])]
        : record.activities.map(({ activity, content }) => [activity, content]);
      for (const detail of details) {
        rows.push([num, name, index ? '이전 제출' : '최신 제출', timeLabel(record.submittedAt), ...detail]);
      }
    });
  }
  writeSheet(workbook, '학생별 제출', columns, rows, [columns.length]);
}

function addClassics(workbook, { assignments, submissions }) {
  const columns = [
    ...identityColumns, ['차시', 8], ['과제 제목', 36], ['마감일', 14],
    ...submissionColumns, ['제출 내용', 93], noteColumn,
  ];
  const rows = [];
  const byAssignment = new Map();
  for (const submission of submissions) {
    if (submission.student_num === '10130') continue;
    const id = String(submission.assignment_id);
    if (!byAssignment.has(id)) byAssignment.set(id, new Map());
    byAssignment.get(id).set(String(submission.student_num), submission);
  }

  const ordered = [...assignments].sort((a, b) => Number(a.session_num) - Number(b.session_num));
  for (const assignment of ordered) {
    const id = String(assignment.id);
    const submitted = byAssignment.get(id) ?? new Map();
    const task = [assignment.session_num, assignment.title, assignment.due_date];
    for (const { num, name } of roster) {
      const response = submitted.get(num);
      rows.push([num, name, ...task, response ? '제출' : '미제출',
        timeLabel(response?.updated_at ?? response?.submitted_at), response?.content, '',
        ...attachments(response?.image_urls)]);
      submitted.delete(num);
    }
    for (const response of submitted.values()) {
      rows.push([response.student_num, response.student_name, ...task, '제출',
        timeLabel(response.updated_at ?? response.submitted_at), response.content, '',
        ...attachments(response.image_urls)]);
    }
    byAssignment.delete(id);
  }
  for (const [id, records] of byAssignment) {
    for (const response of records.values()) {
      rows.push([response.student_num, response.student_name, '', `과제 ID ${id}`, '', '제출',
        timeLabel(response.updated_at ?? response.submitted_at), response.content, '',
        ...attachments(response.image_urls)]);
    }
  }
  writeSheet(workbook, '차시별 제출', columns, rows, [columns.length]);
  writeSheet(workbook, '과제 안내', [
    ['차시', 8], ['과제 제목', 36], ['마감일', 14], ['과제 설명', 100],
  ], ordered.map(assignment => [assignment.session_num, assignment.title, assignment.due_date, assignment.description]));
}

function addJournalArchive(workbook, { assignments, submissions, notices, records }) {
  const rows = [];
  for (const notice of notices) {
    rows.push(['공지', '', '', notice.title, timeLabel(notice.created_at), '', notice.content, ...attachments(notice.file_urls)]);
  }

  const assignmentNames = new Map();
  for (const assignment of assignments) {
    assignmentNames.set(String(assignment.id), assignment.title);
    rows.push(['과제', '', '', assignment.title, timeLabel(assignment.created_at), assignment.due_date,
      assignment.description]);
  }
  for (const response of submissions) {
    rows.push(['과제 제출', response.owner_key, response.submitted_by_name || response.owner_label,
      assignmentNames.get(String(response.assignment_id)), timeLabel(response.updated_at ?? response.submitted_at),
      '', response.content, ...attachments(response.image_urls)]);
  }
  for (const record of records) {
    rows.push(['활동 기록', '', '', record.title, timeLabel(record.date), '', record.content, ...attachments(record.image_urls)]);
  }
  if (!rows.length) return;
  writeSheet(workbook, '이전 클래스 저널', [
    ['구분', 14], ['학번 또는 조', 16], ['제출자', 16], ['제목', 36],
    ['기록 시각 (한국 시간)', 24], ['마감일', 14], ['내용', 94],
  ], rows);
}

export function buildClassActivityWorkbook(kind, { submissions = [], archive } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.title = `1학년 1반 ${activityNames.get(kind)}`;
  if (kind === 'classics') {
    addClassics(workbook, archive);
  } else {
    addCurrentSubmissions(workbook, kind, submissions);
    if (kind === 'journal') addJournalArchive(workbook, archive);
  }
  return workbook.xlsx.writeBuffer();
}
