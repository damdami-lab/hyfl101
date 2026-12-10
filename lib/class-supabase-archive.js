const pageSize = 500;

function classDatabase(table) {
  const origin = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!origin || !key) throw new Error('Class database is not configured');
  return {
    url: new URL(`/rest/v1/${table}`, origin),
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  };
}

async function readRows(table, filters = {}, optional = false) {
  const { url, headers } = classDatabase(table);

  const rows = [];
  let total;
  do {
    url.search = new URLSearchParams({
      select: '*', ...filters, order: 'id.asc', limit: String(pageSize), offset: String(rows.length),
    });
    const response = await fetch(url, {
      headers: { ...headers, Prefer: 'count=exact' },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      const reason = await response.json().catch(() => null);
      if (optional && response.status === 404 && reason?.code === 'PGRST205') return [];
      throw new Error(`Could not read ${table} (${response.status})`);
    }

    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(`Unexpected response from ${table}`);
    rows.push(...page);
    const count = response.headers.get('Content-Range')?.split('/').at(-1);
    total = count && /^\d+$/.test(count) ? Number(count) : null;
    if (!page.length) break;
  } while (total === null || rows.length < total);
  return rows;
}

export function readClassicsArchive(studentNum) {
  return readAssignmentSubmissions(
    readRows('classics_assignments'),
    readRows('classics_submissions', studentNum ? { student_num: `eq.${studentNum}` } : {}),
  );
}

export function readClassicsSubmissionIndex() {
  return readAssignmentSubmissions(
    readRows('classics_assignments', { select: 'id,session_num,title' }),
    readRows('classics_submissions', { select: 'assignment_id,student_num' }),
  );
}

async function readAssignmentSubmissions(assignmentRequest, submissionRequest) {
  const [assignments, submissions] = await Promise.all([assignmentRequest, submissionRequest]);
  return { assignments, submissions };
}

export async function readLegacyStudentAssignments(studentNum, groupNumber) {
  const owners = groupNumber > 0 ? `in.(${studentNum},g${groupNumber})` : `eq.${studentNum}`;
  return readAssignmentSubmissions(
    readRows('activity_assignments', { activity_type: 'in.(change,journal)' }),
    readRows('activity_submissions', { owner_key: owners }),
  );
}

export async function createClassicsAssignment(assignment) {
  const { url, headers } = classDatabase('classics_assignments');
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(assignment),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 409) return false;
  if (!response.ok) throw new Error(`Could not create classics assignment (${response.status})`);
  return true;
}

export async function readJournalArchive() {
  const [assignments, notices, records] = await Promise.all([
    readRows('activity_assignments', { activity_type: 'eq.journal' }),
    readRows('activity_notices', { activity_type: 'eq.journal' }),
    readRows('journal_records', {}, true),
  ]);
  const batches = [];
  for (let start = 0; start < assignments.length; start += 40) {
    const ids = assignments.slice(start, start + 40).map(({ id }) => id);
    batches.push(readRows('activity_submissions', { assignment_id: `in.(${ids.join(',')})` }));
  }
  const submissions = (await Promise.all(batches)).flat();
  return { assignments, submissions, notices, records };
}
