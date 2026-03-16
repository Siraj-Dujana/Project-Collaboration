const Message = require('../models/Message');

// @desc   Get chat history for a project
// @route  GET /api/projects/:projectId/messages
const getMessages = async (req, res) => {
  try {
    const page  = parseInt(req.query.page)  || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip  = (page - 1) * limit;

    const messages = await Message.find({
      project:   req.params.projectId,
      isDeleted: false,
    })
      .populate('sender',  'name avatar')
      .populate('replyTo', 'content sender')
      .sort({ createdAt: -1 })  // newest first
      .skip(skip)
      .limit(limit);

    res.json({
      success: true,
      page,
      count: messages.length,
      data:  messages.reverse(), // return in chronological order
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Edit a message
// @route  PUT /api/projects/:projectId/messages/:messageId
const editMessage = async (req, res) => {
  try {
    const message = await Message.findOne({
      _id:     req.params.messageId,
      sender:  req.user._id,
      project: req.params.projectId,
    });

    if (!message) return res.status(404).json({ success: false, message: 'Message not found or not yours' });

    message.content  = req.body.content;
    message.editedAt = new Date();
    await message.save();

    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('message:edited', { message });

    res.json({ success: true, message: 'Message updated', data: message });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc   Delete (soft) a message
// @route  DELETE /api/projects/:projectId/messages/:messageId
const deleteMessage = async (req, res) => {
  try {
    const message = await Message.findOne({
      _id:    req.params.messageId,
      sender: req.user._id,
    });
    if (!message) return res.status(404).json({ success: false, message: 'Message not found or not yours' });

    message.isDeleted = true;
    message.content   = 'This message was deleted.';
    await message.save();

    const io = req.app.get('io');
    io.to(`project:${req.params.projectId}`).emit('message:deleted', { messageId: message._id });

    res.json({ success: true, message: 'Message deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = { getMessages, editMessage, deleteMessage };
