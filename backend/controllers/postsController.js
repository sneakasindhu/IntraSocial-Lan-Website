const pool = require('../config/db');

const postFields = `
  SELECT p.id, p.user_id AS authorId, p.body, p.created_at AS createdAt,
         p.updated_at AS updatedAt, COALESCE(ep.full_name, 'IntraSocial member') AS authorName,
         COUNT(DISTINCT likes.user_id) AS likeCount,
         COUNT(DISTINCT comments.id) AS commentCount,
         MAX(viewer_like.user_id IS NOT NULL) AS likedByMe
  FROM posts p
  JOIN users u ON u.id = p.user_id AND u.status = 'active'
  LEFT JOIN employee_profiles ep ON ep.user_id = u.id
  LEFT JOIN post_likes likes ON likes.post_id = p.id
  LEFT JOIN comments ON comments.post_id = p.id
  LEFT JOIN post_likes viewer_like ON viewer_like.post_id = p.id AND viewer_like.user_id = ?`;

async function postExists(postId) {
  const [rows] = await pool.execute(
    `SELECT p.id
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.id = ? AND u.status = 'active' LIMIT 1`,
    [postId],
  );
  return rows.length > 0;
}

async function getPost(postId, viewerId) {
  const [rows] = await pool.execute(
    `${postFields}
     WHERE p.id = ?
     GROUP BY p.id, p.user_id, p.body, p.created_at, p.updated_at, ep.full_name
     LIMIT 1`,
    [viewerId, postId],
  );
  return rows[0] || null;
}

async function list(req, res, next) {
  const cursor = req.query.cursor;
  if (cursor !== undefined && !/^[1-9]\d*$/.test(String(cursor))) {
    return res.status(400).json({ message: 'Feed cursor is invalid.' });
  }
  try {
    const cursorClause = cursor === undefined ? '' : 'AND p.id < ?';
    const values = cursor === undefined ? [req.user.id] : [req.user.id, cursor];
    const [posts] = await pool.execute(
      `${postFields}
       WHERE u.status = 'active' ${cursorClause}
       GROUP BY p.id, p.user_id, p.body, p.created_at, p.updated_at, ep.full_name
       ORDER BY p.id DESC
       LIMIT 50`,
      values,
    );
    const nextCursor = posts.length === 50 ? String(posts[posts.length - 1].id) : null;
    return res.json({ posts, nextCursor });
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const [result] = await pool.execute(
      'INSERT INTO posts (user_id, body) VALUES (?, ?)',
      [req.user.id, req.body.body.trim()],
    );
    const post = await getPost(result.insertId, req.user.id);
    return res.status(201).json({ post });
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT user_id FROM posts WHERE id = ? LIMIT 1', [req.params.postId]);
    if (!rows.length) return res.status(404).json({ message: 'Post was not found.' });
    if (String(rows[0].user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only edit your own posts.' });
    }
    await pool.execute('UPDATE posts SET body = ? WHERE id = ?', [req.body.body.trim(), req.params.postId]);
    const post = await getPost(req.params.postId, req.user.id);
    return res.json({ post });
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT user_id FROM posts WHERE id = ? LIMIT 1', [req.params.postId]);
    if (!rows.length) return res.status(404).json({ message: 'Post was not found.' });
    if (String(rows[0].user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only delete your own posts.' });
    }
    await pool.execute('DELETE FROM posts WHERE id = ?', [req.params.postId]);
    return res.json({ message: 'Post deleted.' });
  } catch (error) {
    return next(error);
  }
}

async function like(req, res, next) {
  try {
    if (!await postExists(req.params.postId)) {
      return res.status(404).json({ message: 'Post was not found.' });
    }
    await pool.execute(
      'INSERT IGNORE INTO post_likes (post_id, user_id) VALUES (?, ?)',
      [req.params.postId, req.user.id],
    );
    return res.json({ post: await getPost(req.params.postId, req.user.id) });
  } catch (error) {
    return next(error);
  }
}

async function unlike(req, res, next) {
  try {
    if (!await postExists(req.params.postId)) {
      return res.status(404).json({ message: 'Post was not found.' });
    }
    await pool.execute('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', [req.params.postId, req.user.id]);
    return res.json({ post: await getPost(req.params.postId, req.user.id) });
  } catch (error) {
    return next(error);
  }
}

async function listComments(req, res, next) {
  try {
    if (!await postExists(req.params.postId)) {
      return res.status(404).json({ message: 'Post was not found.' });
    }
    const [comments] = await pool.execute(
      `SELECT c.id, c.post_id AS postId, c.parent_id AS parentId, c.body,
              c.created_at AS createdAt, u.id AS authorId,
              COALESCE(ep.full_name, 'IntraSocial member') AS authorName
       FROM comments c
       JOIN users u ON u.id = c.user_id AND u.status = 'active'
       LEFT JOIN employee_profiles ep ON ep.user_id = u.id
       WHERE c.post_id = ?
       ORDER BY c.created_at, c.id
       LIMIT 200`,
      [req.params.postId],
    );
    return res.json({ comments });
  } catch (error) {
    return next(error);
  }
}

async function createComment(req, res, next) {
  try {
    if (!await postExists(req.params.postId)) {
      return res.status(404).json({ message: 'Post was not found.' });
    }
    if (req.body.parentId) {
      const [parents] = await pool.execute(
        'SELECT id FROM comments WHERE id = ? AND post_id = ? LIMIT 1',
        [req.body.parentId, req.params.postId],
      );
      if (!parents.length) return res.status(400).json({ message: 'Reply target does not belong to this post.' });
    }
    const [result] = await pool.execute(
      'INSERT INTO comments (post_id, user_id, parent_id, body) VALUES (?, ?, ?, ?)',
      [req.params.postId, req.user.id, req.body.parentId || null, req.body.body.trim()],
    );
    const [comments] = await pool.execute(
      `SELECT c.id, c.post_id AS postId, c.parent_id AS parentId, c.body,
              c.created_at AS createdAt, u.id AS authorId,
              COALESCE(ep.full_name, 'IntraSocial member') AS authorName
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN employee_profiles ep ON ep.user_id = u.id
       WHERE c.id = ? LIMIT 1`,
      [result.insertId],
    );
    return res.status(201).json({
      comment: comments[0],
      post: await getPost(req.params.postId, req.user.id),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { list, create, update, remove, like, unlike, listComments, createComment };
