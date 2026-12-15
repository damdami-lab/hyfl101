import roster from '../assets/class-roster.js';
import { contributionPrefix, evaluationPrefix, journalPrefix, readSubmittingStudents } from '../lib/class-submissions.js';
import { readClassicsSubmissionIndex } from '../lib/class-supabase-archive.js';
import { teacherAuthorized } from '../lib/teacher-session.js';

const studentNumbers = new Set(roster.filter(student => student.num !== '10130').map(student => student.num));

async function readBlobStatus(prefix, token) {
  const students = await readSubmittingStudents(prefix, token);
  return students.filter(student => studentNumbers.has(student));
}

async function readClassicsStatus() {
  const { assignments, submissions } = await readClassicsSubmissionIndex();
  const byAssignment = new Map();
  for (const row of submissions) {
    const student = String(row.student_num);
    if (!studentNumbers.has(student)) continue;
    const assignment = String(row.assignment_id);
    if (!byAssignment.has(assignment)) byAssignment.set(assignment, new Set());
    byAssignment.get(assignment).add(student);
  }
  return assignments.sort((a, b) => a.session_num - b.session_num).map(assignment => ({
    id: String(assignment.id),
    session: assignment.session_num,
    title: assignment.title,
    submitted: [...(byAssignment.get(String(assignment.id)) ?? [])],
  }));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!teacherAuthorized(req)) return res.status(401).json({ error: '담임 사이트에 로그인해 주세요.' });

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const requests = {
    contribution: readBlobStatus(contributionPrefix, token),
    autonomy: readBlobStatus(evaluationPrefix('autonomy'), token),
    career: readBlobStatus(evaluationPrefix('career'), token),
    classics: readClassicsStatus(),
    journal: readBlobStatus(journalPrefix, token),
  };
  const results = await Promise.allSettled(Object.values(requests));
  const status = Object.fromEntries(Object.keys(requests).map((kind, index) => {
    const result = results[index];
    if (result.status === 'fulfilled') return [kind, result.value];
    console.error('Class activity status failed', kind, result.reason?.name);
    return [kind, null];
  }));
  return res.status(200).json({ status });
}
