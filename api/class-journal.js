import { createHash, timingSafeEqual } from 'node:crypto';
import { BlobError, get, list, put } from '@vercel/blob';
import classRoster from '../assets/class-roster.js';
import evaluationActivities from '../assets/self-evaluation-activities.js';

const studentNumbers = new Set(classRoster.filter(({ num }) => num !== '10130').map(({ num }) => num));
const answerKeys = ['startingPoint', 'question', 'analysis', 'conclusion'];
const requestIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const environment = process.env.VERCEL_ENV === 'production' ? 'live' : 'preview';
const prefixes = new Map([
  ['journal', `class-journal/${environment}/`],
  ['autonomy', `self-evaluation/${environment}/autonomy/`],
  ['career', `self-evaluation/${environment}/career/`],
]);
const activityLimit = 4;

const isAnswer = value => typeof value === 'string' && value.length <= 3000 && !!value.trim();

function submissionContent(kind, body) {
  if (kind === 'journal') {
    if (!answerKeys.every(key => isAnswer(body.answers?.[key]))) return null;
    return { answers: Object.fromEntries(answerKeys.map(key => [key, body.answers[key].trim()])) };
  }

  const { activities } = body;
  if (!Array.isArray(activities) || activities.length < 1 || activities.length > activityLimit) return null;
  const allowed = evaluationActivities[kind];
  const contentByActivity = new Map();
  for (const entry of activities) {
    if (!allowed.includes(entry?.activity) || !isAnswer(entry?.content) || contentByActivity.has(entry.activity)) {
      return null;
    }
    contentByActivity.set(entry.activity, entry.content.trim());
  }
  return {
    activities: allowed.filter(activity => contentByActivity.has(activity))
      .map(activity => ({ activity, content: contentByActivity.get(activity) })),
  };
}

const digest = value => createHash('sha256').update(value).digest();

function teacherAuthorized(header) {
  const code = process.env.CLASS_JOURNAL_TEACHER_CODE;
  return !!code && typeof header === 'string' && timingSafeEqual(digest(header), digest(`Bearer ${code}`));
}

async function readSubmission(path, token) {
  const blob = await get(path, { access: 'private', token, useCache: false });
  if (blob?.statusCode !== 200) throw new Error('Stored submission is unavailable');
  return new Response(blob.stream).json();
}

async function submit(req, res, token, kind) {
  const body = req.body ?? {};
  const { studentNum, requestId } = body;
  const content = submissionContent(kind, body);
  if (!studentNumbers.has(studentNum) || typeof requestId !== 'string' || !requestIdPattern.test(requestId) || !content) {
    const message = kind === 'journal' ? '이름과 네 문항을 확인해 주세요.'
      : '이름과 활동 선택을 확인하고, 선택한 모든 활동의 내용을 작성해 주세요.';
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
  if (!teacherAuthorized(req.headers.authorization)) {
    return res.status(401).json({ error: '담임 확인 코드를 확인해 주세요.' });
  }
  const { blobs, cursor } = await list({ prefix: prefixes.get(kind), token, limit: 50, cursor: req.query?.cursor || undefined });
  const submissions = await Promise.all(blobs.map(({ pathname }) => readSubmission(pathname, token)));
  return res.status(200).json({ submissions, cursor: cursor ?? null });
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
      return await readSubmissions(req, res, token, kind);
    }
    if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) {
      return res.status(403).json({ error: '학급 페이지에서 제출해 주세요.' });
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
    const kind = req.body?.kind ?? 'journal';
    if (!prefixes.has(kind)) return res.status(400).json({ error: '제출 종류를 확인해 주세요.' });
    return await submit(req, res, token, kind);
  } catch (error) {
    console.error('Class journal storage error', error.name);
    return res.status(502).json({ error: '저장 서비스에 연결하지 못했어요.' });
  }
}
