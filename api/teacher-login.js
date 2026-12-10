import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const verifierPattern = /^([a-f0-9]{32}):([a-f0-9]{128})$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const verifier = verifierPattern.exec(process.env.TEACHER_LOGIN_VERIFIER ?? '');
  if (!verifier) return res.status(503).json({ ok: false });

  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
    return res.status(401).json({ ok: false });
  }

  try {
    const actual = await deriveKey(password, Buffer.from(verifier[1], 'hex'), 64);
    const expected = Buffer.from(verifier[2], 'hex');
    return timingSafeEqual(actual, expected)
      ? res.status(200).json({ ok: true })
      : res.status(401).json({ ok: false });
  } catch {
    return res.status(503).json({ ok: false });
  }
}
