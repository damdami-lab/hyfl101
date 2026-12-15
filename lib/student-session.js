import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { get, put } from '@vercel/blob';
import roster from '../assets/class-roster.js';

export const students = new Map(roster.filter(({ num }) => num !== '10130').map(student => [student.num, student]));
export const pinPattern = /^[0-9]{4}$/;

const cookieName = '__Host-hyfl101-student';
const cookieFlags = 'Path=/; Secure; HttpOnly; SameSite=Lax';
const cookiePattern = /^([0-9]{5})\.([0-9]{10,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/;
const lifetime = 12 * 60 * 60;
const environment = process.env.VERCEL_ENV === 'production' ? 'live' : 'preview';

export const expiredStudentCookie = `${cookieName}=; Max-Age=0; ${cookieFlags}`;

function secret() {
  const value = process.env.STUDENT_AUTH_SECRET ?? '';
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error('Student authentication is not configured');
  return Buffer.from(value, 'hex');
}

function signed(purpose, value) {
  return createHmac('sha256', secret()).update(`hyfl101/student/${purpose}/v1:`).update(value).digest();
}

function credentialPath(num) {
  return `student-credentials/${environment}/${num}.json`;
}

export async function readCredential(num, token) {
  const blob = await get(credentialPath(num), { token, access: 'private', useCache: false });
  if (!blob) return null;
  if (blob.statusCode !== 200 || !blob.blob.etag) throw new Error('Student credentials are unavailable');
  return { data: await new Response(blob.stream).json(), etag: blob.blob.etag };
}

export async function writeCredential(num, data, token, previous) {
  await put(credentialPath(num), JSON.stringify(data), {
    token, access: 'private', contentType: 'application/json', addRandomSuffix: false,
    ...(previous ? { allowOverwrite: true, ifMatch: previous.etag } : { allowOverwrite: false }),
  });
}

export function newCredential(num, pin) {
  const version = randomBytes(16).toString('hex');
  const digest = signed('pin', `${num}.${version}.${pin}`).toString('hex');
  return { version, digest };
}

export function pinMatches(num, pin, { version, digest }) {
  return timingSafeEqual(signed('pin', `${num}.${version}.${pin}`), Buffer.from(digest, 'hex'));
}

export function studentCookie(num, version) {
  const expires = Math.floor(Date.now() / 1000) + lifetime;
  const value = `${num}.${expires}.${version}`;
  return `${cookieName}=${value}.${signed('session', value).toString('hex')}; Max-Age=${lifetime}; ${cookieFlags}`;
}

export async function getStudentSession(req, token) {
  const cookies = String(req.headers.cookie ?? '').split(';');
  const entry = cookies.map(value => value.trim()).find(value => value.startsWith(cookieName + '='));
  const match = entry && cookiePattern.exec(entry.slice(cookieName.length + 1));
  if (!match) return null;
  const [, num, expires, version, signature] = match;
  if (Number(expires) <= Date.now() / 1000 || !students.has(num)) return null;
  const expected = signed('session', `${num}.${expires}.${version}`);
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return null;
  const credential = await readCredential(num, token);
  return credential?.data.version === version ? students.get(num) : null;
}
