import { createHash, timingSafeEqual } from 'node:crypto';
import { get, list } from '@vercel/blob';

const environment = process.env.VERCEL_ENV === 'production' ? 'live' : 'preview';
const digest = value => createHash('sha256').update(value).digest();

export const journalPrefix = `class-journal/${environment}/`;
export const evaluationPrefix = kind => `self-evaluation/${environment}/${kind}/`;

export function teacherAuthorized(header) {
  const code = process.env.CLASS_JOURNAL_TEACHER_CODE;
  return !!code && typeof header === 'string' && timingSafeEqual(digest(header), digest(`Bearer ${code}`));
}

export async function readSubmission(path, token) {
  const blob = await get(path, { access: 'private', token, useCache: false });
  if (blob?.statusCode !== 200) throw new Error('Stored submission is unavailable');
  return new Response(blob.stream).json();
}

export async function readSubmissionPage(prefix, token, cursor) {
  const page = await list({ prefix, token, limit: 50, cursor });
  const submissions = await Promise.all(page.blobs.map(({ pathname }) => readSubmission(pathname, token)));
  return { submissions, cursor: page.hasMore ? page.cursor : null };
}

export async function readAllSubmissions(prefix, token) {
  const records = [];
  let cursor;
  do {
    const page = await readSubmissionPage(prefix, token, cursor);
    records.push(...page.submissions);
    cursor = page.cursor;
  } while (cursor);
  return records;
}
