import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true
    },
    password: {
      type: String,
      required: true,
    },
    photo: {
      type: String,
      default: ''
    },
    // role: {
    //   type: String,
    //   default: 'user',
    // },
    role: { 
      type: String, 
      enum: ['tourist', 'guide'], 
      default: 'tourist',
      required: true 
    },
    phone: {
      type: String,
      default: ''
    },
    bio: {
      type: String,
      default: ''
    },
    age: {
      type: Number,
      default: null
    },
    interests: {
      type: String,
      default: ''
    },
    region: {
      type: String,
      default: ''
    },
    languages: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

// 复合唯一索引：同一个邮箱可以注册不同角色，但同一邮箱+角色组合必须唯一
userSchema.index({ email: 1, role: 1 }, { unique: true });
// 复合唯一索引：同一个用户名可以注册不同角色，但同一用户名+角色组合必须唯一
userSchema.index({ username: 1, role: 1 }, { unique: true });

export default mongoose.model('User', userSchema);