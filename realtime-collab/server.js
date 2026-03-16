const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const dotenv     = require('dotenv');
const connectDB  = require('./config/db');
const { socketAuth }  = require('./middleware/authMiddleware');
const { initSocket }  = require('./socket/socketHandler');

dotenv.config();
connectDB();

const app    = express();
const server = http.createServer(app);  // wrap express in http server for Socket.IO

// ── Socket.IO setup ──────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin:  process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
    methods: ['GET', 'POST'],
  },
});

// Authenticate every socket connection with JWT
io.use(socketAuth);

// Initialize all socket event handlers
initSocket(io);

// Attach io to app so controllers can emit events
app.set('io', io);

// ── HTTP Middleware ──────────────────────────────────────────
app.use(express.json());

// ── Routes ───────────────────────────────────────────────────
app.use('/api/auth',                     require('./routes/authRoutes'));
app.use('/api/projects',                 require('./routes/projectRoutes'));
app.use('/api/projects/:projectId',      require('./routes/projectNestedRoutes'));

// Health check
app.get('/', (req, res) => {
  res.json({ message: 'Real-Time Collaboration API is running 🚀' });
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT} — WebSocket ready 🔌`));
