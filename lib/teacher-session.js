import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const cookieName = '__Host-hyfl101-teacher';
const cookieAttributes = 'Path=/; Secure; HttpOnly; SameSite=Lax';
const ttlSeconds = 12 * 60 * 60;
const verifierPattern = /^([a-f0-9]{32}):([a-f0-9]{128})$/;
const tokenPattern = /^([0-9]{10,12}\.[a-f0-9]{32})\.([a-f0-9]{64})$/;

export function getTeacherVerifier() {
  const match = verifierPattern.exec(process.env.TEACHER_LOGIN_VERIFIER ?? '');
  return match ? { salt: Buffer.from(match[1], 'hex'), key: Buffer.from(match[2], 'hex') } : null;
}

function signToken(payload, key) {
  return createHmac('sha256', key).update('hyfl101:teacher-session:v1:').update(payload).digest();
}

export function teacherSessionCookie(key) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${expires}.${randomBytes(16).toString('hex')}`;
  return `${cookieName}=${payload}.${signToken(payload, key).toString('hex')}; ${cookieAttributes}`;
}

export const expiredTeacherSessionCookie = `${cookieName}=; Max-Age=0; ${cookieAttributes}`;

export function teacherAuthorized(req) {
  const cookie = typeof req.headers.cookie === 'string'
    ? req.headers.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))
    : undefined;
  const match = cookie && tokenPattern.exec(cookie.slice(cookieName.length + 1));
  const verifier = getTeacherVerifier();
  if (!match || !verifier || Number(match[1].split('.')[0]) <= Date.now() / 1000) return false;

  return timingSafeEqual(signToken(match[1], verifier.key), Buffer.from(match[2], 'hex'));
}
