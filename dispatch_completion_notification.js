const notificationService = require('./services/notificationService');

async function dispatch() {
  console.log('Dispatching global completion notification to Librika...');
  try {
    const res = await notificationService.notifyAll({
      title: 'Librika Status Update',
      message: 'DONE DONE DONE all three things done but not pushed',
      type: 'success',
      url: '/admin'
    });
    console.log('✅ Global notification dispatched successfully:', res);
  } catch (err) {
    console.error('Error dispatching global notification:', err.message);
  }
}

dispatch().then(() => process.exit(0));
