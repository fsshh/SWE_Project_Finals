require('dotenv').config({ path: '.env.local' });

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { Pool } = require('pg');

const app = express();
const port = Number(process.env.PORT || 3000);
const sessions = new Map();
const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
});

app.use(express.json({ limit: '12mb' }));
app.use(express.static(__dirname));

function setSession(res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, userId);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `quiz_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`);
}

function clearSession(req, res) {
    const token = (req.headers.cookie || '').split(';').map((part) => part.trim())
        .find((part) => part.startsWith('quiz_session='))?.slice('quiz_session='.length);
    if (token) sessions.delete(token);
    res.setHeader('Set-Cookie', 'quiz_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function requireSession(req, res, next) {
    const token = (req.headers.cookie || '').split(';').map((part) => part.trim())
        .find((part) => part.startsWith('quiz_session='))?.slice('quiz_session='.length);
    const userId = token && sessions.get(token);
    if (!userId) return res.status(401).json({ error: 'Please log in to continue.' });
    req.userId = userId;
    next();
}

function hashPassword(password) {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16).toString('hex');
        crypto.scrypt(password, salt, 64, (error, derivedKey) => {
            if (error) return reject(error);
            resolve(`${salt}:${derivedKey.toString('hex')}`);
        });
    });
}

function verifyPassword(password, storedHash) {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    return new Promise((resolve, reject) => {
        crypto.scrypt(password, salt, 64, (error, derivedKey) => {
            if (error) return reject(error);
            const expected = Buffer.from(keyHex, 'hex');
            resolve(expected.length === derivedKey.length && crypto.timingSafeEqual(expected, derivedKey));
        });
    });
}

app.post('/api/register', async (req, res) => {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');

    if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

    try {
        const passwordHash = await hashPassword(password);
        await pool.query(
            'INSERT INTO users (first_name, last_name, username, password_hash) VALUES ($1, $2, $3, $4)',
            [firstName, lastName, username, passwordHash]
        );
        const userResult = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
        setSession(res, userResult.rows[0].id);
        res.status(201).json({ ok: true });
    } catch (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'That username is already registered.' });
        console.error('Registration failed:', error.message);
        res.status(500).json({ error: 'Unable to register right now.' });
    }
});

app.post('/api/login', async (req, res) => {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });

    try {
        const result = await pool.query(
            'SELECT id, password_hash FROM users WHERE username = $1',
            [username]
        );
        const user = result.rows[0];
        if (!user || !(await verifyPassword(password, user.password_hash))) {
            return res.status(401).json({ error: 'Incorrect username or password.' });
        }
        setSession(res, user.id);
        res.json({ ok: true });
    } catch (error) {
        console.error('Login failed:', error.message);
        res.status(500).json({ error: 'Unable to log in right now.' });
    }
});

app.post('/api/logout', requireSession, (req, res) => {
    clearSession(req, res);
    res.json({ ok: true });
});

app.get('/api/me', requireSession, async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, first_name, last_name, username FROM users WHERE id = $1',
            [req.userId]
        );
        if (!result.rows[0]) return res.status(401).json({ error: 'Account not found.' });
        res.json({ user: result.rows[0] });
    } catch (error) {
        console.error('Profile lookup failed:', error.message);
        res.status(500).json({ error: 'Unable to load profile.' });
    }
});

app.get('/api/quiz-folders', requireSession, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT f.id, f.name, f.is_public, f.created_at,
                    COALESCE(json_agg(json_build_object('id', q.id, 'name', q.name, 'created_at', q.created_at))
                        FILTER (WHERE q.id IS NOT NULL), '[]') AS files
             FROM quiz_folders f
             LEFT JOIN quiz_files q ON q.folder_id = f.id
             WHERE f.user_id = $1
             GROUP BY f.id
             ORDER BY f.created_at, f.id`,
            [req.userId]
        );
        res.json({ folders: result.rows });
    } catch (error) {
        console.error('Quiz folder lookup failed:', error.message);
        res.status(500).json({ error: 'Unable to load quiz folders.' });
    }
});

app.post('/api/quiz-folders', requireSession, async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Enter a folder name.' });
    if (name.length > 40) return res.status(400).json({ error: 'Folder names must be 40 characters or fewer.' });
    const isPublic = req.body.isPublic === true;
    try {
        const result = await pool.query(
            'INSERT INTO quiz_folders (user_id, name, is_public) VALUES ($1, $2, $3) RETURNING id, name, is_public, created_at',
            [req.userId, name, isPublic]
        );
        res.status(201).json({ folder: { ...result.rows[0], files: [] } });
    } catch (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'A folder with that name already exists.' });
        console.error('Quiz folder creation failed:', error.message);
        res.status(500).json({ error: 'Unable to create quiz folder.' });
    }
});

app.patch('/api/quiz-folders/:folderId', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.folderId)) return res.status(400).json({ error: 'Invalid folder.' });
    if (typeof req.body.isPublic !== 'boolean') return res.status(400).json({ error: 'Choose public or private visibility.' });
    try {
        const result = await pool.query(
            'UPDATE quiz_folders SET is_public = $3 WHERE id = $1 AND user_id = $2 RETURNING id, name, is_public, created_at',
            [req.params.folderId, req.userId, req.body.isPublic]
        );
        if (!result.rows[0]) return res.status(404).json({ error: 'Folder not found.' });
        res.json({ folder: result.rows[0] });
    } catch (error) {
        console.error('Quiz folder visibility update failed:', error.message);
        res.status(500).json({ error: 'Unable to update folder visibility.' });
    }
});

app.delete('/api/quiz-folders/:folderId', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.folderId)) return res.status(400).json({ error: 'Invalid folder.' });
    try {
        const result = await pool.query(
            'DELETE FROM quiz_folders WHERE id = $1 AND user_id = $2 RETURNING id',
            [req.params.folderId, req.userId]
        );
        if (!result.rows[0]) return res.status(404).json({ error: 'Folder not found.' });
        res.json({ ok: true });
    } catch (error) {
        console.error('Quiz folder deletion failed:', error.message);
        res.status(500).json({ error: 'Unable to delete quiz folder.' });
    }
});

app.get('/api/public-folders', requireSession, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT f.id, f.name, f.created_at, u.id AS user_id,
                    u.first_name, u.last_name, u.username,
                    COUNT(q.id)::int AS file_count
             FROM quiz_folders f
             JOIN users u ON u.id = f.user_id
             LEFT JOIN quiz_files q ON q.folder_id = f.id
             WHERE f.is_public = TRUE
             GROUP BY f.id, u.id
             ORDER BY f.created_at DESC, f.id DESC`,
        );
        res.json({ folders: result.rows });
    } catch (error) {
        console.error('Public folder lookup failed:', error.message);
        res.status(500).json({ error: 'Unable to load public folders.' });
    }
});

app.post('/api/quiz-folders/:folderId/files', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.folderId)) return res.status(400).json({ error: 'Invalid folder.' });
    const name = String(req.body.name || '').trim();
    const encodedContent = String(req.body.content || '');
    if (!name || name.length > 255) return res.status(400).json({ error: 'Choose a file with a valid name.' });
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encodedContent)) {
        return res.status(400).json({ error: 'Invalid file data.' });
    }
    const content = Buffer.from(encodedContent, 'base64');
    if (content.length > 8 * 1024 * 1024) return res.status(413).json({ error: 'Files must be 8 MB or smaller.' });
    try {
        const result = await pool.query(
            `INSERT INTO quiz_files (folder_id, name, content)
             SELECT id, $3, $4 FROM quiz_folders WHERE id = $1 AND user_id = $2
             RETURNING id, name, created_at`,
            [req.params.folderId, req.userId, name, content]
        );
        if (!result.rows[0]) return res.status(404).json({ error: 'Folder not found.' });
        res.status(201).json({ file: result.rows[0] });
    } catch (error) {
        console.error('Quiz file save failed:', error.message);
        res.status(500).json({ error: 'Unable to save file to folder.' });
    }
});

app.get('/api/quiz-files/:fileId', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.fileId)) return res.status(400).json({ error: 'Invalid file.' });
    try {
        const result = await pool.query(
            `SELECT q.name, q.content FROM quiz_files q
             JOIN quiz_folders f ON f.id = q.folder_id
             WHERE q.id = $1 AND (f.user_id = $2 OR f.is_public = TRUE)`,
            [req.params.fileId, req.userId]
        );
        if (!result.rows[0]) return res.status(404).json({ error: 'File not found.' });
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(result.rows[0].name)}`);
        res.send(result.rows[0].content);
    } catch (error) {
        console.error('Quiz file lookup failed:', error.message);
        res.status(500).json({ error: 'Unable to load file.' });
    }
});

app.get('/api/users', requireSession, async (req, res) => {
    const query = String(req.query.query || '').trim();
    if (query.length < 2) return res.status(400).json({ error: 'Enter at least 2 characters to search.' });
    try {
        const result = await pool.query(
            `SELECT id, first_name, last_name, username
             FROM users
             WHERE id <> $1 AND username ILIKE $2
               AND NOT EXISTS (
                   SELECT 1 FROM friendships f
                   WHERE f.user_id = LEAST($1::bigint, users.id)
                     AND f.friend_id = GREATEST($1::bigint, users.id)
                     AND f.status IN ('pending', 'accepted')
               )
             ORDER BY username
             LIMIT 10`,
            [req.userId, `%${query}%`]
        );
        res.json({ users: result.rows });
    } catch (error) {
        console.error('User search failed:', error.message);
        res.status(500).json({ error: 'Unable to search users.' });
    }
});

app.get('/api/friends', requireSession, async (req, res) => {
    try {
        const friendsResult = await pool.query(
            `SELECT u.id, u.first_name, u.last_name, u.username
             FROM friendships f
             JOIN users u ON u.id = CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END
             WHERE f.user_id = $1 OR f.friend_id = $1
               AND f.status = 'accepted'
             ORDER BY u.username`,
            [req.userId]
        );
        const incomingResult = await pool.query(
            `SELECT u.id, u.first_name, u.last_name, u.username, f.created_at
             FROM friendships f
             JOIN users u ON u.id = f.requester_id
             WHERE f.status = 'pending' AND f.requester_id <> $1
               AND (f.user_id = $1 OR f.friend_id = $1)
             ORDER BY f.created_at DESC`,
            [req.userId]
        );
        const outgoingResult = await pool.query(
            `SELECT u.id, u.first_name, u.last_name, u.username, f.created_at
             FROM friendships f
             JOIN users u ON u.id = CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END
             WHERE f.status = 'pending' AND f.requester_id = $1
               AND (f.user_id = $1 OR f.friend_id = $1)
             ORDER BY f.created_at DESC`,
            [req.userId]
        );
        res.json({
            friends: friendsResult.rows,
            incoming: incomingResult.rows,
            outgoing: outgoingResult.rows
        });
    } catch (error) {
        console.error('Friends lookup failed:', error.message);
        res.status(500).json({ error: 'Unable to load friends.' });
    }
});

app.post('/api/friends', requireSession, async (req, res) => {
    const username = String(req.body.username || '').trim();
    if (!username) return res.status(400).json({ error: 'Enter a username.' });
    try {
        const target = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
        if (!target.rows[0]) return res.status(404).json({ error: 'No account found with that username.' });
        const friendId = target.rows[0].id;
        if (String(friendId) === String(req.userId)) return res.status(400).json({ error: 'You cannot add yourself.' });
        await pool.query(
            `INSERT INTO friendships (user_id, friend_id, requester_id, status)
             VALUES (LEAST($1::bigint, $2::bigint), GREATEST($1::bigint, $2::bigint), $1::bigint, 'pending')
             ON CONFLICT (user_id, friend_id) DO NOTHING`,
            [req.userId, friendId]
        );
        res.status(201).json({ ok: true, pending: true });
    } catch (error) {
        console.error('Adding friend failed:', error.message);
        res.status(500).json({ error: 'Unable to add friend.' });
    }
});

app.patch('/api/friends/:friendId/accept', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.friendId)) return res.status(400).json({ error: 'Invalid friend account.' });
    try {
        const result = await pool.query(
            `UPDATE friendships
             SET status = 'accepted'
             WHERE user_id = LEAST($1::bigint, $2::bigint)
               AND friend_id = GREATEST($1::bigint, $2::bigint)
               AND status = 'pending'
               AND requester_id <> $1::bigint
             RETURNING *`,
            [req.userId, req.params.friendId]
        );
        if (!result.rows[0]) return res.status(404).json({ error: 'No pending friend request found.' });
        res.json({ ok: true });
    } catch (error) {
        console.error('Accepting friend request failed:', error.message);
        res.status(500).json({ error: 'Unable to accept friend request.' });
    }
});

app.delete('/api/friends/:friendId', requireSession, async (req, res) => {
    if (!/^\d+$/.test(req.params.friendId)) return res.status(400).json({ error: 'Invalid friend account.' });
    try {
        await pool.query(
            'DELETE FROM friendships WHERE user_id = LEAST($1::bigint, $2::bigint) AND friend_id = GREATEST($1::bigint, $2::bigint)',
            [req.userId, req.params.friendId]
        );
        res.json({ ok: true });
    } catch (error) {
        console.error('Removing friend failed:', error.message);
        res.status(500).json({ error: 'Unable to remove friend.' });
    }
});

app.get('/api/health', async (_req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ ok: true, database: 'connected' });
    } catch (error) {
        res.status(503).json({ ok: false, database: 'disconnected' });
    }
});

app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'login_register.html')));

async function start() {
    try {
        const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
        await pool.query(schema);
        app.listen(port, () => console.log(`Quiz Community running at http://localhost:${port}`));
    } catch (error) {
        console.error('Could not initialize PostgreSQL. Check that the database in .env.local exists and the credentials are correct.');
        console.error(error.message);
        await pool.end();
        process.exitCode = 1;
    }
}

start();
