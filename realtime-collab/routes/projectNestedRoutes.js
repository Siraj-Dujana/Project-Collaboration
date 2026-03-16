const express = require('express');
const router  = express.Router({ mergeParams: true }); // mergeParams for :projectId
const {
  createTask, getProjectTasks, getTaskById,
  updateTask, toggleChecklistItem, deleteTask,
} = require('../controllers/taskController');
const { getMessages, editMessage, deleteMessage } = require('../controllers/messageController');
const { protect, projectMember } = require('../middleware/authMiddleware');

// All routes require login + project membership
router.use(protect, projectMember);

// ── Tasks ────────────────────────────────────────────────────
router.post('/tasks',                                   createTask);
router.get('/tasks',                                    getProjectTasks);
router.get('/tasks/:taskId',                            getTaskById);
router.put('/tasks/:taskId',                            updateTask);
router.patch('/tasks/:taskId/checklist/:itemIndex',     toggleChecklistItem);
router.delete('/tasks/:taskId',                         deleteTask);

// ── Messages (chat history) ──────────────────────────────────
router.get('/messages',                                 getMessages);
router.put('/messages/:messageId',                      editMessage);
router.delete('/messages/:messageId',                   deleteMessage);

module.exports = router;
