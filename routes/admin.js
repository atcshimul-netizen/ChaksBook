import { Router } from 'express';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const router = Router();
const hash = value => createHash('sha256').update(value).digest('hex');

async function requireStaff(req, res, next) {
  try {
    const rawSession = req.cookies?.chaksbook_session;
    if (!rawSession) return res.status(401).json({ error: 'লগইন করুন।' });
    const [rows] = await getDatabasePool().execute(
      `SELECT u.id, u.display_name, u.email, u.role, u.account_status
       FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
         AND u.deleted_at IS NULL AND u.account_status = 'active'
         AND u.role IN ('admin','moderator')
       LIMIT 1`,
      [hash(rawSession)]
    );
    if (!rows.length) return res.status(403).json({ error: 'এই অংশটি ব্যবহারের অনুমতি নেই।' });
    req.staff = rows[0];
    next();
  } catch (error) {
    next(error);
  }
}

router.use(requireStaff);

router.get('/overview', async (req, res) => {
  const pool = getDatabasePool();
  const [[pendingPosts]] = await pool.query("SELECT COUNT(*) AS total FROM posts WHERE status = 'pending' AND deleted_at IS NULL");
  const [[pendingMembers]] = await pool.query("SELECT COUNT(*) AS total FROM membership_requests mr JOIN users u ON u.id = mr.user_id WHERE mr.status = 'pending' AND u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL");
  const [[pendingReports]] = await pool.query("SELECT COUNT(*) AS total FROM reports WHERE status = 'pending'");
  const [activity] = await pool.query(
    `SELECT ma.id, ma.action_type, ma.target_type, ma.target_id, ma.details, ma.created_at,
            u.display_name AS actor_name
     FROM moderation_actions ma LEFT JOIN users u ON u.id = ma.actor_id
     ORDER BY ma.created_at DESC LIMIT 8`
  );
  return res.json({
    staff: { id: req.staff.id, displayName: req.staff.display_name, role: req.staff.role },
    counts: {
      pendingPosts: Number(pendingPosts.total),
      pendingMemberships: Number(pendingMembers.total),
      unresolvedReports: Number(pendingReports.total)
    },
    recentActivity: activity
  });
});

router.get('/posts/pending', async (_req, res) => {
  const pool = getDatabasePool();
  const [rows] = await pool.query(
    `SELECT p.id, p.body, p.created_at, u.id AS author_id, u.display_name AS author_name
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.status = 'pending' AND p.deleted_at IS NULL
     ORDER BY p.created_at ASC LIMIT 100`
  );
  const ids = rows.map(post => post.id);
  let attachments = [];
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    const [items] = await pool.query(
      `SELECT post_id, media_url, sort_order FROM post_attachments
       WHERE post_id IN (${placeholders}) ORDER BY sort_order ASC`,
      ids
    );
    attachments = items;
  }
  const photosByPost = new Map();
  for (const item of attachments) {
    if (!photosByPost.has(item.post_id)) photosByPost.set(item.post_id, []);
    photosByPost.get(item.post_id).push(item.media_url);
  }
  return res.json({
    posts: rows.map(post => ({ ...post, photos: photosByPost.get(post.id) || [] }))
  });
});

router.get('/group-rules/manage', async (req, res) => {
  if (req.staff.role !== 'admin') return res.status(403).json({ error: 'শুধু অ্যাডমিন গ্রুপের নিয়ম পরিচালনা করতে পারবেন।' });
  const [rules] = await getDatabasePool().query(
    'SELECT id, title, description, sort_order, is_active, created_at, updated_at FROM group_rules ORDER BY sort_order ASC, id ASC'
  );
  return res.json({ rules });
});

router.post('/group-rules', async (req, res) => {
  if (req.staff.role !== 'admin') return res.status(403).json({ error: 'শুধু অ্যাডমিন গ্রুপের নিয়ম পরিচালনা করতে পারবেন।' });
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim().slice(0, 2000);
  const sortOrder = Number(req.body?.sortOrder ?? 0);
  if (!title || title.length > 160 || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 65535) {
    return res.status(400).json({ error: 'নিয়মের শিরোনাম এবং সঠিক ক্রম উল্লেখ করুন।' });
  }
  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      'INSERT INTO group_rules (title, description, sort_order, is_active) VALUES (?, ?, ?, 1)',
      [title, description || null, sortOrder]
    );
    await connection.execute(
      "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'group_rule_created', 'group_rule', ?, ?)",
      [req.staff.id, result.insertId, JSON.stringify({ title, description: description || null, sortOrder })]
    );
    await connection.commit();
    return res.status(201).json({ message: 'গ্রুপের নিয়ম যোগ করা হয়েছে।', id: result.insertId });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
});

router.patch('/group-rules/:id', async (req, res) => {
  if (req.staff.role !== 'admin') return res.status(403).json({ error: 'শুধু অ্যাডমিন গ্রুপের নিয়ম পরিচালনা করতে পারবেন।' });
  const id = Number(req.params.id);
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim().slice(0, 2000);
  const sortOrder = Number(req.body?.sortOrder ?? 0);
  const isActive = req.body?.isActive === undefined ? 1 : (req.body.isActive ? 1 : 0);
  if (!Number.isSafeInteger(id) || id < 1 || !title || title.length > 160 || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 65535) {
    return res.status(400).json({ error: 'নিয়মের তথ্য সঠিক নয়।' });
  }
  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id FROM group_rules WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ error: 'নিয়মটি পাওয়া যায়নি।' }); }
    await connection.execute(
      'UPDATE group_rules SET title = ?, description = ?, sort_order = ?, is_active = ? WHERE id = ?',
      [title, description || null, sortOrder, isActive, id]
    );
    await connection.execute(
      "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'group_rule_updated', 'group_rule', ?, ?)",
      [req.staff.id, id, JSON.stringify({ title, description: description || null, sortOrder, isActive: Boolean(isActive) })]
    );
    await connection.commit();
    return res.json({ message: 'গ্রুপের নিয়ম আপডেট করা হয়েছে।' });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
});

router.get('/group-rules', async (_req, res) => {
  const [rules] = await getDatabasePool().query(
    'SELECT id, title, description FROM group_rules WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
  );
  return res.json({ rules });
});

router.post('/posts/:id/decision', async (req, res) => {
  const postId = Number(req.params.id);
  const decision = req.body?.decision;
  const feedback = String(req.body?.feedback || '').trim().slice(0, 1000);
  const rawRuleIds = Array.isArray(req.body?.ruleIds) ? req.body.ruleIds : [];
  const ruleIds = [...new Set(rawRuleIds.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 20);
  if (!Number.isSafeInteger(postId) || postId < 1 || !['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  }
  if (rawRuleIds.length !== ruleIds.length) {
    return res.status(400).json({ error: 'নির্বাচিত গ্রুপের নিয়ম সঠিক নয়।' });
  }

  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    if (decision === 'reject') {
      const [[activeRuleCount]] = await connection.query('SELECT COUNT(*) AS total FROM group_rules WHERE is_active = 1');
      if (Number(activeRuleCount.total) > 0 && !ruleIds.length) {
        await connection.rollback();
        return res.status(400).json({ error: 'প্রযোজ্য গ্রুপের নিয়ম নির্বাচন করুন।' });
      }
      if (Number(activeRuleCount.total) === 0 && !feedback) {
        await connection.rollback();
        return res.status(400).json({ error: 'গ্রুপের কোনো সক্রিয় নিয়ম নেই। প্রত্যাখ্যানের কারণ লিখুন।' });
      }
    }
    const [rows] = await connection.execute(
      "SELECT id, author_id FROM posts WHERE id = ? AND status = 'pending' AND deleted_at IS NULL FOR UPDATE",
      [postId]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'অপেক্ষমাণ পোস্টটি পাওয়া যায়নি।' });
    }
    const post = rows[0];
    let citedRules = [];
    if (decision === 'reject' && ruleIds.length) {
      const placeholders = ruleIds.map(() => '?').join(',');
      const [foundRules] = await connection.execute(
        `SELECT id, title, description FROM group_rules
         WHERE is_active = 1 AND id IN (${placeholders})
         ORDER BY sort_order ASC, id ASC`,
        ruleIds
      );
      if (foundRules.length !== ruleIds.length) {
        await connection.rollback();
        return res.status(400).json({ error: 'এক বা একাধিক নির্বাচিত গ্রুপের নিয়ম আর সক্রিয় নেই। আবার চেষ্টা করুন।' });
      }
      citedRules = foundRules;
    }

    const nextStatus = decision === 'approve' ? 'published' : 'rejected';
    await connection.execute(
      'UPDATE posts SET status = ?, published_at = ? WHERE id = ?',
      [nextStatus, decision === 'approve' ? new Date() : null, postId]
    );
    const rejectionDetails = {
      rules: decision === 'reject' ? citedRules.map(rule => ({
        id: Number(rule.id), title: rule.title, description: rule.description || null
      })) : [],
      feedback: decision === 'reject' ? feedback || null : null
    };
    await connection.execute(
      'INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, ?, \'post\', ?, ?)',
      [req.staff.id, decision === 'approve' ? 'post_approved' : 'post_rejected', postId, JSON.stringify(rejectionDetails)]
    );
    const notification = decision === 'approve'
      ? 'আপনার পোস্টটি অনুমোদিত হয়েছে।'
      : 'আপনার পোস্টটি প্রত্যাখ্যান করা হয়েছে। বিস্তারিত দেখতে এই নোটিফিকেশনে ক্লিক করুন।';
    await connection.execute(
      'INSERT INTO notifications (recipient_id, actor_id, type, entity_type, entity_id, message) VALUES (?, ?, ?, \'post\', ?, ?)',
      [post.author_id, req.staff.id, decision === 'approve' ? 'post_approved' : 'post_rejected', postId, notification]
    );
    if (decision === 'approve') {
      await connection.execute(
        "INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) SELECT pm.mentioned_user_id,?, 'tag','post',?,'আপনাকে একটি পোস্টে উল্লেখ করা হয়েছে।' FROM post_mentions pm JOIN users u ON u.id=pm.mentioned_user_id WHERE pm.post_id=? AND pm.mentioned_user_id<>? AND u.account_status='active' AND u.deleted_at IS NULL",
        [post.author_id, postId, postId, post.author_id]
      );
    }
    await connection.commit();
    return res.json({
      message: decision === 'approve' ? 'পোস্টটি প্রকাশ করা হয়েছে।' : 'পোস্টটি প্রত্যাখ্যান করা হয়েছে।'
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});
router.get('/membership-requests', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT mr.id AS request_id, mr.created_at AS requested_at,
            u.id AS user_id, u.display_name, u.email, u.avatar_url, u.email_verified_at
     FROM membership_requests mr JOIN users u ON u.id = mr.user_id
     WHERE mr.status = 'pending' AND u.email_verified_at IS NOT NULL
       AND u.deleted_at IS NULL AND u.account_status = 'pending'
     ORDER BY mr.created_at ASC LIMIT 100`
  );
  return res.json({ requests: rows });
});

router.post('/membership-requests/:id/decision', async (req, res) => {
  const requestId = Number(req.params.id);
  const decision = req.body?.decision;
  const reason = String(req.body?.reason || '').trim().slice(0, 1000);
  if (!Number.isSafeInteger(requestId) || requestId < 1 || !['approve','reject'].includes(decision)) {
    return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  }
  if (decision === 'reject' && !reason) {
    return res.status(400).json({ error: 'প্রত্যাখ্যানের কারণ লিখুন।' });
  }

  const pool = getDatabasePool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT mr.id, mr.user_id, u.display_name
       FROM membership_requests mr JOIN users u ON u.id = mr.user_id
       WHERE mr.id = ? AND mr.status = 'pending'
         AND u.email_verified_at IS NOT NULL AND u.account_status = 'pending'
       LIMIT 1 FOR UPDATE`,
      [requestId]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'অনুমোদনের অপেক্ষায় থাকা অনুরোধটি পাওয়া যায়নি।' });
    }
    const target = rows[0];
    const status = decision === 'approve' ? 'approved' : 'rejected';
    const accountStatus = decision === 'approve' ? 'active' : 'pending';
    await connection.execute(
      'UPDATE membership_requests SET status = ?, decision_note = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?',
      [status, reason || null, req.staff.id, requestId]
    );
    await connection.execute(
      'UPDATE users SET account_status = ? WHERE id = ?',
      [accountStatus, target.user_id]
    );
    await connection.execute(
      'INSERT INTO notifications (recipient_id, actor_id, type, entity_type, entity_id, message) VALUES (?, ?, ?, \'membership_request\', ?, ?)',
      [target.user_id, req.staff.id, decision === 'approve' ? 'membership_approved' : 'membership_rejected', requestId, decision === 'approve' ? 'আপনার সদস্যপদ অনুমোদন করা হয়েছে। এখন আপনি চাকস কমিউনিটিতে অংশ নিতে পারবেন।' : 'আপনার সদস্যপদের আবেদনটি অনুমোদন করা হয়নি।']
    );
    await connection.execute(
      'INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, ?, \'user\', ?, ?)',
      [req.staff.id, decision === 'approve' ? 'membership_approved' : 'membership_rejected', target.user_id, JSON.stringify({ requestId, reason: reason || null })]
    );
    await connection.commit();
    return res.json({
      message: decision === 'approve' ? 'সদস্যপদ অনুমোদন করা হয়েছে।' : 'সদস্যপদের আবেদন প্রত্যাখ্যান করা হয়েছে।',
      requestId,
      userId: target.user_id,
      accountStatus
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});


router.get('/members', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT u.id, u.display_name, u.email, u.username, u.avatar_url, u.role,
            u.account_status, u.email_verified_at, u.created_at, u.last_login_at,
            mb.reason AS ban_reason, mb.created_at AS banned_at, u.suspended_until
     FROM users u
     LEFT JOIN member_bans mb ON mb.user_id = u.id
     WHERE u.deleted_at IS NULL AND u.account_status <> 'banned'
     ORDER BY FIELD(u.account_status, 'pending', 'active', 'suspended'),
              u.created_at DESC`
  );
  return res.json({ members: rows });
});

router.get('/members/suspended', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT u.id, u.display_name, u.email, u.username, u.avatar_url, u.role,
            u.account_status, u.email_verified_at, u.created_at, u.last_login_at,
            u.suspended_until
     FROM users u
     WHERE u.deleted_at IS NULL AND u.account_status = 'suspended'
     ORDER BY u.suspended_until ASC`
  );
  return res.json({ members: rows });
});

router.get('/members/banned', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT u.id, u.display_name, u.email, u.username, u.avatar_url, u.role,
            u.account_status, u.email_verified_at, u.created_at, u.last_login_at,
            mb.reason AS ban_reason, mb.created_at AS banned_at
     FROM users u LEFT JOIN member_bans mb ON mb.user_id = u.id
     WHERE u.deleted_at IS NULL AND u.account_status = 'banned'
     ORDER BY mb.created_at DESC`
  );
  return res.json({ members: rows });
});

router.patch('/members/:id/role', async (req, res) => {
  if (req.staff.role !== 'admin') return res.status(403).json({ error: 'শুধু অ্যাডমিন সদস্যদের ভূমিকা পরিবর্তন করতে পারবেন।' });
  const userId = Number(req.params.id);
  const role = req.body?.role;
  if (!Number.isSafeInteger(userId) || userId < 1 || !['member', 'moderator', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  }
  if (userId === Number(req.staff.id)) return res.status(400).json({ error: 'নিজের ভূমিকা পরিবর্তন করা যাবে না।' });
  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id, role, display_name FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE', [userId]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ error: 'সদস্যকে পাওয়া যায়নি।' }); }
    if (rows[0].role === 'admin') { await connection.rollback(); return res.status(403).json({ error: 'অন্য অ্যাডমিনের ভূমিকা এখানে পরিবর্তন করা যাবে না।' }); }
    await connection.execute('UPDATE users SET role = ? WHERE id = ?', [role, userId]);
    await connection.execute(
      "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'member_role_changed', 'user', ?, ?)",
      [req.staff.id, userId, JSON.stringify({ previousRole: rows[0].role, nextRole: role })]
    );
    await connection.commit();
    return res.json({ message: role === 'admin' ? 'সদস্যকে অ্যাডমিন করা হয়েছে।' : role === 'moderator' ? 'সদস্যকে মডারেটর করা হয়েছে।' : 'সদস্যের মডারেটর ভূমিকা সরানো হয়েছে।', userId, role });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
});

router.patch('/members/:id/status', async (req, res) => {
  if (req.staff.role !== 'admin') {
    return res.status(403).json({ error: 'শুধু অ্যাডমিন সদস্যের অ্যাকাউন্ট পরিচালনা করতে পারবেন।' });
  }
  const userId = Number(req.params.id);
  const action = req.body?.action;
  const reason = String(req.body?.reason || '').trim().slice(0, 1000);
  const durationHours = Number(req.body?.durationHours);
  if (!Number.isSafeInteger(userId) || userId < 1 || !['suspend', 'ban', 'restore'].includes(action)) {
    return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  }
  if (action === 'suspend' && ![12, 24, 72, 168, 360, 720].includes(durationHours)) {
    return res.status(400).json({ error: 'Choose a valid suspension duration.' });
  }
  if ((action === 'suspend' || action === 'ban') && !reason) {
    return res.status(400).json({ error: 'কারণ উল্লেখ করুন।' });
  }
  if (userId === Number(req.staff.id)) {
    return res.status(400).json({ error: 'নিজের অ্যাকাউন্ট এভাবে পরিবর্তন করা যাবে না।' });
  }

  const connection = await getDatabasePool().getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT u.id, u.display_name, u.role, u.account_status,
              (SELECT mr.status FROM membership_requests mr WHERE mr.user_id = u.id ORDER BY mr.id DESC LIMIT 1) AS membership_status
       FROM users u WHERE u.id = ? AND u.deleted_at IS NULL LIMIT 1 FOR UPDATE`,
      [userId]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'সদস্যকে পাওয়া যায়নি।' });
    }
    const target = rows[0];
    if (target.role === 'admin') {
      await connection.rollback();
      return res.status(403).json({ error: 'অন্য অ্যাডমিনের অ্যাকাউন্ট এইভাবে পরিবর্তন করা যাবে না।' });
    }

    const nextStatus = action === 'suspend' ? 'suspended' : action === 'ban' ? 'banned' : target.membership_status === 'approved' ? 'active' : 'pending';
    const suspendedUntil = action === 'suspend' ? new Date(Date.now() + durationHours * 60 * 60 * 1000) : null;
    await connection.execute('UPDATE users SET account_status = ?, suspended_until = ? WHERE id = ?', [nextStatus, suspendedUntil, userId]);

    if (action === 'ban') {
      await connection.execute(
        `INSERT INTO member_bans (user_id, banned_by, reason)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE banned_by = VALUES(banned_by), reason = VALUES(reason), created_at = UTC_TIMESTAMP()`,
        [userId, req.staff.id, reason]
      );
    } else if (action === 'restore') {
      await connection.execute('DELETE FROM member_bans WHERE user_id = ?', [userId]);
    }

    if (action !== 'restore') {
      await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]);
    }
    await connection.execute(
      'INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, ?, \'user\', ?, ?)',
      [req.staff.id, action === 'suspend' ? 'member_suspended' : action === 'ban' ? 'member_banned' : 'member_restored', userId, JSON.stringify({ reason: reason || null, previousStatus: target.account_status, nextStatus })]
    );
    await connection.commit();
    return res.json({ message: action === 'suspend' ? 'সদস্যের অ্যাকাউন্ট নির্দিষ্ট সময়ের জন্য স্থগিত করা হয়েছে।' : action === 'ban' ? 'সদস্যকে নিষিদ্ধ করা হয়েছে।' : 'সদস্যের অ্যাকাউন্ট পুনরায় সক্রিয় করা হয়েছে।', userId, accountStatus: nextStatus, suspendedUntil });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.get('/activity', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT ma.id, ma.action_type, ma.target_type, ma.target_id, ma.details, ma.created_at,
            u.display_name AS actor_name
     FROM moderation_actions ma LEFT JOIN users u ON u.id = ma.actor_id
     ORDER BY ma.created_at DESC LIMIT 100`
  );
  return res.json({ activity: rows });
});


router.get('/reports',async(_req,res)=>{
  const [rows]=await getDatabasePool().query(
    `SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,
            reporter.id AS reporter_id,reporter.display_name AS reporter_name,
            CASE WHEN r.target_type='post' THEN p.body ELSE c.body END AS target_body,
            CASE WHEN r.target_type='post' THEN author.display_name ELSE comment_author.display_name END AS target_author
     FROM reports r
     JOIN users reporter ON reporter.id=r.reporter_id
     LEFT JOIN posts p ON r.target_type='post' AND p.id=r.target_id
     LEFT JOIN users author ON author.id=p.author_id
     LEFT JOIN comments c ON r.target_type='comment' AND c.id=r.target_id
     LEFT JOIN users comment_author ON comment_author.id=c.author_id
     WHERE r.status='pending'
     ORDER BY r.created_at ASC LIMIT 200`
  );
  return res.json({reports:rows});
});
router.post('/reports/:id/decision',async(req,res)=>{
  const reportId=Number(req.params.id),decision=req.body?.decision;
  if(!Number.isSafeInteger(reportId)||reportId<1||!['keep','remove'].includes(decision))return res.status(400).json({error:'সিদ্ধান্তটি সঠিক নয়।'});
  const pool=getDatabasePool(),connection=await pool.getConnection();
  try{
    await connection.beginTransaction();
    const [rows]=await connection.execute("SELECT id,target_type,target_id FROM reports WHERE id=? AND status='pending' FOR UPDATE",[reportId]);
    if(!rows.length){await connection.rollback();return res.status(404).json({error:'অপেক্ষমাণ রিপোর্টটি পাওয়া যায়নি।'});}
    const report=rows[0],next=decision==='remove'?'removed':'kept';
    await connection.execute('UPDATE reports SET status=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE id=?',[next,req.staff.id,reportId]);
    if(decision==='remove'&&report.target_type==='post')await connection.execute("UPDATE posts SET status='removed',deleted_at=UTC_TIMESTAMP() WHERE id=?",[report.target_id]);
    if(decision==='remove'&&report.target_type==='comment')await connection.execute("UPDATE comments SET status='removed',body='এই মন্তব্যটি মুছে ফেলা হয়েছে।' WHERE id=?",[report.target_id]);
    await connection.execute('INSERT INTO moderation_actions (actor_id,action_type,target_type,target_id,details) VALUES (?,?,?,?,?)',[req.staff.id,decision==='remove'?'reported_content_removed':'report_reviewed',report.target_type,report.target_id,JSON.stringify({reportId,decision})]);
    await connection.commit();
    return res.json({message:decision==='remove'?'রিপোর্ট করা বিষয়টি সরানো হয়েছে।':'রিপোর্টটি পর্যালোচনা করে রাখা হয়েছে।'});
  }catch(error){await connection.rollback();console.error('Report decision failed:',error);return res.status(500).json({error:'রিপোর্টের সিদ্ধান্ত সংরক্ষণ করা যায়নি।'});}
  finally{connection.release();}
});

export default router;
