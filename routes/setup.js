import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const router = Router();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

function secretMatches(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// One-time bootstrap: can only promote an already email-verified account,
// and only while the installation has no administrator.
router.post('/first-admin', limiter, async (req, res) => {
  const expectedSecret = process.env.FIRST_ADMIN_SETUP_SECRET;
  const providedSecret = req.get('x-first-admin-setup-secret');
  if (!secretMatches(providedSecret, expectedSecret)) {
    return res.status(403).json({ error: 'অনুমোদিত নয়।' });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা দিন।' });
  }

  const pool = getDatabasePool();
  const connection = await pool.getConnection();
  let lockAcquired = false;
  try {
    const [lockRows] = await connection.query(
      "SELECT GET_LOCK('chaksbook_first_admin_setup', 10) AS acquired"
    );
    lockAcquired = Number(lockRows[0]?.acquired) === 1;
    if (!lockAcquired) {
      return res.status(503).json({ error: 'সেটআপ লক পাওয়া যায়নি। আবার চেষ্টা করুন।' });
    }

    await connection.beginTransaction();
    const [admins] = await connection.execute(
      "SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL LIMIT 1 FOR UPDATE"
    );
    if (admins.length) {
      await connection.rollback();
      return res.status(409).json({ error: 'প্রথম অ্যাডমিন ইতিমধ্যে সেট করা হয়েছে।' });
    }

    const [users] = await connection.execute(
      'SELECT id, display_name FROM users WHERE email = ? AND email_verified_at IS NOT NULL AND deleted_at IS NULL LIMIT 1 FOR UPDATE',
      [email]
    );
    if (!users.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'এই ইমেইলের যাচাইকৃত অ্যাকাউন্ট পাওয়া যায়নি। আগে নিবন্ধন করে ইমেইল যাচাই করুন।' });
    }

    const userId = users[0].id;
    await connection.execute(
      "UPDATE users SET role = 'admin', account_status = 'active' WHERE id = ?",
      [userId]
    );
    await connection.execute(
      "UPDATE membership_requests SET status = 'approved', reviewed_at = UTC_TIMESTAMP(), decision_note = 'Initial platform administrator setup' WHERE user_id = ?",
      [userId]
    );
    await connection.execute(
      "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'initial_admin_bootstrap', 'user', ?, JSON_OBJECT('method', 'one_time_setup'))",
      [userId, userId]
    );
    await connection.commit();
    return res.json({
      message: 'প্রথম অ্যাডমিন অ্যাকাউন্ট সফলভাবে সক্রিয় করা হয়েছে। এখন লগইন করুন।',
      account: { email, displayName: users[0].display_name, role: 'admin', accountStatus: 'active' }
    });
  } catch (error) {
    await connection.rollback();
    console.error('First admin setup failed:', error.message);
    return res.status(500).json({ error: 'অ্যাডমিন সেটআপ সম্পন্ন করা যায়নি।' });
  } finally {
    if (lockAcquired) {
      try {
        await connection.query("SELECT RELEASE_LOCK('chaksbook_first_admin_setup')");
      } catch (error) {
        console.error('Could not release first admin setup lock:', error.message);
      }
    }
    connection.release();
  }
});

export default router;
