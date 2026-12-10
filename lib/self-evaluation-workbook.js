import ExcelJS from 'exceljs';
import classRoster from '../assets/class-roster.js';

const roster = classRoster.filter(({ num }) => num !== '10130');
const koreanTime = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Seoul',
});

const colors = {
  header: 'FF293B32',
  headerText: 'FFF9F8EF',
  text: 'FF222825',
  muted: 'FF566359',
  alternate: 'FFF3F5F1',
  input: 'FFFFF5DC',
};
const overviewColumns = [
  ['학번', 11], ['이름', 13],
  ['자율활동 제출 여부', 18], ['자율활동 제출 내용', 65], ['자율활동 담임 기록', 46],
  ['진로활동 제출 여부', 18], ['진로활동 제출 내용', 65], ['진로활동 담임 기록', 46],
];
const detailColumns = [
  ['학번', 11], ['이름', 13], ['영역', 15], ['제출 버전', 14],
  ['제출 시각 (한국 시간)', 24], ['활동명', 33], ['학생 작성 내용', 94],
];

function cleanText(value) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function groupSubmissions(records) {
  const byStudent = new Map();
  for (const record of records) {
    if (!byStudent.has(record.studentNum)) byStudent.set(record.studentNum, []);
    byStudent.get(record.studentNum).push(record);
  }
  for (const versions of byStudent.values()) {
    versions.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id));
  }
  return byStudent;
}

function makeSheet(workbook, name, columns) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  const header = sheet.getRow(1);
  header.height = 27;
  header.eachCell(cell => {
    cell.font = { name: '맑은 고딕', size: 10, bold: true, color: { argb: colors.headerText } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.header } };
  });
  return sheet;
}

function addStyledRow(sheet, columns, values, editable = []) {
  const texts = values.map(cleanText);
  const row = sheet.addRow(texts);
  const estimatedLines = Math.max(1, ...texts.map((value, index) => {
    const width = columns[index][1];
    return value.split('\n').reduce((lines, line) => {
      const units = [...line].reduce((total, char) => total + (char.charCodeAt(0) > 127 ? 1.65 : 1), 0);
      return lines + Math.max(1, Math.ceil(units / (width - 2)));
    }, 0);
  }));
  row.height = Math.min(405, Math.max(23, estimatedLines * 16 + 5));
  row.eachCell({ includeEmpty: true }, (cell, column) => {
    cell.font = { name: '맑은 고딕', size: 10, color: { argb: cell.value === '미제출' ? colors.muted : colors.text } };
    cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
    const background = editable.includes(column) ? colors.input : row.number % 2 === 0 ? colors.alternate : null;
    if (background) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: background } };
  });
}

function contents(record) {
  if (!record) return '';
  return record.activities.map(({ activity, content }) => `${activity}\n${content}`).join('\n\n');
}

export async function buildSelfEvaluationWorkbook(autonomy, career) {
  const workbook = new ExcelJS.Workbook();
  workbook.title = '1학년 1반 자율·진로 자기평가서';
  const overview = makeSheet(workbook, '학생별 정리', overviewColumns);
  const detail = makeSheet(workbook, '활동별 전체 제출', detailColumns);
  const grouped = [
    ['자율활동', groupSubmissions(autonomy)],
    ['진로활동', groupSubmissions(career)],
  ];

  for (const { num, name } of roster) {
    const groups = grouped.map(([label, members]) => [label, members.get(num) ?? []]);
    addStyledRow(overview, overviewColumns, [num, name, ...groups.flatMap(([, versions]) => [
      versions.length ? '제출' : '미제출', contents(versions[0]), '',
    ])], [5, 8]);
    for (const [label, versions] of groups) {
      versions.forEach((record, index) => {
        const time = koreanTime.format(new Date(record.submittedAt));
        for (const { activity, content } of record.activities) {
          addStyledRow(detail, detailColumns, [num, name, label, index === 0 ? '최신' : '이전', time, activity, content]);
        }
      });
    }
  }

  overview.autoFilter = { from: 'A1', to: { row: overview.rowCount, column: overviewColumns.length } };
  detail.autoFilter = { from: 'A1', to: { row: detail.rowCount, column: detailColumns.length } };
  return workbook.xlsx.writeBuffer();
}
