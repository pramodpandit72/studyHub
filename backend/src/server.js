import { createServer } from 'http';
import { Server } from 'socket.io';
import app from './app.js';
import connectDB from './config/db.js';
import env from './config/env.js';
import { corsOriginHandler } from './config/cors.js';
import { setupMeetingSocket } from './socket/meeting.socket.js';

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: corsOriginHandler,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  maxHttpBufferSize: 8e6,
  pingTimeout: 60000,
  pingInterval: 25000,
});

setupMeetingSocket(io);

const start = async () => {
  await connectDB();
  httpServer.listen(env.PORT, () => {
    console.log(`StudyHub server running on port ${env.PORT}`);
    console.log(`Environment: ${env.NODE_ENV}`);
  });
};

start();
