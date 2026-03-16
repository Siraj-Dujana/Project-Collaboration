const Project     = require('../models/Project');
const User        = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const Message     = require('../models/Message');

// ── Helper: log activity ─────────────────────────────────────
const logActivity = async (projectId, userId, action, description, resourceType, resourceId) => {
  await ActivityLog.create({ project: projectId, user: userId, action, description, resourceType, resourceId });
};

// @desc   Create a project
// @route  POST /api/projects
const createProject = async (req, res) => {
  try {
    const { name, description, color, deadline, tags } = req.body;

    const project = await Project.create({
      name, description, color, deadline, tags,
      owner: req.user._id,
      members: [{ user: req.user._id, role: 'owner' }],
    });

    // Add project to owner's list
    await User.findByIdAndUpdate(req.user._id, { $addToSet: { projects: project._id } });

    await logActivity(project._id, req.user._id, 'project_created',
      `${req.user.name} created the project "${name}"`);

    // Post system message
    await Message.create({
      project: project._id,
      sender:  req.user._id,
      content: `🚀 Project "${name}" was created by ${req.user.name}. Welcome!`,
      type:    'system',
    });

    res.status(201).json({ success: true, message: 'Project created', data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Get all projects for the logged-in user
// @route  GET /api/projects
const getMyProjects = async (req, res) => {
  try {
    const projects = await Project.find({
      'members.user': req.user._id,
    })
      .populate('owner', 'name email avatar')
      .populate('members.user', 'name email avatar isOnline')
      .sort({ updatedAt: -1 });

    res.json({ success: true, count: projects.length, data: projects });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Get single project
// @route  GET /api/projects/:id
const getProjectById = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id)
      .populate('owner', 'name email avatar')
      .populate('members.user', 'name email avatar department isOnline lastSeen');

    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    res.json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Update project
// @route  PUT /api/projects/:id
const updateProject = async (req, res) => {
  try {
    const project = await Project.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    // Emit update via socket (io attached to app in server.js)
    const io = req.app.get('io');
    io.to(`project:${project._id}`).emit('project:updated', { project });

    res.json({ success: true, message: 'Project updated', data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Add a member to project
// @route  POST /api/projects/:id/members
const addMember = async (req, res) => {
  try {
    const { userId, role } = req.body;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    const alreadyMember = project.members.some((m) => m.user.toString() === userId);
    if (alreadyMember) return res.status(400).json({ success: false, message: 'User is already a member' });

    const newUser = await User.findById(userId);
    if (!newUser) return res.status(404).json({ success: false, message: 'User not found' });

    project.members.push({ user: userId, role: role || 'editor' });
    await project.save();

    await User.findByIdAndUpdate(userId, { $addToSet: { projects: project._id } });

    await logActivity(project._id, req.user._id, 'member_added',
      `${req.user.name} added ${newUser.name} to the project`);

    await Message.create({
      project: project._id, sender: req.user._id,
      content: `👋 ${newUser.name} was added to the project by ${req.user.name}.`,
      type: 'system',
    });

    const io = req.app.get('io');
    io.to(`project:${project._id}`).emit('project:member_added', {
      member: { user: { _id: newUser._id, name: newUser.name, avatar: newUser.avatar }, role: role || 'editor' },
    });

    res.json({ success: true, message: `${newUser.name} added to project`, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Remove a member from project
// @route  DELETE /api/projects/:id/members/:userId
const removeMember = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    if (project.owner.toString() === req.params.userId)
      return res.status(400).json({ success: false, message: 'Cannot remove the project owner' });

    project.members = project.members.filter((m) => m.user.toString() !== req.params.userId);
    await project.save();

    await User.findByIdAndUpdate(req.params.userId, { $pull: { projects: project._id } });

    const removedUser = await User.findById(req.params.userId);

    await logActivity(project._id, req.user._id, 'member_removed',
      `${req.user.name} removed ${removedUser?.name || 'a user'} from the project`);

    const io = req.app.get('io');
    io.to(`project:${project._id}`).emit('project:member_removed', { userId: req.params.userId });

    res.json({ success: true, message: 'Member removed from project' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Delete project
// @route  DELETE /api/projects/:id
const deleteProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    if (project.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin')
      return res.status(403).json({ success: false, message: 'Only the project owner can delete it' });

    await project.deleteOne();

    const io = req.app.get('io');
    io.to(`project:${project._id}`).emit('project:deleted', { projectId: project._id });

    res.json({ success: true, message: 'Project deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Get project activity feed
// @route  GET /api/projects/:projectId/activity
const getActivity = async (req, res) => {
  try {
    const logs = await ActivityLog.find({ project: req.params.projectId })
      .populate('user', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ success: true, count: logs.length, data: logs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = { createProject, getMyProjects, getProjectById, updateProject, addMember, removeMember, deleteProject, getActivity };
