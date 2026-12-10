import { evaluationPrefix, readAllSubmissions } from '../lib/class-submissions.js';
import { teacherAuthorized } from '../lib/teacher-session.js';
import { buildSelfEvaluationWorkbook } from '../lib/self-evaluation-workbook.js';

const filename = '1-1_자율·진로_자기평가서.xlsx';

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
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return res.status(503).json({ error: '저장 서비스에 연결하지 못했어요.' });

  try {
    const [autonomy, career] = await Promise.all(
      ['autonomy', 'career'].map(kind => readAllSubmissions(evaluationPrefix(kind), token)),
    );
    const file = await buildSelfEvaluationWorkbook(autonomy, career);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="class-1-1-self-evaluations.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    return res.status(200).send(Buffer.from(file));
  } catch (error) {
    console.error('Self-evaluation export error', error.name);
    return res.status(502).json({ error: '엑셀 파일을 만들지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
}
