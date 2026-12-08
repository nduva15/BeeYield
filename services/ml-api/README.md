# BeeYield Vision ML Service (`services/ml-api`)

Computer vision training and FastAPI inference microservice for detecting **Varroa mites, deformed wings (DWV), pollen-carrying bees, wasps/invaders, brood symptoms, and BeeImage hive health states**.

Wired directly to BeeYield's existing `/api/v1/image/analyze` endpoint via `ML_API_URL`.

## 1. Install Dependencies

```bash
cd services/ml-api
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
```

## 2. Download & Prepare Datasets

### BeeImage (Jenny Yang — Kaggle)
Configure `~/.kaggle/kaggle.json` (or `KAGGLE_USERNAME` + `KAGGLE_KEY`), then run:

```bash
python training/download_datasets.py --dataset beeimage --output-dir data/beeimage
```

This creates stratified `train.csv`, `val.csv`, and `test.csv` splits under `data/beeimage/splits/`.

### Varroa / Pest Object Detection (YOLO Format)
Initialize the folder structure and `dataset.yaml` template:

```bash
python training/download_datasets.py --init-yolo-template --output-dir data/varroa_yolo
```

Populate `images/{train,val,test}` and `labels/{train,val,test}` with a YOLO-format Varroa / deformed wing dataset (e.g., from Roboflow Universe or Kaggle).

## 3. Train Models

### Stage 2: Hive Health Classifier (EfficientNetV2 / Swin / MobileNetV3)
Includes inverse-frequency class weighting (`WeightedRandomSampler` + class-weighted `CrossEntropyLoss`), 4-view Test-Time Augmentation (TTA) evaluation, and automatic ONNX export:

```bash
python training/train_classifier.py \
  --splits-dir data/beeimage/splits \
  --arch efficientnetv2 \
  --epochs 20 \
  --batch-size 32
```

Supported `--arch` shorthands: `efficientnetv2`, `swin`, `mobilenet` (or any `timm` model name).
Outputs saved to `weights/`:
- `weights/bee_health_classifier.pt`
- `weights/bee_health_classifier.onnx`
- `weights/bee_health_classifier.meta.json`

### Stage 1: Object Detector (YOLOv8 / YOLOv11)
```bash
python training/train_detector.py \
  --data data/varroa_yolo/dataset.yaml \
  --model yolo11s.pt \
  --epochs 60 \
  --imgsz 640
```

Best weights are copied automatically to `weights/bee_varroa_yolo.pt`.

## 4. Run the FastAPI Inference Server

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

### Connect to BeeYield Core Backend
Set in `backend/.env`:

```env
ML_API_URL=http://localhost:8001
```

BeeYield's existing `POST /api/v1/image/analyze` endpoint will now delegate inference to this service automatically, while keeping Supabase storage, DB history, and auth unchanged.

## 5. Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service & loaded model health check |
| `GET` | `/api/v1/image/models/status` | Detailed model weights, device, and TTA status |
| `POST` | `/api/v1/image/analyze` | Full YOLOv8/11 + EfficientNetV2 TTA analysis (matches `imageAnalysisService.ts`) |
| `POST` | `/api/v1/image/classify-crop` | Direct single-bee crop classification with per-class probabilities |
| `POST` | `/api/v1/image/annotate` | Returns JPEG with color-coded bounding boxes & labels |
