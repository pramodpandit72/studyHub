import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import env from './config/env.js';
import { corsOriginHandler } from './config/cors.js';
import { generalLimiter } from './middleware/rateLimit.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import meetingRoutes from './routes/meeting.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import mockTestRoutes from './routes/mockTest.routes.js';
import textShareRoutes from './routes/textShare.routes.js';

const app = express();

// Trust reverse proxy (Render, Vercel, Cloudflare, Nginx) so client IP is accurately recorded
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

app.use(cors({
  origin: corsOriginHandler,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(compression());
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: true, limit: '200kb' }));
app.use(cookieParser());

// Defense-in-depth NoSQL operator sanitization ($ and . prefixed/dotted keys)
const sanitizeObject = (obj) => {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach(sanitizeObject);
    return;
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete obj[key];
    } else {
      sanitizeObject(obj[key]);
    }
  }
};
app.use((req, res, next) => {
  sanitizeObject(req.body);
  sanitizeObject(req.query);
  sanitizeObject(req.params);
  next();
});

app.use(generalLimiter);

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'StudyHub Backend API is live and operational.',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      meetings: '/api/meetings',
    },
  });
});

app.get('/api', (req, res) => {
  res.json({ success: true, message: 'StudyHub API root.' });
});

app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'StudyHub API is running.' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/mock-tests', mockTestRoutes);
app.use('/api/share', textShareRoutes);


app.use(notFound);
app.use(errorHandler);

export default app;

