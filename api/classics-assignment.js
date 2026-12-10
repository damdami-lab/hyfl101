import { createClassicsAssignment } from '../lib/class-supabase-archive.js';
import { teacherAuthorized } from '../lib/teacher-session.js';

function validDate(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!teacherAuthorized(req)) return res.status(401).json({ error: '담임 사이트에 로그인해 주세요.' });
  if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) return res.status(403).end();
  if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();

  const { sessionNum, title, description = '', dueDate = '' } = req.body ?? {};
  if (!Number.isSafeInteger(sessionNum) || sessionNum < 1 || sessionNum > 2147483647
    || typeof title !== 'string' || !title.trim() || title.length > 200
    || typeof description !== 'string' || description.length > 5000 || !validDate(dueDate)) {
    return res.status(400).json({ error: '차시, 제목, 마감일을 확인해 주세요.' });
  }

  try {
    const created = await createClassicsAssignment({
      session_num: sessionNum,
      title: title.trim(),
      description: description.trim() || null,
      due_date: dueDate || null,
    });
    if (!created) return res.status(409).json({ error: '이미 등록된 과제가 있어요. 과제 목록을 확인해 주세요.' });
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Classics assignment creation failed', error.name);
    return res.status(502).json({ error: '등록 여부를 확인하지 못했어요. 과제 목록을 확인해 주세요.' });
  }
}
