const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name:       { type: String, required: true, trim: true },
    email:      { type: String, required: true, unique: true, lowercase: true },
    password:   { type: String, required: true, minlength: 6, select: false },
    role:       { type: String, enum: ['admin', 'intern'], default: 'intern' },
    department: { type: String, trim: true },
    avatar:     { type: String, default: '' },

    // Track which projects this user is a member of
    projects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Project' }],

    // Online status (updated by socket events)
    isOnline:   { type: Boolean, default: false },
    lastSeen:   { type: Date,    default: Date.now },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.matchPassword = async function (entered) {
  return await bcrypt.compare(entered, this.password);
};

module.exports = mongoose.model('User', userSchema);
