"""Dual-pass YOLO11n-P2 training orchestrator for FrameSense v2 (Pass 1 cells & Pass 3 issues)."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any, Callable, Dict, Mapping, Optional, Sequence, Tuple, Union

import yaml

PASS1_CELL_NAMES: Tuple[str, ...] = (
    "capped_worker_brood",
    "capped_honey",
    "open_larvae",
    "nectar",
    "eggs",
    "bee_bread_pollen",
    "drone_brood",
    "empty_cell",
)

PASS3_ISSUE_NAMES: Tuple[str, ...] = (
    "varroa_mite",
    "deformed_wing_bee",
    "abnormal_larva",
    "queen_cup",
    "capped_queen_cell",
    "queen_bee",
)


def load_training_config(path: Union[str, Path]) -> Dict[str, Any]:
    """Load and parse a YAML training or architecture configuration file."""
    cfg_path = Path(path)
    if not cfg_path.is_file():
        raise FileNotFoundError(f"YAML configuration file not found: {cfg_path}")
    raw = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Expected YAML mapping in {cfg_path}, got {type(raw).__name__}")
    return raw


def validate_dataset_config(
    cfg: Mapping[str, Any],
    *,
    expected_nc: Optional[int] = None,
    expected_names: Optional[Sequence[str]] = None,
    config_label: str = "dataset config",
) -> Dict[str, Any]:
    """Validate Ultralytics dataset YAML fields (``path``, ``nc``, ``names``, ``imgsz``)."""
    path_val = cfg.get("path")
    if not isinstance(path_val, str) or not path_val.strip():
        raise ValueError(f"{config_label}: missing non-empty 'path'")

    nc = cfg.get("nc")
    if not isinstance(nc, int) or isinstance(nc, bool) or nc <= 0:
        raise ValueError(f"{config_label}: 'nc' must be a positive integer, got {nc!r}")
    if expected_nc is not None and nc != expected_nc:
        raise ValueError(f"{config_label}: expected nc={expected_nc}, got nc={nc}")

    names = cfg.get("names")
    if isinstance(names, Mapping):
        if len(names) != nc:
            raise ValueError(
                f"{config_label}: len(names) ({len(names)}) does not match nc ({nc})"
            )
        normalized_names = []
        for idx in range(nc):
            if idx in names:
                val = names[idx]
            elif str(idx) in names:
                val = names[str(idx)]
            else:
                raise ValueError(f"{config_label}: missing class id {idx} in 'names'")
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"{config_label}: invalid class name for id {idx}: {val!r}")
            normalized_names.append(val.strip())
    elif isinstance(names, Sequence) and not isinstance(names, (str, bytes)):
        if len(names) != nc:
            raise ValueError(
                f"{config_label}: len(names) ({len(names)}) does not match nc ({nc})"
            )
        normalized_names = [str(v).strip() for v in names]
        if any(not n for n in normalized_names):
            raise ValueError(f"{config_label}: 'names' entries must be non-empty strings")
    else:
        raise ValueError(f"{config_label}: 'names' must be a mapping or sequence")

    if expected_names is not None and tuple(normalized_names) != tuple(expected_names):
        raise ValueError(
            f"{config_label}: names {tuple(normalized_names)} do not match canonical {tuple(expected_names)}"
        )

    imgsz = cfg.get("imgsz")
    if not isinstance(imgsz, int) or isinstance(imgsz, bool) or imgsz <= 0:
        raise ValueError(f"{config_label}: 'imgsz' must be a positive integer, got {imgsz!r}")

    return dict(cfg)


def validate_model_config(path: Union[str, Path]) -> Dict[str, Any]:
    """Validate a YOLO architecture YAML without rejecting mismatched default ``nc``."""
    cfg = load_training_config(path)
    if not isinstance(cfg.get("backbone"), list) or not cfg["backbone"]:
        raise ValueError(f"Model architecture {path} must define a non-empty 'backbone' list")
    if not isinstance(cfg.get("head"), list) or not cfg["head"]:
        raise ValueError(f"Model architecture {path} must define a non-empty 'head' list")
    if "nc" in cfg:
        nc = cfg["nc"]
        if not isinstance(nc, int) or isinstance(nc, bool) or nc <= 0:
            raise ValueError(f"Model architecture {path} has invalid 'nc': {nc!r}")
    return cfg


def _load_yolo_model(model_cfg: str) -> Any:
    """Lazy-load Ultralytics YOLO only at train/export invocation time."""
    from ultralytics import YOLO  # type: ignore[import-not-found]

    return YOLO(model_cfg)


def _extract_metrics(train_result: Any) -> Dict[str, Any]:
    if train_result is None:
        return {}
    if isinstance(train_result, Mapping):
        return dict(train_result)
    results_dict = getattr(train_result, "results_dict", None)
    if isinstance(results_dict, Mapping):
        return dict(results_dict)
    if hasattr(train_result, "__dict__"):
        return {
            k: v
            for k, v in vars(train_result).items()
            if not k.startswith("_")
        }
    return {"result": str(train_result)}


def _run_pass_training(
    *,
    pass_name: str,
    expected_nc: int,
    expected_names: Sequence[str],
    data_yaml: Union[str, Path],
    model_cfg: Union[str, Path],
    project: Union[str, Path],
    name: str,
    epochs: int,
    imgsz: int,
    batch: int,
    export_onnx: bool,
    yolo_factory: Optional[Callable[[str], Any]],
) -> Dict[str, Any]:
    data_path = Path(data_yaml)
    model_path = Path(model_cfg)

    data_cfg = load_training_config(data_path)
    validate_dataset_config(
        data_cfg,
        expected_nc=expected_nc,
        expected_names=expected_names,
        config_label=str(data_path),
    )
    validate_model_config(model_path)

    factory = yolo_factory or _load_yolo_model
    model = factory(str(model_path))

    train_result = model.train(
        data=str(data_path),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        project=str(project),
        name=name,
    )

    onnx_path: Optional[str] = None
    if export_onnx:
        exported = model.export(format="onnx", imgsz=imgsz, opset=17, simplify=True)
        if exported is not None:
            onnx_path = str(exported)

    return {
        "pass": pass_name,
        "imgsz": imgsz,
        "nc": int(data_cfg["nc"]),
        "onnx_path": onnx_path,
        "metrics": _extract_metrics(train_result),
    }


def train_pass1_cells(
    *,
    data_yaml: Union[str, Path] = "ml/configs/framesense_cells.yaml",
    model_cfg: Union[str, Path] = "ml/configs/yolo11n-p2.yaml",
    project: Union[str, Path] = "runs/framesense",
    name: str = "pass1_cells",
    epochs: int = 100,
    imgsz: int = 1280,
    batch: int = 8,
    export_onnx: bool = True,
    yolo_factory: Optional[Callable[[str], Any]] = None,
) -> Dict[str, Any]:
    """Train Pass 1 (8-class comb cells) YOLO11n-P2 model and optionally export ONNX."""
    return _run_pass_training(
        pass_name="pass1_cells",
        expected_nc=8,
        expected_names=PASS1_CELL_NAMES,
        data_yaml=data_yaml,
        model_cfg=model_cfg,
        project=project,
        name=name,
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        export_onnx=export_onnx,
        yolo_factory=yolo_factory,
    )


def train_pass3_issues(
    *,
    data_yaml: Union[str, Path] = "ml/configs/framesense_issues.yaml",
    model_cfg: Union[str, Path] = "ml/configs/yolo11n-p2.yaml",
    project: Union[str, Path] = "runs/framesense",
    name: str = "pass3_issues",
    epochs: int = 100,
    imgsz: int = 640,
    batch: int = 16,
    export_onnx: bool = True,
    yolo_factory: Optional[Callable[[str], Any]] = None,
) -> Dict[str, Any]:
    """Train Pass 3 (6-class issues/pests/queen) YOLO11n-P2 model and optionally export ONNX."""
    return _run_pass_training(
        pass_name="pass3_issues",
        expected_nc=6,
        expected_names=PASS3_ISSUE_NAMES,
        data_yaml=data_yaml,
        model_cfg=model_cfg,
        project=project,
        name=name,
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        export_onnx=export_onnx,
        yolo_factory=yolo_factory,
    )


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="FrameSense v2 dual-pass YOLO11n-P2 trainer")
    parser.add_argument(
        "--pass-mode",
        choices=("pass1", "pass3", "both"),
        default="both",
        help="Which training pass to run",
    )
    parser.add_argument("--project", default="runs/framesense")
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--no-export-onnx", action="store_true")
    args = parser.parse_args(argv)

    export_onnx = not args.no_export_onnx
    if args.pass_mode in ("pass1", "both"):
        train_pass1_cells(
            project=args.project,
            epochs=args.epochs,
            export_onnx=export_onnx,
        )
    if args.pass_mode in ("pass3", "both"):
        train_pass3_issues(
            project=args.project,
            epochs=args.epochs,
            export_onnx=export_onnx,
        )
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
