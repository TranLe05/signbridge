"""Cấu hình pipeline Recognition (Sign -> Text).

Đổi đường dẫn bằng biến môi trường: SIGN_DATA_DIR (thư mục video), SIGN_RUN_DIR (nơi ghi output).
Ngưỡng runtime (CONF_*, IDLE_MOTION...) CHƯA khóa: chỉ chốt sau khi benchmark trên test set độc lập (task A4).
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # ai-pipeline/
DATA_DIR = Path(os.environ.get("SIGN_DATA_DIR", ROOT.parent / "Test"))
RUN_DIR = Path(os.environ.get("SIGN_RUN_DIR", ROOT / "runs"))
REGISTRY_DIR = ROOT / "registry"  # sign_registry.csv + manifest.csv: nguồn sự thật, commit vào git

MODEL_TASK = ROOT / "cache" / "holistic_landmarker.task"
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/holistic_landmarker/"
             "holistic_landmarker/float16/1/holistic_landmarker.task")

# --- tiền xử lý / huấn luyện ---
PREPROCESS_VERSION = "pp2"  # pp1: frame_feat (gốc = giữa 2 vai, scale = rộng vai) + resample T; pp2: pp1 + nội suy tay bị mất (train.fill_hands)
FEATURE_DIM = 225           # pose 33*3 | tay trái 21*3 | tay phải 21*3
T = 32                      # độ dài chuỗi sau resample
MAX_FRAMES = 48             # số frame lấy mẫu tối đa mỗi video khi trích landmark
MIN_POSE_RATE = 0.6         # tỉ lệ frame có pose tối thiểu để video "QA usable"
MIN_HAND_RATE = 0.25        # tỉ lệ frame có tay tối thiểu để tính là "dùng tay đó" (0.5 loại 52/148 video chỉ vì có đoạn nghỉ đầu/cuối; xem evidence/B2)
SEED = 42

# --- runtime (realtime) ---
WINDOW = 48          # số frame giữ trong cửa sổ trượt
MIN_FILL = 16        # chưa đủ frame này thì chưa dự đoán (state loading)
STRIDE = 4           # dự đoán mỗi STRIDE frame, không dự đoán mỗi frame
NO_HAND_FRAMES = 8   # mất tay liên tiếp từng này frame -> no_hand
IDLE_MOTION = 0.02   # chuyển động tay trung bình < ngưỡng -> idle
CONF_ACCEPT = 0.5    # >= : recognized
CONF_UNKNOWN = 0.15  # < : unknown ; giữa hai ngưỡng: low_confidence
SMOOTH_K = 3         # cần K lần dự đoán liên tiếp cùng sign mới phát recognized
