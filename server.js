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

app.use(express.json());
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
        const result = await pool.query(
            `SELECT u.id, u.first_name, u.last_name, u.username
             FROM friendships f
             JOIN users u ON u.id = CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END
             WHERE f.user_id = $1 OR f.friend_id = $1
             ORDER BY u.username`,
            [req.userId]
        );
        res.json({ friends: result.rows });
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
            'INSERT INTO friendships (user_id, friend_id) VALUES (LEAST($1::bigint, $2::bigint), GREATEST($1::bigint, $2::bigint)) ON CONFLICT DO NOTHING',
            [req.userId, friendId]
        );
        res.status(201).json({ ok: true });
    } catch (error) {
        console.error('Adding friend failed:', error.message);
        res.status(500).json({ error: 'Unable to add friend.' });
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
