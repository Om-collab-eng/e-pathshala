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

# Use correct credentials from .env
MYSQL = "mysql -S /run/mysqld/mysqld.sock -u librika_1_librika -p'kalatota@123' librika_1_librika"

# Check actual users table columns
out, err = run(f"{MYSQL} -e 'DESCRIBE users;' 2>&1")
print('=== users table schema ===')
print(out or err)

# Also check student_profiles
out2, err2 = run(f"{MYSQL} -e 'DESCRIBE student_profiles;' 2>&1")
print('=== student_profiles table schema ===')
print(out2 or err2)

# Check the new log file too
out3, err3 = run('tail -5 ~/persistent_app_8c12677a-0808-4c0c-8fb1-a1ff403c1380.log 2>/dev/null')
print('=== New PersistentApp log ===')
print(out3 or '(empty)')

ssh.close()
print('Done')
