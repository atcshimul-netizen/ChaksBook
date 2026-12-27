import { Router } from 'express';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const hash = value => createHash('sha256').update(value).digest('hex');

const router = Router();

router.get('/', async (req, res) => {
  const pool = getDatabasePool();
  const sort = req.query.sort === 'newest' ? 'newest' : 'relevant';
  const savedOnly=req.query.saved==='1';
  const rawSession = req.cookies?.chaksbook_session;
  let viewerId = 0;
  if (rawSession) {
    const [viewer] = await pool.execute('SELECT user_id FROM user_sessions WHERE token_hash=? AND expires_at>UTC_TIMESTAMP() LIMIT 1', [hash(rawSession)]);
    viewerId = viewer[0]?.user_id || 0;
  }
  if(savedOnly&&!viewerId) return res.status(401).json({error:'সংরক্ষিত পোস্ট দেখতে লগইন করুন।'});
  const order = sort === 'newest'
    ? 'p.is_pinned DESC, p.published_at DESC, p.id DESC'
    : 'p.is_pinned DESC, p.is_featured DESC, p.published_at DESC, p.id DESC';
  const [posts] = await pool.query(
    `SELECT p.id, p.body, p.is_pinned, p.is_featured, p.is_announcement,
            p.comments_locked, p.published_at, p.created_at,
            EXISTS(SELECT 1 FROM saved_posts sp WHERE sp.post_id=p.id AND sp.user_id=?) AS is_saved,
            COALESCE((SELECT pnp.enabled FROM post_notification_preferences pnp WHERE pnp.post_id=p.id AND pnp.user_id=? LIMIT 1),1) AS notifications_enabled,
            u.id AS author_id, u.username AS author_username, u.display_name AS author_name, u.avatar_url AS author_avatar,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.status = 'published') AS comment_count,
            (SELECT COUNT(*) FROM post_reactions pr WHERE pr.post_id = p.id) AS reaction_count,
            (SELECT pr.reaction FROM post_reactions pr WHERE pr.post_id = p.id AND pr.user_id = ? LIMIT 1) AS my_reaction
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.status = 'published' AND p.deleted_at IS NULL AND u.deleted_at IS NULL
       AND (?=0 OR EXISTS(SELECT 1 FROM saved_posts sp2 WHERE sp2.post_id=p.id AND sp2.user_id=?))
     ORDER BY ${order} LIMIT 30`, [viewerId,viewerId,viewerId,Number(savedOnly),viewerId]
  );
  const ids = posts.map(p => p.id);
  let attachments = [];
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await pool.query(
      `SELECT post_id, media_url, sort_order FROM post_attachments
       WHERE post_id IN (${placeholders}) ORDER BY sort_order ASC`, ids
    );
    attachments = rows;
  }
  const [memberCount] = await pool.query(
    "SELECT COUNT(*) AS total FROM users WHERE account_status = 'active' AND deleted_at IS NULL"
  );
  const byPost = new Map();
  for (const item of attachments) {
    if (!byPost.has(item.post_id)) byPost.set(item.post_id, []);
    byPost.get(item.post_id).push(item.media_url);
  }
  return res.json({
    posts: posts.map(p => ({
      id: p.id, body: p.body, isPinned: Boolean(p.is_pinned),
      isFeatured: Boolean(p.is_featured), isAnnouncement: Boolean(p.is_announcement),
      commentsLocked: Boolean(p.comments_locked), publishedAt: p.published_at, isSaved:Boolean(p.is_saved), notificationsEnabled:Boolean(p.notifications_enabled),
      author: { id: p.author_id, username: p.author_username, name: p.author_name, avatarUrl: p.author_avatar },
      commentCount: Number(p.comment_count), reactionCount: Number(p.reaction_count), myReaction: p.my_reaction || null,
      photos: byPost.get(p.id) || []
    })),
    memberCount: Number(memberCount[0].total)
  });
});

export default router;
