import classRoster from '../assets/class-roster.js';

export const roster = classRoster.filter(({ num }) => num !== '10130');
export const koreanTime = new Intl.DateTimeFormat('sv-SE', {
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
function cleanText(value) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

export function groupSubmissions(records) {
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

export function makeSheet(workbook, name, columns) {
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

export function addStyledRow(sheet, columns, values, editable = []) {
  const texts = values.map(value => cleanText(typeof value === 'object' ? value?.text : value));
  const cells = values.map((value, index) => value?.hyperlink ? { text: texts[index], hyperlink: value.hyperlink } : texts[index]);
  const row = sheet.addRow(cells);
  const estimatedLines = Math.max(1, ...texts.map((value, index) => {
    const width = columns[index][1];
    return value.split('\n').reduce((lines, line) => {
      const units = [...line].reduce((total, char) => total + (char.charCodeAt(0) > 127 ? 1.65 : 1), 0);
      return lines + Math.max(1, Math.ceil(units / (width - 2)));
    }, 0);
  }));
  row.height = Math.min(405, Math.max(23, estimatedLines * 16 + 5));
  row.eachCell({ includeEmpty: true }, (cell, column) => {
    cell.font = { name: '맑은 고딕', size: 10, color: { argb: cell.value?.hyperlink ? 'FF285D73' : cell.value === '미제출' ? colors.muted : colors.text } };
    cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
    const background = editable.includes(column) ? colors.input : row.number % 2 === 0 ? colors.alternate : null;
    if (background) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: background } };
  });
}

