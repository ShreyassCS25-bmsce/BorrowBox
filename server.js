const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const chatbot = require('./chatbot');
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');

const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 3000); 

const admins = new Set(['satvik', 'shreyash', 'shreyansh']);
const sessions = new Map();

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp'
};

function readDB() {
    try {
        const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
        db.users ||= [];
        db.items ||= [];
        db.requests ||= [];
        db.questions ||= [];
        return db;
    } catch {
        return { users: [], items: [], requests: [], questions: [] };
    }
}

function writeDB(db) {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function send(res, status, data, headers = {}) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        ...headers
    });
    res.end(JSON.stringify(data));
}

function getSession(req) {
    const match = (req.headers.cookie || '').match(/(?:^|; )bb_session=([^;]+)/);
    return match ? sessions.get(decodeURIComponent(match[1])) : null;
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';

        req.on('data', chunk => {
            body += chunk;

            if (body.length > 5 * 1024 * 1024) {
                reject(new Error('Request too large'));
                req.destroy();
            }
        });

        req.on('end', () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error('Invalid JSON'));
            }
        });

        req.on('error', reject);
    });
}

function safeUser(u) {
    return u ? {
        id: u.id,
        username: u.username,
        name: u.name || u.username,
        phone: u.phone || '',
        role: u.role
    } : null;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    return {
        salt,
        hash: crypto.scryptSync(password, salt, 64).toString('hex')
    };
}

function passwordMatches(password, u) {
    const got = crypto.scryptSync(password, u.salt, 64);
    const saved = Buffer.from(u.hash, 'hex');

    return saved.length === got.length &&
        crypto.timingSafeEqual(saved, got);
}

function requireUser(req, res) {
    const u = getSession(req);

    if (!u) {
        send(res, 401, { error: 'Please log in first.' });
        return null;
    }

    return u;
}

async function route(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method;

    if (pathname.startsWith('/api/')) {

        // CURRENT USER
        if (method === 'GET' && pathname === '/api/auth/me') {
            return send(res, 200, {
                user: safeUser(getSession(req))
            });
        }

        // LOGIN
        if (method === 'POST' && pathname === '/api/auth/login') {
            let b;

            try {
                b = await readBody(req);
            } catch (e) {
                return send(res, 400, { error: e.message });
            }

            const username = String(b.username || '').trim();
            const phone = String(b.phone || '').replace(/\D/g, '');
            const password = String(b.password || '');

            // Admins sign in with their authorized admin username; all other
            // accounts sign in with their unique 10-digit phone number.
            const lower = username.toLowerCase();
            let user;

            if (b.loginType === 'admin') {
                if (!admins.has(lower)) {
                    return send(res, 404, { error: 'Wrong username. This is not an authorized admin account.' });
                }
                if (password !== 'bmsce') {
                    return send(res, 401, {
                        error: 'Wrong password. Please try again.'
                    });
                }

                user = {
                    id: 'admin-' + lower,
                    username: lower,
                    role: 'admin'
                };
            } else {
                if (!/^\d{10}$/.test(phone)) {
                    return send(res, 400, { error: 'Enter your registered 10-digit phone number.' });
                }
                const db = readDB();
                user = db.users.find(x => String(x.phone || '').replace(/\D/g, '') === phone);

                if (!user) {
                    return send(res, 404, {
                        error: 'Wrong phone number. No account is registered with this number.'
                    });
                }

                if (!passwordMatches(password, user)) {
                    return send(res, 401, {
                        error: 'Wrong password. Please try again.'
                    });
                }

                user.lastLoginAt = new Date().toISOString();
                writeDB(db);
            }

            const token = crypto.randomBytes(32).toString('hex');
            sessions.set(token, user);

            return send(res, 200, {
                user: safeUser(user)
            }, {
                'Set-Cookie':
                    `bb_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
            });
        }

        // REGISTER
        if (method === 'POST' && pathname === '/api/auth/register') {
            let b;

            try {
                b = await readBody(req);
            } catch (e) {
                return send(res, 400, { error: e.message });
            }

            const username = String(b.name || b.username || '').trim();
            const phone = String(b.phone || '').trim();
            const password = String(b.password || '');
            const role = String(b.role || 'borrower');

            if (username.length < 3 || username.length > 50) {
                return send(res, 400, { error: 'Name must be 3–50 characters.' });
            }

            const phoneDigits = phone.replace(/\D/g, '');
            if (!/^\d{10}$/.test(phoneDigits)) {
                return send(res, 400, { error: 'Phone number must contain exactly 10 digits.' });
            }

            if (String(b.otp || '') !== '1234' || b.otpVerified !== true) {
                return send(res, 400, { error: 'Please verify the demo OTP 1234 before creating your account.' });
            }

            if (password.length < 6) {
                return send(res, 400, {
                    error: 'Password must be at least 6 characters.'
                });
            }

            if (!['borrower', 'owner'].includes(role)) {
                return send(res, 400, {
                    error: 'Choose Borrower or Item Owner.'
                });
            }

            if (admins.has(username.toLowerCase())) {
                return send(res, 400, {
                    error: 'That username is reserved for an administrator.'
                });
            }

            const db = readDB();

            if (db.users.some(x => String(x.phone || '').replace(/\D/g, '') === phoneDigits)) {
                return send(res, 409, { error: 'This phone number is already registered. Use a different number.' });
            }

            const creds = hashPassword(password);

            const user = {
                id: crypto.randomUUID(),
                username,
                name: username,
                phone: phoneDigits,
                role,
                ...creds,
                createdAt: new Date().toISOString(),
                lastLoginAt: new Date().toISOString()
            };

            db.users.push(user);
            writeDB(db);

            const token = crypto.randomBytes(32).toString('hex');
            sessions.set(token, user);

            return send(res, 201, {
                user: safeUser(user)
            }, {
                'Set-Cookie':
                    `bb_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
            });
        }

        // LOGOUT
        if (method === 'POST' && pathname === '/api/auth/logout') {
            const token = (
                (req.headers.cookie || '').match(/(?:^|; )bb_session=([^;]+)/) || []
            )[1];

            if (token) {
                sessions.delete(decodeURIComponent(token));
            }

            return send(res, 200, { ok: true }, {
                'Set-Cookie':
                    'bb_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
            });
        }

        // ADMIN: DELETE ACCOUNT
        const delUser = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);

        if (method === 'DELETE' && delUser) {
            const u = requireUser(req, res);
            if (!u) return;

            if (u.role !== 'admin') {
                return send(res, 403, { error: 'Admins only.' });
            }

            const db = readDB();
            const idx = db.users.findIndex(x => x.id === delUser[1]);

            if (idx < 0) {
                return send(res, 404, { error: 'Account not found.' });
            }

            const gone = db.users[idx];
            db.users.splice(idx, 1);

            const itemIds = new Set(
                db.items.filter(i => i.ownerId === gone.id).map(i => i.id)
            );

            db.items = db.items.filter(i => i.ownerId !== gone.id);

            db.requests = db.requests.filter(r =>
                r.borrowerId !== gone.id &&
                r.ownerId !== gone.id &&
                !itemIds.has(r.itemId)
            );

            for (const [t, s] of sessions) {
                if (s.id === gone.id) sessions.delete(t);
            }

            writeDB(db);

            return send(res, 200, {
                ok: true,
                deleted: gone.username
            });
        }

        // ADMIN: ACCOUNT LIST
        if (method === 'GET' && pathname === '/api/admin/users') {
            const u = requireUser(req, res);
            if (!u) return;

            if (u.role !== 'admin') {
                return send(res, 403, { error: 'Admins only.' });
            }

            const db = readDB();

            const users = db.users.map(x => ({
                id: x.id,
                username: x.username,
                name: x.name || x.username,
                phone: x.phone || '',
                role: x.role,
                accountType: x.role === 'owner' ? 'provider' : 'borrower',
                createdAt: x.createdAt || null,
                lastLoginAt: x.lastLoginAt || null,
                listings: db.items.filter(i => i.ownerId === x.id).length,
                requests: db.requests.filter(r => r.borrowerId === x.id).length
            }));

            return send(res, 200, {
                users,
                totals: {
                    all: users.length,
                    borrowers: users.filter(x => x.role === 'borrower').length,
                    providers: users.filter(x => x.role === 'owner').length
                }
            });
        }

        // PROVIDER NOTIFICATIONS
        if (method === 'GET' && pathname === '/api/notifications') {
            const u = requireUser(req, res);
            if (!u) return;

            if (!['owner', 'admin'].includes(u.role)) {
                return send(res, 200, {
                    notifications: [],
                    unread: 0
                });
            }

            const db = readDB();

            const owns = r => {
                const item = db.items.find(i => i.id === r.itemId);
                return (r.ownerId || (item && item.ownerId)) === u.id;
            };

            const list = db.requests
                .filter(owns)
                .map(r => ({
                    id: r.id,
                    itemId: r.itemId,
                    itemTitle: r.itemTitle,
                    borrowerName: r.borrowerName,
                    borrowerPhone: r.borrowerPhone || (db.users.find(x => x.id === r.borrowerId)?.phone || ''),
                    borrowFrom: r.borrowFrom || '',
                    borrowTo: r.borrowTo || '',
                    message: r.message || '',
                    createdAt: r.createdAt,
                    read: !!r.read,
                    status: r.status || 'pending',
                    processedAt: r.processedAt || ''
                }))
                .sort((a, b) =>
                    (b.createdAt || '').localeCompare(a.createdAt || '')
                );

            return send(res, 200, {
                notifications: list,
                unread: list.filter(n => !n.read).length
            });
        }

        // MARK PROVIDER NOTIFICATIONS AS READ
        if (method === 'POST' && pathname === '/api/notifications/read') {
            const u = requireUser(req, res);
            if (!u) return;

            if (!['owner', 'admin'].includes(u.role)) {
                return send(res, 403, {
                    error: 'Only providers and admins can mark notifications as read.'
                });
            }

            const db = readDB();

            db.requests.forEach(r => {
                const item = db.items.find(i => i.id === r.itemId);
                const ownerId = r.ownerId || (item && item.ownerId);

                if (ownerId === u.id) {
                    r.read = true;
                }
            });

            writeDB(db);

            return send(res, 200, { ok: true });
        }

        // ITEMS LIST
        if (method === 'GET' && pathname === '/api/items') {
            const db = readDB();
            const u = getSession(req);
            const view = url.searchParams.get('view');

            const items = db.items.filter(i =>
                view === 'cards' ? i.kind === 'card' : i.kind !== 'card'
            );

            return send(res, 200, {
                items: items.map(i => ({
                    ...i,
                    isBorrowed: i.kind !== 'card' && db.requests.some(r => r.itemId === i.id && r.status === 'accepted' && (!r.borrowTo || new Date(r.borrowTo) > new Date())),
                    borrowedUntil: (() => { const r = db.requests.find(r => r.itemId === i.id && r.status === 'accepted' && r.borrowTo && new Date(r.borrowTo) > new Date()); return r ? r.borrowTo : ''; })(),
                    canDelete: !!u &&
                        (u.role === 'admin' ||
                        (u.role === 'owner' && i.ownerId === u.id))
                }))
            });
        }

        // CREATE ITEM
        if (method === 'POST' && pathname === '/api/items') {
            const u = requireUser(req, res);
            if (!u) return;

            if (!['owner', 'admin'].includes(u.role)) {
                return send(res, 403, {
                    error: 'Only item owners and admins can upload listings.'
                });
            }

            let b;

            try {
                b = await readBody(req);
            } catch (e) {
                return send(res, 400, { error: e.message });
            }

            const kind = b.kind === 'card' ? 'card' : 'item';
            const title = String(b.title || '').trim();

            if (title.length < 3) {
                return send(res, 400, { error: 'Enter an item title.' });
            }

            const image = String(b.image || '');

            if (kind === 'item' && !image) {
                return send(res, 400, {
                    error: 'Please upload an image for this item.'
                });
            }

            if (image.startsWith('data:') && image.length > 4 * 1024 * 1024) {
                return send(res, 413, {
                    error: 'Image is too large. Please use an image under 3 MB.'
                });
            }

            if (image && !/^data:image\/(png|jpeg|jpg|webp);base64,|^https:\/\//i.test(image)) {
                return send(res, 400, {
                    error: 'Use a JPG, PNG or WEBP image.'
                });
            }

            if (kind === 'card' && (!b.bank || !b.discount || !b.offerDetails)) {
                return send(res, 400, {
                    error: 'Enter the issuer, discount and offer details.'
                });
            }

            let availableFrom = '';
            let availableUntil = '';

            if (kind === 'item') {
                const f = b.availableFrom ? new Date(b.availableFrom) : null;
                const t = b.availableUntil ? new Date(b.availableUntil) : null;

                if ((f && isNaN(f)) || (t && isNaN(t))) {
                    return send(res, 400, {
                        error: 'Invalid availability date.'
                    });
                }

                if (t && t <= new Date()) {
                    return send(res, 400, {
                        error: 'The availability end time must be in the future.'
                    });
                }

                if (f && t && t <= f) {
                    return send(res, 400, {
                        error: 'Availability end must be after the start.'
                    });
                }

                availableFrom = f ? f.toISOString() : '';
                availableUntil = t ? t.toISOString() : '';
            }

            const item = {
                id: crypto.randomUUID(),
                title,
                category: kind === 'card' ? 'Card Offer' : String(b.category || 'Other'),
                description: String(b.description || b.offerDetails || ''),
                price: kind === 'card' ? 0 : Number(b.price || 0),
                location: String(b.location || 'Not specified'),
                image,
                kind,
                availableFrom,
                availableUntil,
                ownerId: u.id,
                ownerName: u.name || u.username,
                createdAt: new Date().toISOString()
            };

            if (kind === 'card') {
                Object.assign(item, {
                    bank: String(b.bank),
                    discount: String(b.discount),
                    offerDetails: String(b.offerDetails),
                    validUntil: String(b.validUntil || '')
                });
            }

            const db = readDB();
            db.items.unshift(item);
            writeDB(db);

            return send(res, 201, {
                item: { ...item, canDelete: true }
            });
        }

        // DELETE ITEM
        const del = pathname.match(/^\/api\/items\/([^/]+)$/);

        if (method === 'DELETE' && del) {
            const u = requireUser(req, res);
            if (!u) return;

            const db = readDB();
            const idx = db.items.findIndex(i => i.id === del[1]);

            if (idx < 0) {
                return send(res, 404, { error: 'Listing not found.' });
            }

            const item = db.items[idx];

            if (!(u.role === 'admin' ||
                (u.role === 'owner' && item.ownerId === u.id))) {
                return send(res, 403, {
                    error: 'You can delete only your own listings. Admins can delete any listing.'
                });
            }

            db.items.splice(idx, 1);
            writeDB(db);

            return send(res, 200, { ok: true });
        }

        // PRODUCT-SPECIFIC QUESTIONS / SUGGESTIONS
        if (method === 'POST' && pathname === '/api/item-questions') {
            const u = requireUser(req, res);
            if (!u) return;
            let b;
            try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
            const db = readDB();
            const item = db.items.find(x => x.id === b.itemId && x.kind !== 'card');
            if (!item) return send(res, 404, { error: 'Borrowable item not found.' });
            if (item.ownerId === u.id) return send(res, 400, { error: 'You cannot ask a question about your own listing.' });
            const message = String(b.message || '').trim().slice(0, 1000);
            if (message.length < 5) return send(res, 400, { error: 'Please enter at least 5 characters.' });
            const question = { id: crypto.randomUUID(), itemId: item.id, itemTitle: item.title,
                ownerId: item.ownerId, borrowerId: u.id, borrowerName: u.name || u.username,
                borrowerPhone: u.phone || '', message, createdAt: new Date().toISOString(), read: false };
            db.questions.push(question); writeDB(db);
            return send(res, 201, { ok: true, message: 'Your question/suggestion was sent to the provider.' });
        }

        if (method === 'GET' && pathname === '/api/item-questions') {
            const u = requireUser(req, res);
            if (!u) return;
            const db = readDB();
            const incoming = ['owner','admin'].includes(u.role);
            const questions = db.questions.filter(q => incoming ? (u.role === 'admin' || q.ownerId === u.id) : q.borrowerId === u.id)
                .map(q => ({ id:q.id, itemId:q.itemId, itemTitle:q.itemTitle, borrowerName:q.borrowerName,
                    message:q.message, createdAt:q.createdAt, read:!!q.read }))
                .sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
            if (incoming) db.questions.forEach(q => { if (q.ownerId === u.id) q.read = true; });
            if (incoming) writeDB(db);
            return send(res, 200, { questions, incoming });
        }

        // CREATE BORROW REQUEST
        if (method === 'POST' && pathname === '/api/requests') {
            const u = requireUser(req, res);
            if (!u) return;

            let b;

            try {
                b = await readBody(req);
            } catch (e) {
                return send(res, 400, { error: e.message });
            }

            const db = readDB();
            const item = db.items.find(i => i.id === b.itemId);

            if (!item) {
                return send(res, 404, { error: 'Listing not found.' });
            }

            if (item.kind === 'card') {
                return send(res, 400, {
                    error: 'Card offers cannot be borrowed through BorrowBox. Verify terms directly with the issuer; never share card credentials.'
                });
            }

            if (db.requests.some(r => r.itemId === item.id && r.status === 'accepted' && (!r.borrowTo || new Date(r.borrowTo) > new Date()))) {
                return send(res, 409, { error: 'This item has already been borrowed and is currently unavailable.' });
            }

            if (item.ownerId === u.id) {
                return send(res, 400, {
                    error: 'You cannot request your own listing.'
                });
            }

            const hasWindow = !!(item.availableFrom || item.availableUntil);

            let borrowFrom = '';
            let borrowTo = '';

            if (b.borrowFrom || b.borrowTo || hasWindow) {
                const f = new Date(b.borrowFrom);
                const t = new Date(b.borrowTo);

                if (isNaN(f) || isNaN(t)) {
                    return send(res, 400, {
                        error: 'Choose when you want to borrow and return this item.'
                    });
                }

                if (t <= f) {
                    return send(res, 400, {
                        error: 'Return time must be after the pick-up time.'
                    });
                }

                if (f < new Date(Date.now() - 5 * 60000)) {
                    return send(res, 400, {
                        error: 'Pick-up time cannot be in the past.'
                    });
                }

                if (item.availableFrom && f < new Date(item.availableFrom)) {
                    return send(res, 400, {
                        error: 'This item is not available before ' +
                            new Date(item.availableFrom).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata'
                            }) + ' IST.'
                    });
                }

                if (item.availableUntil && t > new Date(item.availableUntil)) {
                    return send(res, 400, {
                        error: 'This item must be returned by ' +
                            new Date(item.availableUntil).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata'
                            }) + ' IST.'
                    });
                }

                borrowFrom = f.toISOString();
                borrowTo = t.toISOString();
            }

            const request = {
                id: crypto.randomUUID(),
                itemId: item.id,
                itemTitle: item.title,
                ownerId: item.ownerId,
                borrowerId: u.id,
                borrowerName: u.name || u.username,
                borrowerPhone: u.phone || '',
                borrowFrom,
                borrowTo,
                read: false,
                status: 'pending',
                message: String(b.message || ''),
                createdAt: new Date().toISOString()
            };

            db.requests.push(request);
            writeDB(db);

            return send(res, 201, {
                ok: true,
                message: 'Borrow request submitted.'
            });
        }

        // ACCEPT OR REJECT BORROW REQUEST
        const requestStatusRoute = pathname.match(
            /^\/api\/requests\/([^/]+)\/status$/
        );

        if (method === 'POST' && requestStatusRoute) {
            const u = requireUser(req, res);
            if (!u) return;

            if (!['owner', 'admin'].includes(u.role)) {
                return send(res, 403, {
                    error: 'Only providers and admins can manage requests.'
                });
            }

            let b;

            try {
                b = await readBody(req);
            } catch (e) {
                return send(res, 400, { error: e.message });
            }

            if (!['accepted', 'rejected'].includes(b.status)) {
                return send(res, 400, {
                    error: 'Invalid request status.'
                });
            }

            const db = readDB();

            const request = db.requests.find(
                r => r.id === requestStatusRoute[1]
            );

            if (!request) {
                return send(res, 404, {
                    error: 'Borrow request not found.'
                });
            }

            const item = db.items.find(i => i.id === request.itemId);
            const ownerId = request.ownerId || (item && item.ownerId);

            if (u.role !== 'admin' && ownerId !== u.id) {
                return send(res, 403, {
                    error: 'You cannot manage this request.'
                });
            }

            if (b.status === 'accepted' && db.requests.some(r => r.itemId === request.itemId && r.id !== request.id && r.status === 'accepted' && (!r.borrowTo || new Date(r.borrowTo) > new Date()))) {
                return send(res, 409, { error: 'This item is already marked as borrowed by another accepted request.' });
            }

            if ((request.status || 'pending') !== 'pending') {
                return send(res, 400, {
                    error: 'This request has already been processed.'
                });
            }

            request.status = b.status;
            request.processedAt = new Date().toISOString();
            request.read = true;

            writeDB(db);

            return send(res, 200, {
                ok: true,
                message: b.status === 'accepted'
                    ? 'Borrow request accepted.'
                    : 'Borrow request rejected.',
                status: request.status
            });
        }

        // BORROWER: VIEW OWN REQUEST STATUSES
        if (method === 'GET' && pathname === '/api/my-requests') {
            const u = requireUser(req, res);
            if (!u) return;

            const db = readDB();

            const requests = db.requests
                .filter(r => r.borrowerId === u.id)
                .map(r => ({
                    id: r.id,
                    itemId: r.itemId,
                    itemTitle: r.itemTitle,
                    borrowerName: r.borrowerName,
                    borrowerPhone: r.borrowerPhone || (db.users.find(x => x.id === r.borrowerId)?.phone || ''),
                    borrowFrom: r.borrowFrom || '',
                    borrowTo: r.borrowTo || '',
                    status: r.status || 'pending',
                    providerName: (r.status || 'pending') === 'accepted' ? (db.users.find(x => x.id === (r.ownerId || db.items.find(i => i.id === r.itemId)?.ownerId))?.name || db.users.find(x => x.id === (r.ownerId || db.items.find(i => i.id === r.itemId)?.ownerId))?.username || '') : '',
                    providerPhone: (r.status || 'pending') === 'accepted' ? (db.users.find(x => x.id === (r.ownerId || db.items.find(i => i.id === r.itemId)?.ownerId))?.phone || '') : '',
                    createdAt: r.createdAt,
                    processedAt: r.processedAt || ''
                }))
                .sort((a, b) =>
                    (b.createdAt || '').localeCompare(a.createdAt || '')
                );

            return send(res, 200, { requests });
        }

        // BORROWBOT (AI assistant) — see chatbot.js
        if (pathname === '/api/chat' || pathname.startsWith('/api/chat/')) {
            return chatbot.handle(req, res, pathname, method, { readDB, send, readBody, getSession });
        }

        return send(res, 404, { error: 'API route not found.' });
    }

    // SERVE WEBSITE FILES
    const file = pathname === '/' ? '/index.html' : pathname;
    const resolved = path.resolve(PUBLIC, '.' + file);

    if (!resolved.startsWith(PUBLIC + path.sep) &&
        resolved !== path.join(PUBLIC, 'index.html')) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    fs.readFile(resolved, (err, content) => {
        if (err) {
            res.writeHead(404, {
                'Content-Type': 'text/plain'
            });

            return res.end('File not found: ' + pathname);
        }

        const contentType =
            mime[path.extname(resolved).toLowerCase()] ||
            'application/octet-stream';

        res.writeHead(200, {
            'Content-Type': contentType
        });

        res.end(content);
    });
}

http.createServer((req, res) => {
    route(req, res).catch(e => {
        console.error(e);

        if (!res.headersSent) {
            send(res, 500, {
                error: 'Server error. Please try again.'
            });
        }
    });
}).listen(PORT, () => {
    console.log(`BorrowBox running at http://localhost:${PORT}`);
});