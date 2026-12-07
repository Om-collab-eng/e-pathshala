import paramiko, time

host = '45.199.139.18'
user = 'librika_1'
pwd = 'Kalatota@123'

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, username=user, password=pwd, timeout=30)

def run(cmd):
    _, stdout, stderr = ssh.exec_command(cmd, timeout=30)
    out = stdout.read().decode()
    err = stderr.read().decode()
    return out, err

# Check if node is running
out, err = run('ps aux | grep node | grep -v grep')
print('=== Node processes ===')
print(out or '(none)')

# Check port
out, err = run('ss -tlnp 2>/dev/null | grep 3000')
print('=== Port 3000 ===')
print(out)

# Try internal curl
out, err = run('curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/login')
print('=== Internal HTTP status ===')
print(out)

# Check persistent app log
out, err = run('ls ~/persistent_app_*.log 2>/dev/null')
print('=== PersistentApp log files ===')
print(out)

out, err = run('tail -30 ~/persistent_app_e7a283b2-1ad5-43da-abe0-b1aeae2f5bb0.log 2>/dev/null')
print('=== PersistentApp log tail ===')
print(out or err)

ssh.close()
print('Done')
