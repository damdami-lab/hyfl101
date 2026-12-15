import { BlobError, put } from '@vercel/blob';
import { contributionPrefix, evaluationPrefix, journalPrefix, readAllSubmissions, readSubmission, readSubmissionPage } from '../lib/class-submissions.js';
import { teacherAuthorized } from '../lib/teacher-session.js';
import { getStudentSession } from '../lib/student-session.js';
import evaluationActivities from '../assets/self-evaluation-activities.js';

const answerKeys = new Map([
  ['journal', ['startingPoint', 'question', 'analysis', 'conclusion']],
  ['contribution', ['situation', 'action', 'impact']],
]);
const validationMessages = new Map([
  ['journal', '이름과 네 문항을 확인해 주세요.'],
  ['contribution', '이름과 세 문항을 확인해 주세요.'],
  ['autonomy', '이름과 활동 선택을 확인하고, 내용 작성이 필요한 활동의 내용을 적어 주세요.'],
]);
const requestIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const prefixes = new Map([
  ['journal', journalPrefix],
  ['contribution', contributionPrefix],
  ['autonomy', evaluationPrefix('autonomy')],
  ['career', evaluationPrefix('career')],
]);
const activityLimit = 4;

const isAnswer = (value, optional = false) => typeof value === 'string' && value.length <= 3000 && (optional || !!value.trim());

function submissionContent(kind, body) {
  const keys = answerKeys.get(kind);
  if (keys) {
    if (!keys.every(key => isAnswer(body.answers?.[key]))) return null;
    return { answers: Object.fromEntries(keys.map(key => [key, body.answers[key].trim()])) };
  }

  const { activities } = body;
  if (!Array.isArray(activities) || activities.length < 1 || activities.length > activityLimit) return null;
  const allowed = evaluationActivities[kind];
  const contentByActivity = new Map();
  for (const entry of activities) {
    const activity = entry?.activity;
    const optional = evaluationActivities.isContentOptional(kind, activity);
    const content = entry?.content ?? '';
    if (!allowed.includes(activity) || !isAnswer(content, optional) || contentByActivity.has(activity)) return null;
    contentByActivity.set(activity, content.trim());
  }
  return {
    activities: allowed.filter(activity => contentByActivity.has(activity))
      .map(activity => ({ activity, content: contentByActivity.get(activity) })),
  };
}

async function submit(req, res, token, kind, studentNum) {
  const body = req.body ?? {};
  const { requestId } = body;
  const content = submissionContent(kind, body);
  if (typeof requestId !== 'string' || !requestIdPattern.test(requestId) || !content) {
    const message = validationMessages.get(kind)
      ?? '이름과 활동 선택을 확인하고, 선택한 모든 활동의 내용을 작성해 주세요.';
    return res.status(400).json({ error: message });
  }

  const path = `${prefixes.get(kind)}${studentNum}/${requestId}.json`;
  const record = { id: requestId, studentNum, ...content, submittedAt: new Date().toISOString() };

  try {
    await put(path, JSON.stringify(record), {
      access: 'private',
      token,
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/json',
    });
  } catch (error) {
    if (!(error instanceof BlobError)) throw error;
    const existing = await readSubmission(path, token).catch(() => null);
    if (!existing) throw error;
    if (JSON.stringify(submissionContent(kind, existing)) !== JSON.stringify(content)) {
      return res.status(409).json({ error: '이미 처리된 제출이에요. 작성 내용을 확인한 뒤 다시 시도해 주세요.' });
    }
    return res.status(200).json({ id: existing.id });
  }
  return res.status(201).json({ id: requestId });
}

async function readSubmissions(req, res, token, kind) {
  if (!teacherAuthorized(req)) {
    return res.status(401).json({ error: '담임 사이트에 로그인해 주세요.' });
  }
  const page = await readSubmissionPage(prefixes.get(kind), token, req.query?.cursor || undefined);
  return res.status(200).json(page);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return res.status(503).json({ error: '저장 서비스를 연결 중이에요.' });
  try {
    if (req.method === 'GET') {
      const kind = req.query?.kind ?? 'journal';
      if (!prefixes.has(kind)) return res.status(400).json({ error: '제출 종류를 확인해 주세요.' });
      if (req.query?.scope === 'mine') {
        const student = await getStudentSession(req, token);
        if (!student) return res.status(401).json({ error: '학생 로그인이 필요해요.' });
        const records = await readAllSubmissions(`${prefixes.get(kind)}${student.num}/`, token);
        records.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id));
        return res.status(200).json({ submission: records[0] ?? null });
      }
      return await readSubmissions(req, res, token, kind);
    }
    if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) {
      return res.status(403).json({ error: '학급 페이지에서 제출해 주세요.' });
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
    const kind = req.body?.kind ?? 'journal';
    if (!prefixes.has(kind)) return res.status(400).json({ error: '제출 종류를 확인해 주세요.' });
    const student = await getStudentSession(req, token);
    if (!student) return res.status(401).json({ error: '학생 로그인이 필요해요.' });
    if (req.body?.studentNum !== student.num) return res.status(403).json({ error: '로그인한 본인의 글만 제출할 수 있어요.' });
    return await submit(req, res, token, kind, student.num);
  } catch (error) {
    console.error('Class journal storage error', error.name);
    return res.status(502).json({ error: '저장 서비스에 연결하지 못했어요.' });
  }
}
