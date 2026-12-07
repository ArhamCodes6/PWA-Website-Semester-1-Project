const mongoose = require('mongoose');

let isConnected = false;

async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pricetrail';
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    isConnected = true;
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 6000
  });

  isConnected = true;
  return mongoose.connection;
}

function getDBStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
    name: mongoose.connection.name || 'pricetrail',
    host: mongoose.connection.host || '127.0.0.1'
  };
}

module.exports = { connectDB, getDBStatus };
