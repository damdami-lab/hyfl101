import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { expiredTeacherSessionCookie, getTeacherVerifier, teacherAuthorized, teacherSessionCookie } from '../lib/teacher-session.js';

const deriveKey = promisify(scrypt);
const methods = ['GET', 'POST', 'DELETE'];

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!methods.includes(req.method)) {
    res.setHeader('Allow', methods.join(', '));
    return res.status(405).end();
  }
  if (req.method === 'GET') {
    const ok = teacherAuthorized(req);
    return res.status(ok ? 200 : 401).json({ ok });
  }

  if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) {
    return res.status(403).json({ ok: false });
  }
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', expiredTeacherSessionCookie);
    return res.status(204).end();
  }

  const verifier = getTeacherVerifier();
  if (!verifier) return res.status(503).json({ ok: false });

  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
    return res.status(401).json({ ok: false });
  }

  try {
    const actual = await deriveKey(password, verifier.salt, 64);
    if (!timingSafeEqual(actual, verifier.key)) return res.status(401).json({ ok: false });
    res.setHeader('Set-Cookie', teacherSessionCookie(verifier.key));
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ ok: false });
  }
}
