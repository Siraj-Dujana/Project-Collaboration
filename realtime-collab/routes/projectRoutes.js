const express = require('express');
const router  = express.Router();
const {
  createProject, getMyProjects, getProjectById,
  updateProject, addMember, removeMember, deleteProject, getActivity,
} = require('../controllers/projectController');
const { protect, projectMember } = require('../middleware/authMiddleware');

router.post('/',                                  protect, createProject);
router.get('/',                                   protect, getMyProjects);
router.get('/:id',                                protect, projectMember, getProjectById);
router.put('/:id',                                protect, projectMember, updateProject);
router.delete('/:id',                             protect, deleteProject);
router.post('/:id/members',                       protect, projectMember, addMember);
router.delete('/:id/members/:userId',             protect, projectMember, removeMember);
router.get('/:projectId/activity',               protect, projectMember, getActivity);

module.exports = router;
