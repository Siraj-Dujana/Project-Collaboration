const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },

    title:       { type: String, required: true, trim: true },
    description: { type: String, trim: true },

    // ── Assignment ───────────────────────────────────────────
    assignedTo: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // multiple assignees
    createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // ── Kanban ───────────────────────────────────────────────
    status: {
      type: String,
      enum: ['todo', 'in-progress', 'in-review', 'done'],
      default: 'todo',
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },

    deadline:   { type: Date },
    tags:       [{ type: String, trim: true }],

    // ── Collaboration ────────────────────────────────────────
    // Who is currently viewing/editing this task (live presence)
    activeUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    // Simple checklist items
    checklist: [
      {
        text:      { type: String },
        completed: { type: Boolean, default: false },
        completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      },
    ],

    // Task position in kanban column (for drag-drop ordering)
    position: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Task', taskSchema);
