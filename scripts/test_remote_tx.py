import paramiko
import sys
import io

if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('45.199.139.18', port=22, username='librika_1', password='Kalatota@123', timeout=30)

cmd = """cd public_html && export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \\. "$NVM_DIR/nvm.sh" && node -e "const db = require('./db'); (async () => {
  try {
    await db.query('START TRANSACTION');
    console.log('START TRANSACTION succeeded');
    await db.query('COMMIT');
    console.log('COMMIT succeeded');
  } catch(e) { console.error('START TRANSACTION failed:', e.message); }
  try {
    await db.query('BEGIN TRANSACTION');
    console.log('BEGIN TRANSACTION succeeded');
    await db.query('COMMIT');
  } catch(e) { console.error('BEGIN TRANSACTION failed:', e.message); }
  process.exit(0);
})();" """

stdin, stdout, stderr = ssh.exec_command(cmd)
print("STDOUT:\n" + stdout.read().decode('utf-8', errors='ignore'))
print("STDERR:\n" + stderr.read().decode('utf-8', errors='ignore'))
ssh.close()
