module.exports = {
  apps : [{
    name: "librika",
    script: "server_new.js",
    exec_mode: "fork",
    instances: 1,
    interpreter: "node",
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: "production",
      PORT: 5001,
      SQLITE_DB: "library_v3.db"
    }
  }]
};
