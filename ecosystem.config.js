module.exports = {
  apps: [
    {
      name: "family-time-prod",
      script: "uv",
      args: "--directory backend run python -m app",
      interpreter: "none",
      cwd: "./",
      env: {
        APP_ENV: "production",
        PORT: "8100",
      },
      autorestart: true,
      watch: false,
      max_memory_restart: "500M",
      error_file: "data/logs/pm2-err.log",
      out_file: "data/logs/pm2-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
    {
      name: "family-time-gh-runner",
      script: "actions-runner/run.sh",
      cwd: "./",
      autorestart: true,
      cron_restart: "0 4 * * 0",
      watch: false,
      error_file: "data/logs/runner-err.log",
      out_file: "data/logs/runner-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
  ],
};
