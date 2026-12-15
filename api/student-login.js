import { BlobPreconditionFailedError } from '@vercel/blob';
import { expiredStudentCookie, getStudentSession, newCredential, pinMatches, pinPattern, readCredential, studentCookie, students, writeCredential } from '../lib/student-session.js';

const initialPin = '1234';
const maximumFailures = 5;
const waitMilliseconds = 10 * 60 * 1000;

function loginResponse(res, num, credential) {
  res.setHeader('Set-Cookie', studentCookie(num, credential.version));
  return res.status(200).json({ student: students.get(num) });
}

function invalidPin(res) {
  return res.status(401).json({ error: '이름과 비밀번호를 확인해 주세요.' });
}

async function login(res, body, token) {
  const { studentNum: num, pin, newPin } = body;
  if (!students.has(num) || typeof pin !== 'string' || !pinPattern.test(pin)) {
    return res.status(400).json({ error: '본인 이름과 숫자 네 자리 비밀번호를 입력해 주세요.' });
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const stored = await readCredential(num, token);
    if (!stored) {
      if (pin !== initialPin) return invalidPin(res);
      if (newPin === undefined) return res.status(200).json({ needsChange: true });
      if (typeof newPin !== 'string' || !pinPattern.test(newPin) || newPin === initialPin) {
        return res.status(400).json({ error: '1234와 다른 숫자 네 자리로 설정해 주세요.' });
      }
      const credential = newCredential(num, newPin);
      try {
        await writeCredential(num, credential, token);
      } catch (error) {
        if (!(await readCredential(num, token))) throw error;
        return res.status(409).json({ error: '이미 비밀번호가 설정됐어요. 바꾼 비밀번호로 로그인해 주세요.' });
      }
      return loginResponse(res, num, credential);
    }

    if (newPin !== undefined) {
      return res.status(409).json({ error: '이미 비밀번호가 설정됐어요. 바꾼 비밀번호로 로그인해 주세요.' });
    }
    const { data } = stored;
    const now = Date.now();
    const withinWindow = data.failureUntil > now;
    const failures = withinWindow ? data.failures : 0;
    if (failures >= maximumFailures) {
      res.setHeader('Retry-After', String(Math.ceil((data.failureUntil - now) / 1000)));
      return res.status(429).json({ error: '비밀번호를 여러 번 틀렸어요. 잠시 후 다시 시도해 주세요.' });
    }

    const valid = pinMatches(num, pin, data);
    if (valid && !data.failures) return loginResponse(res, num, data);
    const next = {
      version: data.version, digest: data.digest,
      ...(valid ? {} : { failures: failures + 1, failureUntil: withinWindow ? data.failureUntil : now + waitMilliseconds }),
    };
    try {
      await writeCredential(num, next, token, stored);
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) continue;
      throw error;
    }
    return valid ? loginResponse(res, num, next) : invalidPin(res);
  }
  return res.status(503).json({ error: '잠시 후 로그인 버튼을 다시 눌러 주세요.' });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).end();
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token || !process.env.STUDENT_AUTH_SECRET) return res.status(503).json({ error: '학생 로그인을 연결하고 있어요.' });
  try {
    if (req.method === 'GET') {
      const student = await getStudentSession(req, token);
      return student ? res.status(200).json({ student }) : res.status(401).json({ student: null });
    }
    if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) return res.status(403).end();
    if (req.method === 'DELETE') {
      res.setHeader('Set-Cookie', expiredStudentCookie);
      return res.status(204).end();
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
    return await login(res, req.body ?? {}, token);
  } catch (error) {
    console.error('Student sign-in error', error.name);
    return res.status(502).json({ error: '학생 로그인에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
}
