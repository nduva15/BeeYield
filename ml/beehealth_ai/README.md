# BeeHealthAI v2.0 — Reproducible Bee Health & Disease Classification Package

Scientifically validated PyTorch + `timm` + Ultralytics + ONNX Runtime + Streamlit implementation fulfilling [docs/beehealth-ai-prd-v2.md](../../docs/beehealth-ai-prd-v2.md).

## Locked 6-Class BeeImage Taxonomy
1. `healthy`
2. `varroa_small_hive_beetles`
3. `ant_problems`
4. `few_varroa_hive_beetles`
5. `hive_being_robbed`
6. `missing_queen`

## Quick Start

```bash
cd ml/beehealth_ai
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### 1. Train & Evaluate (Mandatory Stratified 5-Fold CV)
Place the BeeImage dataset (`bee_data.csv` + `bee_imgs/`) under `data/beeimage/` (or use an `ImageFolder` layout with `--format imagefolder`):

```bash
python -m beehealth.train \
  --config configs/default.yaml \
  --data-dir data/beeimage \
  --out-dir artifacts/runs/effnetv2s_5fold
```

Outputs saved to `artifacts/runs/effnetv2s_5fold/`:
- `splits/folds.csv` — exact deterministic stratified 5-fold assignments
- `fold_{0..4}/best.pt` — checkpoints selected strictly on validation **Weighted F1**
- `cv_summary.json` & `cv_report.md` — full OOF Accuracy, Weighted F1, Macro F1, per-class Precision/Recall/F1, Confusion Matrix, 10-bin ECE, and PRD gate checks

### 2. Evaluate / Run TTA Ablation / External Field Validation
```bash
python -m beehealth.evaluate \
  --checkpoint artifacts/runs/effnetv2s_5fold/fold_0/best.pt \
  --data-dir data/external_kenya_val \
  --format imagefolder \
  --tta
```

### 3. Export Best Checkpoint to ONNX & Benchmark CPU Latency
```bash
python -m beehealth.export_onnx \
  --checkpoint artifacts/runs/effnetv2s_5fold/fold_0/best.pt \
  --out ../../backend/brain/beehealth_v2.onnx
```
Once exported to `backend/brain/beehealth_v2.onnx` (or pointed to via `BEEHEALTH_ONNX_PATH`), BeeYield's `backend/app/services/image_analysis_service.py` loads it automatically!

### 4. Single-Image or Batch Inference (with Grad-CAM Explainability)
```bash
python -m beehealth.infer \
  --model ../../backend/brain/beehealth_v2.onnx \
  --input path/to/bee.jpg \
  --gradcam-out gradcam.png
```

### 5. Optional YOLO Varroa / Deformed Wing Detection Branch
```bash
python -m beehealth.detect_varroa train \
  --data data/varroa_yolo/data.yaml \
  --model yolov8n.pt \
  --epochs 60 \
  --project artifacts/yolo_varroa
```

### 6. Launch Streamlit Scientific Demo UI
```bash
streamlit run app_streamlit.py
```

## Limitations Disclosure
Laboratory stratified CV accuracy on BeeImage does **not** guarantee equivalent accuracy in uncontrolled East African field conditions without local validation and fine-tuning. BeeHealthAI is an assistive screening tool, not a replacement for physical brood inspection or veterinary diagnosis.
