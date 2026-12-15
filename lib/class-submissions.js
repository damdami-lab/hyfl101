import { get, list } from '@vercel/blob';

const environment = process.env.VERCEL_ENV === 'production' ? 'live' : 'preview';

export const journalPrefix = `class-journal/${environment}/`;
export const contributionPrefix = `class-contribution/${environment}/`;
export const evaluationPrefix = kind => `self-evaluation/${environment}/${kind}/`;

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

export async function readSubmittingStudents(prefix, token) {
  if (!token) throw new Error('Submission storage is not configured');
  const students = new Set();
  const abortSignal = AbortSignal.timeout(20000);
  let cursor;
  do {
    const page = await list({ prefix, token, limit: 500, cursor, abortSignal });
    for (const { pathname } of page.blobs) {
      if (!pathname.startsWith(prefix)) continue;
      const match = /^(\d{5})\/[a-f0-9-]{36}\.json$/.exec(pathname.slice(prefix.length));
      if (match) students.add(match[1]);
    }
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  return [...students];
}
