import paramiko

host = '45.199.139.18'
user = 'librika_1'
pwd = 'Kalatota@123'

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, username=user, password=pwd, timeout=30)

def run(cmd, timeout=30):
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode()
    err = stderr.read().decode()
    return out, err

MYSQL = "mysql -S /run/mysqld/mysqld.sock -u librika_1_librika -p'kalatota@123' librika_1_librika"

print('=== STEP 1: Add missing username column ===')
sql = """
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(100) NULL AFTER email;
"""
out, err = run(f"{MYSQL} -e \"{sql}\" 2>&1")
print(out or err or 'OK')

print('=== STEP 2: Verify column added ===')
out2, err2 = run(f"{MYSQL} -e \"SELECT COUNT(*) FROM users;\" 2>&1")
print('User count:', out2)

out3, err3 = run(f"{MYSQL} -e \"SHOW COLUMNS FROM users LIKE 'username';\" 2>&1")
print('username column:', out3 or err3)

print('=== STEP 3: Populate username from phone/email for existing users ===')
# Set username = phone if username is null (so existing users can still login)
sql2 = """
UPDATE users SET username = phone WHERE username IS NULL OR username = '' AND phone IS NOT NULL AND phone != '';
"""
out4, err4 = run(f"{MYSQL} -e \"{sql2}\" 2>&1")
print('Updated username from phone:', out4 or err4 or 'OK')

print('=== STEP 4: Check new log file for latest app errors ===')
out5, err5 = run('cat ~/persistent_app_8c12677a-0808-4c0c-8fb1-a1ff403c1380.log 2>/dev/null')
print(out5 or '(empty)')

ssh.close()
print('Done')
