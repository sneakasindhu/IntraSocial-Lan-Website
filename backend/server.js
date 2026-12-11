require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const peopleRoutes = require('./routes/peopleRoutes');
const postsRoutes = require('./routes/postsRoutes');

const app = express();
const port = Number(process.env.PORT || 5000);
const allowedOrigins = [process.env.CLIENT_ORIGIN, ...(process.env.LAN_ORIGINS || '').split(',')]
	.filter(Boolean)
	.map((origin) => origin.trim())
	.filter(Boolean);

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
	origin(origin, callback) {
		if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
		return callback(new Error('Origin is not allowed by CORS'));
	},
	credentials: true,
}));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false });
for (const path of ['/login', '/register', '/forgot-password', '/reset-password', '/logout']) {
	app.use(`/api/auth${path}`, authRateLimit);
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'intrasocial-api' }));
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/people', peopleRoutes);
app.use('/api/posts', postsRoutes);
app.use((err, _req, res, _next) => {
	console.error(err.message);
	res.status(500).json({ message: 'An unexpected server error occurred.' });
});

if (process.env.NODE_ENV !== 'test') {
	if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('replace-with-')) {
		throw new Error('JWT_SECRET must be set to at least 32 characters.');
	}
	app.listen(port, '0.0.0.0', () => console.log(`IntraSocial API listening on 0.0.0.0:${port}`));
}

module.exports = app;
