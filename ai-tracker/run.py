"""
Launcher cục bộ cho AI Tracker (bản độc lập, không tự cập nhật từ GitHub ngoài).
Sử dụng: python run.py
"""
import os
import sys
import subprocess

LOCAL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "AIbongro.py")

if not os.path.exists(LOCAL_FILE):
    print(f"[Lỗi] Không tìm thấy file {LOCAL_FILE}!")
    sys.exit(1)

subprocess.run([sys.executable, LOCAL_FILE, *sys.argv[1:]])
