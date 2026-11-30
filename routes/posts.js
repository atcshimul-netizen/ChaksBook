import { Router } from 'express';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const router = Router();
const hash = value => createHash('sha256').update(value).digest('hex');

router.post('/', async (req, res) => {
  try {
    const rawSession = req.cookies?.chaksbook_session;
    if (!rawSession) return res.status(401).json({ error: 'পোস্ট করতে লগইন করুন।' });
    const pool = getDatabasePool();
    const [members] = await pool.execute(
      `SELECT u.id, u.account_status, u.role FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
         AND u.deleted_at IS NULL LIMIT 1`,
      [hash(rawSession)]
    );
    if (!members.length || members[0].account_status !== 'active') {
      return res.status(403).json({ error: 'শুধু অনুমোদিত সদস্যরা পোস্ট করতে পারবেন।' });
    }
    const body = String(req.body?.body || '').trim();
    if (!body || body.length > 10000) {
      return res.status(400).json({ error: 'পোস্ট ১ থেকে ১০,০০০ অক্ষরের মধ্যে লিখুন।' });
    }
    const isStaff = ['admin', 'moderator'].includes(members[0].role);
    const status = isStaff ? 'published' : 'pending';
    const [result] = await pool.execute(
      'INSERT INTO posts (author_id, body, status, published_at) VALUES (?, ?, ?, ?)',
      [members[0].id, body, status, isStaff ? new Date() : null]
    );
    if (isStaff) {
      await pool.execute(
        "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'staff_post_published', 'post', ?, JSON_OBJECT('source', 'staff_composer'))",
        [members[0].id, result.insertId]
      );
    }
    return res.status(201).json({
      message: isStaff ? 'আপনার পোস্টটি সরাসরি প্রকাশ করা হয়েছে।' : 'পোস্টটি জমা হয়েছে। অনুমোদনের পর এটি গ্রুপে দেখা যাবে।',
      postId: result.insertId,
      status
    });
  } catch (error) {
    console.error('Post submission failed:', error);
    return res.status(500).json({ error: 'পোস্ট জমা দেওয়া যায়নি। আবার চেষ্টা করুন।' });
  }
});

export default router;
