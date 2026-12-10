import ExcelJS from 'exceljs';
import { addStyledRow, groupSubmissions, koreanTime, makeSheet, roster } from './class-workbook-format.js';

const overviewColumns = [
  ['학번', 11], ['이름', 13],
  ['자율활동 제출 여부', 18], ['자율활동 제출 내용', 65], ['자율활동 담임 기록', 46],
  ['진로활동 제출 여부', 18], ['진로활동 제출 내용', 65], ['진로활동 담임 기록', 46],
];
const detailColumns = [
  ['학번', 11], ['이름', 13], ['영역', 15], ['제출 버전', 14],
  ['제출 시각 (한국 시간)', 24], ['활동명', 33], ['학생 작성 내용', 94],
];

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
