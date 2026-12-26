import { Router } from 'express';
import { getDatabasePool } from '../db.js';

const router = Router();

router.get('/', async (_req, res) => {
  const [rows] = await getDatabasePool().query(
    `SELECT id, display_name, username, avatar_url, role
     FROM users
     WHERE account_status = 'active' AND email_verified_at IS NOT NULL AND deleted_at IS NULL
     ORDER BY role DESC, display_name ASC
     LIMIT 500`
  );
  return res.json({ members: rows });
});

export default router;
