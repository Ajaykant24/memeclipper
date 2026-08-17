import os
import sys

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

# main.py requires AUTH_SECRET to be set at import time (fails fast otherwise,
# same as it does in production if the deploy is misconfigured).
os.environ.setdefault("AUTH_SECRET", "test-only-secret-do-not-use-in-production-32chars")
