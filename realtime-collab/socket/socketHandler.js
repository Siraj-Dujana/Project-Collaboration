const Message     = require('../models/Message');
const Task        = require('../models/Task');
const User        = require('../models/User');
const ActivityLog = require('../models/ActivityLog');

// Map of userId → Set of socketIds (a user can have multiple tabs open)
const onlineUsers = new Map();

const initSocket = (io) => {
  io.on('connection', (socket) => {
    const user = socket.user;
    console.log(`🔌 Connected: ${user.name} (${socket.id})`);

    // ── Track online presence ──────────────────────────────────
    if (!onlineUsers.has(user._id.toString())) {
      onlineUsers.set(user._id.toString(), new Set());
    }
    onlineUsers.get(user._id.toString()).add(socket.id);

    User.findByIdAndUpdate(user._id, { isOnline: true, lastSeen: new Date() }).exec();

    // ────────────────────────────────────────────────────────────
    //  JOIN / LEAVE PROJECT ROOM
    // ────────────────────────────────────────────────────────────

    // Client emits this when they open a project
    socket.on('project:join', async (projectId) => {
      socket.join(`project:${projectId}`);
      console.log(`  📂 ${user.name} joined project room: ${projectId}`);

      // Notify other members someone joined
      socket.to(`project:${projectId}`).emit('presence:joined', {
        user: { _id: user._id, name: user.name, avatar: user.avatar },
        projectId,
      });

      // Track active user on any tasks they open
      await Task.updateMany(
        { project: projectId, activeUsers: user._id },
        { $pull: { activeUsers: user._id } }
      );

      // Log activity
      await ActivityLog.create({
        project: projectId,
        user: user._id,
        action: 'user_joined',
        description: `${user.name} is now viewing the project`,
      });

      // Send current online members to the joining user
      const roomSockets = await io.in(`project:${projectId}`).fetchSockets();
      const onlineInRoom = roomSockets.map((s) => ({
        _id:    s.user._id,
        name:   s.user.name,
        avatar: s.user.avatar,
      }));
      socket.emit('presence:online_members', { projectId, members: onlineInRoom });
    });

    // Client emits this when they leave/close a project
    socket.on('project:leave', (projectId) => {
      socket.leave(`project:${projectId}`);
      socket.to(`project:${projectId}`).emit('presence:left', {
        user: { _id: user._id, name: user.name },
        projectId,
      });
      console.log(`  🚪 ${user.name} left project room: ${projectId}`);
    });

    // ────────────────────────────────────────────────────────────
    //  REAL-TIME CHAT
    // ────────────────────────────────────────────────────────────

    // Client sends a message
    socket.on('message:send', async ({ projectId, content, replyTo }) => {
      try {
        if (!content || !content.trim()) return;

        const message = await Message.create({
          project: projectId,
          sender:  user._id,
          content: content.trim(),
          replyTo: replyTo || null,
        });

        const populated = await message.populate([
          { path: 'sender',  select: 'name avatar' },
          { path: 'replyTo', select: 'content sender' },
        ]);

        // Broadcast to everyone in the project room (including sender)
        io.to(`project:${projectId}`).emit('message:received', { message: populated });
      } catch (err) {
        socket.emit('error', { message: err.message });
      }
    });

    // Typing indicator
    socket.on('message:typing', ({ projectId }) => {
      socket.to(`project:${projectId}`).emit('message:typing', {
        user: { _id: user._id, name: user.name },
        projectId,
      });
    });

    socket.on('message:stop_typing', ({ projectId }) => {
      socket.to(`project:${projectId}`).emit('message:stop_typing', {
        userId: user._id,
        projectId,
      });
    });

    // ────────────────────────────────────────────────────────────
    //  TASK REAL-TIME COLLABORATION
    // ────────────────────────────────────────────────────────────

    // User opens a task — show live "who's viewing"
    socket.on('task:open', async ({ projectId, taskId }) => {
      socket.join(`task:${taskId}`);
      await Task.findByIdAndUpdate(taskId, { $addToSet: { activeUsers: user._id } });

      socket.to(`project:${projectId}`).emit('task:user_viewing', {
        taskId,
        user: { _id: user._id, name: user.name, avatar: user.avatar },
      });
    });

    // User closes a task
    socket.on('task:close', async ({ projectId, taskId }) => {
      socket.leave(`task:${taskId}`);
      await Task.findByIdAndUpdate(taskId, { $pull: { activeUsers: user._id } });

      socket.to(`project:${projectId}`).emit('task:user_left', {
        taskId,
        userId: user._id,
      });
    });

    // Quick status update via socket (drag-drop on kanban)
    socket.on('task:move', async ({ projectId, taskId, newStatus }) => {
      try {
        const allowedStatuses = ['todo', 'in-progress', 'in-review', 'done'];
        if (!allowedStatuses.includes(newStatus)) return;

        const task = await Task.findByIdAndUpdate(
          taskId,
          { status: newStatus },
          { new: true }
        ).populate('assignedTo', 'name avatar');

        await ActivityLog.create({
          project: projectId, user: user._id,
          action: 'task_status_changed',
          description: `${user.name} moved "${task.title}" to ${newStatus}`,
          resourceType: 'task', resourceId: taskId,
        });

        // Broadcast to all project members
        io.to(`project:${projectId}`).emit('task:moved', {
          taskId,
          newStatus,
          task,
          movedBy: { _id: user._id, name: user.name },
        });
      } catch (err) {
        socket.emit('error', { message: err.message });
      }
    });

    // ────────────────────────────────────────────────────────────
    //  DISCONNECT
    // ────────────────────────────────────────────────────────────
    socket.on('disconnect', async () => {
      console.log(`❌ Disconnected: ${user.name} (${socket.id})`);

      const userSockets = onlineUsers.get(user._id.toString());
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          // User has no more open connections — mark offline
          onlineUsers.delete(user._id.toString());
          await User.findByIdAndUpdate(user._id, { isOnline: false, lastSeen: new Date() });

          // Notify all rooms this user was in
          socket.rooms.forEach((room) => {
            if (room.startsWith('project:')) {
              io.to(room).emit('presence:offline', { userId: user._id });
            }
          });
        }
      }

      // Remove from all task active users
      await Task.updateMany(
        { activeUsers: user._id },
        { $pull: { activeUsers: user._id } }
      );
    });
  });
};

module.exports = { initSocket };
