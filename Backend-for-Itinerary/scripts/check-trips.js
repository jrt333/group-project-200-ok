import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI;

async function main() {
  await mongoose.connect(MONGO_URI);

  const Trip = mongoose.model('Trip', new mongoose.Schema({
    userId: mongoose.Schema.Types.ObjectId,
    title: String,
    destination: String,
    startDate: Date,
    endDate: Date,
    duration: Number,
    state: String,
    isFavourited: Boolean,
    createdAt: Date,
    updatedAt: Date
  }, { collection: 'trips' }));

  const total = await Trip.countDocuments();
  console.log('\n📊 Trip 集合总数量:', total);

  if (total === 0) {
    console.log('❌ 数据库中没有任何行程记录');
  } else {
    const recent = await Trip.find().sort({ createdAt: -1 }).limit(10).lean();
    console.log('\n📋 最近 10 条行程（按时间倒序）:\n');
    recent.forEach((trip, i) => {
      console.log(`  [${i + 1}] ${trip.title || '未命名'}`);
      console.log(`      目的地: ${trip.destination || 'N/A'}`);
      console.log(`      状态:   ${trip.state || 'N/A'}`);
      console.log(`      创建:   ${trip.createdAt ? new Date(trip.createdAt).toLocaleString('zh-CN') : 'N/A'}`);
      console.log(`      更新:   ${trip.updatedAt ? new Date(trip.updatedAt).toLocaleString('zh-CN') : 'N/A'}`);
      console.log('');
    });
  }

  // 按状态统计
  const states = await Trip.aggregate([
    { $group: { _id: '$state', count: { $sum: 1 } } }
  ]);
  console.log('📈 按状态统计:');
  states.forEach(s => console.log(`      ${s._id || 'null'}: ${s.count}`));

  await mongoose.disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });
