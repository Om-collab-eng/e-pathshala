import paramiko
import sys
import io

if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('45.199.139.18', port=22, username='librika_1', password='Kalatota@123', timeout=15)

def run(cmd):
    print(f"=== {cmd} ===")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode('utf-8', errors='ignore')
    if out.strip():
        print(out.strip())

run("ls -la ~/ 2>/dev/null || true")
run("ls -la /var/www/4aa576bf-3490-4124-b9f3-ca7fc077f43d/ 2>/dev/null || true")
run("cat setup_vps.sh 2>/dev/null || true")

ssh.close()
