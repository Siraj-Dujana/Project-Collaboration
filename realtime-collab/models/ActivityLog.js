const mongoose = require('mongoose');

// Every action in a project is logged here and broadcast via Socket.IO
const activitySchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    action: {
      type: String,
      enum: [
        'project_created',
        'member_added',
        'member_removed',
        'task_created',
        'task_updated',
        'task_status_changed',
        'task_assigned',
        'task_deleted',
        'checklist_updated',
        'message_sent',
        'user_joined',
        'user_left',
      ],
      required: true,
    },
    // Human-readable description e.g. "Ali moved task 'Design Login Page' to In Progress"
    description: { type: String, required: true },

    // Optional reference to the affected resource
    resourceType: { type: String },  // 'task', 'message', etc.
    resourceId:   { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ActivityLog', activitySchema);
