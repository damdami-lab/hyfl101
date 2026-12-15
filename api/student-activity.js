import roster from '../assets/class-roster.js';
import groups from '../assets/class-activity-groups.js';
import { contributionPrefix, evaluationPrefix, journalPrefix, readAllSubmissions } from '../lib/class-submissions.js';
import { readClassicsArchive, readLegacyStudentAssignments } from '../lib/class-supabase-archive.js';
import { teacherAuthorized } from '../lib/teacher-session.js';

const studentNumbers = new Set(roster.filter(student => student.num !== '10130').map(student => student.num));

async function readStudentSubmissions(prefix, studentNum) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('Submission storage is not configured');
  const records = await readAllSubmissions(`${prefix}${studentNum}/`, token);
  return records.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!teacherAuthorized(req)) return res.status(401).json({ error: '담임 사이트에 로그인해 주세요.' });

  const studentNum = req.query?.student;
  if (!studentNumbers.has(studentNum)) return res.status(400).json({ error: '학생을 다시 선택해 주세요.' });
  const group = groups.findIndex(members => members.includes(studentNum)) + 1;
  const requests = {
    contribution: readStudentSubmissions(contributionPrefix, studentNum),
    autonomy: readStudentSubmissions(evaluationPrefix('autonomy'), studentNum),
    career: readStudentSubmissions(evaluationPrefix('career'), studentNum),
    classics: readClassicsArchive(studentNum),
    journal: readStudentSubmissions(journalPrefix, studentNum),
    legacy: readLegacyStudentAssignments(studentNum, group),
  };
  const results = await Promise.allSettled(Object.values(requests));
  const activities = Object.fromEntries(Object.keys(requests).map((kind, index) => {
    const result = results[index];
    if (result.status === 'fulfilled') return [kind, result.value];
    console.error('Student activity read failed', kind, result.reason?.name);
    return [kind, null];
  }));
  return res.status(200).json({ activities });
}
