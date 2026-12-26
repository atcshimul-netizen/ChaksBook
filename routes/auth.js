import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { getDatabasePool } from '../db.js';
import { sendEmail } from '../services/email.js';

const router = Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 30;
const baseUrl = () => (process.env.APP_BASE_URL || 'https://chaksbook.nisorgo.com').replace(/\/$/, '');
const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
  maxAge: SESSION_DAYS * DAY_MS
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'অনেকবার চেষ্টা করা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।' }
});

function publicUser(row) {
  return {
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    username: row.username,
    avatarUrl: row.avatar_url,
    language: row.preferred_language,
    accountStatus: row.account_status,
    role: row.role,
    emailVerified: Boolean(row.email_verified_at)
  };
}

router.post('/register', authLimiter, async (req, res) => {
  const displayName = String(req.body?.displayName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (displayName.length < 2 || displayName.length > 80) {
    return res.status(400).json({ error: 'নাম ২ থেকে ৮০ অক্ষরের মধ্যে হতে হবে।' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা দিন।' });
  }
  if (password.length < 10 || password.length > 72) {
    return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।' });
  }

  const pool = getDatabasePool();
  const connection = await pool.getConnection();
  let userId;
  const verifyToken = token();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      'SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE', [email]
    );
    if (existing.length) {
      await connection.rollback();
      return res.status(409).json({ error: 'এই ইমেইল দিয়ে আগে থেকেই একটি অ্যাকাউন্ট রয়েছে। লগইন করুন অথবা পাসওয়ার্ড রিসেট করুন।' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await connection.execute(
      'INSERT INTO users (email, password_hash, display_name, username, account_status, role, preferred_language) VALUES (?, ?, ?, ?, \'pending\', \'member\', \'en\')',
      [email, passwordHash, displayName, 'member' + randomBytes(4).toString('hex')]
    );
    userId = result.insertId;
    await connection.execute(
      'INSERT INTO auth_identities (user_id, provider, provider_user_id, provider_email) VALUES (?, \'email\', ?, ?)',
      [userId, email, email]
    );
    await connection.execute(
      'INSERT INTO membership_requests (user_id, status) VALUES (?, \'pending\')', [userId]
    );
    await connection.execute(
      'INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))',
      [userId, hash(verifyToken)]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'এই ইমেইল দিয়ে আগে থেকেই একটি অ্যাকাউন্ট রয়েছে।' });
    }
    throw error;
  } finally {
    connection.release();
  }

  const link = `${baseUrl()}/verify-email?token=${encodeURIComponent(verifyToken)}`;
  try {
    await sendEmail({
      to: email,
      subject: 'ChaksBook ইমেইল ঠিকানা যাচাই করুন',
      text: `স্বাগতম, ${displayName}! আপনার ইমেইল যাচাই করতে এই লিংকটি খুলুন (২৪ ঘণ্টার মধ্যে): ${link}`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.7"><h2>ChaksBook-এ স্বাগতম</h2><p>${escapeHtml(displayName)}, আপনার ইমেইল ঠিকানা যাচাই করতে নিচের বাটনে ক্লিক করুন। লিংকটি ২৪ ঘণ্টা কার্যকর থাকবে।</p><p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#16834a;color:#fff;text-decoration:none;border-radius:8px">ইমেইল যাচাই করুন</a></p><p>বাটন কাজ না করলে এই লিংকটি কপি করুন: ${link}</p></div>`
    });
  } catch (error) {
    console.error('Verification email send failed for new account:', error.message);
    return res.status(202).json({
      message: 'অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু যাচাইকরণ ইমেইল পাঠানো যায়নি। পরে আবার পাঠানোর সুবিধা শিগগিরই যোগ করা হবে।',
      emailDelivery: 'failed'
    });
  }

  return res.status(201).json({
    message: 'অ্যাকাউন্ট তৈরি হয়েছে। আপনার ইমেইলে পাঠানো লিংক দিয়ে ঠিকানাটি যাচাই করুন। এরপর অ্যাডমিনের অনুমোদনের জন্য অপেক্ষা করতে হবে।',
    emailDelivery: 'sent'
  });
});

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

router.post('/verify-email', authLimiter, async (req, res) => {
  const rawToken = String(req.body?.token || '');
  if (rawToken.length < 30 || rawToken.length > 200) {
    return res.status(400).json({ error: 'যাচাইকরণ লিংকটি সঠিক নয় বা মেয়াদ শেষ হয়েছে।' });
  }

  const pool = getDatabasePool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT id, user_id FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1 FOR UPDATE',
      [hash(rawToken)]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(400).json({ error: 'যাচাইকরণ লিংকটি সঠিক নয়, আগে ব্যবহার করা হয়েছে অথবা মেয়াদ শেষ হয়েছে।' });
    }
    const userId = rows[0].user_id;
    await connection.execute('UPDATE users SET email_verified_at = UTC_TIMESTAMP() WHERE id = ?', [userId]);
    await connection.execute('UPDATE email_verification_tokens SET used_at = UTC_TIMESTAMP() WHERE id = ?', [rows[0].id]);
    await connection.commit();
    return res.json({ message: 'আপনার ইমেইল ঠিকানা যাচাই সম্পন্ন হয়েছে। এখন অ্যাডমিনের সদস্যপদ অনুমোদনের অপেক্ষা করুন।' });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});


router.post('/resend-verification', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা দিন।' });
  }
  const [users] = await getDatabasePool().execute(
    'SELECT id, display_name, email_verified_at FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1',
    [email]
  );
  const user = users[0];
  if (user && !user.email_verified_at) {
    const rawToken = token();
    await getDatabasePool().execute(
      'UPDATE email_verification_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
      [user.id]
    );
    await getDatabasePool().execute(
      'INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))',
      [user.id, hash(rawToken)]
    );
    const link = baseUrl() + '/verify-email?token=' + encodeURIComponent(rawToken);
    try {
      await sendEmail({
        to: email,
        subject: 'ChaksBook ইমেইল ঠিকানা যাচাই করুন',
        text: 'আপনার ইমেইল যাচাই করতে ২৪ ঘণ্টার মধ্যে এই লিংকটি খুলুন: ' + link,
        html: '<div style="font-family:Arial,sans-serif;line-height:1.7"><h2>ChaksBook ইমেইল যাচাই</h2><p>আপনার ইমেইল ঠিকানা যাচাই করতে নিচের লিংকে ক্লিক করুন।</p><p><a href="' + link + '">ইমেইল যাচাই করুন</a></p></div>'
      });
    } catch (error) {
      console.error('Verification resend failed:', error.message);
    }
  }
  return res.json({ message: 'যদি এই ইমেইলে যাচাই বাকি থাকা অ্যাকাউন্ট থাকে, তাহলে নতুন যাচাইকরণ লিংক পাঠানো হয়েছে।' });
});

router.post('/request-password-reset', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা দিন।' });
  }
  const [users] = await getDatabasePool().execute(
    'SELECT id, email, email_verified_at FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1',
    [email]
  );
  const user = users[0];
  if (user?.email_verified_at) {
    const rawToken = token();
    await getDatabasePool().execute(
      'UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
      [user.id]
    );
    await getDatabasePool().execute(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))',
      [user.id, hash(rawToken)]
    );
    const link = baseUrl() + '/reset-password?token=' + encodeURIComponent(rawToken);
    try {
      await sendEmail({
        to: email,
        subject: 'ChaksBook পাসওয়ার্ড রিসেট',
        text: 'পাসওয়ার্ড পরিবর্তন করতে ১ ঘণ্টার মধ্যে এই লিংকটি খুলুন: ' + link,
        html: '<div style="font-family:Arial,sans-serif;line-height:1.7"><h2>পাসওয়ার্ড রিসেট</h2><p>আপনি পাসওয়ার্ড পরিবর্তনের অনুরোধ করেছেন। নিচের লিংকটি ১ ঘণ্টা কার্যকর থাকবে।</p><p><a href="' + link + '">নতুন পাসওয়ার্ড দিন</a></p></div>'
      });
    } catch (error) {
      console.error('Password reset email send failed:', error.message);
    }
  }
  return res.json({ message: 'যদি এই ইমেইলে যাচাইকৃত অ্যাকাউন্ট থাকে, তাহলে পাসওয়ার্ড রিসেটের নির্দেশনা পাঠানো হয়েছে।' });
});

router.post('/reset-password', authLimiter, async (req, res) => {
  const rawToken = String(req.body?.token || '');
  const password = String(req.body?.password || '');
  if (rawToken.length < 30 || rawToken.length > 200) {
    return res.status(400).json({ error: 'রিসেট লিংকটি সঠিক নয় বা মেয়াদ শেষ হয়েছে।' });
  }
  if (password.length < 10 || password.length > 72) {
    return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।' });
  }
  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1 FOR UPDATE',
      [hash(rawToken)]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(400).json({ error: 'রিসেট লিংকটি সঠিক নয়, আগে ব্যবহার করা হয়েছে অথবা মেয়াদ শেষ হয়েছে।' });
    }
    const reset = rows[0];
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, reset.user_id]);
    await connection.execute('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [reset.user_id]);
    await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [reset.user_id]);
    await connection.commit();
    return res.json({ message: 'পাসওয়ার্ড পরিবর্তন হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।' });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.post('/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'ইমেইল ও পাসওয়ার্ড দিন।' });

  const pool = getDatabasePool();
  const [rows] = await pool.execute(
    'SELECT id, email, password_hash, display_name, username, avatar_url, preferred_language, account_status, suspended_until, role, email_verified_at FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1',
    [email]
  );
  const user = rows[0];
  const valid = user?.password_hash ? await bcrypt.compare(password, user.password_hash) : false;
  await pool.execute(
    'INSERT INTO login_events (user_id, provider, success, ip_address, user_agent) VALUES (?, \'email\', ?, INET6_ATON(?), ?)',
    [user?.id || null, valid ? 1 : 0, req.ip, String(req.get('user-agent') || '').slice(0, 500)]
  );

  if (!valid) return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
  if (!user.email_verified_at) return res.status(403).json({ error: 'লগইন করার আগে ইমেইল যাচাই করুন।' });
  if (user.account_status === 'suspended' && user.suspended_until && new Date(user.suspended_until).getTime() <= Date.now()) {
    const [membershipRows] = await pool.execute(
      "SELECT status FROM membership_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1",
      [user.id]
    );
    const restoredStatus = membershipRows[0]?.status === 'approved' ? 'active' : 'pending';
    await pool.execute('UPDATE users SET account_status = ?, suspended_until = NULL WHERE id = ?', [restoredStatus, user.id]);
    user.account_status = restoredStatus;
    user.suspended_until = null;
  }
  if (user.account_status === 'suspended') return res.status(403).json({ error: 'আপনার অ্যাকাউন্ট সাময়িকভাবে স্থগিত।' });
  if (user.account_status === 'banned') return res.status(403).json({ error: 'এই অ্যাকাউন্টটি নিষিদ্ধ করা হয়েছে।' });

  const rawSession = token();
  await pool.execute(
    'INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY))',
    [user.id, hash(rawSession)]
  );
  await pool.execute('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
  res.cookie('chaksbook_session', rawSession, cookieOptions);
  return res.json({
    message: user.account_status === 'active' ? 'লগইন সফল হয়েছে।' : 'লগইন সফল হয়েছে। আপনার সদস্যপদ এখনো অনুমোদনের অপেক্ষায়।',
    user: publicUser(user)
  });
});

router.post('/logout', async (req, res) => {
  const rawSession = req.cookies?.chaksbook_session;
  if (rawSession) {
    await getDatabasePool().execute('DELETE FROM user_sessions WHERE token_hash = ?', [hash(rawSession)]);
  }
  res.clearCookie('chaksbook_session', { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
  return res.json({ message: 'আপনি লগআউট করেছেন।' });
});

router.get('/me', async (req, res) => {
  const rawSession = req.cookies?.chaksbook_session;
  if (!rawSession) return res.status(401).json({ error: 'লগইন করা নেই।' });
  const [rows] = await getDatabasePool().execute(
    `SELECT u.id, u.display_name, u.username, u.email, u.avatar_url, u.preferred_language,
            u.account_status, u.role, u.email_verified_at
     FROM user_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.deleted_at IS NULL
       AND u.account_status IN ('pending','active')
     LIMIT 1`,
    [hash(rawSession)]
  );
  if (!rows.length) return res.status(401).json({ error: 'সেশনটির মেয়াদ শেষ হয়েছে। আবার লগইন করুন।' });
  // Rolling persistent session: activity renews the 30-day expiry. Sessions live in MySQL,
  // not process memory, so restarting or deploying the web app does not invalidate them.
  await getDatabasePool().execute(
    'UPDATE user_sessions SET expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY), last_seen_at = UTC_TIMESTAMP() WHERE token_hash = ?',
    [hash(rawSession)]
  );
  res.cookie('chaksbook_session', rawSession, cookieOptions);
  return res.json({ user: publicUser(rows[0]) });
});

export default router;
