const Task        = require('../models/Task');
const Project     = require('../models/Project');
const ActivityLog = require('../models/ActivityLog');

const logActivity = async (projectId, userId, action, description, resourceId) => {
  await ActivityLog.create({ project: projectId, user: userId, action, description, resourceType: 'task', resourceId });
};

// @desc   Create a task in a project
// @route  POST /api/projects/:projectId/tasks
const createTask = async (req, res) => {
  try {
    const { title, description, assignedTo, deadline, priority, tags, status } = req.body;

    const task = await Task.create({
      project: req.params.projectId,
      title, description, assignedTo, deadline, priority, tags,
      status: status || 'todo',
      createdBy: req.user._id,
    });

    // Update project task count
    await Project.findByIdAndUpdate(req.params.projectId, { $inc: { totalTasks: 1 } });

    await logActivity(req.params.projectId, req.user._id, 'task_created',
      `${req.user.name} created task "${title}"`, task._id);

    const populated = await task.populate([
      { path: 'assignedTo', select: 'name avatar' },
      { path: 'createdBy',  select: 'name avatar' },
    ]);

    // Broadcast to all project members in real-time
    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('task:created', { task: populated });

    res.status(201).json({ success: true, message: 'Task created', data: populated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Get all tasks for a project (kanban board)
// @route  GET /api/projects/:projectId/tasks
const getProjectTasks = async (req, res) => {
  try {
    const { status, assignedTo, priority } = req.query;
    const query = { project: req.params.projectId };
    if (status)     query.status     = status;
    if (assignedTo) query.assignedTo = assignedTo;
    if (priority)   query.priority   = priority;

    const tasks = await Task.find(query)
      .populate('assignedTo', 'name avatar email')
      .populate('createdBy',  'name avatar')
      .sort({ position: 1, createdAt: -1 });

    // Group into kanban columns
    const kanban = {
      todo:        tasks.filter((t) => t.status === 'todo'),
      'in-progress': tasks.filter((t) => t.status === 'in-progress'),
      'in-review': tasks.filter((t) => t.status === 'in-review'),
      done:        tasks.filter((t) => t.status === 'done'),
    };

    res.json({ success: true, total: tasks.length, kanban, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Get single task
// @route  GET /api/projects/:projectId/tasks/:taskId
const getTaskById = async (req, res) => {
  try {
    const task = await Task.findOne({ _id: req.params.taskId, project: req.params.projectId })
      .populate('assignedTo', 'name avatar email')
      .populate('createdBy',  'name avatar')
      .populate('activeUsers','name avatar');

    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    res.json({ success: true, data: task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Update task (status, assignee, details, checklist)
// @route  PUT /api/projects/:projectId/tasks/:taskId
const updateTask = async (req, res) => {
  try {
    const oldTask = await Task.findById(req.params.taskId);
    if (!oldTask) return res.status(404).json({ success: false, message: 'Task not found' });

    const oldStatus = oldTask.status;

    const task = await Task.findByIdAndUpdate(req.params.taskId, req.body, { new: true })
      .populate('assignedTo', 'name avatar email')
      .populate('createdBy',  'name avatar');

    // Track status change specifically
    let action = 'task_updated';
    let description = `${req.user.name} updated task "${task.title}"`;

    if (req.body.status && req.body.status !== oldStatus) {
      action = 'task_status_changed';
      description = `${req.user.name} moved "${task.title}" from ${oldStatus} → ${req.body.status}`;

      // Update completed count on project
      if (req.body.status === 'done') {
        await Project.findByIdAndUpdate(req.params.projectId, { $inc: { completedTasks: 1 } });
      } else if (oldStatus === 'done') {
        await Project.findByIdAndUpdate(req.params.projectId, { $inc: { completedTasks: -1 } });
      }
    }

    await logActivity(req.params.projectId, req.user._id, action, description, task._id);

    // Broadcast update in real-time
    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('task:updated', {
      task,
      changedBy: { _id: req.user._id, name: req.user.name },
    });

    res.json({ success: true, message: 'Task updated', data: task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Toggle checklist item
// @route  PATCH /api/projects/:projectId/tasks/:taskId/checklist/:itemIndex
const toggleChecklistItem = async (req, res) => {
  try {
    const task = await Task.findById(req.params.taskId);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });

    const idx = parseInt(req.params.itemIndex);
    if (!task.checklist[idx]) return res.status(400).json({ success: false, message: 'Checklist item not found' });

    task.checklist[idx].completed   = !task.checklist[idx].completed;
    task.checklist[idx].completedBy = task.checklist[idx].completed ? req.user._id : null;
    await task.save();

    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('task:checklist_updated', {
      taskId: task._id, checklist: task.checklist,
      updatedBy: { _id: req.user._id, name: req.user.name },
    });

    res.json({ success: true, message: 'Checklist updated', data: task.checklist });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Delete a task
// @route  DELETE /api/projects/:projectId/tasks/:taskId
const deleteTask = async (req, res) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.taskId);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });

    await Project.findByIdAndUpdate(req.params.projectId, { $inc: { totalTasks: -1 } });

    await logActivity(req.params.projectId, req.user._id, 'task_deleted',
      `${req.user.name} deleted task "${task.title}"`);

    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('task:deleted', { taskId: task._id });

    res.json({ success: true, message: 'Task deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = { createTask, getProjectTasks, getTaskById, updateTask, toggleChecklistItem, deleteTask };
