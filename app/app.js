// Import express.js
const path = require('path');
const express = require('express');
const session = require('express-session');
const MySqlSessionStore = require('./services/sessionStore');
const { User } = require('./models/user');
const { TravelAgent } = require('./models/travelAgent');
const { Traveller } = require('./models/traveller');
const { TourPlan } = require('./models/tourPlan');
const { TourDay } = require('./models/tourDay');
const { Activity } = require('./models/activity');
const { FlightEstimate } = require('./models/flightEstimate');
const { TripCost } = require('./models/tripCost');
const { TravelVideo } = require('./models/travelVideo');
const { TravellerFeedback } = require('./models/travellerFeedback');
const { PlanConfirmation } = require('./models/planConfirmation');
const { OfferComment } = require('./models/offerComment');
require('dotenv').config();

// Create express app
var app = express();

// Forward rejected async route handlers to the Express error handler.
function handleRouteErrors(handler) {
    return function(req, res, next) {
        try {
            Promise.resolve(handler(req, res, next)).catch(next);
        } catch (error) {
            next(error);
        }
    };
}

['get', 'post'].forEach(function(method) {
    const registerRoute = app[method].bind(app);
    app[method] = function(routePath) {
        const handlers = Array.from(arguments).slice(1).map(function(handler) {
            return typeof handler === 'function' ? handleRouteErrors(handler) : handler;
        });
        return registerRoute.apply(null, [routePath].concat(handlers));
    };
});

// Parse form submissions before handling registration and sign-in requests.
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Configure Pug views and static files
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, '..', 'static')));

// A local fallback keeps development simple; production must supply its own secret.
const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production'
    ? ''
    : 'travelmate-local-session-secret-change-before-deployment');

if (!sessionSecret) {
    throw new Error('SESSION_SECRET must be configured in production.');
}

app.use(session({
    name: 'travelmate.sid',
    secret: sessionSecret,
    store: new MySqlSessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 24 * 60 * 60 * 1000
    }
}));

// Make the current session available to shared Pug templates such as the navbar.
app.use(function(req, res, next) {
    res.locals.uid = req.session.uid || null;
    res.locals.userRole = req.session.role || null;
    res.locals.loggedIn = Boolean(req.session.loggedIn);
    next();
});

// Get the functions in the db.js file to use
const db = require('./services/db');
const travelAgentModel = new TravelAgent();
const travellerModel = new Traveller();
const tourPlanModel = new TourPlan();
const tourDayModel = new TourDay();
const activityModel = new Activity();
const flightEstimateModel = new FlightEstimate();
const tripCostModel = new TripCost();
const travelVideoModel = new TravelVideo();
const travellerFeedbackModel = new TravellerFeedback();
const planConfirmationModel = new PlanConfirmation();
const offerCommentModel = new OfferComment();

// Shared validation and formatting helpers for dashboard and trip data.
const planStatuses = ['Draft', 'Shared', 'Approved'];
const supportedCurrencies = new Set(['GBP', 'EUR', 'USD', 'INR']);
const sortOptions = {
    recent: 'p.updated_at DESC, p.plan_id DESC',
    start_soon: 'p.start_date ASC, p.plan_id DESC',
    cost_low: 'p.estimated_total ASC, p.plan_id DESC',
    cost_high: 'p.estimated_total DESC, p.plan_id DESC'
};

function cleanText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

// Accept common UK national and +44 formats, then store phone numbers in E.164 form.
function normalizeUkPhone(value) {
    if (typeof value !== 'string') return null;
    const input = value.trim();
    if (!input) return '';
    if (!/^[+0-9().\s-]+$/.test(input)) return null;

    let compact = input.replace(/[().\s-]/g, '');
    if (compact.startsWith('0044')) compact = `+${compact.slice(2)}`;

    let nationalNumber;
    if (compact.startsWith('+44')) {
        nationalNumber = compact.slice(3);
        // Accept the commonly typed international form +44 (0)... as well.
        if (nationalNumber.startsWith('0')) nationalNumber = nationalNumber.slice(1);
    } else if (compact.startsWith('0')) {
        nationalNumber = compact.slice(1);
    } else {
        return null;
    }

    const isGeographicOr03 = /^[123]\d{9}$/.test(nationalNumber);
    const isMobile = /^7[1-57-9]\d{8}$/.test(nationalNumber);
    return isGeographicOr03 || isMobile ? `+44${nationalNumber}` : null;
}

function cleanDate(value) {
    const date = cleanText(value, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const parsed = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

function dateInput(value) {
    if (!value) return '';
    if (value instanceof Date) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    return String(value).slice(0, 10);
}

function cleanBudget(value) {
    if (typeof value !== 'string' || value.trim() === '') return '';
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 && amount <= 1000000 ? amount.toFixed(2) : '';
}

function cleanId(value) {
    const id = cleanText(value, 12);
    return /^[1-9]\d*$/.test(id) ? id : '';
}

function displayMoney(amount, currency) {
    return new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency: currency || 'GBP'
    }).format(Number(amount || 0));
}

function cleanCurrency(value) {
    return cleanText(value, 3).toUpperCase();
}

function safeHttpsUrl(value) {
    if (!value) return null;
    try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' ? parsed.href : null;
    } catch (error) {
        return null;
    }
}

function requireRole(role) {
    return function(req, res, next) {
        if (!req.session.loggedIn) return res.redirect('/login');
        if (req.session.role !== role) return res.status(403).send('You do not have access to this action.');
        next();
    };
}

function requireLogin(req, res, next) {
    if (!req.session.loggedIn || !req.session.uid) return res.redirect('/login');
    next();
}

// Each account has one linked profile, which is the owner ID used by trip records.
async function currentProfileId(role, userId) {
    const table = role === 'agent' ? 'travel_agents' : 'travellers';
    const key = role === 'agent' ? 'agent_id' : 'traveller_id';
    const rows = await db.query(`SELECT ${key} FROM ${table} WHERE user_id = ? LIMIT 1`, [userId]);
    return rows.length ? Number(rows[0][key]) : null;
}

async function findPlanForAgent(planId, req) {
    const agentId = await currentProfileId('agent', req.session.uid);
    if (!agentId) return null;
    const plan = await tourPlanModel.findById(planId);
    return plan && Number(plan.agent_id) === agentId ? plan : null;
}

async function findPlanForTraveller(planId, req) {
    const travellerId = await currentProfileId('traveller', req.session.uid);
    if (!travellerId) return null;
    const plan = await tourPlanModel.findById(planId);
    return plan && Number(plan.traveller_id) === travellerId
        && ['Shared', 'Approved'].includes(plan.status) ? plan : null;
}

async function recordPlanRevision(planId, version, changeSummary) {
    await db.query(`INSERT INTO plan_revisions (plan_id, plan_version, change_summary, created_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE change_summary = VALUES(change_summary)`,
    [planId, version, cleanText(changeSummary, 500) || 'Proposal updated']);
}

async function markPlanEdited(planId, changeSummary) {
    // A content change invalidates prior confirmations and returns the proposal to Draft.
    await db.query(`UPDATE tour_plans
        SET status = 'Draft', version = version + 1, updated_at = CURRENT_TIMESTAMP
        WHERE plan_id = ?`, [planId]);
    const rows = await db.query('SELECT version FROM tour_plans WHERE plan_id = ? LIMIT 1', [planId]);
    if (rows.length) await recordPlanRevision(planId, rows[0].version, changeSummary);
    await db.query(`UPDATE plan_confirmations SET status = 'Rejected'
        WHERE plan_id = ? AND status = 'Pending'`, [planId]);
}

async function getShareReadiness(planId) {
    const rows = await db.query(`SELECT
        (SELECT COUNT(*) FROM tour_days WHERE plan_id = ?) AS day_count,
        (SELECT COUNT(*) FROM tour_days d JOIN activities a ON a.day_id = d.day_id WHERE d.plan_id = ?) AS activity_count,
        (SELECT COUNT(*) FROM flight_estimates WHERE plan_id = ?) AS flight_count,
        (SELECT COUNT(*) FROM trip_costs WHERE plan_id = ?) AS cost_count`,
    [planId, planId, planId, planId]);
    const counts = rows[0] || {};
    const checks = [
        { label: 'Add at least one itinerary day', ready: Number(counts.day_count) > 0 },
        { label: 'Add at least one activity', ready: Number(counts.activity_count) > 0 },
        { label: 'Add a proposed flight estimate', ready: Number(counts.flight_count) > 0 },
        { label: 'Add at least one estimated cost', ready: Number(counts.cost_count) > 0 }
    ];
    return { checks: checks, ready: checks.every(function(check) { return check.ready; }) };
}

function formAmount(value) {
    if (typeof value !== 'string' || value.trim() === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 && amount <= 1000000 ? amount.toFixed(2) : null;
}

async function refreshPlanTotal(planId) {
    // Cost rows use the proposal currency, so their amounts can be summed directly.
    await db.query(`
        UPDATE tour_plans
        SET estimated_total = (
            SELECT COALESCE(SUM(c.amount), 0) FROM trip_costs c WHERE c.plan_id = tour_plans.plan_id
        ), updated_at = CURRENT_TIMESTAMP
        WHERE plan_id = ?`, [planId]);
}

// Create a route for root - /
app.get('/', function(req, res) {
    res.render('home');
});

app.get('/about', function(req, res) {
    res.render('about');
});

app.get('/contact', function(req, res) {
    res.render('contact');
});

// Render the sign-in form and its registration success message, if present.
app.get('/login', function(req, res) {
    res.render('login', {
        registered: req.query.registered === '1',
        error: ''
    });
});

// Render the registration form with an optional validation error.
app.get('/register', function(req, res) {
    res.render('register', {
        error: '',
        values: { username: '', email: '', role: '', phone: '' }
    });
});

// Validate a new account and reject duplicate email addresses or usernames.
app.post('/set-password', async function(req, res) {
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = typeof req.body.role === 'string' ? req.body.role : '';
    const phoneInput = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    const phone = normalizeUkPhone(phoneInput);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';
    const values = { username: username, email: email, role: role, phone: phone || phoneInput };
    const showRegistrationError = function(status, error) {
        return res.status(status).render('register', { error: error, values: values });
    };

    if (!username || !email || !password || !confirmPassword) {
        return showRegistrationError(400, 'Complete every field to create your account.');
    }
    if (username.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return showRegistrationError(400, 'Enter a valid name and email address.');
    }
    if (!['traveller', 'agent'].includes(role)) {
        return showRegistrationError(400, 'Choose a valid account type.');
    }
    if (phoneInput && !phone) {
        return showRegistrationError(400, 'Enter a valid UK mobile, landline or 03 number, such as 07700 900123 or +44 7700 900123.');
    }
    if (password.length < 8) {
        return showRegistrationError(400, 'Your password must be at least 8 characters long.');
    }
    if (password !== confirmPassword) {
        return showRegistrationError(400, 'The passwords do not match.');
    }

    try {
        const existingUsers = await db.query(
            'SELECT user_id FROM Users WHERE email = ? OR username = ? LIMIT 1',
            [email, username]
        );
        if (existingUsers.length) {
            return showRegistrationError(409, 'An account with that email or name already exists.');
        }

        const user = new User(email, username, role, phone || null);
        await user.addUser(password);
        if (role === 'agent') {
            await travelAgentModel.create({
                user_id: user.id,
                display_name: username,
                speciality: 'General travel planning'
            });
        } else {
            await travellerModel.create({
                user_id: user.id,
                display_name: username,
                party_size: 1
            });
        }
        return res.redirect('/login?registered=1');
    } catch (error) {
        console.error('Registration failed:', error.message);
        return showRegistrationError(503, 'Account registration is temporarily unavailable.');
    }
});

// Verify the password, then replace the session ID to prevent session fixation.
app.post('/authenticate', async function(req, res) {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
        return res.status(400).render('login', {
            registered: false,
            error: 'Enter your email address and password.'
        });
    }

    try {
        const user = new User(email);
        const userId = await user.getIdFromEmail();
        const authenticated = userId && await user.authenticate(password);
        if (!authenticated) {
            return res.status(401).render('login', {
                registered: false,
                error: 'The email address or password is incorrect.'
            });
        }

        await new Promise(function(resolve, reject) {
            req.session.regenerate(function(error) {
                if (error) return reject(error);
                resolve();
            });
        });
        req.session.uid = userId;
        req.session.loggedIn = true;
        req.session.role = user.role;

        await new Promise(function(resolve, reject) {
            req.session.save(function(error) {
                if (error) return reject(error);
                resolve();
            });
        });
        return res.redirect('/dashboard');
    } catch (error) {
        console.error('Sign-in failed:', error.message);
        return res.status(503).render('login', {
            registered: false,
            error: 'Sign-in is temporarily unavailable.'
        });
    }
});

// Destroy the active session and remove its cookie from the browser.
app.get('/logout', function(req, res) {
    req.session.destroy(function(error) {
        if (error) {
            console.error('Sign-out failed:', error.message);
            return res.status(500).send('Unable to sign out right now.');
        }
        res.clearCookie('travelmate.sid');
        return res.redirect('/login');
    });
});

async function getAccountProfile(userId) {
    const rows = await db.query(`SELECT u.user_id, u.username, u.email, u.role, u.phone,
        a.display_name AS agent_display_name, a.speciality,
        t.display_name AS traveller_display_name, t.party_size
        FROM Users u
        LEFT JOIN travel_agents a ON a.user_id = u.user_id
        LEFT JOIN travellers t ON t.user_id = u.user_id
        WHERE u.user_id = ? LIMIT 1`, [userId]);
    return rows[0] || null;
}

function renderProfile(res, profile, options) {
    res.render('profile', Object.assign({
        profile: profile,
        error: '',
        passwordError: '',
        saved: false,
        passwordChanged: false
    }, options || {}));
}

app.get('/profile', requireLogin, async function(req, res) {
    const profile = await getAccountProfile(req.session.uid);
    if (!profile) {
        req.session.destroy(function() {});
        return res.redirect('/login');
    }
    renderProfile(res, profile, {
        saved: req.query.saved === '1',
        passwordChanged: req.query.password === '1'
    });
});

app.post('/profile', requireLogin, async function(req, res) {
    const profile = await getAccountProfile(req.session.uid);
    if (!profile) return res.redirect('/login');

    const username = cleanText(req.body.username, 100);
    const email = cleanText(req.body.email, 254).toLowerCase();
    const phoneInput = cleanText(req.body.phone, 30);
    const phone = normalizeUkPhone(phoneInput);
    const phoneForForm = phone || phoneInput;
    const displayName = cleanText(req.body.display_name, 100);
    const speciality = cleanText(req.body.speciality, 120);
    if (!username || !displayName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return renderProfile(res, Object.assign({}, profile, {
            username: username, email: email, phone: phoneForForm,
            agent_display_name: displayName, traveller_display_name: displayName,
            speciality: speciality
        }), { error: 'Enter a name, display name, and valid email address.' });
    }
    if (phoneInput && !phone) {
        return renderProfile(res, Object.assign({}, profile, {
            username: username, email: email, phone: phoneInput,
            agent_display_name: displayName, traveller_display_name: displayName,
            speciality: speciality
        }), { error: 'Enter a valid UK mobile, landline or 03 number, such as 07700 900123 or +44 7700 900123.' });
    }
    if (profile.role === 'agent' && !speciality) {
        return renderProfile(res, Object.assign({}, profile, {
            username: username, email: email, phone: phoneForForm,
            agent_display_name: displayName, speciality: speciality
        }), { error: 'Enter your travel speciality.' });
    }

    try {
        await db.query('UPDATE Users SET username = ?, email = ?, phone = ? WHERE user_id = ?',
            [username, email, phone || null, req.session.uid]);
        if (profile.role === 'agent') {
            await db.query('UPDATE travel_agents SET display_name = ?, speciality = ? WHERE user_id = ?',
                [displayName, speciality, req.session.uid]);
        } else {
            await db.query('UPDATE travellers SET display_name = ? WHERE user_id = ?',
                [displayName, req.session.uid]);
        }
        return res.redirect('/profile?saved=1');
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return renderProfile(res, Object.assign({}, profile, {
                username: username, email: email, phone: phone,
                agent_display_name: displayName, traveller_display_name: displayName,
                speciality: speciality
            }), { error: 'That email address or name is already in use.' });
        }
        throw error;
    }
});

app.post('/profile/password', requireLogin, async function(req, res) {
    const profile = await getAccountProfile(req.session.uid);
    if (!profile) return res.redirect('/login');
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';
    let passwordError = '';

    const user = new User(profile.email);
    user.id = req.session.uid;
    const currentMatches = currentPassword && await user.authenticate(currentPassword);
    if (!currentMatches) passwordError = 'Your current password is incorrect.';
    else if (newPassword.length < 8) passwordError = 'Your new password must be at least 8 characters.';
    else if (newPassword !== confirmPassword) passwordError = 'The new passwords do not match.';

    if (passwordError) return renderProfile(res, profile, { passwordError: passwordError });
    await user.setUserPassword(newPassword);
    return res.redirect('/profile?password=1');
});

// Private trip plans are separate from traveller-facing proposals and can only
// be read or changed by the agent who created them.
function formValues(body, name, limit, transform) {
    const values = body[name] === undefined ? [] : Array.isArray(body[name]) ? body[name] : [body[name]];
    return values.map(function(value) { return transform ? transform(value) : cleanText(value, limit); });
}

function agentPlanFormData(body) {
    const dayNumbers = formValues(body, 'day_number', 2, function(value) { return cleanText(value, 2) ? Number(value) : null; });
    const dayDates = formValues(body, 'day_date', 10, cleanDate);
    const dayCities = formValues(body, 'day_city', 100);
    const daySummaries = formValues(body, 'day_summary', 255);
    const activityDays = formValues(body, 'activity_day_number', 2, function(value) { return cleanText(value, 2) ? Number(value) : null; });
    const activities = formValues(body, 'activity_title', 160).map(function(title, index) {
        const costValue = formValues(body, 'activity_cost', 20, formAmount)[index];
        return {
            day_number: activityDays[index], title: title,
            location: formValues(body, 'activity_location', 160)[index] || '',
            start_time: formValues(body, 'activity_start_time', 8)[index] || null,
            cost: costValue === undefined ? null : costValue,
            notes: formValues(body, 'activity_notes', 500)[index] || ''
        };
    });
    const costCategories = formValues(body, 'cost_category', 100);
    const costAmounts = formValues(body, 'cost_amount', 20, formAmount);
    const costNotes = formValues(body, 'cost_note', 255);
    const videoStatuses = formValues(body, 'video_status', 10);
    const videos = formValues(body, 'video_title', 160).map(function(title, index) {
        const rawUrl = formValues(body, 'video_url', 500)[index] || '';
        return { title: title, url: safeHttpsUrl(rawUrl), hasUrl: Boolean(rawUrl),
            status: videoStatuses[index] === 'Verified' ? 'Verified' : 'Pending' };
    });
    const data = {
        title: cleanText(body.title, 160),
        destination: cleanText(body.destination, 160),
        origin: cleanText(body.origin, 120),
        start_date: cleanDate(body.start_date),
        end_date: cleanDate(body.end_date),
        party_size: Number(body.party_size),
        currency: cleanCurrency(body.currency) || 'GBP',
        overview: cleanText(body.overview, 3000),
        itinerary: '',
        flight_details: '',
        cost_breakdown: '',
        video_links: '',
        days: dayNumbers.map(function(dayNumber, index) {
            return { day_number: dayNumber, travel_date: dayDates[index], day_date: dayDates[index], city: dayCities[index] || '',
                summary: daySummaries[index] || '' };
        }),
        activities: activities,
        outbound_route: cleanText(body.outbound_route, 160),
        return_route: cleanText(body.return_route, 160),
        flight_departure: cleanDate(body.flight_departure),
        flight_return: cleanDate(body.flight_return),
        flight_amount: body.flight_amount === '' || body.flight_amount === undefined ? null : formAmount(body.flight_amount),
        flight_note: cleanText(body.flight_note, 255),
        costs: costCategories.map(function(category, index) {
            return { category: category, amount: costAmounts[index] === undefined ? null : costAmounts[index], note: costNotes[index] || '' };
        }),
        videos: videos
    };
    data.day_numbers = dayNumbers;
    data.day_dates = dayDates;
    data.flight_note = cleanText(body.flight_note, 255);
    data.flight_amount = body.flight_amount === '' || body.flight_amount === undefined ? null : formAmount(body.flight_amount);
    return data;
}

function validAgentPlan(data) {
    if (!(data.title && data.destination && data.origin && data.start_date && data.end_date
        && data.end_date >= data.start_date && Number.isInteger(data.party_size)
        && data.party_size >= 1 && data.party_size <= 20 && supportedCurrencies.has(data.currency))) return false;

    const dayIds = new Set();
    for (const day of data.days) {
        const blank = !day.day_number && !day.travel_date && !day.city && !day.summary;
        if (blank) continue;
        if (!Number.isInteger(day.day_number) || day.day_number < 1 || day.day_number > 31
            || !day.travel_date || day.travel_date < data.start_date || day.travel_date > data.end_date
            || !day.city || !day.summary || dayIds.has(day.day_number)) return false;
        dayIds.add(day.day_number);
    }
    for (const activity of data.activities) {
        const hasActivity = activity.title || activity.location || activity.start_time || activity.cost !== null || activity.notes;
        if (!hasActivity) continue;
        if (!dayIds.has(activity.day_number) || !activity.title || !activity.location || activity.cost === null) return false;
    }
    const hasFlight = data.outbound_route || data.return_route || data.flight_departure || data.flight_return || data.flight_amount !== null;
    if (hasFlight && (!data.outbound_route || !data.return_route || !data.flight_departure || !data.flight_return
        || data.flight_return < data.flight_departure || data.flight_departure < data.start_date
        || data.flight_return > data.end_date || data.flight_amount === null)) return false;
    for (const cost of data.costs) {
        if (cost.category || cost.amount !== null) {
            if (!cost.category || cost.amount === null) return false;
        }
    }
    for (const video of data.videos) {
        if (video.title || video.hasUrl) {
            if (!video.title || !video.url) return false;
        }
    }
    return true;
}

async function saveAgentPlanDetails(planId, agentId, data) {
    const ownsPlan = await db.query('SELECT agent_plan_id FROM agent_plans WHERE agent_plan_id = ? AND agent_id = ? LIMIT 1', [planId, agentId]);
    if (!ownsPlan.length) return false;
    const oldDays = await db.query('SELECT agent_plan_day_id FROM agent_plan_days WHERE agent_plan_id = ?', [planId]);
    for (const day of oldDays) await db.query('DELETE FROM agent_plan_days WHERE agent_plan_day_id = ?', [day.agent_plan_day_id]);
    await db.query('DELETE FROM agent_plan_flights WHERE agent_plan_id = ?', [planId]);
    await db.query('DELETE FROM agent_plan_costs WHERE agent_plan_id = ?', [planId]);
    await db.query('DELETE FROM agent_plan_videos WHERE agent_plan_id = ?', [planId]);
    const dayIds = new Map();
    for (const day of data.days) {
        if (!day.day_number || !day.travel_date || !day.city || !day.summary) continue;
        const result = await db.query(`INSERT INTO agent_plan_days (agent_plan_id, day_number, travel_date, city, summary)
            VALUES (?, ?, ?, ?, ?)`, [planId, day.day_number, day.travel_date, day.city, day.summary]);
        dayIds.set(day.day_number, result.insertId);
    }
    for (const activity of data.activities) {
        if (!activity.title || !activity.location || activity.cost === null) continue;
        await db.query(`INSERT INTO agent_plan_activities
            (agent_plan_day_id, start_time, title, location, notes, estimated_cost, currency)
            VALUES (?, ?, ?, ?, ?, ?, ?)`, [dayIds.get(activity.day_number), activity.start_time,
            activity.title, activity.location, activity.notes, activity.cost, data.currency]);
    }
    if (data.outbound_route && data.return_route && data.flight_departure && data.flight_return && data.flight_amount !== null) {
        await db.query(`INSERT INTO agent_plan_flights
            (agent_plan_id, outbound_route, return_route, departure_date, return_date, estimated_amount, currency, estimate_note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [planId, data.outbound_route, data.return_route, data.flight_departure,
            data.flight_return, data.flight_amount, data.currency, data.flight_note || 'Indicative only; fare and availability are not confirmed.']);
    }
    for (const cost of data.costs) {
        if (!cost.category || cost.amount === null) continue;
        await db.query(`INSERT INTO agent_plan_costs (agent_plan_id, category, amount, currency, inclusion_note)
            VALUES (?, ?, ?, ?, ?)`, [planId, cost.category, cost.amount, data.currency, cost.note]);
    }
    for (const video of data.videos) {
        if (!video.title || !video.url) continue;
        await db.query('INSERT INTO agent_plan_videos (agent_plan_id, title, video_url, review_status) VALUES (?, ?, ?, ?)',
            [planId, video.title, video.url, video.status]);
    }
    return true;
}

function renderAgentPlanForm(res, plan, isEdit, error, statusCode) {
    res.status(statusCode || 200).render('agent-plan-form', {
        plan: Object.assign({
            title: '', destination: '', origin: '', start_date_input: '', end_date_input: '',
            party_size: 1, currency: 'GBP', overview: '', days: [{ day_number: 1, day_date: '', city: '', summary: '' }],
            activities: [{ day_number: 1, title: '', location: '', start_time: '', cost: '', notes: '' }],
            outbound_route: '', return_route: '', flight_departure: '', flight_return: '', flight_amount: '', flight_note: '',
            costs: [{ category: '', amount: '', note: '' }], videos: [{ title: '', url: '' }]
        }, plan, {
            days: plan && plan.days && plan.days.length ? plan.days : [{ day_number: 1, day_date: '', city: '', summary: '' }],
            activities: plan && plan.activities && plan.activities.length ? plan.activities : [{ day_number: 1, title: '', location: '', start_time: '', cost: '', notes: '' }],
            costs: plan && plan.costs && plan.costs.length ? plan.costs : [{ category: '', amount: '', note: '' }],
            videos: plan && plan.videos && plan.videos.length ? plan.videos : [{ title: '', url: '' }]
        }),
        isEdit: isEdit,
        error: error || ''
    });
}

app.get('/agent/plans', requireRole('agent'), async function(req, res) {
    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        const plans = agentId ? await db.query(`SELECT agent_plan_id, title, destination, origin, party_size,
            DATE_FORMAT(start_date, '%d %b %Y') AS start_date_label,
            DATE_FORMAT(end_date, '%d %b %Y') AS end_date_label
            FROM agent_plans WHERE agent_id = ? ORDER BY updated_at DESC, agent_plan_id DESC`, [agentId]) : [];
        res.render('agent-plans', { plans: plans, error: agentId ? '' : 'Your agent profile is not available.' });
    } catch (error) {
        console.error('Agent plans could not be loaded:', error.message);
        res.status(503).render('agent-plans', { plans: [], error: 'Plans are temporarily unavailable.' });
    }
});

app.get('/agent/plans/new', requireRole('agent'), function(req, res) {
    renderAgentPlanForm(res, null, false, '');
});

app.post('/agent/plans', requireRole('agent'), async function(req, res) {
    const data = agentPlanFormData(req.body);
    if (!validAgentPlan(data)) {
        return renderAgentPlanForm(res, Object.assign(data, {
            start_date_input: data.start_date, end_date_input: data.end_date
        }), false, 'Check the required plan details and make sure every day, activity, flight, cost or link you started is complete and uses valid dates.', 400);
    }
    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        if (!agentId) return res.status(403).send('Your agent profile is not available.');
        const result = await db.query(`INSERT INTO agent_plans
            (agent_id, title, destination, origin, start_date, end_date, party_size, currency,
             overview, itinerary, flight_details, cost_breakdown, video_links)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [agentId, data.title, data.destination, data.origin, data.start_date, data.end_date,
            data.party_size, data.currency, data.overview, data.itinerary, data.flight_details,
            data.cost_breakdown, data.video_links]);
        await saveAgentPlanDetails(result.insertId, agentId, data);
        res.redirect(`/agent/plans/${result.insertId}`);
    } catch (error) {
        console.error('Agent plan creation failed:', error.message);
        return renderAgentPlanForm(res, Object.assign(data, {
            start_date_input: data.start_date, end_date_input: data.end_date
        }), false, 'Unable to create the plan. Please try again.', 503);
    }
});

app.get('/agent/plans/:id/edit', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    if (!id) return res.status(404).render('not-found');
    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        const rows = await db.query('SELECT * FROM agent_plans WHERE agent_plan_id = ? AND agent_id = ? LIMIT 1', [id, agentId || 0]);
        if (!rows.length) return res.status(404).render('not-found');
        const plan = rows[0];
        plan.start_date_input = dateInput(plan.start_date);
        plan.end_date_input = dateInput(plan.end_date);
        const [days, flights, costs, videos, activities] = await Promise.all([
            db.query(`SELECT d.*, DATE_FORMAT(d.travel_date, '%Y-%m-%d') AS day_date
                FROM agent_plan_days d WHERE d.agent_plan_id = ? ORDER BY d.day_number`, [id]),
            db.query('SELECT * FROM agent_plan_flights WHERE agent_plan_id = ? LIMIT 1', [id]),
            db.query('SELECT * FROM agent_plan_costs WHERE agent_plan_id = ? ORDER BY agent_plan_cost_id', [id]),
            db.query('SELECT * FROM agent_plan_videos WHERE agent_plan_id = ? ORDER BY agent_plan_video_id', [id]),
            db.query(`SELECT a.*, d.day_number FROM agent_plan_activities a
                JOIN agent_plan_days d ON d.agent_plan_day_id = a.agent_plan_day_id
                WHERE d.agent_plan_id = ? ORDER BY d.day_number, a.start_time, a.agent_plan_activity_id`, [id])
        ]);
        plan.days = days.map(function(day) { return Object.assign({}, day, { city: day.city, summary: day.summary }); });
        plan.activities = activities.map(function(activity) {
            return { day_number: activity.day_number, title: activity.title, location: activity.location,
                start_time: activity.start_time, cost: activity.estimated_cost, notes: activity.notes };
        });
        if (flights.length) Object.assign(plan, {
            outbound_route: flights[0].outbound_route, return_route: flights[0].return_route,
            flight_departure: dateInput(flights[0].departure_date), flight_return: dateInput(flights[0].return_date),
            flight_amount: flights[0].estimated_amount, flight_note: flights[0].estimate_note
        });
        plan.costs = costs.map(function(cost) {
            return { category: cost.category, amount: cost.amount, note: cost.inclusion_note };
        });
        plan.videos = videos.map(function(video) { return { title: video.title, url: video.video_url, status: video.review_status }; });
        renderAgentPlanForm(res, plan, true, '');
    } catch (error) {
        console.error('Agent plan could not be loaded for editing:', error.message);
        res.status(503).send('Unable to load this plan for editing.');
    }
});

app.get('/agent/plans/:id', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    if (!id) return res.status(404).render('not-found');
    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        const rows = await db.query(`SELECT p.*, a.display_name AS agent_name,
            DATE_FORMAT(p.start_date, '%d %B %Y') AS start_date_label,
            DATE_FORMAT(p.end_date, '%d %B %Y') AS end_date_label
            FROM agent_plans p JOIN travel_agents a ON a.agent_id = p.agent_id
            WHERE p.agent_plan_id = ? AND p.agent_id = ? LIMIT 1`, [id, agentId || 0]);
        if (!rows.length) return res.status(404).render('not-found');
        const plan = rows[0];
        const [days, flights, costs, videos] = await Promise.all([
            db.query(`SELECT d.*, DATE_FORMAT(d.travel_date, '%a, %d %b %Y') AS travel_date_label
                FROM agent_plan_days d WHERE d.agent_plan_id = ? ORDER BY d.day_number`, [id]),
            db.query(`SELECT *, DATE_FORMAT(departure_date, '%d %b %Y') AS departure_date_label,
                DATE_FORMAT(return_date, '%d %b %Y') AS return_date_label
                FROM agent_plan_flights WHERE agent_plan_id = ? LIMIT 1`, [id]),
            db.query('SELECT * FROM agent_plan_costs WHERE agent_plan_id = ? ORDER BY agent_plan_cost_id', [id]),
            db.query('SELECT * FROM agent_plan_videos WHERE agent_plan_id = ? ORDER BY agent_plan_video_id', [id])
        ]);
        for (const day of days) {
            day.activities = await db.query('SELECT * FROM agent_plan_activities WHERE agent_plan_day_id = ? ORDER BY start_time, agent_plan_activity_id', [day.agent_plan_day_id]);
            day.activities = day.activities.map(function(activity) {
                return Object.assign({}, activity, {
                    estimated_cost_label: displayMoney(activity.estimated_cost, activity.currency)
                });
            });
        }
        const flight = flights[0] ? Object.assign({}, flights[0], {
            estimated_amount_label: displayMoney(flights[0].estimated_amount, flights[0].currency)
        }) : null;
        const displayCosts = costs.map(function(item) {
            return Object.assign({}, item, { amount_label: displayMoney(item.amount, item.currency) });
        });
        let total = costs.reduce(function(sum, item) { return sum + Number(item.amount || 0); }, 0);
        if (flight && !costs.some(function(item) { return /flight/i.test(item.category); })) {
            total += Number(flight.estimated_amount || 0);
            displayCosts.unshift({ category: 'Proposed flights', inclusion_note: 'Indicative flight estimate.', amount_label: flight.estimated_amount_label });
        }
        plan.estimated_total_label = displayMoney(total, plan.currency);
        plan.reference_code = `AP-${String(plan.agent_plan_id).padStart(5, '0')}`;
        res.render('agent-plan-detail', { plan: plan, days: days, flights: flight, costs: displayCosts, videos: videos });
    } catch (error) {
        console.error('Agent plan could not be opened:', error.message);
        res.status(503).send('Unable to open this plan.');
    }
});

app.post('/agent/plans/:id/edit', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    if (!id) return res.status(404).render('not-found');
    const data = agentPlanFormData(req.body);
    if (!validAgentPlan(data)) {
        return renderAgentPlanForm(res, Object.assign(data, {
            agent_plan_id: id, start_date_input: data.start_date, end_date_input: data.end_date
        }), true, 'Check the required plan details and make sure every day, activity, flight, cost or link you started is complete and uses valid dates.', 400);
    }
    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        const result = await db.query(`UPDATE agent_plans SET title = ?, destination = ?, origin = ?,
            start_date = ?, end_date = ?, party_size = ?, currency = ?, overview = ?, itinerary = ?,
            flight_details = ?, cost_breakdown = ?, video_links = ?
            WHERE agent_plan_id = ? AND agent_id = ?`,
        [data.title, data.destination, data.origin, data.start_date, data.end_date, data.party_size,
            data.currency, data.overview, data.itinerary, data.flight_details, data.cost_breakdown,
            data.video_links, id, agentId || 0]);
        if (!result.affectedRows) return res.status(404).render('not-found');
        await saveAgentPlanDetails(id, agentId, data);
        res.redirect(`/agent/plans/${id}`);
    } catch (error) {
        console.error('Agent plan update failed:', error.message);
        return renderAgentPlanForm(res, Object.assign(data, {
            agent_plan_id: id, start_date_input: data.start_date, end_date_input: data.end_date
        }), true, 'Unable to save this plan. Please try again.', 503);
    }
});

app.post('/agent/plans/:id/delete', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    if (!id) return res.status(404).render('not-found');
    const agentId = await currentProfileId('agent', req.session.uid);
    const result = await db.query('DELETE FROM agent_plans WHERE agent_plan_id = ? AND agent_id = ?', [id, agentId || 0]);
    if (!result.affectedRows) return res.status(404).render('not-found');
    res.redirect('/agent/plans');
});

// Create and maintain traveller-facing proposals separately from agent plans.
app.get('/plans/new', requireRole('agent'), async function(req, res) {
    try {
        res.render('plan-form', {
            plan: { title: '', destination: '', origin: '', start_date_input: '', end_date_input: '', currency: 'GBP', traveller_id: '' },
            travellers: await travellerModel.findAll({}, 'display_name'),
            isEdit: false,
            error: ''
        });
    } catch (error) {
        console.error('Unable to load plan form:', error.message);
        res.status(503).send('Unable to load the proposal form.');
    }
});

app.post('/plans', requireRole('agent'), async function(req, res) {
    const data = {
        title: cleanText(req.body.title, 160),
        destination: cleanText(req.body.destination, 160),
        origin: cleanText(req.body.origin, 120),
        start_date: cleanDate(req.body.start_date),
        end_date: cleanDate(req.body.end_date),
        traveller_id: cleanId(req.body.traveller_id),
        currency: cleanCurrency(req.body.currency) || 'GBP'
    };
    if (!data.title || !data.destination || !data.origin || !data.start_date || !data.end_date
        || !data.traveller_id || data.end_date < data.start_date || !supportedCurrencies.has(data.currency)) {
        return res.status(400).send('Complete the required proposal fields with valid dates and currency.');
    }

    try {
        const agentId = await currentProfileId('agent', req.session.uid);
        if (!agentId) return res.status(403).send('Your agent profile is not available.');
        const referenceCode = `TM-${Date.now().toString(36).toUpperCase()}`;
        const planId = await tourPlanModel.create(Object.assign(data, {
            reference_code: referenceCode,
            status: 'Draft',
            version: 1,
            estimated_total: 0,
            agent_id: agentId,
            created_at: new Date(),
            updated_at: new Date()
        }));
        await recordPlanRevision(planId, 1, 'Proposal created');
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Proposal creation failed:', error.message);
        res.status(503).send('Unable to create the proposal.');
    }
});

app.get('/plans/:id/edit', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    if (!planId) return res.status(404).render('not-found');
    try {
        const plan = await findPlanForAgent(planId, req);
        if (!plan) return res.status(404).render('not-found');
        res.render('plan-form', {
            plan: Object.assign({}, plan, {
                start_date_input: dateInput(plan.start_date),
                end_date_input: dateInput(plan.end_date)
            }),
            travellers: await travellerModel.findAll({}, 'display_name'),
            isEdit: true,
            error: ''
        });
    } catch (error) {
        console.error('Unable to load proposal:', error.message);
        res.status(503).send('Unable to load the proposal.');
    }
});

app.post('/plans/:id/edit', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan) return res.status(404).render('not-found');
    const data = {
        title: cleanText(req.body.title, 160),
        destination: cleanText(req.body.destination, 160),
        origin: cleanText(req.body.origin, 120),
        start_date: cleanDate(req.body.start_date),
        end_date: cleanDate(req.body.end_date),
        traveller_id: cleanId(req.body.traveller_id),
        currency: cleanCurrency(req.body.currency) || 'GBP'
    };
    if (!data.title || !data.destination || !data.origin || !data.start_date || !data.end_date
        || !data.traveller_id || data.end_date < data.start_date || !supportedCurrencies.has(data.currency)) {
        return res.status(400).send('Complete the required proposal fields with valid dates and currency.');
    }
    try {
        const existingDays = await tourDayModel.findAll({ plan_id: planId });
        if (existingDays.some(function(day) {
            const dayDate = dateInput(day.travel_date);
            return dayDate < data.start_date || dayDate > data.end_date;
        })) {
            return res.status(400).send('Adjust itinerary dates before changing the proposal travel period.');
        }
        if (plan.currency !== data.currency && (await tripCostModel.findAll({ plan_id: planId })).length) {
            return res.status(400).send('Remove or reconcile existing costs before changing the proposal currency.');
        }
        const changedFields = [];
        if (plan.title !== data.title) changedFields.push('title');
        if (plan.destination !== data.destination) changedFields.push('destination');
        if (plan.origin !== data.origin) changedFields.push('origin');
        if (dateInput(plan.start_date) !== data.start_date || dateInput(plan.end_date) !== data.end_date) changedFields.push('travel dates');
        if (Number(plan.traveller_id) !== Number(data.traveller_id)) changedFields.push('assigned traveller');
        if (plan.currency !== data.currency) changedFields.push('currency');
        const nextVersion = Number(plan.version || 1) + 1;
        await tourPlanModel.update(planId, Object.assign(data, {
            status: 'Draft',
            version: nextVersion,
            updated_at: new Date()
        }));
        await recordPlanRevision(planId, nextVersion,
            changedFields.length ? `Updated ${changedFields.join(', ')}` : 'Proposal details reviewed');
        await db.query(`UPDATE plan_confirmations SET status = 'Rejected'
            WHERE plan_id = ? AND status = 'Pending'`, [planId]);
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Proposal update failed:', error.message);
        res.status(503).send('Unable to update the proposal.');
    }
});

app.post('/plans/:id/delete', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan) return res.status(404).render('not-found');
    if (plan.status !== 'Draft') return res.status(409).send('Only draft proposals can be deleted.');
    try {
        await tourPlanModel.delete(planId);
        res.redirect('/dashboard');
    } catch (error) {
        console.error('Proposal deletion failed:', error.message);
        res.status(503).send('Unable to delete the proposal.');
    }
});

app.post('/plans/:id/share', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan) return res.status(404).render('not-found');
    if (plan.status !== 'Draft') return res.status(409).send('Only a draft proposal can be shared.');
    try {
        const readiness = await getShareReadiness(planId);
        if (!readiness.ready) return res.redirect(`/trips/${planId}?error=share`);
        const shared = await db.query(`UPDATE tour_plans
            SET status = 'Shared', updated_at = CURRENT_TIMESTAMP
            WHERE plan_id = ? AND status = 'Draft' AND version = ?`, [planId, plan.version]);
        if (!shared.affectedRows) return res.status(409).send('This proposal changed while it was being shared. Review it and try again.');
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Proposal sharing failed:', error.message);
        res.status(503).send('Unable to share the proposal.');
    }
});

// Itinerary day create, update and delete actions.
app.post('/trips/:id/days', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    if (!planId || !(await findPlanForAgent(planId, req))) return res.status(404).render('not-found');
    const dayNumber = Number(req.body.day_number);
    const travelDate = cleanDate(req.body.travel_date);
    const city = cleanText(req.body.city, 100);
    const summary = cleanText(req.body.summary, 255);
    const plan = await findPlanForAgent(planId, req);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 31 || !travelDate || !city || !summary
        || travelDate < dateInput(plan.start_date) || travelDate > dateInput(plan.end_date)) {
        return res.status(400).send('Enter a valid day number, date, city and summary.');
    }
    try {
        await tourDayModel.create({ plan_id: planId, day_number: dayNumber, travel_date: travelDate, city: city, summary: summary });
        await markPlanEdited(planId, `Added itinerary day ${dayNumber}: ${city}`);
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Itinerary day creation failed:', error.message);
        res.status(400).send('Unable to add that itinerary day. Check that its day number is unique.');
    }
});

app.post('/days/:id/edit', requireRole('agent'), async function(req, res) {
    const dayId = cleanId(req.params.id);
    const day = dayId && await tourDayModel.findById(dayId);
    if (!day || !(await findPlanForAgent(day.plan_id, req))) return res.status(404).render('not-found');
    const dayNumber = Number(req.body.day_number);
    const travelDate = cleanDate(req.body.travel_date);
    const city = cleanText(req.body.city, 100);
    const summary = cleanText(req.body.summary, 255);
    const plan = await findPlanForAgent(day.plan_id, req);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 31 || !travelDate || !city || !summary
        || travelDate < dateInput(plan.start_date) || travelDate > dateInput(plan.end_date)) return res.status(400).send('Enter valid itinerary details within the proposal dates.');
    try {
        await tourDayModel.update(dayId, { day_number: dayNumber, travel_date: travelDate, city: city, summary: summary });
        await markPlanEdited(day.plan_id, `Updated itinerary day ${dayNumber}: ${city}`);
        res.redirect(`/trips/${day.plan_id}`);
    } catch (error) {
        console.error('Itinerary day update failed:', error.message);
        res.status(400).send('Unable to update that itinerary day.');
    }
});

app.post('/days/:id/delete', requireRole('agent'), async function(req, res) {
    const dayId = cleanId(req.params.id);
    const day = dayId && await tourDayModel.findById(dayId);
    if (!day || !(await findPlanForAgent(day.plan_id, req))) return res.status(404).render('not-found');
    try {
        await tourDayModel.delete(dayId);
        await markPlanEdited(day.plan_id, `Removed itinerary day ${day.day_number}: ${day.city}`);
        res.redirect(`/trips/${day.plan_id}`);
    } catch (error) {
        console.error('Itinerary day deletion failed:', error.message);
        res.status(503).send('Unable to delete that itinerary day.');
    }
});

// Activity create, update and delete actions for a selected itinerary day.
app.post('/days/:id/activities', requireRole('agent'), async function(req, res) {
    const dayId = cleanId(req.params.id);
    const day = dayId && await tourDayModel.findById(dayId);
    if (!day || !(await findPlanForAgent(day.plan_id, req))) return res.status(404).render('not-found');
    const title = cleanText(req.body.title, 160);
    const location = cleanText(req.body.location, 160);
    const cost = formAmount(req.body.estimated_cost);
    const currency = cleanCurrency(req.body.currency) || 'GBP';
    if (!title || !location || cost === null || !supportedCurrencies.has(currency)) return res.status(400).send('Enter a title, location and valid activity estimate.');
    try {
        await activityModel.create({
            day_id: dayId,
            start_time: cleanText(req.body.start_time, 8) || null,
            title: title,
            location: location,
            notes: cleanText(req.body.notes, 500),
            estimated_cost: cost,
            currency: currency
        });
        await markPlanEdited(day.plan_id, `Added activity to Day ${day.day_number}: ${title}`);
        res.redirect(`/trips/${day.plan_id}`);
    } catch (error) {
        console.error('Activity creation failed:', error.message);
        res.status(503).send('Unable to add that activity.');
    }
});

app.post('/activities/:id/edit', requireRole('agent'), async function(req, res) {
    const activityId = cleanId(req.params.id);
    const activity = activityId && await activityModel.findById(activityId);
    const day = activity && await tourDayModel.findById(activity.day_id);
    if (!activity || !day || !(await findPlanForAgent(day.plan_id, req))) return res.status(404).render('not-found');
    const cost = formAmount(req.body.estimated_cost);
    const title = cleanText(req.body.title, 160);
    const location = cleanText(req.body.location, 160);
    const currency = cleanCurrency(req.body.currency) || 'GBP';
    if (cost === null || !title || !location || !supportedCurrencies.has(currency)) return res.status(400).send('Enter valid activity details.');
    try {
        await activityModel.update(activityId, {
            start_time: cleanText(req.body.start_time, 8) || null,
            title: title,
            location: location,
            notes: cleanText(req.body.notes, 500),
            estimated_cost: cost,
            currency: currency
        });
        await markPlanEdited(day.plan_id, `Updated activity: ${title}`);
        res.redirect(`/trips/${day.plan_id}`);
    } catch (error) {
        console.error('Activity update failed:', error.message);
        res.status(503).send('Unable to update that activity.');
    }
});

app.post('/activities/:id/delete', requireRole('agent'), async function(req, res) {
    const activityId = cleanId(req.params.id);
    const activity = activityId && await activityModel.findById(activityId);
    const day = activity && await tourDayModel.findById(activity.day_id);
    if (!activity || !day || !(await findPlanForAgent(day.plan_id, req))) return res.status(404).render('not-found');
    await activityModel.delete(activityId);
    await markPlanEdited(day.plan_id, `Removed activity: ${activity.title}`);
    res.redirect(`/trips/${day.plan_id}`);
});

// Flight estimates are upserted because each proposal can have one. Costs and
// destination video links have separate create, update and delete actions.
app.post('/trips/:id/flight', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan) return res.status(404).render('not-found');
    const departure = cleanDate(req.body.departure_date);
    const returning = cleanDate(req.body.return_date);
    const amount = formAmount(req.body.estimated_amount);
    const outbound = cleanText(req.body.outbound_route, 160);
    const inbound = cleanText(req.body.return_route, 160);
    const currency = cleanCurrency(req.body.currency) || 'GBP';
    if (!departure || !returning || returning < departure
        || departure < dateInput(plan.start_date) || returning > dateInput(plan.end_date)
        || amount === null || !outbound || !inbound
        || !supportedCurrencies.has(currency)) {
        return res.status(400).send('Enter valid flight estimate details.');
    }
    try {
        const existing = await flightEstimateModel.findAll({ plan_id: planId });
        const data = {
            outbound_route: outbound,
            return_route: inbound,
            departure_date: departure,
            return_date: returning,
            estimated_amount: amount,
            currency: currency,
            estimate_note: cleanText(req.body.estimate_note, 255) || 'Indicative estimate only; availability is not confirmed.'
        };
        if (existing.length) await flightEstimateModel.update(existing[0].flight_id, data);
        else await flightEstimateModel.create(Object.assign({ plan_id: planId }, data));
        await markPlanEdited(planId, 'Updated proposed flight details and estimate');
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Flight estimate save failed:', error.message);
        res.status(503).send('Unable to save the flight estimate.');
    }
});

app.post('/flights/:id/delete', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const flight = id && await flightEstimateModel.findById(id);
    if (!flight || !(await findPlanForAgent(flight.plan_id, req))) return res.status(404).render('not-found');
    await flightEstimateModel.delete(id);
    await markPlanEdited(flight.plan_id, 'Removed proposed flight estimate');
    res.redirect(`/trips/${flight.plan_id}`);
});

app.post('/trips/:id/costs', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan) return res.status(404).render('not-found');
    const category = cleanText(req.body.category, 100);
    const amount = formAmount(req.body.amount);
    const currency = cleanCurrency(req.body.currency) || plan.currency;
    if (!category || amount === null || !supportedCurrencies.has(currency) || currency !== plan.currency) {
        return res.status(400).send('Enter a cost category and amount in the proposal currency.');
    }
    try {
        await tripCostModel.create({
            plan_id: planId,
            category: category,
            amount: amount,
            currency: currency,
            inclusion_note: cleanText(req.body.inclusion_note, 255)
        });
        await refreshPlanTotal(planId);
        await markPlanEdited(planId, `Added estimated cost: ${category}`);
        res.redirect(`/trips/${planId}`);
    } catch (error) {
        console.error('Cost creation failed:', error.message);
        res.status(503).send('Unable to add that cost.');
    }
});

app.post('/costs/:id/edit', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const cost = id && await tripCostModel.findById(id);
    if (!cost || !(await findPlanForAgent(cost.plan_id, req))) return res.status(404).render('not-found');
    const category = cleanText(req.body.category, 100);
    const amount = formAmount(req.body.amount);
    const plan = await findPlanForAgent(cost.plan_id, req);
    const currency = cleanCurrency(req.body.currency) || plan.currency;
    if (!category || amount === null || !supportedCurrencies.has(currency) || currency !== plan.currency) {
        return res.status(400).send('Enter a cost category and amount in the proposal currency.');
    }
    await tripCostModel.update(id, {
        category: category,
        amount: amount,
        currency: currency,
        inclusion_note: cleanText(req.body.inclusion_note, 255)
    });
    await refreshPlanTotal(cost.plan_id);
    await markPlanEdited(cost.plan_id, `Updated estimated cost: ${category}`);
    res.redirect(`/trips/${cost.plan_id}`);
});

app.post('/costs/:id/delete', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const cost = id && await tripCostModel.findById(id);
    if (!cost || !(await findPlanForAgent(cost.plan_id, req))) return res.status(404).render('not-found');
    await tripCostModel.delete(id);
    await refreshPlanTotal(cost.plan_id);
    await markPlanEdited(cost.plan_id, `Removed estimated cost: ${cost.category}`);
    res.redirect(`/trips/${cost.plan_id}`);
});

app.post('/trips/:id/videos', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    if (!planId || !(await findPlanForAgent(planId, req))) return res.status(404).render('not-found');
    const title = cleanText(req.body.title, 160);
    const videoUrl = safeHttpsUrl(cleanText(req.body.video_url, 500));
    if (!title || !videoUrl) return res.status(400).send('Enter a title and valid HTTPS video URL.');
    await travelVideoModel.create({ plan_id: planId, title: title, video_url: videoUrl, review_status: 'Pending' });
    await markPlanEdited(planId, `Added destination video: ${title}`);
    res.redirect(`/trips/${planId}`);
});

app.post('/videos/:id/verify', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const video = id && await travelVideoModel.findById(id);
    if (!video || !(await findPlanForAgent(video.plan_id, req))) return res.status(404).render('not-found');
    await travelVideoModel.update(id, { review_status: req.body.review_status === 'Verified' ? 'Verified' : 'Pending' });
    await markPlanEdited(video.plan_id, `${req.body.review_status === 'Verified' ? 'Verified' : 'Reset'} destination video: ${video.title}`);
    res.redirect(`/trips/${video.plan_id}`);
});

app.post('/videos/:id/delete', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const video = id && await travelVideoModel.findById(id);
    if (!video || !(await findPlanForAgent(video.plan_id, req))) return res.status(404).render('not-found');
    await travelVideoModel.delete(id);
    await markPlanEdited(video.plan_id, `Removed destination video: ${video.title}`);
    res.redirect(`/trips/${video.plan_id}`);
});

// Open an unsent change request; cancelling returns to the proposal without saving anything.
app.get('/trips/:id/feedback/new', requireRole('traveller'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForTraveller(planId, req);
    if (!plan) return res.status(404).render('not-found');
    const rows = await db.query(`SELECT d.day_id, d.day_number, d.city,
            a.activity_id, a.title AS activity_title
        FROM tour_days d LEFT JOIN activities a ON a.day_id = d.day_id
        WHERE d.plan_id = ? ORDER BY d.day_number, a.start_time`, [planId]);
    const daysById = new Map();
    rows.forEach(function(row) {
        if (!daysById.has(row.day_id)) {
            daysById.set(row.day_id, {
                day_id: row.day_id,
                day_number: row.day_number,
                city: row.city,
                activities: []
            });
        }
        if (row.activity_id) daysById.get(row.day_id).activities.push({
            activity_id: row.activity_id,
            title: row.activity_title
        });
    });
    let selectedContext = '';
    const dayId = cleanId(req.query.day);
    const activityId = cleanId(req.query.activity);
    if (activityId) {
        const match = rows.find(function(row) { return Number(row.activity_id) === Number(activityId); });
        if (match) selectedContext = `activity:${match.activity_id}`;
    } else if (dayId && daysById.has(Number(dayId))) {
        selectedContext = `day:${dayId}`;
    }
    res.render('feedback-form', {
        plan: plan,
        days: Array.from(daysById.values()),
        selectedContext: selectedContext,
        error: ''
    });
});

// Travellers can respond only to their own shared proposal or request revisions to approved plans.
app.post('/trips/:id/feedback', requireRole('traveller'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForTraveller(planId, req);
    const message = cleanText(req.body.message, 1000);
    if (!plan || !['Shared', 'Approved'].includes(plan.status)) return res.status(404).render('not-found');
    if (!message) return res.status(400).send('Enter a message before sending feedback.');
    const context = cleanText(req.body.context, 32);
    let dayId = null;
    let activityId = null;
    if (context) {
        const dayMatch = context.match(/^day:([1-9]\d*)$/);
        const activityMatch = context.match(/^activity:([1-9]\d*)$/);
        if (dayMatch) {
            const day = await tourDayModel.findById(dayMatch[1]);
            if (!day || Number(day.plan_id) !== Number(planId)) {
                return res.status(400).send('Choose a day from this proposal.');
            }
            dayId = day.day_id;
        } else if (activityMatch) {
            const activity = await activityModel.findById(activityMatch[1]);
            const day = activity && await tourDayModel.findById(activity.day_id);
            if (!activity || !day || Number(day.plan_id) !== Number(planId)) {
                return res.status(400).send('Choose an activity from this proposal.');
            }
            dayId = day.day_id;
            activityId = activity.activity_id;
        } else {
            return res.status(400).send('Choose a valid feedback category.');
        }
    }
    await travellerFeedbackModel.create({
        plan_id: planId,
        day_id: dayId,
        activity_id: activityId,
        message: message,
        feedback_status: 'New',
        submitted_at: new Date()
    });
    res.redirect(`/trips/${planId}?feedback=sent`);
});

// Signed-in travellers can ask about a shared offer; its assigned agent can respond in the thread.
app.post('/trips/:id/comments', requireLogin, async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await tourPlanModel.findById(planId);
    const message = cleanText(req.body.message, 1000);
    if (!plan || !['Shared', 'Approved'].includes(plan.status)) return res.status(404).render('not-found');
    if (!message) return res.status(400).send('Write a comment before posting.');

    if (req.session.role === 'traveller') {
        const travellerId = await currentProfileId('traveller', req.session.uid);
        if (!travellerId) return res.status(403).send('Your traveller profile is not available.');
    } else if (req.session.role === 'agent') {
        if (!(await findPlanForAgent(planId, req))) return res.status(404).render('not-found');
    } else {
        return res.status(403).send('Only signed-in travellers and the assigned agent can comment.');
    }

    await offerCommentModel.create({
        plan_id: planId,
        user_id: req.session.uid,
        message: message,
        comment_status: 'New',
        created_at: new Date()
    });
    res.redirect(`/trips/${planId}#comments`);
});

app.post('/comments/:id/status', requireRole('agent'), async function(req, res) {
    const commentId = cleanId(req.params.id);
    const comment = commentId && await offerCommentModel.findById(commentId);
    if (!comment || !(await findPlanForAgent(comment.plan_id, req))) return res.status(404).render('not-found');
    await offerCommentModel.update(commentId, {
        comment_status: req.body.comment_status === 'Addressed' ? 'Addressed' : 'New'
    });
    res.redirect(`/trips/${comment.plan_id}#comments`);
});

app.post('/feedback/:id/delete', requireRole('traveller'), async function(req, res) {
    const id = cleanId(req.params.id);
    const item = id && await travellerFeedbackModel.findById(id);
    const plan = item && await findPlanForTraveller(item.plan_id, req);
    if (!item || !plan) return res.status(404).render('not-found');
    await travellerFeedbackModel.delete(id);
    res.redirect(`/trips/${item.plan_id}`);
});

app.post('/feedback/:id/status', requireRole('agent'), async function(req, res) {
    const id = cleanId(req.params.id);
    const item = id && await travellerFeedbackModel.findById(id);
    if (!item || !(await findPlanForAgent(item.plan_id, req))) return res.status(404).render('not-found');
    await travellerFeedbackModel.update(id, {
        feedback_status: req.body.feedback_status === 'Addressed' ? 'Addressed' : 'New'
    });
    res.redirect(`/trips/${item.plan_id}`);
});

app.post('/trips/:id/confirm', requireRole('traveller'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForTraveller(planId, req);
    if (!plan || plan.status !== 'Shared') return res.status(404).render('not-found');
    const existing = await planConfirmationModel.findAll({ plan_id: planId, user_id: req.session.uid, plan_version: plan.version, status: 'Pending' });
    if (!existing.length) {
        await planConfirmationModel.create({
            plan_id: planId,
            user_id: req.session.uid,
            plan_version: plan.version,
            status: 'Pending',
            confirmed_at: new Date()
        });
    }
    res.redirect(`/trips/${planId}/confirmation`);
});

app.get('/trips/:id/confirmation', requireRole('traveller'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForTraveller(planId, req);
    if (!plan) return res.status(404).render('not-found');
    const confirmations = await planConfirmationModel.findAll({
        plan_id: planId, user_id: req.session.uid, plan_version: plan.version
    });
    const confirmation = confirmations.find(function(item) {
        return ['Pending', 'Approved'].includes(item.status);
    });
    if (!confirmation) return res.redirect(`/trips/${planId}`);
    res.render('confirmation', {
        plan: plan,
        confirmation: confirmation,
        approved: plan.status === 'Approved' && confirmation.status === 'Approved'
    });
});

// Only the assigned agent can approve a traveller confirmation for the current version.
app.post('/trips/:id/approve', requireRole('agent'), async function(req, res) {
    const planId = cleanId(req.params.id);
    const plan = planId && await findPlanForAgent(planId, req);
    if (!plan || plan.status !== 'Shared') return res.status(404).render('not-found');
    const pending = await planConfirmationModel.findAll({
        plan_id: planId,
        plan_version: plan.version,
        status: 'Pending'
    });
    if (!pending.length) return res.status(409).send('There is no confirmation for the current proposal version.');
    await planConfirmationModel.update(pending[0].confirmation_id, {
        status: 'Approved',
        reviewed_by: req.session.uid,
        reviewed_at: new Date()
    });
    await tourPlanModel.update(planId, { status: 'Approved', updated_at: new Date() });
    res.redirect(`/trips/${planId}`);
});

// Agents see their own proposals; travellers browse all offers shared by agents.
app.get('/dashboard', function(req, res, next) {
    if (!req.session.loggedIn) return res.redirect('/login');
    next();
}, async function(req, res) {
    const filters = {
        search: cleanText(req.query.search, 100),
        status: planStatuses.includes(req.query.status) ? req.query.status : '',
        destination: cleanText(req.query.destination, 160),
        travellerId: req.session.role === 'agent' ? cleanId(req.query.traveller) : '',
        agentId: cleanId(req.query.agent),
        startAfter: cleanDate(req.query.start_after),
        startBefore: cleanDate(req.query.start_before),
        budgetMax: cleanBudget(req.query.budget_max),
        sort: Object.prototype.hasOwnProperty.call(sortOptions, req.query.sort) ? req.query.sort : 'recent'
    };

    const scopeConditions = [];
    const scopeValues = [];

    if (req.session.loggedIn && req.session.role === 'agent') {
        const agentId = await currentProfileId('agent', req.session.uid);
        scopeConditions.push(agentId ? 'p.agent_id = ?' : '1 = 0');
        if (agentId) scopeValues.push(agentId);
    } else if (req.session.loggedIn && req.session.role === 'traveller') {
        // Travellers can browse the catalogue of offers shared by any agent.
        scopeConditions.push("p.status IN ('Shared', 'Approved')");
    }

    const conditions = scopeConditions.slice();
    const values = scopeValues.slice();

    if (filters.search) {
        const term = `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`;
        if (req.session.role === 'traveller') {
            conditions.push('(p.reference_code LIKE ? OR p.title LIKE ? OR p.destination LIKE ? OR a.display_name LIKE ?)');
            values.push(term, term, term, term);
        } else {
            conditions.push('(p.reference_code LIKE ? OR p.title LIKE ? OR p.destination LIKE ? OR t.display_name LIKE ? OR a.display_name LIKE ?)');
            values.push(term, term, term, term, term);
        }
    }
    if (filters.status) {
        conditions.push('p.status = ?');
        values.push(filters.status);
    }
    if (filters.destination) {
        conditions.push('p.destination = ?');
        values.push(filters.destination);
    }
    if (filters.travellerId) {
        conditions.push('p.traveller_id = ?');
        values.push(filters.travellerId);
    }
    if (filters.agentId) {
        conditions.push('p.agent_id = ?');
        values.push(filters.agentId);
    }
    if (filters.startAfter) {
        conditions.push('p.start_date >= ?');
        values.push(filters.startAfter);
    }
    if (filters.startBefore) {
        conditions.push('p.start_date <= ?');
        values.push(filters.startBefore);
    }
    if (filters.budgetMax) {
        conditions.push('p.estimated_total <= ?');
        values.push(filters.budgetMax);
    }

    const feedbackCountSql = req.session.role === 'agent'
        ? "(SELECT COUNT(*) FROM traveller_feedback f WHERE f.plan_id = p.plan_id AND f.feedback_status = 'New')"
        : '0';
    const commentCountSql = req.session.role === 'agent'
        ? "(SELECT COUNT(*) FROM offer_comments c JOIN Users commenter ON commenter.user_id = c.user_id WHERE c.plan_id = p.plan_id AND c.comment_status = 'New' AND commenter.role = 'traveller')"
        : '0';
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const plansSql = `
        SELECT
            p.plan_id,
            p.reference_code,
            p.title,
            p.destination,
            p.start_date,
            p.end_date,
            DATE_FORMAT(p.start_date, '%d %b %Y') AS start_date_label,
            DATE_FORMAT(p.end_date, '%d %b %Y') AS end_date_label,
            DATEDIFF(p.end_date, p.start_date) + 1 AS duration_days,
            p.status,
            p.estimated_total,
            p.currency,
            DATE_FORMAT(p.updated_at, '%d %b %Y, %H:%i') AS updated_at_label,
            t.display_name AS traveller_name,
            a.display_name AS agent_name,
            (SELECT COUNT(*) FROM tour_days d WHERE d.plan_id = p.plan_id) AS day_count,
            (SELECT COUNT(*) FROM activities ac JOIN tour_days d ON d.day_id = ac.day_id WHERE d.plan_id = p.plan_id) AS activity_count,
            ${feedbackCountSql} AS new_feedback_count,
            ${commentCountSql} AS new_comment_count
        FROM tour_plans p
        JOIN travellers t ON t.traveller_id = p.traveller_id
        JOIN travel_agents a ON a.agent_id = p.agent_id
        ${where}
        ORDER BY ${sortOptions[filters.sort]}
        LIMIT 100`;

    try {
        const [plans, groupedStatuses, destinations, travellers, agents] = await Promise.all([
            db.query(plansSql, values),
            db.query(`SELECT p.status, COUNT(*) AS count
                FROM tour_plans p JOIN travellers t ON t.traveller_id = p.traveller_id
                JOIN travel_agents a ON a.agent_id = p.agent_id
                ${scopeConditions.length ? `WHERE ${scopeConditions.join(' AND ')}` : ''}
                GROUP BY p.status`, scopeValues),
            db.query(`SELECT DISTINCT p.destination FROM tour_plans p
                ${scopeConditions.length ? `WHERE ${scopeConditions.join(' AND ')}` : ''}
                ORDER BY p.destination`, scopeValues),
            req.session.role === 'traveller'
                ? Promise.resolve([])
                : db.query(`SELECT DISTINCT t.traveller_id, t.display_name FROM travellers t
                    JOIN tour_plans p ON p.traveller_id = t.traveller_id
                    ${scopeConditions.length ? `WHERE ${scopeConditions.join(' AND ')}` : ''}
                    ORDER BY t.display_name`, scopeValues),
            db.query(`SELECT DISTINCT a.agent_id, a.display_name FROM travel_agents a
                JOIN tour_plans p ON p.agent_id = a.agent_id
                ${scopeConditions.length ? `WHERE ${scopeConditions.join(' AND ')}` : ''}
                ORDER BY a.display_name`, scopeValues)
        ]);

        const countByStatus = Object.fromEntries(groupedStatuses.map(function(row) {
            return [row.status, Number(row.count)];
        }));
        const statusTotals = [
            { name: 'All plans', count: groupedStatuses.reduce(function(total, row) { return total + Number(row.count); }, 0) },
            ...planStatuses.map(function(name) {
                return { name: name, count: countByStatus[name] || 0 };
            })
        ];

        res.render('dashboard', {
            filters: filters,
            plans: plans.map(function(plan) {
                return Object.assign({}, plan, {
                    estimated_total_label: displayMoney(plan.estimated_total, plan.currency)
                });
            }),
            destinations: destinations.map(function(row) { return row.destination; }),
            travellers: travellers,
            agents: agents,
            statusTotals: statusTotals,
            loadError: ''
        });
    } catch (error) {
        console.error('Dashboard database read failed:', error.message);
        res.status(503).render('dashboard', {
            filters: filters,
            plans: [],
            destinations: [],
            travellers: [],
            agents: [],
            statusTotals: [
                { name: 'All plans', count: 0 },
                ...planStatuses.map(function(name) { return { name: name, count: 0 }; })
            ],
            loadError: 'The database is unavailable. Start MySQL and import sd2-db.sql to load the dashboard.'
        });
    }
});

// Approved proposals remain available to their assigned traveller in a searchable saved-trips view.
app.get('/saved-trips', requireRole('traveller'), async function(req, res) {
    const filters = {
        search: cleanText(req.query.search, 100),
        destination: cleanText(req.query.destination, 160)
    };
    try {
        const travellerId = await currentProfileId('traveller', req.session.uid);
        const conditions = ["p.status = 'Approved'", travellerId ? 'p.traveller_id = ?' : '1 = 0'];
        const values = travellerId ? [travellerId] : [];
        if (filters.search) {
            const term = `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`;
            conditions.push('(p.reference_code LIKE ? OR p.title LIKE ? OR p.destination LIKE ?)');
            values.push(term, term, term);
        }
        if (filters.destination) {
            conditions.push('p.destination = ?');
            values.push(filters.destination);
        }
        const where = `WHERE ${conditions.join(' AND ')}`;
        const [trips, destinations] = await Promise.all([
            db.query(`SELECT p.plan_id, p.reference_code, p.title, p.destination,
                    DATE_FORMAT(p.start_date, '%d %b %Y') AS start_date_label,
                    DATE_FORMAT(p.end_date, '%d %b %Y') AS end_date_label,
                    p.estimated_total, p.currency, p.status,
                    (SELECT COUNT(*) FROM tour_days d WHERE d.plan_id = p.plan_id) AS day_count
                FROM tour_plans p ${where}
                ORDER BY p.updated_at DESC, p.plan_id DESC LIMIT 100`, values),
            db.query(`SELECT DISTINCT p.destination FROM tour_plans p
                WHERE p.traveller_id = ? AND p.status = 'Approved' ORDER BY p.destination`,
            travellerId ? [travellerId] : [0])
        ]);
        res.render('saved-trips', {
            filters: filters,
            destinations: destinations.map(function(row) { return row.destination; }),
            trips: trips.map(function(trip) {
                return Object.assign({}, trip, {
                    estimated_total_label: displayMoney(trip.estimated_total, trip.currency)
                });
            }),
            loadError: ''
        });
    } catch (error) {
        console.error('Saved trips could not be loaded:', error.message);
        res.status(503).render('saved-trips', {
            filters: filters, destinations: [], trips: [], loadError: 'Saved trips are temporarily unavailable.'
        });
    }
});

// Read proposal details and related records after checking the viewer's access.
app.get('/trips/:id', async function(req, res) {
    if (!/^\d+$/.test(req.params.id)) return res.status(404).render('not-found');
    const planId = Number(req.params.id);

    try {
        const plans = await db.query(`
            SELECT p.*, DATE_FORMAT(p.start_date, '%d %B %Y') AS start_date_label,
                DATE_FORMAT(p.end_date, '%d %B %Y') AS end_date_label,
                DATE_FORMAT(p.updated_at, '%d %b %Y, %H:%i') AS updated_at_label,
                t.display_name AS traveller_name, t.party_size,
                a.display_name AS agent_name, a.speciality AS agent_speciality,
                agent_user.email AS agent_email, agent_user.phone AS agent_phone
            FROM tour_plans p
            JOIN travellers t ON t.traveller_id = p.traveller_id
            JOIN travel_agents a ON a.agent_id = p.agent_id
            LEFT JOIN Users agent_user ON agent_user.user_id = a.user_id
            WHERE p.plan_id = ?
            LIMIT 1`, [planId]);

        if (!plans.length) return res.status(404).render('not-found');
        const plan = plans[0];

        // Guests can only see proposals that an agent has shared or approved.
        if (!req.session.loggedIn && !['Shared', 'Approved'].includes(plan.status)) {
            return res.status(404).render('not-found');
        }

        if (req.session.loggedIn && req.session.role === 'agent') {
            const agentId = await currentProfileId('agent', req.session.uid);
            if (!agentId || Number(plan.agent_id) !== agentId) return res.status(404).render('not-found');
        }
        if (req.session.loggedIn && req.session.role === 'traveller'
            && !['Shared', 'Approved'].includes(plan.status)) {
            return res.status(404).render('not-found');
        }

        const [itineraryRows, flights, costs, videos, feedback, revisions, comments] = await Promise.all([
            db.query(`
                SELECT d.day_id, d.day_number, d.travel_date,
                    DATE_FORMAT(d.travel_date, '%a, %d %b %Y') AS travel_date_label,
                    d.city, d.summary, ac.activity_id, ac.start_time, ac.title AS activity_title,
                    ac.location, ac.notes AS activity_notes, ac.estimated_cost, ac.currency AS activity_currency
                FROM tour_days d
                LEFT JOIN activities ac ON ac.day_id = d.day_id
                WHERE d.plan_id = ?
                ORDER BY d.day_number, ac.start_time`, [planId]),
            db.query(`SELECT *, DATE_FORMAT(departure_date, '%d %b %Y') AS departure_date_label,
                DATE_FORMAT(return_date, '%d %b %Y') AS return_date_label
                FROM flight_estimates WHERE plan_id = ? LIMIT 1`, [planId]),
            db.query('SELECT * FROM trip_costs WHERE plan_id = ? ORDER BY cost_id', [planId]),
            db.query('SELECT * FROM travel_videos WHERE plan_id = ? ORDER BY video_id', [planId]),
            req.session.loggedIn && (req.session.role === 'agent'
                || (req.session.role === 'traveller'
                    && Number(plan.traveller_id) === await currentProfileId('traveller', req.session.uid)))
                ? db.query(`SELECT f.feedback_id, f.message, f.feedback_status,
                    DATE_FORMAT(f.submitted_at, '%d %b %Y, %H:%i') AS submitted_at_label,
                    f.day_id, d.day_number, d.city AS day_city, f.activity_id, ac.title AS activity_title
                    FROM traveller_feedback f
                    LEFT JOIN tour_days d ON d.day_id = f.day_id
                    LEFT JOIN activities ac ON ac.activity_id = f.activity_id
                    WHERE f.plan_id = ? ORDER BY f.submitted_at DESC`, [planId])
                : Promise.resolve([]),
            db.query(`SELECT plan_version, change_summary,
                    DATE_FORMAT(created_at, '%d %b %Y, %H:%i') AS created_at_label
                FROM plan_revisions WHERE plan_id = ? ORDER BY plan_version DESC`, [planId]),
            db.query(`SELECT c.comment_id, c.user_id, c.message, c.comment_status,
                    DATE_FORMAT(c.created_at, '%d %b %Y, %H:%i') AS created_at_label,
                    u.username AS author_name, u.role AS author_role
                FROM offer_comments c
                JOIN Users u ON u.user_id = c.user_id
                WHERE c.plan_id = ? ORDER BY c.created_at, c.comment_id`, [planId])
        ]);

        const daysByNumber = new Map();
        itineraryRows.forEach(function(row) {
            if (!daysByNumber.has(row.day_number)) {
                daysByNumber.set(row.day_number, {
                    day_id: row.day_id,
                    day_number: row.day_number,
                    travel_date_input: dateInput(row.travel_date),
                    travel_date_label: row.travel_date_label,
                    city: row.city,
                    summary: row.summary,
                    activities: []
                });
            }
            if (row.activity_id) {
                daysByNumber.get(row.day_number).activities.push(Object.assign({}, row, {
                    estimated_cost_label: displayMoney(row.estimated_cost, row.activity_currency)
                }));
            }
        });

        const agentId = req.session.loggedIn && req.session.role === 'agent'
            ? await currentProfileId('agent', req.session.uid)
            : null;
        const travellerId = req.session.loggedIn && req.session.role === 'traveller'
            ? await currentProfileId('traveller', req.session.uid)
            : null;
        const isAssignedTraveller = Boolean(travellerId && Number(plan.traveller_id) === travellerId);
        const pendingTravellerConfirmations = isAssignedTraveller
            ? await planConfirmationModel.findAll({
                plan_id: planId, user_id: req.session.uid, plan_version: plan.version, status: 'Pending'
            })
            : [];
        const pendingConfirmations = req.session.loggedIn && req.session.role === 'agent'
            ? await planConfirmationModel.findAll({ plan_id: planId, plan_version: plan.version, status: 'Pending' })
            : [];
        const canManage = Boolean(agentId && Number(plan.agent_id) === agentId);
        const canPostComment = Boolean(
            ['Shared', 'Approved'].includes(plan.status)
            && ((req.session.role === 'traveller' && travellerId)
                || (req.session.role === 'agent' && canManage))
        );
        const shareReadiness = canManage && plan.status === 'Draft'
            ? await getShareReadiness(planId)
            : null;

        res.render('trip-detail', {
            plan: Object.assign({}, plan, {
                estimated_total_label: displayMoney(plan.estimated_total, plan.currency),
                traveller_name: isAssignedTraveller || req.session.role === 'agent' ? plan.traveller_name : null,
                party_size: isAssignedTraveller || req.session.role === 'agent' ? plan.party_size : null
            }),
            days: Array.from(daysByNumber.values()),
            flights: flights[0] ? Object.assign({}, flights[0], {
                departure_date_input: dateInput(flights[0].departure_date),
                return_date_input: dateInput(flights[0].return_date)
            }) : null,
            costs: costs.map(function(cost) {
                return Object.assign({}, cost, { amount_label: displayMoney(cost.amount, cost.currency) });
            }),
            videos: videos.map(function(video) {
                return Object.assign({}, video, { safe_url: safeHttpsUrl(video.video_url) });
            }),
            feedback: feedback,
            revisions: revisions,
            comments: comments,
            canManage: canManage,
            canPostComment: canPostComment,
            showAgentContact: Boolean(req.session.loggedIn && req.session.role === 'traveller'),
            canRespond: Boolean(isAssignedTraveller && ['Shared', 'Approved'].includes(plan.status)),
            canConfirm: Boolean(isAssignedTraveller && plan.status === 'Shared' && !pendingTravellerConfirmations.length),
            hasPendingTravellerConfirmation: pendingTravellerConfirmations.length > 0,
            pendingConfirmation: pendingConfirmations.length > 0,
            confirmationReceived: req.query.confirmed === '1' && isAssignedTraveller && pendingTravellerConfirmations.length > 0,
            feedbackSent: req.query.feedback === 'sent' && isAssignedTraveller,
            backHref: req.query.from === 'saved' && isAssignedTraveller && plan.status === 'Approved'
                ? '/saved-trips'
                : '/dashboard',
            shareReadiness: shareReadiness,
            pageError: req.query.error === 'share'
                ? 'Complete the share checklist before sharing this proposal.'
                : (req.query.error === 'itinerary' ? 'Add at least one itinerary day before sharing.' : '')
        });
    } catch (error) {
        console.error('Trip detail database read failed:', error.message);
        res.status(503).render('service-unavailable');
    }
});

app.get('/health', async function(req, res) {
    try {
        await db.query('SELECT 1', []);
        res.status(200).json({ status: 'ok', database: 'connected' });
    } catch (error) {
        res.status(503).json({ status: 'unavailable', database: 'disconnected' });
    }
});

// Create a route for testing the db (example from the project scaffold)
app.get('/db_test', function(req, res) {
    const sql = 'select * from test_table';
    db.query(sql, []).then(function(results) {
        console.log(results);
        res.send(results);
    }).catch(function(error) {
        console.error('Database example route failed:', error.message);
        res.status(503).send('Database unavailable');
    });
});

// Create a route for /goodbye
// Responds to a 'GET' request
app.get('/goodbye', function(req, res) {
    res.send('Goodbye world!');
});

// Create a dynamic route for /hello/<name>, where name is any value provided by user
// At the end of the URL
// Responds to a 'GET' request
app.get('/hello/:name', function(req, res) {
    console.log(req.params);
    res.send('Hello ' + req.params.name);
});

// Convert database and route failures into a consistent response.
app.use(function(error, req, res, next) {
    console.error('Request failed:', error.message);
    if (res.headersSent) return next(error);
    res.status(500).send('The request could not be completed. Please try again.');
});

app.use(function(req, res) {
    res.status(404).render('not-found');
});

// Start server on port 3000
const port = Number(process.env.PORT || 3000);
app.listen(port, function() {
    console.log(`Server running at http://127.0.0.1:${port}/`);
});
