import { contributionPrefix, evaluationPrefix, journalPrefix, readAllSubmissions } from '../lib/class-submissions.js';
import { teacherAuthorized } from '../lib/teacher-session.js';
import { activityNames, buildClassActivityWorkbook } from '../lib/class-activity-workbook.js';
import { readClassicsArchive, readJournalArchive } from '../lib/class-supabase-archive.js';

const answerSubmissionPrefixes = { contribution: contributionPrefix, journal: journalPrefix };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!teacherAuthorized(req)) {
    return res.status(401).json({ error: '담임 사이트에 로그인해 주세요.' });
  }
  const kind = req.query?.kind;
  if (!activityNames.has(kind)) return res.status(400).json({ error: '다운로드할 항목을 확인해 주세요.' });

  try {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (kind !== 'classics' && !token) throw new Error('Submission storage is not configured');
    const [submissions, archive] = await Promise.all([
      kind === 'classics' ? [] : readAllSubmissions(answerSubmissionPrefixes[kind] ?? evaluationPrefix(kind), token),
      kind === 'journal' ? readJournalArchive() : kind === 'classics' ? readClassicsArchive() : undefined,
    ]);
    const file = await buildClassActivityWorkbook(kind, { submissions, archive });
    const filename = `1-1_${activityNames.get(kind).replaceAll(' ', '_')}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="class-1-1-${kind}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    return res.status(200).send(Buffer.from(file));
  } catch (error) {
    console.error('Class activity export error', kind, error.name);
    return res.status(502).json({ error: '자료를 불러와 엑셀 파일을 만드는 데 실패했어요. 잠시 후 다시 시도해 주세요.' });
  }
}
