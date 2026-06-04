import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const dropIndexes = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB connected');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    // List all indexes
    const indexes = await usersCollection.indexes();
    console.log('Current indexes:', indexes.map(i => i.name));

    // Drop old username_1 index if exists
    try {
      await usersCollection.dropIndex('username_1');
      console.log('Dropped username_1 index');
    } catch (e) {
      console.log('username_1 index not found or already dropped:', e.message);
    }

    // Drop old email_1 index if still exists
    try {
      await usersCollection.dropIndex('email_1');
      console.log('Dropped email_1 index');
    } catch (e) {
      console.log('email_1 index not found or already dropped:', e.message);
    }

    console.log('Done!');
    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
};

dropIndexes();
